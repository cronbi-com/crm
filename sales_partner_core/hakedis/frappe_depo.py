"""Deponun Frappe tablolarındaki hâli. Tabloların adı `SP HK` ile başlar.

BU DOSYA ÇALIŞTIRILARAK DENENMEDİ. Yazılırken yerel sunucuya dokunulmadı.
İlk göçten sonra `BAGLANTI.md` dosyasındaki denetim adımlarını uygulayın.

Her tablo iki tür alan taşır:
- Anahtar ve süzgeç alanları: `anahtar`, `proje`, `ortak_kodu`, `ay`, `durum` gibi.
- `veri`: sözleşmedeki kaydın tamamı, JSON olarak. Uçlar kaydı bu alandan okur.

Böylece boş değer ile sıfır karışmaz. Örneğin `kota_seviyesi` boş olabilir ya da 0 olabilir.
Süzgeç alanları yalnız bu dosyada yazılır. Tabloların yönetim ekranı salt okunurdur.

BORC(scale): Okuma işlevleri projenin bütün satırlarını getirir. Sorumlu: hakediş modülü.
Etki: satır sayısı büyüyünce istek yavaşlar. Kapanma koşulu: gerçek veriyle ölçüm yapılır.
"""

from __future__ import annotations

import json

import frappe
from sales_partner_core.bicim import json_kaydi
from frappe.utils import now_datetime, today

from . import ornek
from .depo import Depo
from .hata import Hata

BUGUN_AYARI = "sp_hk_bugun"
# Örnek veri yüklüyken bu ayar doludur. Ayarı `tohum.py` yazar. Yol tablosu aynı adı kullanır.
ORNEK_VERI_AYARI = "sp_hk_ornek_veri"
SIRALAMA = "sira asc, creation asc"

ORTAK = "SP HK Ortak"
TUR = "SP HK Ortak Turu"
KURAL = "SP HK Kural Seti"
VERGI = "SP HK Vergi Profili"
MUSTERI = "SP HK Musteri"
OLAY = "SP HK Gelir Olayi"
SATIR = "SP HK Hakedis Satiri"
PRIM = "SP HK Prim Satiri"
ODUL = "SP HK Kullanim Odulu"
KAPANIS = "SP HK Ay Kapanisi"
TALEP = "SP HK Odeme Talebi"
BAGLANTI = "SP HK Baglanti"
SENARYO = "SP HK Senaryo"

TABLOLAR = (ORTAK, TUR, KURAL, VERGI, MUSTERI, OLAY, SATIR, PRIM, ODUL, KAPANIS, TALEP, BAGLANTI, SENARYO)
BOS_ALICI = {"unvan": "", "vergi_dairesi": "", "vergi_no": "", "adres": ""}


def _json(deger) -> str:
    return json_kaydi(deger)


def _oku(tablo: str, suzgec=None, sirala: str = SIRALAMA) -> list:
    satirlar = frappe.get_all(tablo, filters=suzgec or {}, fields=["veri"], order_by=sirala)
    return [json.loads(s.veri) for s in satirlar]


def _suzgec(**alanlar) -> dict:
    return {ad: deger for ad, deger in alanlar.items() if deger is not None}


def _sonraki_sira(tablo: str) -> int:
    en_buyuk = frappe.db.sql(f"select max(sira) from `tab{tablo}`")[0][0]
    return int(en_buyuk or 0) + 1


def _yaz(tablo: str, anahtar: str, kayit: dict, sutunlar: dict) -> None:
    """Kaydı ekler ya da günceller. `sutunlar` süzgeç alanlarıdır.

    Yeni kayıt tablonun sonuna eklenir. İki istek aynı anda eklerse sıra numarası çakışabilir.
    Çakışma veriyi bozmaz. Aynı numaralı kayıtlar eklenme zamanına göre sıralanır.
    """
    if frappe.db.exists(tablo, anahtar):
        belge = frappe.get_doc(tablo, anahtar)
        belge.update(sutunlar)
        belge.veri = _json(kayit)
        belge.save(ignore_permissions=True)
        return
    alanlar = {"doctype": tablo, "anahtar": anahtar, **sutunlar, "veri": _json(kayit)}
    if frappe.get_meta(tablo).has_field("sira"):
        alanlar["sira"] = _sonraki_sira(tablo)
    frappe.get_doc(alanlar).insert(ignore_permissions=True)


class FrappeDepo(Depo):
    def __init__(self):
        self._ortak_projeleri = None

    # -- saat ve proje ---------------------------------------------------------

    def bugun(self) -> str:
        # Örnek veri yüklüyken gün örnek verinin günüdür. Yoksa sunucunun günüdür.
        return frappe.db.get_default(BUGUN_AYARI) or today()

    def simdi(self) -> str:
        # Değişiklik izi gerçek zamanı yazar. Örnek verinin sabit günü ize girmez.
        return now_datetime().replace(microsecond=0).isoformat()

    def kilitle(self, proje: str) -> None:
        """Proje kaydını kilitler. Kilit istek bitince kalkar.

        MariaDB, isteğin ilk okumasındaki görüntüyü korur. Kilidi bekleyen istek bu yüzden eski kaydı görür.
        Kilitli okuma ise son değeri verir. İki değer farklıysa araya başka bir iş girmiştir ve istek durur.
        """
        degisti = Hata(409, "kayit-degisti", "Bu sırada başka bir işlem yapıldı. Sayfayı yenileyip yeniden deneyin.")
        try:
            son = frappe.db.sql("select modified from `tabSP Proje` where name=%s for update", proje)
        except frappe.QueryDeadlockError as h:
            # Yeni MariaDB sürümleri değişen kaydı kendisi bildirir (hata 1020).
            raise degisti from h
        if not son:
            return
        gorunen = frappe.db.sql("select modified from `tabSP Proje` where name=%s", proje)
        if son != gorunen:
            raise degisti
        frappe.db.sql("update `tabSP Proje` set modified=%s where name=%s", (now_datetime(), proje))

    def proje_bilgisi(self, proje: str) -> dict:
        """Projenin adı `SP Proje` kaydındadır. Alıcı şirket site ayarındaki `sp_hk_alici` sözlüğündedir."""
        ad = frappe.db.get_value("SP Proje", proje, "ad") or proje
        alicilar = frappe.conf.get("sp_hk_alici") or {}
        alici = alicilar.get(proje)
        if not alici and frappe.db.get_default(ORNEK_VERI_AYARI):
            # Örnek veri yüklüyken ayar yoksa örnek projenin uydurma alıcı bilgisi kullanılır.
            from .bellek import ORNEK_PROJELER

            alici = (ORNEK_PROJELER.get(proje) or {}).get("alici")
        return {"ad": ad, "alici": {**BOS_ALICI, **(alici or {})}}

    def _ortak_projesi(self, ortak_kodu: str):
        if self._ortak_projeleri is None:
            self._ortak_projeleri = dict(frappe.get_all(ORTAK, fields=["name", "proje"], as_list=True))
        return self._ortak_projeleri.get(ortak_kodu)

    # -- ana kayıtlar ----------------------------------------------------------

    def ortaklar(self, proje=None) -> list:
        return _oku(ORTAK, _suzgec(proje=proje))

    def turler(self, proje=None) -> list:
        # Hazır türlerin projesi boştur ve bütün projelerde ortaktır. Projenin eklediği tür yalnız o projenindir.
        satirlar = frappe.get_all(TUR, fields=["veri", "proje"], order_by=SIRALAMA)
        return [json.loads(s.veri) for s in satirlar if not s.proje or proje is None or s.proje == proje]

    def kural_setleri(self, proje=None) -> list:
        return _oku(KURAL, _suzgec(proje=proje))

    def kural_bloklari(self) -> list:
        # Blok kataloğu kodla birlikte gelir. Her bloğun işini motor yapar.
        return ornek.dosya("kural-bloklari")

    def vergi_profilleri(self) -> list:
        return _oku(VERGI)

    def musteriler(self, proje=None) -> list:
        return _oku(MUSTERI, _suzgec(proje=proje))

    def odemeler(self, proje=None) -> list:
        return _oku(OLAY, _suzgec(proje=proje))

    # -- defter ----------------------------------------------------------------

    def hakedis_satirlari(self, proje=None, ortak_kodu=None, ay=None, iz=True) -> list:
        return _oku(SATIR, _suzgec(proje=proje, ortak_kodu=ortak_kodu, ay=ay))

    def hakedis_satiri(self, kimlik: str):
        veri = frappe.db.get_value(SATIR, kimlik, "veri")
        return json.loads(veri) if veri else None

    def prim_satirlari(self, proje=None) -> list:
        return _oku(PRIM, _suzgec(proje=proje))

    def oduller(self, proje=None) -> list:
        return _oku(ODUL, _suzgec(proje=proje))

    # -- kapanış ve ödeme --------------------------------------------------------

    def ay_kapanislari(self, proje) -> list:
        return _oku(KAPANIS, {"proje": proje}, "ay asc")

    def kapanis_duzeltmeleri(self, proje, ay) -> list:
        ham = frappe.db.get_value(KAPANIS, f"{proje}|{ay}", "duzeltmeler")
        return json.loads(ham) if ham else []

    def odeme_talepleri(self, proje=None) -> list:
        return _oku(TALEP, _suzgec(proje=proje))

    def belge_dosyalari(self) -> dict:
        satirlar = frappe.get_all(TALEP, filters={"dosya": ["is", "set"]}, fields=["name", "dosya"])
        dosyalar = {s.name: json.loads(s.dosya) for s in satirlar if s.dosya}
        return {no: d for no, d in dosyalar.items() if not d.get("gecersiz")}

    def baglantilar(self, proje=None) -> list:
        return _oku(BAGLANTI, _suzgec(proje=proje))

    def senaryolar(self, proje=None) -> list:
        return _oku(SENARYO, _suzgec(proje=proje))

    def kararlar(self, proje) -> list:
        # Kararların deposu `sales_partner_core.kararlar` dosyasıdır. Bu depo oradan okur.
        from sales_partner_core import kararlar

        return kararlar.dosya_kararlari(proje)

    # -- yazma -----------------------------------------------------------------

    def ortak_alanlari_yaz(self, ortak_kodu: str, alanlar: dict) -> None:
        veri = frappe.db.get_value(ORTAK, ortak_kodu, "veri")
        if veri:
            self.ortak_yaz({**json.loads(veri), "alanlar": alanlar})

    def ortak_yaz(self, ortak: dict) -> None:
        sutunlar = {a: ortak.get(a) for a in ("proje", "ad", "tur", "durum", "ust_ortak_kodu")}
        if ortak.get("eposta") and frappe.db.exists("User", ortak["eposta"]):
            sutunlar["kullanici"] = ortak["eposta"]
        _yaz(ORTAK, ortak["kod"], ortak, sutunlar)
        self._ortak_projeleri = None

    def tur_ekle(self, tur: dict, proje=None) -> None:
        # Kaydın adı sitede tektir. Projenin türünde ad projenin kodunu da taşır.
        # Böylece iki proje aynı kısa adı kullanır ve biri ötekinin türünün üstüne yazamaz.
        anahtar = f"{proje}|{tur['kod']}" if proje else tur["kod"]
        _yaz(TUR, anahtar, tur, {"ad": tur["ad"], "odeme_bicimi": tur["odeme_bicimi"], "proje": proje})

    def kural_seti_yaz(self, kural: dict) -> None:
        sutunlar = {a: kural.get(a) for a in ("proje", "tur", "surum", "durum", "yururluk_tarihi")}
        _yaz(KURAL, f"{kural['proje']}|{kural['tur']}|{kural['surum']}", kural, sutunlar)

    def vergi_profili_yaz(self, profil: dict) -> None:
        _yaz(VERGI, profil["kod"], profil, {"ad": profil["ad"], "belge_turu": profil["belge_turu"]})

    def senaryo_yaz(self, senaryo: dict) -> None:
        _yaz(SENARYO, senaryo["no"], senaryo, {a: senaryo.get(a) for a in ("proje", "tur", "durum")})

    def musteri_yaz(self, musteri: dict) -> None:
        sutunlar = {a: musteri.get(a) for a in ("proje", "ad", "kapatan_kodu", "tanistiran_kodu", "satis_tarihi", "durum")}
        if musteri.get("firsat"):
            sutunlar["firsat"] = musteri["firsat"]
        _yaz(MUSTERI, musteri["kod"], {a: d for a, d in musteri.items() if a != "firsat"}, sutunlar)

    def odeme_ekle(self, odeme: dict, kaynak_turu=None, kaynak_adi=None) -> bool:
        if frappe.db.exists(OLAY, odeme["id"]):
            return False
        proje = frappe.db.get_value(MUSTERI, odeme["musteri_kodu"], "proje")
        sutunlar = {
            "proje": proje,
            "musteri_kodu": odeme["musteri_kodu"],
            "tarih": odeme["tarih"],
            "tutar": odeme["tutar"],
            "iade": 1 if odeme.get("iade") else 0,
            "kaynak_turu": kaynak_turu,
            "kaynak_adi": kaynak_adi,
        }
        _yaz(OLAY, odeme["id"], odeme, sutunlar)
        return True

    def odeme_iade_yaz(self, odeme_kimligi: str, alanlar=None) -> None:
        alanlar = alanlar or {"iade": True}
        veri = frappe.db.get_value(OLAY, odeme_kimligi, "veri")
        if veri:
            belge = frappe.get_doc(OLAY, odeme_kimligi)
            belge.iade = 1 if alanlar.get("iade") else 0
            belge.veri = _json({**json.loads(veri), **alanlar})
            belge.save(ignore_permissions=True)

    def _satir_sutunlari(self, satir: dict, proje=None) -> dict:
        return {
            "proje": proje or self._ortak_projesi(satir["ortak_kodu"]),
            "ortak_kodu": satir["ortak_kodu"],
            "ay": satir["ay"],
            "tarih": satir["tarih"],
            "musteri_kodu": satir.get("musteri_kodu"),
            "odeme_kimligi": satir["odeme_kimligi"],
            "satir_turu": satir.get("satir_turu", "hakedis"),
            "hakedis": satir["hakedis"],
        }

    def hakedis_satirlarini_yenile(self, proje: str, ay: str, satirlar: list) -> None:
        suzgec = {"proje": proje, "ay": ay, "satir_turu": "hakedis"}
        if frappe.db.exists(SATIR, {**suzgec, "kesin": 1}):
            frappe.throw("Bu ayın satırları kesinleşti. Ay yeniden hesaplanamaz.")
        eski = {
            (s.odeme_kimligi, s.ortak_kodu): s.name
            for s in frappe.get_all(SATIR, filters=suzgec, fields=["name", "odeme_kimligi", "ortak_kodu"])
        }
        en_buyuk = frappe.db.sql(
            "select max(cast(substring(name, 4) as unsigned)) from `tabSP HK Hakedis Satiri` where name regexp '^HS-[0-9]+$'"
        )[0][0]
        en_buyuk = int(en_buyuk or 0)
        kalan = set(eski.values())
        for s in satirlar:
            kimlik = eski.get((s["odeme_kimligi"], s["ortak_kodu"]))
            if kimlik is None:
                en_buyuk += 1
                kimlik = f"HS-{en_buyuk:06d}"
            kalan.discard(kimlik)
            _yaz(SATIR, kimlik, {**s, "id": kimlik}, self._satir_sutunlari(s, proje))
        for kimlik in kalan:
            # Ödemesi iade edilen ya da oranı sıfıra inen satır açık aydan kalkar.
            frappe.delete_doc(SATIR, kimlik, ignore_permissions=True, force=True)

    def hakedis_satiri_ekle(self, satir: dict, kaynak_turu=None, kaynak_adi=None) -> None:
        """Satırı ekler. Aynı kimlikli satır varsa dokunmaz.

        `kaynak_turu` ve `kaynak_adi` satırın geldiği dış kaydı gösterir. Örnek: `Field Commission` ve kaydın adı.
        """
        if not frappe.db.exists(SATIR, satir["id"]):
            sutunlar = self._satir_sutunlari(satir)
            if kaynak_turu:
                sutunlar.update({"kaynak_turu": kaynak_turu, "kaynak_adi": kaynak_adi})
            _yaz(SATIR, satir["id"], satir, sutunlar)

    def prim_satirlarini_yaz(self, satirlar: list) -> None:
        for s in satirlar:
            sutunlar = {"proje": self._ortak_projesi(s["ortak_kodu"]), "ortak_kodu": s["ortak_kodu"], "ay": s["ay"], "prim": s["prim"]}
            _yaz(PRIM, f"{s['ortak_kodu']}|{s['ay']}", s, sutunlar)

    def odulleri_yaz(self, oduller: list) -> None:
        for o in oduller:
            sutunlar = {
                "proje": self._ortak_projesi(o["ortak_kodu"]),
                "ortak_kodu": o["ortak_kodu"],
                "musteri_kodu": o["musteri_kodu"],
                "tarih": o["tarih"],
                "durum": o["durum"],
            }
            _yaz(ODUL, f"{o['ortak_kodu']}|{o['musteri_kodu']}", o, sutunlar)

    def ay_kapanisi_yaz(self, kayit: dict) -> None:
        sutunlar = {a: kayit.get(a) for a in ("proje", "ay", "durum", "toplam_hakedis")}
        _yaz(KAPANIS, f"{kayit['proje']}|{kayit['ay']}", kayit, sutunlar)
        if kayit["durum"] != "acik":
            # Ön kapanış başlayınca ayın satırları kesinleşir. Kesin satır değişmez ve silinmez.
            frappe.db.sql(
                "update `tabSP HK Hakedis Satiri` set kesin = 1 where proje = %s and ay = %s and kesin = 0",
                (kayit["proje"], kayit["ay"]),
            )

    def kapanis_duzeltmesi_ekle(self, proje: str, ay: str, duzeltme: dict) -> None:
        anahtar = f"{proje}|{ay}"
        if not frappe.db.exists(KAPANIS, anahtar):
            frappe.throw(f"{ay} ayının kapanış kaydı yok.")
        liste = [*self.kapanis_duzeltmeleri(proje, ay), duzeltme]
        frappe.db.set_value(KAPANIS, anahtar, "duzeltmeler", _json(liste))

    def odeme_talebi_yaz(self, talep: dict) -> None:
        sutunlar = {
            "proje": self._ortak_projesi(talep["ortak_kodu"]),
            **{a: talep.get(a) for a in ("ortak_kodu", "ay", "tutar", "durum", "belge_durumu")},
        }
        _yaz(TALEP, talep["no"], talep, sutunlar)

    def belge_dosyasi_yaz(self, talep_no: str, dosya: dict) -> None:
        frappe.db.set_value(TALEP, talep_no, "dosya", _json(dosya))

    def baglanti_yaz(self, baglanti: dict) -> None:
        sutunlar = {"proje": self._ortak_projesi(baglanti["ortak_kodu"]), "ortak_kodu": baglanti["ortak_kodu"]}
        _yaz(BAGLANTI, baglanti["kod"], baglanti, sutunlar)

    def denetim_yaz(self, b, islem: str, belge_turu=None, belge_adi=None, ozet=None, veri=None) -> None:
        from sales_partner_core.baglam import denetim_yaz

        denetim_yaz(b, f"hakedis.{islem}", belge_turu, belge_adi, ozet, veri)
