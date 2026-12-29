"""Bir projenin bir istekteki görünümü. Depodan okur, türetilen bilgiyi bir kez hesaplar.

Uçlar aynı özetleri birkaç kez ister. Görünüm her özeti ilk istekte hesaplar ve saklar.
Görünüm yazmaz. Yazma işi deponun işidir.

BORC(scale): Özetler projenin bütün satırlarından hesaplanır. Sorumlu: hakediş modülü.
Etki: satır sayısı büyüyünce her istek yavaşlar. Kapanma koşulu: ölçüm yapılır,
gerekirse kapanan ayların özeti saklanır.
"""

from __future__ import annotations

from functools import cached_property

from . import motor, odeme_plani, ozetler, sayi
from .depo import Depo

# Hakedişi gören yönetim ekibi. Müşteri desteği bu listede yoktur: hakediş uçlarına hiç giremez.
PERSONEL = ("sahip", "muhasebe", "operasyon")


class Gorunum:
    def __init__(self, depo: Depo, proje: str):
        self.depo = depo
        self.proje = proje
        self.bugun = depo.bugun()
        self.bu_ay = self.bugun[:7]
        self.onceki_ay = sayi.ay_ekle(self.bu_ay, -1)

    # -- ana kayıtlar ----------------------------------------------------------

    @cached_property
    def ortak_listesi(self) -> list:
        return list(self.depo.ortaklar(self.proje))

    @cached_property
    def ortaklar(self) -> dict:
        return {o["kod"]: o for o in self.ortak_listesi}

    @cached_property
    def turler(self) -> list:
        return list(self.depo.turler(self.proje))

    @cached_property
    def kural_setleri(self) -> list:
        """Kural setleri, bugünkü durumlarıyla. Günü gelen onaylı sürüm yürürlükte görünür. Kayıt değişmez."""
        return motor.guncel_durumlar(self.depo.kural_setleri(self.proje), self.bugun)

    @cached_property
    def vergi_profilleri(self) -> list:
        return list(self.depo.vergi_profilleri())

    @cached_property
    def musteri_listesi(self) -> list:
        return list(self.depo.musteriler(self.proje))

    @cached_property
    def musteriler(self) -> dict:
        return {m["kod"]: m for m in self.musteri_listesi}

    @cached_property
    def odemeler(self) -> list:
        return list(self.depo.odemeler(self.proje))

    @property
    def net_odemeler(self) -> list:
        """Müşteri ödemeleri, kısmi iade düşülmüş hâliyle. Ciro toplamları bu listeyi kullanır."""
        return self.hesap.odemeler

    @cached_property
    def hesap(self) -> motor.Hesap:
        return motor.Hesap(self.ortak_listesi, self.musteri_listesi, self.odemeler, self.kural_setleri, self.bugun)

    # -- defter ----------------------------------------------------------------

    @cached_property
    def butun_satirlar(self) -> list:
        return list(self.depo.hakedis_satirlari(self.proje))

    @cached_property
    def satirlar(self) -> list:
        """Normal hakediş satırları."""
        return [s for s in self.butun_satirlar if s.get("satir_turu", "hakedis") == "hakedis"]

    @cached_property
    def ek_satirlar(self) -> list:
        """Geri alma ve düzeltme satırları."""
        return [s for s in self.butun_satirlar if s.get("satir_turu", "hakedis") != "hakedis"]

    @cached_property
    def satir_haritasi(self) -> dict:
        return {s["id"]: s for s in self.butun_satirlar}

    @cached_property
    def prim_satirlari(self) -> list:
        return list(self.depo.prim_satirlari(self.proje))

    @cached_property
    def oduller(self) -> list:
        return list(self.depo.oduller(self.proje))

    @cached_property
    def butun_talepler(self) -> list:
        """Ödeme talepleri, tutarı sıfıra inenlerle birlikte. Yalnız ödeme planı okur."""
        return list(self.depo.odeme_talepleri(self.proje))

    @cached_property
    def odeme_talepleri(self) -> list:
        """Ödenecek ya da ödenmiş talepler. İadeyle sıfıra inen talep görünmez."""
        return [t for t in self.butun_talepler if t["tutar"] > 0]

    @cached_property
    def odeme_plani(self) -> odeme_plani.OdemePlani:
        return odeme_plani.OdemePlani(self)

    # -- özetler ---------------------------------------------------------------

    @cached_property
    def ortak_aylari(self) -> list:
        return ozetler.ortak_aylari(self.hesap, self.satirlar, self.prim_satirlari)

    @cached_property
    def ortak_ay_haritasi(self) -> dict:
        harita: dict = {}
        for a in self.ortak_aylari:
            harita.setdefault(a["ortak_kodu"], []).append(a)
        return harita

    def ortak_ayi(self, ortak_kodu: str, ay: str):
        for a in self.ortak_ay_haritasi.get(ortak_kodu, []):
            if a["ay"] == ay:
                return a
        return None

    @cached_property
    def proje_aylari(self) -> list:
        return ozetler.proje_aylari(self.hesap, self.satirlar, self.prim_satirlari)

    def proje_ayi(self, ay: str):
        for p in self.proje_aylari:
            if p["ay"] == ay:
                return p
        return None

    @cached_property
    def ortak_toplamlari(self) -> dict:
        """Ortak kodundan nakit hakediş ile primin toplamına."""
        liste = ozetler.ortak_toplamlari(self.hesap, self.satirlar, self.prim_satirlari, self.oduller)
        return {o["ortak_kodu"]: o for o in liste}

    def toplam_hakedis(self, ortak_kodu: str) -> float:
        o = self.ortak_toplamlari.get(ortak_kodu)
        return sayi.kurus(o["nakit_hakedis"] + (o["prim"] or 0)) if o else 0

    def ek_toplam(self, ortak_kodu: str, ay: str) -> float:
        """Geri alma ve düzeltme satırlarının bir ortak ve aydaki toplamı."""
        return sayi.yuvarla(sum(s["hakedis"] for s in self.ek_satirlar if s["ortak_kodu"] == ortak_kodu and s["ay"] == ay))

    def proje_ek_toplami(self, ay: str) -> float:
        return sayi.yuvarla(sum(s["hakedis"] for s in self.ek_satirlar if s["ay"] == ay))

    # -- tür bilgisi -----------------------------------------------------------

    def tur(self, kod):
        for t in self.turler:
            if t["kod"] == kod:
                return t
        return None

    def odeme_bicimi(self, ortak_kodu: str) -> str:
        ortak = self.ortaklar.get(ortak_kodu)
        t = self.tur(ortak["tur"]) if ortak else None
        return (t or {}).get("odeme_bicimi") or "nakit"

    def takip_suresi(self, ortak_kodu: str) -> dict:
        """Ortağın türünün yürürlükteki kural setindeki takip süresi."""
        return motor.takip_suresi(self.hesap.kural_seti(ortak_kodu))

    def alt_ortaklar(self, ortak_kodu: str) -> list:
        return [o for o in self.ortak_listesi if o.get("ust_ortak_kodu") == ortak_kodu]
