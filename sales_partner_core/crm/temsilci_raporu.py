"""Satış raporunun tarih aralığı, temsilci seçimi ve temsilci başına iş sayıları.

Uçlar:
- `GET /crm/rapor/temsilciler`: her temsilcinin arama, e-posta, görüşme ve not, biten görev, geciken görev
  ve hiç aranmamış aday sayısı.
- `GET /crm/rapor/temsilci-kayitlari`: bir sayının arkasındaki kayıtlar. Sayı ile liste aynı sorgudan çıkar.
  Açık, kazanılan ve kaybedilen fırsat sayısı `GET /crm/rapor` yanıtındadır. Kayıtlarını yine bu uç verir.

Sayının sahibi:
- Aramayı, e-postayı, görüşmeyi ve notu işi yapan kişi alır.
- Görevi ve adayı kaydın sorumlusu alır.

Kim neyi görür: ortak yalnız kendini, ağ lideri kendini ve ekibini, yönetim ekibi projesini görür.
İşin bağlı olduğu kayıt da görünür olmalıdır. Kural `ozet_sorgulari.Kapsam` ile aynıdır.

Tarih aralığı arama, e-posta, görüşme, not ve biten görev içindir.
Geciken görev ve hiç aranmamış aday bugünkü durumdur. Aralık bu iki sayıyı değiştirmez.

Sayıları veritabanı gruplar. Kayıtlar tek tek okunmaz. Bu modül hiçbir şey yazmaz.
"""

import datetime
import re

import frappe
from frappe.query_builder.functions import Count, Date, IfNull, Max
from pypika import Order
from pypika.functions import Coalesce

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import tutar_metni
from sales_partner_core.crm.depo import Depo, duz_metin, tr_anahtar
from sales_partner_core.crm.kayitlar import acik_mi
from sales_partner_core.crm.liste_suzgeci import donem_araligi
from sales_partner_core.crm.ozet_sorgulari import (
    AD_ALANLARI,
    HAREKET,
    KAPANIS_ASAMALARI,
    Sorgular,
    ertesi_gun,
    gun_basi,
    kayit_adi,
    okuma_izni,
)
from sales_partner_core.crm.sabitler import KAYIT_TURLERI
from sales_partner_core.crm.yetki import satis_raporu_izni

NOT = "FCRM Note"
# Raporda seçilebilen hazır dönemler.
RAPOR_DONEMLERI = ("bugun", "bu-hafta", "gecen-hafta", "bu-ay", "gecen-ay")
# Ölçüt -> sayının yanıttaki alanı.
OLCUTLER = {
    "arama": "arama_sayisi",
    "eposta": "eposta_sayisi",
    "gorusme": "gorusme_sayisi",
    "biten-gorev": "biten_gorev_sayisi",
    "geciken-gorev": "geciken_gorev_sayisi",
    "aranmamis-aday": "aranmamis_aday_sayisi",
}
# "Sorumlu performansı" sayıları. Sayı ile liste `rapor_firsatlari` işlevinden çıkar.
FIRSAT_OLCUTLERI = {"acik-firsat": None, "kazanilan-firsat": "kazanildi", "kaybedilen-firsat": "kaybedildi"}
HAREKET_TURLERI = {"arama": ("arama",), "eposta": ("eposta",), "gorusme": ("toplanti", "ziyaret")}
HAREKET_ADLARI = {"arama": "Telefon araması", "eposta": "E-posta", "toplanti": "Toplantı", "ziyaret": "Ziyaret"}
# Bir sayının arkasında gösterilen en çok kayıt. Toplam ayrıca yazar.
EN_COK_KAYIT = 200
_GUN = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")
Aralik = tuple[str, str] | None


def aralik_gecersiz(mesaj: str = "Başlangıç ve bitiş gününü yeniden seçin.") -> ApiHatasi:
    return ApiHatasi(400, "aralik-gecersiz", mesaj)


def _gun_oku(metin: str | None) -> str:
    if not metin or not _GUN.fullmatch(metin):
        raise aralik_gecersiz()
    try:
        return datetime.date.fromisoformat(metin).isoformat()
    except ValueError as hata:
        raise aralik_gecersiz() from hata


def aralik_oku(donem: str | None, baslangic: str | None, bitis: str | None, bugun: str) -> Aralik:
    """İstekteki dönemi iki güne çevirir. Dönem de gün de yoksa `None` döner: bütün tarihler."""
    if donem:
        if donem not in RAPOR_DONEMLERI or baslangic or bitis:
            raise aralik_gecersiz("Dönemi listeden seçin.")
        return donem_araligi(donem, bugun)
    if not baslangic and not bitis:
        return None
    bas, bit = _gun_oku(baslangic), _gun_oku(bitis)
    if bas > bit:
        raise aralik_gecersiz("Bitiş günü başlangıç gününden önce olamaz.")
    return bas, bit


def aralik_yaniti(aralik: Aralik) -> dict | None:
    return {"baslangic": aralik[0], "bitis": aralik[1]} if aralik else None


def _gorulen_mi(d: Depo, kullanici: str | None) -> bool:
    """Bu kişinin satırı oturumdaki kullanıcıya açık mı?"""
    return bool(kullanici) and d.kisi_rehberi.gorebilir(kullanici)


def sorumlu_kullanicisi(d: Depo, kod: str | None) -> str | None:
    """Seçilen temsilcinin kullanıcısı. Seçim yoksa `None` döner. Görülemeyen temsilci 404 döner."""
    if not kod:
        return None
    kullanici = d.kisi_rehberi.kullanici(kod)
    if not _gorulen_mi(d, kullanici):
        raise kayit_yok()
    return kullanici


def kapanis_gunleri(d: Depo) -> dict[str, str]:
    """Fırsatın belge adı -> kapandığı gün. Gün, "Kazanıldı" ya da "Kaybedildi" aşamasına son geçtiği gündür."""
    t, olcut = Sorgular(d, d.bugun).kapsam.kayit("CRM Deal")
    h = frappe.qb.DocType(HAREKET)
    satirlar = (
        frappe.qb.from_(h)
        .join(t)
        .on((h.belge_turu == "CRM Deal") & (h.belge_adi == t.name))
        .select(h.belge_adi, Max(h.tarih))
        .where(olcut & (h.asama == 1) & h.ek.isin(list(KAPANIS_ASAMALARI)))
        .groupby(h.belge_adi)
        .run()
    )
    return {ad: str(gun) for ad, gun in satirlar if gun}


def aralikta(gun: str | None, aralik: Aralik) -> bool:
    return aralik is None or (bool(gun) and aralik[0] <= gun <= aralik[1])


def rapor_firsatlari(d: Depo, aralik: Aralik, kullanici: str | None) -> list[tuple[dict, str | None]]:
    """Rapora giren fırsatlar ve günleri. Açık fırsat her zaman girer, kapanan fırsat kapandığı gün aralıktaysa girer.

    Gün, açık fırsatta beklenen kapanış günüdür. Kapanan fırsatta kapandığı gündür. O gün yazılmamışsa
    beklenen kapanış günü, o da yoksa kayıt günü kullanılır.
    """
    gunler = kapanis_gunleri(d)
    sonuc = []
    for f in d.firsatlar:
        if kullanici is not None and f["_sahip"] != kullanici:
            continue
        if acik_mi(d, f):
            sonuc.append((f, f["beklenen_kapanis"]))
            continue
        gun = gunler.get(f["_ad"]) or f["beklenen_kapanis"] or f["kayit_tarihi"]
        if aralikta(gun, aralik):
            sonuc.append((f, gun))
    return sonuc


def _firsat_kayitlari(d: Depo, aralik: Aralik, kullanici: str, olcut: str) -> list[dict]:
    """Bir sorumlunun fırsat sayısının arkasındaki fırsatlar. Yakında kapanacak olan ve en yeni kapanan öncedir."""
    asama = FIRSAT_OLCUTLERI[olcut]
    secilen = [(f, gun) for f, gun in rapor_firsatlari(d, aralik, kullanici) if (acik_mi(d, f) if asama is None else f["asama"] == asama)]
    secilen.sort(key=lambda x: (x[1] or "9999", x[0]["kod"]), reverse=asama is not None)
    return [
        {
            "kayit_turu": "firsat",
            "kayit_kodu": f["kod"],
            "kayit_adi": f["ad"] or f["kod"],
            "metin": f"Fırsatın tutarı {tutar_metni(f['tutar'])}.",
            "tarih": gun,
        }
        for f, gun in secilen
    ]


class _Isler:
    """Altı ölçütün sorguları. Sayı ve kayıt listesi aynı koşulu kullanır."""

    def __init__(self, d: Depo, aralik: Aralik, kullanici: str | None):
        self.d = d
        self.s = Sorgular(d, d.bugun)
        self.aralik = aralik
        self.kullanici = kullanici

    def _hareketler(self, tablo: str, turler: tuple[str, ...]):
        """`(sorgu, işi yapan, gün, olay tablosu, kayıt tablosu)`. Gelen e-posta temsilcinin işi sayılmaz."""
        t, olcut = self.s.kapsam.kayit(tablo)
        h = frappe.qb.DocType(HAREKET)
        sorgu = (
            frappe.qb.from_(t)
            .join(h)
            .on((h.belge_adi == t.name) & (h.belge_turu == tablo))
            .where(olcut & h.tur.isin(list(turler)) & (IfNull(h.posta_yonu, "") != "gelen"))
        )
        if self.aralik:
            sorgu = sorgu.where((h.tarih >= self.aralik[0]) & (h.tarih <= self.aralik[1]))
        return self._kisi_suz(sorgu, h.yapan), h, t

    def _notlar(self, tablo: str):
        t, olcut = self.s.kapsam.kayit(tablo)
        n = frappe.qb.DocType(NOT)
        sorgu = (
            frappe.qb.from_(t)
            .join(n)
            .on((n.reference_docname == t.name) & (n.reference_doctype == tablo))
            .where(olcut & (IfNull(n.sp_kod, "") != ""))
        )
        if self.aralik:
            sorgu = sorgu.where((n.creation >= gun_basi(self.aralik[0])) & (n.creation < gun_basi(ertesi_gun(self.aralik[1]))))
        return self._kisi_suz(sorgu, n.owner), n, t

    def _gorevler(self, olcut: str):
        g, sorgu, gunu, alanlar = self.s._gorev_sorgusu()
        sahip = Coalesce(*[alan for alan in alanlar if (alan.alias or "").endswith("_sahip")])
        if olcut == "biten-gorev":
            sorgu = sorgu.where(IfNull(g.status, "") == "Done")
            if self.aralik:
                sorgu = sorgu.where((g.sp_tamamlanma >= self.aralik[0]) & (g.sp_tamamlanma <= self.aralik[1]))
        else:
            sorgu = sorgu.where((IfNull(g.status, "") != "Done") & (gunu < gun_basi(self.d.bugun)))
        return self._kisi_suz(sorgu, sahip), g, gunu, alanlar, sahip

    def _aranmamis(self):
        """Açık olan ve hiç arama kaydı olmayan adaylar. Arama grubunda elle seçilmiş durumu olan aday aranmış sayılır."""
        t, olcut = self.s.kapsam.kayit("CRM Lead")
        h = frappe.qb.DocType(HAREKET)
        aranan = frappe.qb.from_(h).select(h.belge_adi).where((h.belge_turu == "CRM Lead") & (h.tur == "arama"))
        kodlar = self.d._aday_durum_kodu
        kapali = [ad for ad, kod in kodlar.items() if kod in ("kayip", "donustu")]
        ilerleyen = [ad for ad, kod in kodlar.items() if kod != "yeni"]
        arama = IfNull(t.sp_arama, "")
        # Durum grubu yazılmamış eski adayın araması genel durumundan anlaşılır. Kural `durum_gruplari.py` ile aynıdır.
        bekleyen = (arama == "aranacak") | ((arama == "") & IfNull(t.status, "").notin(ilerleyen or [""]))
        kosul = olcut & (IfNull(t.converted, 0) == 0) & bekleyen & t.name.notin(aranan)
        if kapali:
            kosul &= IfNull(t.status, "").notin(kapali)
        return self._kisi_suz(frappe.qb.from_(t).where(kosul), t.lead_owner), t

    def _kisi_suz(self, sorgu, kisi):
        return sorgu.where(kisi == self.kullanici) if self.kullanici else sorgu

    def sayilar(self) -> dict[str, dict[str, int]]:
        """Kullanıcı -> yanıttaki alan -> sayı."""
        sonuc: dict[str, dict[str, int]] = {}

        def ekle(kullanici, alan: str, adet) -> None:
            if _gorulen_mi(self.d, kullanici):
                kisi = sonuc.setdefault(kullanici, {})
                kisi[alan] = kisi.get(alan, 0) + int(adet)

        alan_adi = {tur: OLCUTLER[olcut] for olcut, turler in HAREKET_TURLERI.items() for tur in turler}
        for tablo in KAYIT_TURLERI:
            sorgu, h, _ = self._hareketler(tablo, tuple(alan_adi))
            for kullanici, tur, adet in sorgu.select(h.yapan, h.tur, Count(h.name)).groupby(h.yapan, h.tur).run():
                ekle(kullanici, alan_adi[tur], adet)
            sorgu, n, _ = self._notlar(tablo)
            for kullanici, adet in sorgu.select(n.owner, Count(n.name)).groupby(n.owner).run():
                ekle(kullanici, "gorusme_sayisi", adet)
        for olcut in ("biten-gorev", "geciken-gorev"):
            sorgu, g, _, _, sahip = self._gorevler(olcut)
            for kullanici, adet in sorgu.select(sahip, Count(g.name)).groupby(sahip).run():
                ekle(kullanici, OLCUTLER[olcut], adet)
        sorgu, t = self._aranmamis()
        for kullanici, adet in sorgu.select(t.lead_owner, Count(t.name)).groupby(t.lead_owner).run():
            ekle(kullanici, "aranmamis_aday_sayisi", adet)
        return sonuc

    # --- Sayının arkasındaki kayıtlar -------------------------------------------------

    def kayitlar(self, olcut: str) -> list[dict]:
        if olcut in HAREKET_TURLERI:
            satirlar = [s for tablo in KAYIT_TURLERI for s in self._hareket_satirlari(tablo, HAREKET_TURLERI[olcut])]
            if olcut == "gorusme":
                satirlar += [s for tablo in KAYIT_TURLERI for s in self._not_satirlari(tablo)]
        elif olcut == "aranmamis-aday":
            return self._aday_satirlari()
        else:
            satirlar = self._gorev_satirlari(olcut)
        # Geciken görevde en çok geciken, ötekilerde en yeni iş öncedir.
        return sorted(satirlar, key=lambda s: (s["tarih"] or "", s["kayit_kodu"]), reverse=olcut != "geciken-gorev")

    @staticmethod
    def _ad_alanlari(tablo: str, t) -> list:
        return [t.sp_kod.as_("kayit_kodu"), *[t[alan].as_(f"k_{alan}") for alan in AD_ALANLARI[tablo]]]

    @staticmethod
    def _satir(tablo: str, s: dict, metin: str, tarih) -> dict:
        return {
            "kayit_turu": KAYIT_TURLERI[tablo],
            "kayit_kodu": s["kayit_kodu"],
            "kayit_adi": kayit_adi(tablo, s, "k_") or s["kayit_kodu"],
            "metin": metin,
            "tarih": str(tarih)[:10] if tarih else None,
        }

    def _hareket_satirlari(self, tablo: str, turler: tuple[str, ...]) -> list[dict]:
        sorgu, h, t = self._hareketler(tablo, turler)
        satirlar = (
            sorgu.select(h.tur, h.ozet, h.tarih, *self._ad_alanlari(tablo, t))
            .orderby(h.tarih, order=Order.desc)
            .orderby(h.name, order=Order.desc)
            .limit(EN_COK_KAYIT)
            .run(as_dict=True)
        )
        return [self._satir(tablo, s, s.ozet or HAREKET_ADLARI[s.tur], s.tarih) for s in satirlar]

    def _not_satirlari(self, tablo: str) -> list[dict]:
        sorgu, n, t = self._notlar(tablo)
        satirlar = (
            sorgu.select(n.title, n.content, n.creation, *self._ad_alanlari(tablo, t))
            .orderby(n.creation, order=Order.desc)
            .orderby(n.name, order=Order.desc)
            .limit(EN_COK_KAYIT)
            .run(as_dict=True)
        )
        return [self._satir(tablo, s, duz_metin(s.content) or s.title or "Not", s.creation) for s in satirlar]

    def _gorev_satirlari(self, olcut: str) -> list[dict]:
        sorgu, g, gunu, alanlar, _ = self._gorevler(olcut)
        gun = gunu if olcut == "geciken-gorev" else g.sp_tamamlanma
        yon = Order.asc if olcut == "geciken-gorev" else Order.desc
        satirlar = sorgu.select(g.title, gun.as_("gun"), *alanlar).orderby(gun, order=yon).orderby(g.name).limit(EN_COK_KAYIT).run(as_dict=True)
        sonuc = []
        for s in satirlar:
            kayit = Sorgular.gorev_kaydi(s)
            sonuc.append(
                {
                    "kayit_turu": kayit["tur"],
                    "kayit_kodu": kayit["kod"],
                    "kayit_adi": kayit["ad"] or kayit["kod"],
                    "metin": s.title or "Görev",
                    "tarih": str(s.gun)[:10] if s.gun else None,
                }
            )
        return sonuc

    def _aday_satirlari(self) -> list[dict]:
        """En eski aday öncedir: en uzun süredir arama bekleyen odur."""
        sorgu, t = self._aranmamis()
        satirlar = (
            sorgu.select(t.organization, Date(t.creation).as_("gun"), *self._ad_alanlari("CRM Lead", t))
            .orderby(t.creation)
            .orderby(t.name)
            .limit(EN_COK_KAYIT)
            .run(as_dict=True)
        )
        return [self._satir("CRM Lead", s, s.organization or "", s.gun) for s in satirlar]


def _izin(b: Baglam) -> Depo:
    satis_raporu_izni(b)
    okuma_izni(*KAYIT_TURLERI, "CRM Task", NOT)
    return Depo(b)


def _satir(d: Depo, kullanici: str, sayilar: dict[str, int]) -> dict:
    rehber = d.kisi_rehberi
    return {"kod": rehber.kod(kullanici), "ad": rehber.ad(kullanici), **{alan: sayilar.get(alan, 0) for alan in OLCUTLER.values()}}


def temsilciler(b: Baglam, donem=None, baslangic=None, bitis=None, sorumlu=None) -> dict:
    """Temsilci başına iş sayıları ve seçilebilen temsilciler. İşi olmayan temsilci de sıfırlarla listededir."""
    d = _izin(b)
    aralik = aralik_oku(donem, baslangic, bitis, d.bugun)
    secili = sorumlu_kullanicisi(d, sorumlu)
    rehber = d.kisi_rehberi
    if b.personel:
        kisiler = {k for k in (rehber.kullanici(s["kod"]) for s in rehber.sorumlular()) if k}
    else:
        kisiler = {b.kullanici, *rehber.ekip}
    sayilar = _Isler(d, aralik, secili).sayilar()
    rehber.adlari_yukle(kisiler | set(sayilar))
    gosterilen = {secili} if secili else kisiler | set(sayilar)
    satirlar = [_satir(d, k, sayilar.get(k, {})) for k in gosterilen]
    return {
        "donem": aralik_yaniti(aralik),
        "secenekler": sorted(({"kod": rehber.kod(k), "ad": rehber.ad(k)} for k in kisiler | gosterilen), key=lambda s: tr_anahtar(s["ad"])),
        "temsilciler": sorted(satirlar, key=lambda s: (tr_anahtar(s["ad"]), s["kod"])),
    }


def temsilci_kayitlari(b: Baglam, olcut=None, sorumlu=None, donem=None, baslangic=None, bitis=None) -> dict:
    """Bir temsilcinin bir sayısının arkasındaki kayıtlar. En çok 200 satır gelir, toplam ayrıca yazar."""
    if olcut not in OLCUTLER and olcut not in FIRSAT_OLCUTLERI:
        raise ApiHatasi(400, "olcut-gecersiz", "Sayıyı listeden seçin.")
    d = _izin(b)
    aralik = aralik_oku(donem, baslangic, bitis, d.bugun)
    kullanici = sorumlu_kullanicisi(d, sorumlu)
    if not kullanici:
        raise ApiHatasi(400, "sorumlu-gerekli", "Satış temsilcisini seçin.")
    if olcut in FIRSAT_OLCUTLERI:
        kayitlar = _firsat_kayitlari(d, aralik, kullanici, olcut)
        toplam = len(kayitlar)
    else:
        isler = _Isler(d, aralik, kullanici)
        toplam = isler.sayilar().get(kullanici, {}).get(OLCUTLER[olcut], 0)
        kayitlar = isler.kayitlar(olcut)
    return {
        "donem": aralik_yaniti(aralik),
        "olcut": olcut,
        "sorumlu": {"kod": d.kisi_rehberi.kod(kullanici), "ad": d.kisi_rehberi.ad(kullanici)},
        "toplam": toplam,
        "kayitlar": kayitlar[:EN_COK_KAYIT],
    }
