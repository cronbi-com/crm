"""Rapor ucunun ortak yardımcıları. `uclar_rapor.py`, `rapor_kurallar.py` ve `rapor_kayitlar.py` bu dosyayı kullanır.

Burada tutar uydurulmaz. Yardımcılar yalnız biçim kurar.

Kaynak: ön yüzün örnek API'sindeki `raporOrtak.ts`.
"""

from __future__ import annotations

import math

from . import kural_metni as km
from .gorunum import Gorunum
from .sayi import ay_ekle, ay_metni, kurus, sayi_metni, tutar_metni

TALEP_DURUM_SOZU = {"bekliyor": "Onay bekliyor", "onaylandi": "Onaylandı", "odendi": "Ödendi"}
KAPANIS_DURUM_SOZU = {
    "acik": "Açık",
    "on_kapanis": "Ön kapanış",
    "onayli": "Onaylı",
    "odeme_talebi_acildi": "Ödeme talebi açıldı",
}


def rapor(g: Gorunum, nesne: str, kimlik: str, govde: dict) -> dict:
    """Raporu kural üretir. Veri zamanı sunucunun bugünüdür. Örnek veride gün sabittir."""
    return {"nesne": nesne, "kimlik": kimlik, **govde, "uretim": "kural", "veri_zamani": g.bugun}


def sutun(anahtar: str, baslik: str, tur: str) -> dict:
    return {"anahtar": anahtar, "baslik": baslik, "tur": tur}


def topla(sayilar) -> float:
    """Sayıları sırayla toplar. Sıra örnek API ile aynıdır. Böylece kuruşlar aynı çıkar."""
    toplam = 0
    for s in sayilar:
        toplam += s
    return toplam


def tam(sayi):
    """Cümleye yazılan sayı. Tam sayı ondalıksız yazılır: `3`, `3.0` değil."""
    if isinstance(sayi, float) and sayi == int(sayi):
        return int(sayi)
    return sayi


def yuzde_metni(oran: float) -> str:
    """Oranı yüzdeyle yazar: 0,15 için "%15"."""
    return f"%{sayi_metni(oran * 100)}"


def oran_hesapla(pay: float, payda: float):
    """Payın paydaya oranı, dört basamak. Payda sıfırsa boş döner."""
    return math.floor(pay / payda * 10000 + 0.5) / 10000 if payda > 0 else None


def aralik(son: str, adet: int) -> list:
    """`son` ayıyla biten `adet` ay. Eski ay öncedir."""
    return [ay_ekle(son, i - adet + 1) for i in range(adet)]


def hesap_surumu(g: Gorunum, tur_kodu=None) -> int:
    """Hakedişin hesaplandığı kural sürümü.

    Tür verilirse türün yürürlükteki sürümüdür. Tür verilmezse projede yürürlükteki en yeni sürümdür.
    Örnek veride bütün türler 1. sürümle hesaplanır.
    """
    if tur_kodu:
        kural = km.yururlukteki_kural(g.kural_setleri, tur_kodu)
        if kural:
            return kural["surum"]
    surumler = [k["surum"] for k in g.kural_setleri if k["durum"] == "yururlukte"]
    return max(surumler) if surumler else 1


def kural_kaynagi(g: Gorunum, b, tur_kodu=None, surum=None) -> dict:
    """Türün kural seti kaynağı. Sürüm verilmezse hesabın sürümü kullanılır. Adresi yalnız yönetim ekibi açar."""
    if surum is None:
        surum = hesap_surumu(g, tur_kodu)
    tur = g.tur(tur_kodu) if tur_kodu else None
    return {
        "tur": "kural-seti",
        "kimlik": f"{tur_kodu or 'genel'}-{surum}",
        "surum": surum,
        "baslik": f"{tur['ad']} kural seti, {surum}. sürüm" if tur else f"Kural seti, {surum}. sürüm",
        "adres": f"/yonetim/turler/{tur_kodu}/kurallar/{surum}" if b.personel and tur_kodu else None,
    }


def _isaret(sayi: float) -> int:
    return (sayi > 0) - (sayi < 0)


def degisim_cifti(onceki: dict, simdiki: dict, sozler: dict):
    """İki ay arasındaki değişimi tek çift olarak anlatır. Yönler aynı değilse çift yazılmaz.

    `onceki` alanları `ay`, `neden` ve `sonuc` olur. `simdiki` alanları `neden` ve `sonuc` olur.
    """
    neden_farki = kurus(simdiki["neden"] - onceki["neden"])
    sonuc_farki = kurus(simdiki["sonuc"] - onceki["sonuc"])
    if neden_farki == 0 or sonuc_farki == 0:
        return None
    if _isaret(neden_farki) != _isaret(sonuc_farki):
        return None

    def yon(fark):
        return "arttı" if fark > 0 else "azaldı"

    ay_adi = ay_metni(onceki["ay"])
    return {
        "neden": f"{sozler['neden']} {ay_adi} ayına göre {tutar_metni(abs(neden_farki))} {yon(neden_farki)}.",
        "sonuc": f"{sozler['sonuc']} {ay_adi} ayına göre {tutar_metni(abs(sonuc_farki))} {yon(sonuc_farki)}.",
    }


def adres_parcasi(metin: str) -> str:
    """Metni adres sorgusuna yazar. JavaScript'teki `encodeURIComponent` ile aynı sonucu verir."""
    from urllib.parse import quote

    return quote(metin, safe="-_.!~*'()")


def ay_kaynagi(b, ay: str, ortak) -> dict:
    """Hakediş ayının kaynağı. Yönetim ekibi için ortak süzgeci adrese eklenir."""
    ek = f"?ortak={adres_parcasi(ortak)}" if b.personel and ortak else ""
    return {
        "tur": "hakedis-ayi",
        "kimlik": f"{ortak}-{ay}" if ortak else ay,
        "surum": None,
        "baslik": f"{ay_metni(ay)} hakedişi",
        "adres": f"/hakedis/{ay}{ek}",
    }


def kapanis_kaynagi(b, ay: str) -> dict:
    """Ay kapanışının kaynağı. Ortak bu kaydı açamaz."""
    return {
        "tur": "ay-kapanisi",
        "kimlik": f"{b.proje}-{ay}",
        "surum": None,
        "baslik": f"{ay_metni(ay)} ay kapanışı",
        "adres": f"/yonetim/ay-kapanisi/{ay}" if b.personel else None,
    }


def talepler(g: Gorunum, b) -> list:
    """Görülebilen ödeme talepleri. Yeni ay öncedir.

    Bekletme yönetimin iç durumudur. Raporda bekletilen talep onay bekliyor sayılır. Örnek API de böyle sayar.
    """
    from .uclar_odeme import gorunen_talepler

    # Bir rapor talepleri birkaç kez ister. Liste görünümde bir kez kurulur. Görünüm tek isteğe aittir.
    if not hasattr(g, "_rapor_talepleri"):
        g._rapor_talepleri = [{**t, "durum": "bekliyor"} if t["durum"] == "bekletildi" else t for t in gorunen_talepler(g, b)]
    return g._rapor_talepleri


def ortak_vergi_profili(g: Gorunum, talep: dict):
    """Talebin ortağının vergi profili. Seçilmediyse `None` döner."""
    from . import vergi

    return vergi.profil_bul(g.vergi_profilleri, (g.ortaklar.get(talep["ortak_kodu"]) or {}).get("vergi_profili_kodu"))


def vergi_dokumu(g: Gorunum, talep: dict):
    """Talebin vergi dökümü. Profil ortağın kaydından bulunur."""
    from . import vergi

    kod = (g.ortaklar.get(talep["ortak_kodu"]) or {}).get("vergi_profili_kodu")
    return vergi.vergi_dokumu(talep, vergi.profil_bul(g.vergi_profilleri, kod))


def etkin_kod(b):
    """Ortak ya da ağ liderinin kendi kodu. Yönetim ekibinde boştur. Kodu olmayan hesapta da boştur."""
    return None if b.personel else b.ortak_kodu


def karlilik_satirlari(g: Gorunum) -> list:
    """Projenin türlere göre kârlılık satırları. Kârlılık ucu da aynı hesabı kullanır."""
    from . import ozetler

    # Bir rapor bu satırları birkaç kez ister. Hesap görünümde bir kez yapılır.
    if not hasattr(g, "_rapor_karlilik"):
        g._rapor_karlilik = ozetler.karlilik_satirlari(g.hesap, g.turler, g.satirlar, g.prim_satirlari, g.oduller, g.proje)
    return g._rapor_karlilik
