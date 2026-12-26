"""Altı CRM listesinin sayfaları ve araması: aday, fırsat, kişi, kurum, görev ve destek talebi.

Üç yeni sorgu değeri vardır: `sayfa`, `sayfa_boyutu` ve `ara`. Üçü de isteğe bağlıdır.
- Hiçbiri gönderilmezse yanıt eskisiyle aynıdır. İş `kayitlar.py` ve `destek.py` dosyalarındaki eski işleve gider.
- `ara` tek başına gönderilirse bulunan bütün kayıtlar gelir. Yanıtta `sayfalama` alanı olmaz.
- `sayfa` gönderilirse yalnız o sayfanın kayıtları gelir ve yanıta `sayfalama` alanı eklenir.
Kurallar ve sayaç cümlesi `sayfalama.py` dosyasındadır.

Sayfalı istek liste uçlarının deposunu kullanmaz. O depo bütün kayıtları okur ve her kaydın satırını kurar.
Sayfalı istek iki adımda çalışır:
1. Dizin sorgusu görünen bütün kayıtların yalnız sıra, süzgeç ve arama alanlarını okur. Sorgu `frappe.qb` ile kurulur.
   Görme ölçütü sorgunun içindedir: `ozet_sorgulari.Kapsam`. Toplam ve sayfa bu dizinden çıkar.
   Öteki projenin ve başka ortağın kaydı dizine hiç girmez. Bu yüzden toplama ve aramaya da girmez.
2. Sayfa deposu yalnız o sayfanın kayıtlarını ve onların bağlı kayıtlarını okur. Satırı eski işlev kurar.
   Böylece sayfadaki satır, sayfasız listedeki satırın aynısıdır.

Aday listesinde süzgeç ve arama yoksa dizin hiç okunmaz. Sayfayı ve sayıları veritabanı kurar: `_aday_sayfasi`.

Süzme, arama ve sıralama dizinde, bellekte yapılır. Böylece sıra sayfasız listenin sırasıyla aynıdır.
Türkçe alfabe sırası ve Türkçe harf eşlemesi veritabanının sırasıyla aynı değildir.
Arama metni hiçbir sorguya yazılmaz. Sorgulara yalnız kayıt adları girdi olarak gider.

Destek talepleri bu yolu kullanmaz. Talebin görme kuralı bellekte çalışır. Talep listesi eski işlevden gelir ve
sayfası o listeden kesilir. Yanıt küçülür, okuma maliyeti aynı kalır.

Koşullu filtre ve sütun sıralaması `kosul` ve `sirala` değerleriyle gelir: `liste_alanlari.py`.
İkisi de satırlara bellekte uygulanır. Durum süzgeci ve arama ile birlikte çalışırlar.
Aday listesinde dizine filtrenin istediği alanlar da eklenir. Öteki listelerde filtre bütün satırlara uygulanır.
Sayılar: `sayfalama.toplam` filtreye uyan kayıtları sayar. `ozet` filtreye bağlı değildir.

Bütün işlevler yalnız okur.
"""

import frappe
from frappe.query_builder.functions import Cast, Count, Date, IfNull, Max, Min, Sum
from pypika import Case, Order

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import kurus
from sales_partner_core.crm import destek, durum_gruplari, kayitlar, liste_alanlari, liste_ozeti, sayfalama
from sales_partner_core.crm.depo import BELIRTILMEDI, VARSAYILAN_KAYNAK, Depo, gun, tr_anahtar
from sales_partner_core.crm.ozel_alan import degerleri_oku
from sales_partner_core.crm.ozet_sorgulari import GOREV, Sorgular, dolu, kayit_adi, okuma_izni
from sales_partner_core.crm.sabitler import (
    ADAY_DURUM_ADLARI,
    GORUSME_TURLERI,
    KAYIT_SINIRI,
    KAYIT_TURLERI,
    TABLOLAR,
    TALEP_DURUM_ADLARI,
)

BAGLI_TABLOLAR = (GOREV, "FCRM Note")
KAPALI_GOREV_DURUMLARI = ("Canceled", "Done")


class SayfaDeposu(Depo):
    """Yalnız istenen sayfanın kayıtlarını okuyan depo. Satır kuran eski işlevler bu depoyla çalışır.

    `sec` çağrılmadan kayıt listeleri okunmaz. Görev ve not, seçilen kayıtlara bağlı olanlardır.
    Görme kuralı değişmez: kayıt yine `Depo` içindeki kuraldan geçer.
    """

    _kisa_liste = True

    def __init__(self, b: Baglam):
        super().__init__(b)
        # Seçim yapılana kadar hiçbir kayıt okunmaz.
        self._adlar: dict[str, list] = {tablo: [] for tablo in TABLOLAR.values()}
        self._gorevler: list | None = None

    def sec(self, adlar: dict[str, set], gorevler: list | None = None) -> None:
        """Okunacak kayıtları seçer: tablo -> kayıt adları. `gorevler` verilirse yalnız o görevler okunur."""
        self._adlar = {tablo: sorted(a for a in adlar.get(tablo, ()) if a) for tablo in TABLOLAR.values()}
        self._gorevler = gorevler

    def _suzgec(self, tablo: str, filters: dict) -> dict:
        if tablo in self._adlar:
            return {**filters, "name": ("in", self._adlar[tablo])}
        if tablo == GOREV and self._gorevler is not None:
            return {**filters, "name": ("in", self._gorevler)}
        if tablo in BAGLI_TABLOLAR:
            return {**filters, "reference_docname": ("in", sorted({ad for adlar in self._adlar.values() for ad in adlar}))}
        return filters


def _hazirla(b: Baglam, sayfa, sayfa_boyutu, ara) -> tuple[tuple[int, int] | None, str]:
    """Sayfa isteğini ve aranan metni okur. Geçersiz sayfa 400 `sayfa-gecersiz` verir."""
    try:
        istek = sayfalama.sayfa_oku(sayfa, sayfa_boyutu)
    except sayfalama.SayfaGecersiz as hata:
        raise ApiHatasi(400, "sayfa-gecersiz", str(hata)) from hata
    return istek, sayfalama.arama_oku(ara)


def _sorgular(b: Baglam, *tablolar: str) -> tuple[SayfaDeposu, Sorgular]:
    okuma_izni(*tablolar)
    d = SayfaDeposu(b)
    return d, Sorgular(d, d.bugun)


def _sonraki_is(tablo: str):
    """Kaydın sıradaki işinin günü: günü en yakın açık görevinin günü. Alt sorgu `(kayit, gun)` döner."""
    g = frappe.qb.DocType(GOREV)
    return (
        frappe.qb.from_(g)
        .select(g.reference_docname.as_("kayit"), Min(Date(IfNull(g.due_date, g.creation))).as_("gun"))
        .where(dolu(g.sp_kod) & (g.reference_doctype == tablo) & IfNull(g.status, "").notin(list(KAPALI_GOREV_DURUMLARI)))
        .groupby(g.reference_docname)
    ).as_("sonraki")


def _en_yeniler(sorgu, t):
    """Dizin en yeni `KAYIT_SINIRI` kaydı okur. Sınır liste uçlarının deposundaki sınırdır."""
    return sorgu.orderby(t.creation, order=Order.desc).orderby(t.name, order=Order.desc).limit(KAYIT_SINIRI)


def _kurum_bagi(s: Sorgular, sorgu, alan):
    """Sorguya kaydın kurumunu bağlar. Kurum ancak kullanıcı onu görebiliyorsa bağlanır. `(sorgu, kurum)` döner."""
    k, olcut = s.kapsam.kayit("CRM Organization", frappe.qb.DocType("CRM Organization").as_("kurum"))
    return sorgu.left_join(k).on((k.name == alan) & olcut), k


def _is_sirasi(k: dict):
    """İşi olan kayıt önce gelir. Günü en yakın iş en üsttedir. Kural `kayitlar.is_sirasi` ile aynıdır."""
    return (k["gun"] is None, k["gun"] or "", k["kod"])


def _ad_sirasi(k: dict):
    """Ad, Türkçe alfabe sırasıyla gelir. Adlar eşitse kodu küçük olan önce gelir."""
    return (tr_anahtar(k["ad"]), k["kod"])


def _ara(dizin: list[dict], aranan: str, alanlar: tuple[str, ...], sira) -> list[dict]:
    """Dizinde arar ve bulunanları listenin kendi sırasına dizer."""
    return sorted((k for k in dizin if sayfalama.aramaya_uyar(aranan, *(k[a] for a in alanlar))), key=sira)


def _kes(liste: str, sirali: list[dict], istek: tuple[int, int] | None) -> tuple[list[dict], dict]:
    """Sayfayı keser. `(sayfanın satırları, yanıta eklenen alanlar)` döner. Sayfa istenmediyse eklenen alan yoktur."""
    secilen, bilgi = sayfalama.sayfala(liste, sirali, istek)
    return secilen, {} if bilgi is None else {"sayfalama": bilgi}


def _sayfa(liste: str, dizin: list[dict], istek: tuple[int, int], aranan: str, alanlar: tuple[str, ...], sira) -> tuple[list[dict], dict]:
    """Dizini arar, sıralar ve sayfayı keser. `(sayfanın dizin satırları, sayfa bilgisi)` döner."""
    bulunan = _ara(dizin, aranan, alanlar, sira)
    return sayfalama.dilim(bulunan, istek), sayfalama.sayfa_bilgisi(liste, len(bulunan), istek)


def _suzulmus(b: Baglam, liste: str, satirlar: list[dict], kosul, sirala) -> list[dict]:
    """Koşullu filtreyi ve sütun sıralamasını listenin bütün satırlarına uygular."""
    suzgec = liste_alanlari.suzgec_oku(Depo(b), liste, kosul, sirala)
    return suzgec.uygula(satirlar) if suzgec else satirlar


def _satirlar(kayitlar_: list[dict], secilen: list[dict], satir) -> list[dict]:
    """Sayfanın satırları, dizinin sırasıyla. Dizin ile okuma arasında silinen kayıt atlanır."""
    kodla = {k["kod"]: k for k in kayitlar_}
    return [satir(kodla[k["kod"]]) for k in secilen if k["kod"] in kodla]


# --- Adaylar ------------------------------------------------------------------------------


def aday_dizini(d: Depo, s: Sorgular, is_gunu: bool = True) -> list[dict]:
    """Görünen adayların dizini: ad, kurum adı, durum ve sıradaki işin günü.

    `is_gunu` kapalıysa görev tablosu sorguya bağlanmaz ve gün boş gelir. Pano sütunları günü kullanmaz.
    """
    t, olcut = s.kapsam.kayit("CRM Lead")
    sorgu = frappe.qb.from_(t)
    alanlar = [t.name, t.sp_kod, t.lead_name, t.organization, t.status, t.converted]
    alanlar += [t[f"sp_{ad}"] for ad in durum_gruplari.SAKLANANLAR]
    if is_gunu:
        gun = _sonraki_is("CRM Lead")
        sorgu = sorgu.left_join(gun).on(gun.kayit == t.name)
        alanlar.append(gun.gun)
    sorgu = sorgu.select(*alanlar).where(olcut)
    durumlar = d._aday_durum_kodu
    sonuc = []
    for x in _en_yeniler(sorgu, t).run(as_dict=True):
        durum = "donustu" if x.converted else durumlar.get(x.status, "yeni")
        sonuc.append(
            {
                "_ad": x.name,
                "kod": x.sp_kod,
                "ad": x.lead_name or "",
                "kurum_adi": x.organization or "",
                "durum": durum,
                **durum_gruplari.satir(d.b.proje, durum, durum_gruplari.ham(x)),
                "gun": str(x.gun) if x.get("gun") else None,
            }
        )
    return sonuc


def _son_gorusmeler():
    """Adayların son görüşme günleri. Alt sorgu `(kayit, gun)` döner."""
    h = frappe.qb.DocType("SP CRM Hareket")
    return (
        frappe.qb.from_(h)
        .select(h.belge_adi.as_("kayit"), Max(h.tarih).as_("gun"))
        .where((h.belge_turu == "CRM Lead") & h.tur.isin(list(GORUSME_TURLERI)))
        .groupby(h.belge_adi)
    ).as_("gorusme")


def aday_suzgec_dizini(d: Depo, s: Sorgular) -> list[dict]:
    """Aday dizini ve filtrenin sorabildiği öteki alanlar. Alanların adı ve değeri `kayitlar.aday_satiri` ile aynıdır."""
    t, olcut = s.kapsam.kayit("CRM Lead")
    gorusme = _son_gorusmeler()
    sorgu = frappe.qb.from_(t).left_join(gorusme).on(gorusme.kayit == t.name)
    sorgu = sorgu.select(
        t.name, t.mobile_no, t.email, t.source, t.lead_owner, t.creation, t.sp_son_temas, t.sp_ihtiyac, t.sp_ozel, gorusme.gun
    ).where(olcut)  # fmt: skip
    ekler = {x.name: x for x in _en_yeniler(sorgu, t).run(as_dict=True)}
    kaynaklar = {k.name: k.sp_kod for k in d.kaynak_kayitlari if k.sp_kod}
    d.kisi_rehberi.adlari_yukle({x.lead_owner for x in ekler.values() if x.lead_owner})
    sonuc = []
    for a in aday_dizini(d, s):
        x = ekler.get(a["_ad"])
        if x is None:
            continue
        temaslar = [g for g in (gun(x.sp_son_temas), gun(x.gun)) if g]
        sonuc.append(
            {
                **a,
                "siradaki_is_tarihi": a["gun"],
                "telefon": x.mobile_no or None,
                "eposta": x.email or None,
                "kaynak": kaynaklar.get(x.source, VARSAYILAN_KAYNAK),
                "sahip_adi": d.kisi_rehberi.ad(x.lead_owner),
                "kayit_tarihi": gun(x.creation),
                "son_temas_tarihi": max(temaslar) if temaslar else None,
                "ihtiyac": x.sp_ihtiyac or None,
                "_ozel": degerleri_oku(x.sp_ozel),
            }
        )
    return sonuc


def gorusulmemis_aday_sayisi(b: Baglam) -> int:
    """Durumu "yeni" olan ve henüz görüşülmeyen adayların sayısı. Kayıtlar okunmaz, veritabanı sayar."""
    d, s = _sorgular(b, "CRM Lead")
    t, olcut = s.kapsam.kayit("CRM Lead")
    h = frappe.qb.DocType("SP CRM Hareket")
    gorusulen = frappe.qb.from_(h).select(h.belge_adi).where((h.belge_turu == "CRM Lead") & h.tur.isin(list(GORUSME_TURLERI)))
    # Tanınmayan durum "yeni" sayılır. Kural `aday_dizini` ile aynıdır.
    baska = [ad for ad, kod in d._aday_durum_kodu.items() if kod != "yeni"]
    kosul = olcut & (IfNull(t.converted, 0) == 0) & t.sp_son_temas.isnull() & t.name.notin(gorusulen)
    if baska:
        kosul &= IfNull(t.status, "").notin(baska)
    return frappe.qb.from_(t).select(Count(t.name)).where(kosul).run()[0][0]


def _aday_sayfasi(d: Depo, s: Sorgular, istek: tuple[int, int]) -> dict | None:
    """Süzgeçsiz ve aramasız sayfa. Sırayı ve sayıları veritabanı kurar, öteki adaylar okunmaz.

    Sıra `_is_sirasi` ile aynıdır. Kayıt sınırı aşılırsa `None` döner ve liste dizinden kurulur.
    """
    t, olcut = s.kapsam.kayit("CRM Lead")
    is_ = _sonraki_is("CRM Lead")
    kaynak = frappe.qb.from_(t).left_join(is_).on(is_.kayit == t.name).where(olcut)
    acik = IfNull(t.converted, 0) == 0
    kapali = [ad for ad, kod in d._aday_durum_kodu.items() if kod in ("kayip", "donustu")]
    if kapali:
        acik &= IfNull(t.status, "").notin(kapali)

    def say(kosul):
        return IfNull(Sum(Case().when(kosul, 1).else_(0)), 0)

    toplam, acik_sayisi, bugun_is, gecikmis_is = kaynak.select(
        Count(t.name), say(acik), say(acik & (is_.gun == d.bugun)), say(acik & (is_.gun < d.bugun))
    ).run()[0]
    if toplam > KAYIT_SINIRI:
        return None
    sayfa, boyut = istek
    secilen = (
        kaynak.select(t.name, t.sp_kod.as_("kod"))
        .orderby(Case().when(is_.gun.isnull(), 1).else_(0))
        .orderby(is_.gun)
        .orderby(Cast(t.sp_kod, "BINARY"))
        .limit(boyut)
        .offset((sayfa - 1) * boyut)
        .run(as_dict=True)
    )
    d.sec({"CRM Lead": {a["name"] for a in secilen}})
    return {
        "adaylar": _satirlar(d.adaylar, secilen, lambda a: kayitlar.aday_satiri(d, a)),
        "ozet": {"toplam": int(acik_sayisi), "bugun_is": int(bugun_is), "gecikmis_is": int(gecikmis_is)},
        "sayfalama": sayfalama.sayfa_bilgisi("aday", toplam, istek),
    }


def _aday_durumu_denetle(b: Baglam, durum: str | None, adim: str | None) -> None:
    if durum is not None and durum not in ADAY_DURUM_ADLARI:
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
    if adim is not None and adim not in durum_gruplari.adlar(b.proje, "adim"):
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")


def _bulunan_adaylar(d: Depo, s: Sorgular, durum, adim, aranan: str, suzgec) -> tuple[list[dict], list[dict]]:
    """`(bütün dizin, süzülen ve sıralanan dizin)` döner. Liste ve önceki/sıradaki aday aynı sırayı kullanır."""
    dizin = aday_suzgec_dizini(d, s) if suzgec else aday_dizini(d, s)
    secili = [a for a in dizin if (durum is None or a["durum"] == durum) and (adim is None or a["adim"] == adim)]
    bulunan = _ara(secili, aranan, ("ad", "kurum_adi"), _is_sirasi)
    return dizin, suzgec.uygula(bulunan) if suzgec else bulunan


def aday_listesi(
    b: Baglam, durum: str | None, sayfa=None, sayfa_boyutu=None, ara=None, kosul=None, sirala=None, adim: str | None = None
) -> dict:
    """`GET /crm/adaylar`. Özet görünen bütün açık adayları sayar. Süzgece, aramaya ve sayfaya bağlı değildir."""
    _aday_durumu_denetle(b, durum, adim)
    istek, aranan = _hazirla(b, sayfa, sayfa_boyutu, ara)
    if istek is None and not kosul and not sirala and adim is None:
        govde = kayitlar.aday_listesi(b, durum)
        govde["adaylar"] = [a for a in govde["adaylar"] if sayfalama.aramaya_uyar(aranan, a["ad"], a["kurum_adi"])]
        return govde
    d, s = _sorgular(b, "CRM Lead")
    suzgec = liste_alanlari.suzgec_oku(d, "aday", kosul, sirala)
    if istek and not suzgec and not aranan and durum is None and adim is None:
        hazir = _aday_sayfasi(d, s, istek)
        if hazir:
            return hazir
    dizin, bulunan = _bulunan_adaylar(d, s, durum, adim, aranan, suzgec)
    secilen, ek = _kes("aday", bulunan, istek)
    d.sec({"CRM Lead": {a["_ad"] for a in secilen}})
    acik = [a for a in dizin if a["durum"] not in ("kayip", "donustu")]
    return {
        "adaylar": _satirlar(d.adaylar, secilen, lambda a: kayitlar.aday_satiri(d, a)),
        "ozet": {
            "toplam": len(acik),
            "bugun_is": len([a for a in acik if a["gun"] == d.bugun]),
            "gecikmis_is": len([a for a in acik if a["gun"] and a["gun"] < d.bugun]),
        },
        **ek,
    }


# --- Fırsatlar ----------------------------------------------------------------------------


def firsat_dizini(d: Depo, s: Sorgular) -> list[dict]:
    """Görünen fırsatların dizini: ad, görünen kurumun adı, aşama, tutar ve sıradaki işin günü."""
    t, olcut = s.kapsam.kayit("CRM Deal")
    gun = _sonraki_is("CRM Deal")
    sorgu, k = _kurum_bagi(s, frappe.qb.from_(t).left_join(gun).on(gun.kayit == t.name), t.organization)
    sorgu = sorgu.select(
        t.name, t.sp_kod, t.sp_ad, t.organization, t.lead_name, t.status, t.deal_value, gun.gun,
        k.name.as_("kurum"), k.organization_name.as_("kurum_adi"),
    ).where(olcut)  # fmt: skip
    return [
        {
            "_ad": x.name,
            "_kurum": x.organization,
            "kod": x.sp_kod,
            "ad": kayit_adi("CRM Deal", x) or x.sp_kod,
            "kurum_adi": (x.kurum_adi or x.kurum) if x.kurum else "",
            "asama": s.asama_kodu(x.status),
            "tutar": float(x.deal_value or 0),
            "gun": str(x.gun) if x.gun else None,
        }
        for x in _en_yeniler(sorgu, t).run(as_dict=True)
    ]


def _firsat_kisileri(firsatlar: set) -> list:
    """Fırsatların kişi bağları: `(fırsat, kişi)`. Alt tablo satırları ana kayıtla birlikte okunur."""
    if not firsatlar:
        return []
    bag = frappe.qb.DocType("CRM Contacts")
    sorgu = frappe.qb.from_(bag).select(bag.parent, bag.contact)
    return sorgu.where((bag.parenttype == "CRM Deal") & bag.parent.isin(sorted(firsatlar))).limit(KAYIT_SINIRI).run(as_dict=True)


def firsat_panosu(b: Baglam, sayfa=None, sayfa_boyutu=None, ara=None, kosul=None, sirala=None) -> dict:
    """`GET /crm/firsatlar`. Aşamalar ve özet görünen bütün fırsatları sayar. Aramaya ve sayfaya bağlı değildir."""
    istek, aranan = _hazirla(b, sayfa, sayfa_boyutu, ara)
    if istek is None or kosul or sirala:
        govde = kayitlar.firsat_panosu(b)
        govde["firsatlar"] = [f for f in govde["firsatlar"] if sayfalama.aramaya_uyar(aranan, f["ad"], f["kurum_adi"])]
        satirlar = _suzulmus(b, "firsat", govde["firsatlar"], kosul, sirala)
        if kosul:
            # Pano sütunlarının sayısı ve toplamı filtreye uyan fırsatları sayar.
            govde["asamalar"] = kayitlar.asama_ozeti(Depo(b), satirlar)
        govde["firsatlar"], sayfa_alani = _kes("firsat", satirlar, istek)
        return {**govde, **sayfa_alani}
    d, s = _sorgular(b, "CRM Deal")
    dizin = firsat_dizini(d, s)
    secilen, bilgi = _sayfa("firsat", dizin, istek, aranan, ("ad", "kurum_adi"), _is_sirasi)
    adlar = {f["_ad"] for f in secilen}
    d.sec({"CRM Deal": adlar, "CRM Organization": {f["_kurum"] for f in secilen}, "Contact": {x.contact for x in _firsat_kisileri(adlar)}})
    acik = [f for f in dizin if d.asama_haritasi[f["asama"]]["acik"]]
    kazanilan = [f for f in dizin if f["asama"] == "kazanildi"]
    return {
        "asamalar": kayitlar.asama_ozeti(d, dizin),
        "firsatlar": _satirlar(d.firsatlar, secilen, lambda f: kayitlar.firsat_satiri(d, f)),
        "ozet": {
            "acik_sayisi": len(acik),
            "acik_tutar": kurus(sum(f["tutar"] for f in acik)),
            "kazanilan_sayisi": len(kazanilan),
            "kazanilan_tutar": kurus(sum(f["tutar"] for f in kazanilan)),
        },
        "sayfalama": bilgi,
    }


# --- Kişiler ------------------------------------------------------------------------------


def kisi_dizini(s: Sorgular) -> list[dict]:
    """Görünen kişilerin dizini: ad, görünen kurumun adı ve kodu. Kurum görünmüyorsa adı ve kodu boştur."""
    t, olcut = s.kapsam.kayit("Contact")
    sorgu, k = _kurum_bagi(s, frappe.qb.from_(t), t.company_name)
    sorgu = sorgu.select(
        t.name, t.sp_kod, t.full_name, t.company_name,
        k.name.as_("kurum"), k.organization_name.as_("kurum_adi"), k.sp_kod.as_("kurum_kodu"),
    ).where(olcut)  # fmt: skip
    return [
        {
            "_ad": x.name,
            "_kurum": x.company_name,
            "kod": x.sp_kod,
            "ad": x.full_name or x.name,
            "kurum_adi": (x.kurum_adi or x.kurum) if x.kurum else None,
            # Pano kişileri kurumun koduna göre sütunlara ayırır: `pano_gruplari.py`.
            "kurum_kodu": x.kurum_kodu if x.kurum else None,
        }
        for x in _en_yeniler(sorgu, t).run(as_dict=True)
    ]


def kisi_listesi(b: Baglam, sayfa=None, sayfa_boyutu=None, ara=None, kosul=None, sirala=None) -> dict:
    """`GET /crm/kisiler`. Kişiler ada göre, adlar eşitse koda göre sıralanır."""
    istek, aranan = _hazirla(b, sayfa, sayfa_boyutu, ara)
    if istek is None or kosul or sirala:
        govde = kayitlar.kisi_listesi(b)
        govde["kisiler"] = [k for k in govde["kisiler"] if sayfalama.aramaya_uyar(aranan, k["ad"], k["kurum_adi"])]
        satirlar = _suzulmus(b, "kisi", govde["kisiler"], kosul, sirala)
        govde["kisiler"], sayfa_alani = _kes("kisi", satirlar, istek)
        return {**govde, **sayfa_alani}
    d, s = _sorgular(b, "Contact")
    secilen, bilgi = _sayfa("kisi", kisi_dizini(s), istek, aranan, ("ad", "kurum_adi"), _ad_sirasi)
    adlar = {k["_ad"] for k in secilen}
    # Kişinin açık fırsat sayısı için kişinin bağlı olduğu fırsatlar da okunur.
    firsatlar = set()
    if adlar:
        bag = frappe.qb.DocType("CRM Contacts")
        sorgu = frappe.qb.from_(bag).select(bag.parent).where((bag.parenttype == "CRM Deal") & bag.contact.isin(sorted(adlar)))
        firsatlar = {x[0] for x in sorgu.limit(KAYIT_SINIRI).run()}
    d.sec({"Contact": adlar, "CRM Organization": {k["_kurum"] for k in secilen}, "CRM Deal": firsatlar})
    return {"kisiler": _satirlar(d.kisiler, secilen, lambda k: kayitlar.kisi_satiri(d, k)), "sayfalama": bilgi}


# --- Kurumlar -----------------------------------------------------------------------------


def kurum_dizini(s: Sorgular) -> list[dict]:
    """Görünen kurumların dizini: ad, şehir ve üst kurum."""
    t, olcut = s.kapsam.kayit("CRM Organization")
    sorgu = frappe.qb.from_(t).select(t.name, t.sp_kod, t.organization_name, t.sp_sehir, t.sp_ust_kurum).where(olcut)
    return [
        {"_ad": x.name, "_ust": x.sp_ust_kurum, "kod": x.sp_kod, "ad": x.organization_name or x.name, "sehir": x.sp_sehir or BELIRTILMEDI}
        for x in _en_yeniler(sorgu, t).run(as_dict=True)
    ]


def _kuruma_bagli(tablo: str, alan: str, kurumlar: set) -> set:
    """Kurumlara bağlı kişilerin ya da fırsatların adları. Görme kuralını sayfa deposu uygular."""
    if not kurumlar:
        return set()
    t = frappe.qb.DocType(tablo)
    return {x[0] for x in frappe.qb.from_(t).select(t.name).where(dolu(t.sp_kod) & t[alan].isin(sorted(kurumlar))).limit(KAYIT_SINIRI).run()}


def kurum_listesi(b: Baglam, sayfa=None, sayfa_boyutu=None, ara=None, kosul=None, sirala=None) -> dict:
    """`GET /crm/kurumlar`. Kurumlar ada göre, adlar eşitse koda göre sıralanır."""
    istek, aranan = _hazirla(b, sayfa, sayfa_boyutu, ara)
    if istek is None or kosul or sirala:
        govde = kayitlar.kurum_listesi(b)
        govde["kurumlar"] = [k for k in govde["kurumlar"] if sayfalama.aramaya_uyar(aranan, k["ad"], k["sehir"])]
        satirlar = _suzulmus(b, "kurum", govde["kurumlar"], kosul, sirala)
        govde["kurumlar"], sayfa_alani = _kes("kurum", satirlar, istek)
        return {**govde, **sayfa_alani}
    d, s = _sorgular(b, "CRM Organization")
    secilen, bilgi = _sayfa("kurum", kurum_dizini(s), istek, aranan, ("ad", "sehir"), _ad_sirasi)
    adlar = {k["_ad"] for k in secilen}
    # Kurumun kişi sayısı, açık fırsatları ve üst kurumu için bağlı kayıtlar da okunur.
    d.sec(
        {
            "CRM Organization": adlar | {k["_ust"] for k in secilen},
            "Contact": _kuruma_bagli("Contact", "company_name", adlar),
            "CRM Deal": _kuruma_bagli("CRM Deal", "organization", adlar),
        }
    )
    return {"kurumlar": _satirlar(d.kurumlar, secilen, lambda k: kayitlar.kurum_satiri(d, k)), "sayfalama": bilgi}


# --- Görevler -----------------------------------------------------------------------------


def gorev_dizini(s: Sorgular) -> list[dict]:
    """Görünen görevlerin dizini: başlık, gün, durum ve bağlı kaydın adı. Görev, bağlı kaydı görünüyorsa görünür."""
    g, sorgu, gunu, alanlar = s._gorev_sorgusu()
    sorgu = sorgu.select(g.name, g.sp_kod, g.title, Date(gunu).as_("gun"), g.status, g.reference_doctype, g.reference_docname, *alanlar)
    return [
        {
            "_ad": x.name,
            "_tablo": x.reference_doctype,
            "_kayit": x.reference_docname,
            "kod": x.sp_kod,
            "baslik": x.title or "",
            "gun": str(x.gun),
            "durum": "tamamlandi" if x.status == "Done" else "acik",
            "kayit_adi": Sorgular.gorev_kaydi(x)["ad"],
        }
        for x in _en_yeniler(sorgu, g).run(as_dict=True)
    ]


def gorev_listesi(b: Baglam, durum: str | None, sayfa=None, sayfa_boyutu=None, ara=None, kosul=None, sirala=None) -> dict:
    """`GET /crm/gorevler`. Özet görünen bütün açık görevleri sayar. Süzgece, aramaya ve sayfaya bağlı değildir."""
    if durum is not None and durum not in kayitlar.GOREV_DURUMLARI:
        raise ApiHatasi(400, "durum-gecersiz", "Durum acik ya da tamamlandi olmalı.")
    istek, aranan = _hazirla(b, sayfa, sayfa_boyutu, ara)
    if istek is None or kosul or sirala:
        govde = kayitlar.gorev_listesi(b, durum)
        govde["gorevler"] = [g for g in govde["gorevler"] if sayfalama.aramaya_uyar(aranan, g["baslik"], g["kayit_adi"])]
        satirlar = _suzulmus(b, "gorev", govde["gorevler"], kosul, sirala)
        govde["gorevler"], sayfa_alani = _kes("gorev", satirlar, istek)
        return {**govde, **sayfa_alani}
    d, s = _sorgular(b, GOREV)
    dizin = gorev_dizini(s)
    suzulen = [g for g in dizin if durum is None or g["durum"] == durum]
    secilen, bilgi = _sayfa("gorev", suzulen, istek, aranan, ("baslik", "kayit_adi"), lambda g: (g["gun"], g["kod"]))
    d.sec({tablo: {g["_kayit"] for g in secilen if g["_tablo"] == tablo} for tablo in KAYIT_TURLERI}, [g["_ad"] for g in secilen])
    acik = [g["gun"] for g in dizin if g["durum"] == "acik"]
    return {
        "gorevler": _satirlar(d.gorevler, secilen, lambda g: kayitlar.gorev_satiri(d, g)),
        "ozet": {
            "gecikti": len([gun for gun in acik if gun < d.bugun]),
            "bugun": len([gun for gun in acik if gun == d.bugun]),
            "sonra": len([gun for gun in acik if gun > d.bugun]),
        },
        "sayfalama": bilgi,
    }


# --- Destek talepleri -----------------------------------------------------------------------


def talep_listesi(b: Baglam, durum, kapsam, oncelik, ara, sayfa=None, sayfa_boyutu=None, kosul=None, sirala=None) -> dict:
    """`GET /crm/destek/talepler`. Özet sayfaya ve koşullu filtreye bağlı değildir.

    Liste eski işlevden gelir: görme kuralı, süzgeçler, arama ve sıra orada uygulanır. Sayfa o listeden kesilir.
    Koşullu filtre varsa durum sayıları filtreye uyan talepleri sayar. Bu yüzden durum en son süzülür.
    """
    istek, _ = _hazirla(b, sayfa, sayfa_boyutu, None)
    if kosul:
        if durum is not None and durum not in TALEP_DURUM_ADLARI:
            raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
        govde = destek.talep_listesi(b, None, kapsam, oncelik, ara)
        satirlar = _suzulmus(b, "talep", govde["talepler"], kosul, sirala)
        govde["durumlar"] = [{**x, "sayi": len([t for t in satirlar if t["durum"] == x["kod"]])} for x in govde["durumlar"]]
        satirlar = [t for t in satirlar if durum is None or t["durum"] == durum]
    else:
        govde = destek.talep_listesi(b, durum, kapsam, oncelik, ara)
        satirlar = _suzulmus(b, "talep", govde["talepler"], None, sirala)
    govde["talepler"], sayfa_alani = _kes("talep", satirlar, istek)
    return {**govde, **sayfa_alani}


# --- Alanlar ve kodlar ----------------------------------------------------------------------


def _butun_satirlar(b: Baglam, d: Depo, liste: str) -> list[dict]:
    """Listenin görünen bütün satırları. Aday satırı dizinden gelir: seçenekler ve kodlar için yeterlidir."""
    if liste == "aday":
        okuma_izni("CRM Lead")
        return aday_suzgec_dizini(d, Sorgular(d, d.bugun))
    is_, alan = {
        "firsat": (kayitlar.firsat_panosu, "firsatlar"),
        "kisi": (kayitlar.kisi_listesi, "kisiler"),
        "kurum": (kayitlar.kurum_listesi, "kurumlar"),
        "gorev": (lambda b: kayitlar.gorev_listesi(b, None), "gorevler"),
        "talep": (lambda b: destek.talep_listesi(b, None, None, None, None), "talepler"),
    }[liste]
    return is_(b)[alan]


def _aday_sorumlulari(d: Depo) -> list[dict]:
    """Görünen adayların sorumluları, her ad bir kez. Aday alanlarında satırdan toplanan tek seçenek budur."""
    okuma_izni("CRM Lead")
    t, olcut = Sorgular(d, d.bugun).kapsam.kayit("CRM Lead")
    sahipler = frappe.qb.from_(t).select(t.lead_owner).distinct().where(olcut).run(pluck=True)
    d.kisi_rehberi.adlari_yukle({s for s in sahipler if s})
    return [{"sahip_adi": d.kisi_rehberi.ad(s)} for s in sahipler]


def liste_alanlari_getir(b: Baglam, liste: str | None) -> dict:
    """`GET /crm/liste-alanlari`. Listenin süzülen, sıralanan ve sütun olan alanları."""
    if liste not in liste_alanlari.ALANLAR:
        raise liste_alanlari.liste_gecersiz()
    d = Depo(b)
    satirlar = _aday_sorumlulari(d) if liste == "aday" else _butun_satirlar(b, d, liste)
    alanlar = liste_alanlari.secenekleri_doldur(liste_alanlari.tanimlar(d, liste), satirlar)
    return {"liste": liste, "alanlar": [kayitlar.acik_alanlar(a) for a in alanlar.values()]}


def _listedeki_satirlar(b: Baglam, d: Depo, liste: str, durum, ara, kapsam, oncelik, adim=None) -> list[dict]:
    """Koşullu filtreden önce ekranda olan satırlar: durum seçimi ve arama uygulanmıştır."""
    if liste == "talep":
        return destek.talep_listesi(b, durum, kapsam, oncelik, ara)["talepler"]
    if liste == "gorev":
        satirlar = kayitlar.gorev_listesi(b, durum)["gorevler"]
    else:
        satirlar = _butun_satirlar(b, d, liste)
    if liste == "aday" and durum is not None:
        if durum not in ADAY_DURUM_ADLARI:
            raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
        satirlar = [s for s in satirlar if s["durum"] == durum]
    if liste == "aday" and adim is not None:
        if adim not in durum_gruplari.adlar(b.proje, "adim"):
            raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
        satirlar = [s for s in satirlar if s["adim"] == adim]
    aranan = sayfalama.arama_oku(ara)
    alanlar = {"kurum": ("ad", "sehir"), "gorev": ("baslik", "kayit_adi")}.get(liste, ("ad", "kurum_adi"))
    return [s for s in satirlar if sayfalama.aramaya_uyar(aranan, *(s[a] for a in alanlar))]


def liste_ozeti_getir(
    b: Baglam, liste: str | None, kosul=None, durum=None, ara=None, kapsam=None, oncelik=None, adim=None
) -> dict:
    """`GET /crm/liste-ozeti`. Filtre penceresinin sayıları: seçeneklerdeki kayıtlar ve filtreye uyan toplam."""
    if liste not in liste_alanlari.ALANLAR:
        raise liste_alanlari.liste_gecersiz()
    d = Depo(b)
    suzgec = liste_alanlari.suzgec_oku(d, liste, kosul, None)
    satirlar = _listedeki_satirlar(b, d, liste, durum, ara, kapsam, oncelik, adim)
    alanlar = liste_alanlari.secenekleri_doldur(liste_alanlari.tanimlar(d, liste), satirlar)
    ozet = liste_ozeti.ozetle(alanlar, [liste_alanlari.suzulen_degerler(s) for s in satirlar], suzgec.kosul if suzgec else None, d.bugun)
    return {"liste": liste, **ozet}


def suzulen_kodlar(b: Baglam, liste: str, kosul, sirala=None) -> list[str] | None:
    """Filtreye uyan kayıtların kodları, istenen sırayla. Filtre ve sıralama yoksa `None` döner."""
    d = Depo(b)
    suzgec = liste_alanlari.suzgec_oku(d, liste, kosul, sirala)
    return [x["kod"] for x in suzgec.uygula(_butun_satirlar(b, d, liste))] if suzgec else None
