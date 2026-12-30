"""Otomatik kuralların baktığı kayıtlar.

Her okuyucu bir projenin kayıtlarını parça parça verir. Parça en çok `PARCA` satırdır.
Sorgu gün aralığıyla sınırlıdır ve dizin kullanır. Dizinleri `sabah_isi.kur` açar.
Bir sonraki parça, son okunan kaydın adından sonra başlar. Böylece on binlerce kayıt belleğe birlikte girmez.

Proje sınırı sorgunun içindedir: `ozet_sorgulari.Kapsam`. Öteki projenin kaydı hiç okunmaz.
Okuyucu yalnız okur. Kararı `otomatik_kurallar.py` içindeki koşullar verir.
"""

import hashlib
from collections.abc import Iterator
from dataclasses import dataclass

import frappe
from frappe.query_builder.functions import Count, Min

from sales_partner_core.crm import durum_gruplari, segment_sutunlari
from sales_partner_core.crm.depo import ADAY_DURUMU_TURDEN, Depo, bugun, gun
from sales_partner_core.crm.ozet_sorgulari import (
    GOREV,
    SAHIP_ALANLARI,
    TEKLIF,
    Kapsam,
    dolu,
    ertesi_gun,
    gun_basi,
    kayit_adi,
    sahip_ifadesi,
)
from sales_partner_core.crm.sabitler import TABLOLAR

PARCA = 500
KAPALI_GOREVLER = ("Done", "Canceled")
ARAMA_GOREVI = "Müşteriyi arayın."
TURLER = {tablo: tur for tur, tablo in TABLOLAR.items()}


@dataclass
class Kayit:
    """Kuralın baktığı tek kayıt. Koşullar yalnız bu alanlara bakar."""

    # Bildirimin açtığı kayıt: `aday`, `firsat`, `kisi`, `kurum`, `teklif` ya da `talep`.
    tur: str
    kod: str
    ad: str
    # Bekleyişin başladığı gün.
    gun: str
    # Olayın değişmeyen adı. Aynı olay bu ad sayesinde ikinci kez bildirilmez.
    iz: str
    sorumlu: str | None = None
    sorumlu_acik: bool = True
    kapali: bool = False
    aramayin: bool = False
    bekliyor: bool = False
    acik_gorev: bool = False
    # Kapalı hesabın üzerindeki açık kayıt sayısı. Yalnız `sorumlusuzlar` doldurur.
    adet: int = 0
    # Frappe'deki tablo ve kayıt adı.
    tablo: str = ""
    belge: str = ""


# --- Ortak okumalar ----------------------------------------------------------------


def kapali_hesaplar(kullanicilar) -> set[str]:
    """Verilen kullanıcılardan hesabı kapalı ya da silinmiş olanlar."""
    adlar = {k for k in kullanicilar if k}
    if not adlar:
        return set()
    # Sistem işi: yalnız hesabın açık olup olmadığı okunur.
    return adlar - set(frappe.get_all("User", filters={"name": ("in", list(adlar)), "enabled": 1}, pluck="name", limit=0))


def _kaybedilen_durumlar(tablo: str) -> set[str]:
    """Satışın bittiğini söyleyen Frappe CRM durumları. Kazanılan fırsat burada yoktur: müşteriyle iş sürer."""
    durum_tablosu = f"{tablo} Status"
    alanlar = ["name", "sp_kod", *(["type"] if frappe.get_meta(durum_tablosu).has_field("type") else [])]
    kodlar = {"CRM Lead": "kayip", "CRM Deal": "kaybedildi"}
    turden = {"CRM Lead": ADAY_DURUMU_TURDEN, "CRM Deal": {"Lost": "kaybedildi"}}[tablo]
    # Durum listesi sabit yönetim verisidir. Satış kullanıcısının bu tabloda izni olmayabilir.
    return {s.name for s in frappe.get_all(durum_tablosu, fields=alanlar, limit=500) if (s.sp_kod or turden.get(s.get("type"))) == kodlar[tablo]}


def atlanan_kayitlar(kayitlar) -> set[tuple[str, str]]:
    """Görevi hatırlatılmayan kayıtlar: kaybedilen aday, kaybedilen fırsat ve “Aramayın” diyen müşteri.

    `kayitlar` `(tablo, ad)` ikilileridir. Fırsatta fırsatın adayına da bakılır.
    """
    adlar = {t: list({ad for tablo, ad in kayitlar if tablo == t}) for t in ("CRM Lead", "CRM Deal")}
    sonuc: set[tuple[str, str]] = set()
    # Sistem işi: yalnız durum okunur. Çağıran kayıtları kendi kapsamından geçirmiştir.
    if adlar["CRM Deal"]:
        kapali = _kaybedilen_durumlar("CRM Deal")
        firsatlar = frappe.get_all("CRM Deal", filters={"name": ("in", adlar["CRM Deal"])}, fields=["name", "status", "lead"], limit=0)
        aramayin = _aramayin_diyenler([f.lead for f in firsatlar if f.lead])
        sonuc |= {("CRM Deal", f.name) for f in firsatlar if f.status in kapali or f.lead in aramayin}
    if adlar["CRM Lead"]:
        kapali = _kaybedilen_durumlar("CRM Lead")
        for a in frappe.get_all("CRM Lead", filters={"name": ("in", adlar["CRM Lead"])}, fields=["name", "status", "converted", "sp_arama"], limit=0):
            if a.sp_arama == "aramayin" or (a.status in kapali and not a.converted):
                sonuc.add(("CRM Lead", a.name))
    return sonuc


def _aramayin_diyenler(adaylar: list[str]) -> set[str]:
    if not adaylar:
        return set()
    return set(frappe.get_all("CRM Lead", filters={"name": ("in", adaylar), "sp_arama": "aramayin"}, pluck="name", limit=0))


def _parcalar(sorgu, ad) -> Iterator[list]:
    """Sorguyu kayıt adına göre parça parça çalıştırır."""
    son = None
    while True:
        satirlar = (sorgu if son is None else sorgu.where(ad > son)).orderby(ad).limit(PARCA).run(as_dict=True)
        if satirlar:
            yield satirlar
        if len(satirlar) < PARCA:
            return
        son = satirlar[-1].name


# --- Görevler ----------------------------------------------------------------------


def geciken_gorevler(d: Depo, o) -> Iterator[list[Kayit]]:
    g = frappe.qb.DocType(GOREV)
    kapsam = Kapsam(d)
    for tablo in SAHIP_ALANLARI:
        k = frappe.qb.DocType(tablo)
        k, gorunur = kapsam.kayit(tablo, k)
        sahip = sahip_ifadesi(tablo, k)
        sorgu = (
            frappe.qb.from_(g)
            .join(k)
            .on(k.name == g.reference_docname)
            .select(g.name, g.sp_kod.as_("gorev"), g.title, g.due_date, k.name.as_("belge"), k.sp_kod.as_("kod"), sahip.as_("sorumlu"))
            .where((g.reference_doctype == tablo) & g.status.notin(KAPALI_GOREVLER) & dolu(g.sp_kod))
            .where((g.due_date >= gun_basi(o.okuma_siniri)) & (g.due_date < gun_basi(o.bugun)))
            .where(gorunur)
        )
        for satirlar in _parcalar(sorgu, g.name):
            atlanan = atlanan_kayitlar([(tablo, s.belge) for s in satirlar])
            yield [
                Kayit(
                    tur=TURLER[tablo],
                    kod=s.kod,
                    ad=s.title or "",
                    gun=gun(s.due_date),
                    # Görevin günü değişirse yeni gecikme yeni bir olaydır.
                    iz=f"{s.gorev}:{gun(s.due_date)}",
                    sorumlu=s.sorumlu,
                    kapali=(tablo, s.belge) in atlanan,
                    tablo=tablo,
                    belge=s.belge,
                )
                for s in satirlar
            ]


# --- Adaylar -----------------------------------------------------------------------


def yeni_adaylar(d: Depo, o) -> Iterator[list[Kayit]]:
    """Genel durumu “Yeni” olan adaylar."""
    yeni = [ad for ad, kod in d._aday_durum_kodu.items() if kod == "yeni"]
    if not yeni:
        return
    t, gorunur = Kapsam(d).kayit("CRM Lead")
    gruplar = [f"sp_{ad}" for ad in durum_gruplari.SAKLANANLAR]
    sorgu = (
        frappe.qb.from_(t)
        .select(t.name, t.sp_kod, t.lead_name, t.lead_owner, t.creation, *[t[alan] for alan in gruplar])
        .where(t.status.isin(yeni) & (t.creation >= gun_basi(o.okuma_siniri)) & (t.creation < gun_basi(o.bugun)))
        .where((t.converted == 0) & gorunur)
    )
    for satirlar in _parcalar(sorgu, t.name):
        # Sistem işi: yalnız görevin bağlı olduğu aday okunur.
        gorevli = set(
            frappe.get_all(
                GOREV,
                filters={"reference_doctype": "CRM Lead", "reference_docname": ("in", [s.name for s in satirlar]), "status": ("not in", KAPALI_GOREVLER)},
                pluck="reference_docname",
                limit=0,
            )
        )
        kapali_hesap = kapali_hesaplar(s.lead_owner for s in satirlar)
        parca = []
        for s in satirlar:
            grup = durum_gruplari.satir(d.b.proje, "yeni", durum_gruplari.ham(s))
            parca.append(
                Kayit(
                    tur="aday",
                    kod=s.sp_kod,
                    ad=kayit_adi("CRM Lead", s),
                    gun=gun(s.creation),
                    iz=s.sp_kod,
                    sorumlu=s.lead_owner or None,
                    sorumlu_acik=s.lead_owner not in kapali_hesap,
                    aramayin=grup["arama"] == "aramayin",
                    bekliyor=grup["arama"] == "aranacak",
                    acik_gorev=s.name in gorevli,
                    tablo="CRM Lead",
                    belge=s.name,
                )
            )
        yield parca


def sorumlusuzlar(d: Depo, o) -> Iterator[list[Kayit]]:
    """Sorumlusu olmayan adaylar ve talepler. Hesabı kapalı kişi tek satır olur, kayıtları tek tek yazılmaz."""
    kapali_durumlar = [ad for ad, kod in d._aday_durum_kodu.items() if kod in ("kayip", "donustu")]
    t, gorunur = Kapsam(d).kayit("CRM Lead")
    acik = (t.converted == 0) & (t.sp_arama.isnull() | (t.sp_arama != "aramayin"))
    if kapali_durumlar:
        acik = acik & t.status.notin(kapali_durumlar)
    if segment_sutunlari.mevcut("CRM Lead", ("sp_plan_adayi",)):
        acik = acik & (t.sp_plan_adayi.isnull() | (t.sp_plan_adayi == 0))
    sahipsiz = (
        frappe.qb.from_(t)
        .select(t.name, t.sp_kod, t.lead_name, t.creation)
        .where((t.lead_owner.isnull() | (t.lead_owner == "")) & (t.creation >= gun_basi(o.en_erken)) & acik & gorunur)
    )
    for satirlar in _parcalar(sahipsiz, t.name):
        yield [
            Kayit(tur="aday", kod=s.sp_kod, ad=kayit_adi("CRM Lead", s), gun=gun(s.creation), iz=f"{s.sp_kod}:yok", tablo="CRM Lead", belge=s.name)
            for s in satirlar
        ]
    u = frappe.qb.DocType("User")
    kisiler = (
        frappe.qb.from_(t)
        .join(u)
        .on(u.name == t.lead_owner)
        .select(u.name, u.full_name, Count(t.name).as_("adet"), Min(t.sp_kod).as_("kod"))
        .where((u.enabled == 0) & acik & gorunur)
        .groupby(u.name, u.full_name)
        .run(as_dict=True)
    )
    yield [_kapali_hesap("aday", s.kod, s.name, s.full_name, s.adet, o) for s in kisiler]
    kisi_talepleri: dict[str, list[dict]] = {}
    for talepler in _acik_talepler(d):
        kapali = kapali_hesaplar(k for s in talepler for k in s["_atananlar"])
        parca = []
        for s in talepler:
            if not s["_atananlar"]:
                parca.append(Kayit(tur="talep", kod=s["kod"], ad=s["konu"], gun=gun(s["_acilis"]), iz=f"{s['kod']}:yok", tablo="HD Ticket", belge=s["_ad"]))
            elif set(s["_atananlar"]) <= kapali:
                kisi_talepleri.setdefault(s["_atananlar"][0], []).append(s)
        yield parca
    yield [
        _kapali_hesap("talep", satirlar[0]["kod"], kisi, d.kisi_rehberi.ad(kisi), len(satirlar), o) for kisi, satirlar in kisi_talepleri.items()
    ]


def _kapali_hesap(tur: str, kod: str, kisi: str, ad: str | None, adet: int, o) -> Kayit:
    """Kapalı hesap her türde bir kez bildirilir. Hesabın kapandığı gün bilinmez, bu yüzden olay bugünündür."""
    return Kayit(tur=tur, kod=kod, ad=ad or kisi, gun=o.bugun, iz=f"{tur}:{kisa_iz(kisi)}", sorumlu=kisi, sorumlu_acik=False, adet=adet)


def kisa_iz(kullanici: str) -> str:
    """Kullanıcı adının kısa özeti. Olayın adı 140 karakteri aşmaz ve e-posta adresini taşımaz."""
    return hashlib.sha256(kullanici.encode()).hexdigest()[:12]


# --- Teklifler ---------------------------------------------------------------------


def karar_bekleyen_teklifler(d: Depo, o) -> Iterator[list[Kayit]]:
    """Gönderilen ve henüz takip görevi açılmayan teklifler."""
    acik_olmayan = [ad for ad, kod in d._asama_kodu.items() if kod in ("kazanildi", "kaybedildi")]
    t = frappe.qb.DocType(TEKLIF)
    k, gorunur = Kapsam(d).kayit("CRM Deal")
    sorgu = (
        frappe.qb.from_(t)
        .join(k)
        .on(k.name == t.firsat)
        .select(t.name, t.gonderim_tarihi, k.name.as_("belge"), k.status, k.lead, k.deal_owner)
        .where((t.durum == "gonderildi") & (t.takip_gorevi.isnull() | (t.takip_gorevi == "")))
        .where((t.gonderim_tarihi >= o.okuma_siniri) & (t.gonderim_tarihi < ertesi_gun(o.bugun)))
        .where(gorunur)
    )
    for satirlar in _parcalar(sorgu, t.name):
        aramayin = _aramayin_diyenler([s.lead for s in satirlar if s.lead])
        kapali_hesap = kapali_hesaplar(s.deal_owner for s in satirlar)
        yield [
            Kayit(
                tur="teklif",
                kod=s.name,
                ad=s.name,
                gun=gun(s.gonderim_tarihi),
                iz=s.name,
                sorumlu=s.deal_owner or None,
                sorumlu_acik=s.deal_owner not in kapali_hesap,
                kapali=s.status in acik_olmayan,
                aramayin=s.lead in aramayin,
                tablo="CRM Deal",
                belge=s.belge,
            )
            for s in satirlar
        ]


# --- Destek talepleri --------------------------------------------------------------


def _acik_talepler(d: Depo) -> Iterator[list[dict]]:
    """Projenin açık destek talepleri. Hangi talebin hangi projede olduğuna `destek.Talepler` karar verir."""
    from sales_partner_core.crm import destek

    if not destek.kurulu():
        return
    durumlar = destek.Talepler(d, [])
    acik = [ad for ad, kod in durumlar._durum_kodlari.items() if kod not in ("cozuldu", "kapali")]
    if not acik:
        return
    t = frappe.qb.DocType(destek.TALEP)
    sorgu = (
        frappe.qb.from_(t)
        .select(t.name)
        .where(t.status.isin(acik) & dolu(t.sp_kod) & (t.is_merged == 0))
        .where(t.sp_proje.isnull() | t.sp_proje.isin(["", d.b.proje]))
    )
    for satirlar in _parcalar(sorgu, t.name):
        yield destek.Talepler(d, [s.name for s in satirlar]).satirlar


def bekleyen_talepler(d: Depo, o) -> Iterator[list[Kayit]]:
    for talepler in _acik_talepler(d):
        kapali = kapali_hesaplar(k for s in talepler for k in s["_atananlar"])
        yield [
            Kayit(
                tur="talep",
                kod=s["kod"],
                ad=s["konu"],
                gun=gun(s["_son"]),
                # Müşteri yeniden yazarsa yeni bir bekleyiş başlar.
                iz=f"{s['kod']}:{s['_son']:%Y%m%d%H%M%S}",
                sorumlu=next((k for k in s["_atananlar"] if k not in kapali), None),
                kapali=not s["acik"],
                bekliyor=s["bekleyen"] == "biz",
                tablo="HD Ticket",
                belge=s["_ad"],
            )
            for s in talepler
        ]


# --- E-posta -----------------------------------------------------------------------


def gonderimin_kaydi(gonderim) -> Kayit | None:
    """Gitmeyen e-postanın bağlı olduğu kayıt ve sorumlusu. Kayıt yoksa `None` döner."""
    from sales_partner_core.crm.destek import TALEP, _atananlar

    tablo = gonderim.belge_turu
    alanlar = {
        "CRM Lead": ["sp_kod", "lead_name", "lead_owner", "sp_arama"],
        "CRM Deal": ["sp_kod", "sp_ad", "organization", "lead_name", "deal_owner", "lead"],
        TALEP: ["sp_kod", "subject", "_assign"],
    }.get(tablo)
    # Sistem işi: gönderimin bağlı olduğu kayıt okunur. Kaydı gönderen uç görme kuralından geçirmiştir.
    s = frappe.db.get_value(tablo, gonderim.belge_adi, alanlar, as_dict=True) if alanlar else None
    if not s or not s.sp_kod:
        return None
    if tablo == TALEP:
        tur, ad, adaylar, aramayin = "talep", s.subject or s.sp_kod, _atananlar(s.get("_assign")), False
    else:
        tur, ad, adaylar = TURLER[tablo], kayit_adi(tablo, s) or s.sp_kod, [s.get(SAHIP_ALANLARI[tablo][0])]
        aramayin = s.get("sp_arama") == "aramayin" or bool(s.get("lead") and _aramayin_diyenler([s.lead]))
    # Sorumlu yoksa ya da hesabı kapalıysa e-postayı yazan kişi haber alır.
    adaylar = [k for k in (*adaylar, gonderim.kullanici) if k]
    kapali = kapali_hesaplar(adaylar)
    return Kayit(
        tur=tur,
        kod=s.sp_kod,
        ad=ad,
        gun=bugun(),
        # Yeniden gönderilen e-posta yine gitmezse bu yeni bir olaydır.
        iz=f"{gonderim.name}:{gonderim.get('deneme') or 1}",
        sorumlu=next((k for k in adaylar if k not in kapali), None),
        aramayin=aramayin,
        tablo=tablo,
        belge=gonderim.belge_adi,
    )
