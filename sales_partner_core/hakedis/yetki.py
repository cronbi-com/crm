"""Uçların yetki yardımcıları. Yetkiyi sunucu denetler.

Bağlam `sales_partner_core.baglam.Baglam` nesnesidir. Uçlar şu alanları okur:
`kullanici`, `ad`, `rol`, `proje`, `ortak_kodu` ve `personel`.

Kurallar örnek API ile aynıdır:
- Ortak ve ağ lideri yalnız kendi verisini alır.
- Yönetim ekibi (Sahip, muhasebe, operasyon) kendi projesinin verisini alır.
- Görülemeyen kayıt için 404 döner. Böylece kaydın varlığı da sızmaz.
"""

from __future__ import annotations

from .hata import Hata, yetki_yok

SAHIP_MESAJI = "Bu işlemi yalnız işletme sahibi yapabilir."


def personel_sart(b) -> None:
    """Yalnız yönetim ekibi için. Ortak ve ağ lideri 403 alır."""
    if not b.personel:
        raise yetki_yok()


def sahip_sart(b, kod: str = "yetki-yok", mesaj: str = SAHIP_MESAJI) -> None:
    if b.rol != "sahip":
        raise Hata(403, kod, mesaj)


def etkin_ortak_kodu(b):
    """Ortak ya da ağ lideri için verisi gösterilecek ortağın kodu. Yönetim ekibinde `None` döner.

    Ortak kodu olmayan ortak hesabı 403 alır. Böyle bir hesap projenin verisini göremez.
    """
    if b.personel:
        return None
    if not b.ortak_kodu:
        raise yetki_yok()
    return b.ortak_kodu


def gorebilir(g, b, ortak_kodu: str) -> bool:
    """Ortağın kendi kaydı mı, ya da yönetim ekibinin projesinde mi? `g` projenin görünümüdür."""
    if b.personel:
        return ortak_kodu in g.ortaklar
    return b.ortak_kodu == ortak_kodu


def izin_var(izinler, anahtar: str) -> bool:
    """Anahtar ve bütün üst anahtarları verildiyse doğrudur.

    Örneğin `bugun.rakamlar.sirket.tahsilat` için `bugun.rakamlar` ve `bugun.rakamlar.sirket` gerekir.
    """
    parcalar = anahtar.split(".")
    return all(".".join(parcalar[:i]) in izinler for i in range(2, len(parcalar) + 1))
