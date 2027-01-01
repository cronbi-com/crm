"""Deponun bellekteki hâli. Testler ve örnek kurulum bunu kullanır.

`BellekDepo.ornekten()` ön yüzün örnek verisini yükler. Örnek API'nin başlangıç durumunu da kurar:
- Önceki ayın kapanışı açık ve kapatılabilir başlar. Böylece kapanış akışı denenir.
- Her projede `cozum-05` ortağının bu ayki son satırı geri alınır. Bu, ters kaydı gösterir.
- Önceki ayın ön kapanışını iki düzeltme bekler: bir iade ve geç gelen bir tahsilat.
"""

from __future__ import annotations

import copy

from . import motor, ornek, sayi
from .depo import Depo


# Belgenin kesileceği şirketler. Bilgiler örnektir.
ORNEK_PROJELER = {
    "istoc": {
        "ad": "iStoc",
        "alici": {
            "unvan": "iStoc Örnek Teknoloji Anonim Şirketi",
            "vergi_dairesi": "Örnek Vergi Dairesi",
            "vergi_no": "ORNEK-0000000001",
            "adres": "Örnek Mahallesi, Örnek Caddesi No: 1, İstanbul",
        },
    },
    "segika": {
        "ad": "Segika",
        "alici": {
            "unvan": "Segika Örnek Yazılım Anonim Şirketi",
            "vergi_dairesi": "Örnek Vergi Dairesi",
            "vergi_no": "ORNEK-0000000002",
            "adres": "Örnek Mahallesi, Örnek Sokağı No: 2, Ankara",
        },
    },
}
BOS_ALICI = {"unvan": "", "vergi_dairesi": "", "vergi_no": "", "adres": ""}


class BellekDepo(Depo):
    def __init__(self, bugun: str):
        self._bugun = bugun
        self._ortaklar: list = []
        self._turler: list = []
        # Projelerin kendi ekledikleri türler: (proje, tür). Hazır türler `_turler` listesindedir.
        self._proje_turleri: list = []
        self._kural_setleri: list = []
        self._kural_bloklari: list = []
        self._vergi_profilleri: list = []
        self._musteriler: list = []
        self._odemeler: list = []
        self._satirlar: list = []
        self._prim: list = []
        self._oduller: list = []
        self._kapanislar: list = []
        self._duzeltmeler: dict = {}
        self._talepler: list = []
        self._belgeler: dict = {}
        self._baglantilar: list = []
        self._senaryolar: list = []
        self._kararlar: list = []
        self.denetim: list = []
        self._ortak_projesi: dict = {}
        self._musteri_projesi: dict = {}

    # -- kurulum ---------------------------------------------------------------

    @classmethod
    def ornekten(cls) -> "BellekDepo":
        d = cls(ornek.meta()["bugun"])
        d._ortaklar = copy.deepcopy(ornek.dosya("ortaklar"))
        d._turler = copy.deepcopy(ornek.dosya("turler"))
        d._kural_setleri = [{**copy.deepcopy(k), "son_senaryo_no": None} for k in ornek.dosya("kural-setleri")]
        d._kural_bloklari = ornek.dosya("kural-bloklari")
        d._vergi_profilleri = ornek.dosya("vergi-profilleri")
        d._musteriler = copy.deepcopy(ornek.dosya("musteriler"))
        d._odemeler = copy.deepcopy(ornek.dosya("odemeler"))
        # Hakediş dosyası büyüktür. Satırlar kopyalanmaz. Okuyan kod satırı değiştirmez.
        d._satirlar = list(ornek.dosya("hakedis-satirlari"))
        d._prim = list(ornek.dosya("kadrolu"))
        d._oduller = list(ornek.dosya("oduller"))
        d._talepler = copy.deepcopy(ornek.dosya("odeme-talepleri"))
        d._baglantilar = [
            {k: b[k] for k in ("kod", "ortak_kodu", "adres", "olusturma_tarihi", "tiklama_sayisi")}
            for b in ornek.dosya("baglantilar")
        ]
        d._senaryolar = copy.deepcopy(ornek.dosya("senaryolar"))
        d._kararlar = copy.deepcopy(ornek.dosya("kararlar"))
        d._dizinle()
        d._kapanislar = [ornek_kapanisi(k, d.gosterim_ayi()) for k in ornek.dosya("ay-kapanislari")]
        for s in d._senaryolar:
            for k in d._kural_setleri:
                if k["proje"] == s["proje"] and k["tur"] == s["tur"] and k["durum"] == "taslak":
                    k["son_senaryo_no"] = s["no"]
                    break
        d._ornek_geri_almalari_ekle()
        d._ornek_duzeltmeleri_ekle()
        return d

    def _dizinle(self) -> None:
        self._ortak_projesi = {o["kod"]: o["proje"] for o in self._ortaklar}
        self._musteri_projesi = {m["kod"]: m["proje"] for m in self._musteriler}

    def gosterim_ayi(self) -> str:
        return sayi.ay_ekle(self._bugun[:7], -1)

    def _ornek_geri_almalari_ekle(self) -> None:
        bu_ay = self._bugun[:7]
        musteri_adi = {m["kod"]: m["ad"] for m in self._musteriler}
        for o in self._ortaklar:
            if not o["kod"].endswith("-cozum-05"):
                continue
            adaylar = [
                s for s in self._satirlar if s["ortak_kodu"] == o["kod"] and s["ay"] == bu_ay and s["tarih"] < self._bugun
            ]
            if not adaylar:
                continue
            aday = sorted(adaylar, key=lambda s: (s["tarih"], s["id"]))[-1]
            ad = musteri_adi.get(aday["musteri_kodu"], aday["musteri_kodu"])
            self._satirlar.append(motor.geri_alma_satiri(aday, ad, self._bugun))

    def _ornek_duzeltmeleri_ekle(self) -> None:
        ay = self.gosterim_ayi()
        for proje in sorted(set(self._ortak_projesi.values())):
            nakit = sorted(
                (t for t in self.odeme_talepleri(proje) if t["ay"] == ay and t["odeme_bicimi"] == "nakit"),
                key=lambda t: t["no"],
            )
            liste = []
            if nakit:
                liste.append({"ortak_kodu": nakit[0]["ortak_kodu"], "fark": -sayi.yuvarla(nakit[0]["tutar"] * 0.1), "neden": "iade"})
            if len(nakit) > 2:
                liste.append(
                    {"ortak_kodu": nakit[2]["ortak_kodu"], "fark": sayi.yuvarla(nakit[2]["tutar"] * 0.05), "neden": "gec_tahsilat"}
                )
            self._duzeltmeler[(proje, ay)] = liste

    # -- saat ------------------------------------------------------------------

    def bugun(self) -> str:
        return self._bugun

    def simdi(self) -> str:
        return f"{self._bugun}T09:00:00"

    def proje_bilgisi(self, proje: str) -> dict:
        return ORNEK_PROJELER.get(proje) or {"ad": proje, "alici": dict(BOS_ALICI)}

    # -- okuma -----------------------------------------------------------------

    def _ortak_suz(self, liste, proje, alan="ortak_kodu"):
        if proje is None:
            return liste
        return [x for x in liste if self._ortak_projesi.get(x[alan]) == proje]

    def ortaklar(self, proje=None) -> list:
        return self._ortaklar if proje is None else [o for o in self._ortaklar if o["proje"] == proje]

    def turler(self, proje=None) -> list:
        if not self._proje_turleri:
            return self._turler
        return self._turler + [t for p, t in self._proje_turleri if proje is None or p == proje]

    def kural_setleri(self, proje=None) -> list:
        return self._kural_setleri if proje is None else [k for k in self._kural_setleri if k["proje"] == proje]

    def kural_bloklari(self) -> list:
        return self._kural_bloklari

    def vergi_profilleri(self) -> list:
        return self._vergi_profilleri

    def musteriler(self, proje=None) -> list:
        return self._musteriler if proje is None else [m for m in self._musteriler if m["proje"] == proje]

    def odemeler(self, proje=None) -> list:
        if proje is None:
            return self._odemeler
        return [p for p in self._odemeler if self._musteri_projesi.get(p["musteri_kodu"]) == proje]

    def hakedis_satirlari(self, proje=None, ortak_kodu=None, ay=None, iz=True) -> list:
        liste = self._ortak_suz(self._satirlar, proje)
        if ortak_kodu is not None:
            liste = [s for s in liste if s["ortak_kodu"] == ortak_kodu]
        if ay is not None:
            liste = [s for s in liste if s["ay"] == ay]
        return liste

    def hakedis_satiri(self, kimlik: str):
        for s in self._satirlar:
            if s["id"] == kimlik:
                return s
        return None

    def prim_satirlari(self, proje=None) -> list:
        return self._ortak_suz(self._prim, proje)

    def oduller(self, proje=None) -> list:
        return self._ortak_suz(self._oduller, proje)

    def ay_kapanislari(self, proje) -> list:
        return [k for k in self._kapanislar if k["proje"] == proje]

    def kapanis_duzeltmeleri(self, proje, ay) -> list:
        return self._duzeltmeler.get((proje, ay), [])

    def odeme_talepleri(self, proje=None) -> list:
        return self._ortak_suz(self._talepler, proje)

    def belge_dosyalari(self) -> dict:
        return {no: b for no, b in self._belgeler.items() if not b.get("gecersiz")}

    def baglantilar(self, proje=None) -> list:
        return self._ortak_suz(self._baglantilar, proje)

    def senaryolar(self, proje=None) -> list:
        return self._senaryolar if proje is None else [s for s in self._senaryolar if s.get("proje") == proje]

    def kararlar(self, proje) -> list:
        return [k for k in self._kararlar if k["proje"] == proje]

    # -- yazma -----------------------------------------------------------------

    @staticmethod
    def _yaz(liste: list, kayit: dict, anahtarlar) -> None:
        yeni = copy.deepcopy(kayit)
        for i, eski in enumerate(liste):
            if all(eski.get(a) == yeni.get(a) for a in anahtarlar):
                liste[i] = yeni
                return
        liste.append(yeni)

    def ortak_alanlari_yaz(self, ortak_kodu: str, alanlar: dict) -> None:
        for o in self._ortaklar:
            if o["kod"] == ortak_kodu:
                o["alanlar"] = copy.deepcopy(alanlar)

    def ortak_yaz(self, ortak: dict) -> None:
        self._yaz(self._ortaklar, ortak, ("kod",))
        self._dizinle()

    def tur_ekle(self, tur: dict, proje=None) -> None:
        if proje:
            self._proje_turleri.append((proje, copy.deepcopy(tur)))
        else:
            self._turler.append(copy.deepcopy(tur))

    def kural_seti_yaz(self, kural: dict) -> None:
        self._yaz(self._kural_setleri, kural, ("proje", "tur", "surum"))

    def senaryo_yaz(self, senaryo: dict) -> None:
        self._yaz(self._senaryolar, senaryo, ("no",))

    def karar_durumu_yaz(self, proje: str, no: str, durum: str) -> None:
        for k in self._kararlar:
            if k["proje"] == proje and k["no"] == no:
                k["durum"] = durum

    def musteri_yaz(self, musteri: dict) -> None:
        self._yaz(self._musteriler, musteri, ("kod",))
        self._dizinle()

    def odeme_ekle(self, odeme: dict) -> bool:
        if any(p["id"] == odeme["id"] for p in self._odemeler):
            return False
        self._odemeler.append(copy.deepcopy(odeme))
        return True

    def odeme_iade_yaz(self, odeme_kimligi: str, alanlar=None) -> None:
        for p in self._odemeler:
            if p["id"] == odeme_kimligi:
                p.update(copy.deepcopy(alanlar or {"iade": True}))

    def hakedis_satirlarini_yenile(self, proje: str, ay: str, satirlar: list) -> None:
        def normal(s):
            return (
                s["ay"] == ay
                and self._ortak_projesi.get(s["ortak_kodu"]) == proje
                and s.get("satir_turu", "hakedis") == "hakedis"
            )

        eski = {(s["odeme_kimligi"], s["ortak_kodu"]): s["id"] for s in self._satirlar if normal(s)}
        en_buyuk = max((int(s["id"][3:9]) for s in self._satirlar if s["id"][3:9].isdigit()), default=0)
        yeni = []
        for s in satirlar:
            s = copy.deepcopy(s)
            kimlik = eski.get((s["odeme_kimligi"], s["ortak_kodu"]))
            if kimlik is None:
                en_buyuk += 1
                kimlik = motor.satir_kimligi(en_buyuk)
            s["id"] = kimlik
            yeni.append(s)
        self._satirlar = [s for s in self._satirlar if not normal(s)] + yeni

    def hakedis_satiri_ekle(self, satir: dict) -> None:
        if self.hakedis_satiri(satir["id"]) is None:
            self._satirlar.append(copy.deepcopy(satir))

    def prim_satirlarini_yaz(self, satirlar: list) -> None:
        for s in satirlar:
            self._yaz(self._prim, s, ("ortak_kodu", "ay"))

    def odulleri_yaz(self, oduller: list) -> None:
        for o in oduller:
            self._yaz(self._oduller, o, ("ortak_kodu", "musteri_kodu"))

    def ay_kapanisi_yaz(self, kayit: dict) -> None:
        self._yaz(self._kapanislar, kayit, ("proje", "ay"))

    def kapanis_duzeltmesi_ekle(self, proje: str, ay: str, duzeltme: dict) -> None:
        self._duzeltmeler.setdefault((proje, ay), []).append(copy.deepcopy(duzeltme))

    def odeme_talebi_yaz(self, talep: dict) -> None:
        self._yaz(self._talepler, talep, ("no",))

    def belge_dosyasi_yaz(self, talep_no: str, dosya: dict) -> None:
        self._belgeler[talep_no] = copy.deepcopy(dosya)

    def denetim_yaz(self, b, islem: str, belge_turu=None, belge_adi=None, ozet=None, veri=None) -> None:
        self.denetim.append(
            {
                "kullanici": getattr(b, "kullanici", None),
                "rol": getattr(b, "rol", None),
                "proje": getattr(b, "proje", None),
                "islem": islem,
                "belge_turu": belge_turu,
                "belge_adi": belge_adi,
                "ozet": ozet,
                "veri": veri,
            }
        )


def eski_gecmis(k: dict) -> list:
    """Bitmiş eski ayların geçmişi. Kayıtta tek gün olduğu için bütün adımlar o gündedir."""
    gecmis = [{"durum": "acik", "tarih": f"{k['ay']}-01", "kisi": None}]
    if k["durum"] == "acik" or not k.get("baslatma_tarihi"):
        return gecmis
    for durum in ("on_kapanis", "onayli", "odeme_talebi_acildi"):
        gecmis.append({"durum": durum, "tarih": k["baslatma_tarihi"], "kisi": k.get("baslatan")})
        if durum == k["durum"]:
            break
    return gecmis


def ornek_kapanisi(k: dict, gosterim_ayi: str) -> dict:
    """Örnek dosyadaki kapanışın başlangıç hâli. Gösterim ayı açık başlar."""
    k = copy.deepcopy(k)
    if k["ay"] == gosterim_ayi:
        k.update(
            {
                "durum": "acik",
                "kapatilabilir": True,
                "engeller": [],
                "baslatan": None,
                "baslatma_tarihi": None,
                "duzeltme_toplami": 0,
                "farklar": [],
                "gecmis": [{"durum": "acik", "tarih": f"{k['ay']}-01", "kisi": None}],
            }
        )
        return k
    k["farklar"] = []
    k["gecmis"] = eski_gecmis(k)
    return k
