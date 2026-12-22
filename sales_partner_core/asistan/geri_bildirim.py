"""Asistan cevabı için geri bildirim (sözleşme C11).

Kullanıcı bir cevabın faydalı olup olmadığını söyler. Kısa bir neden ekleyebilir.
Geri bildirim `SP Denetim Kaydi` tablosuna eklenir. Bu tablo yalnız eklenir. Yeni tablo açılmadı.

Aynı cevaba ikinci bildirim öncekinin yerine geçer: geçerli bildirim, o cevabın son satırıdır.
Önceki satır silinmez ve denetim için tabloda kalır.

Kaynak: ön yüzün örnek API'sindeki `asistan.ts` ve `asistanOnerileri.ts`.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, baglam_al, denetim_yaz

ISLEM = "asistan.geri-bildirim"
BELGE_TURU = "Asistan cevabı"
DEGERLER = ("iyi", "kotu")
NEDEN_EN_UZUN = 280
# Cevabın kodu çalışma kodu ya da mesaj anahtarıdır. `belge_adi` alanı en çok 140 harf tutar.
# Denetim kaydı silinemez. Bu yüzden daha uzun kod kabul edilmez.
MESAJ_EN_UZUN = 140
DEGER_SOZU = {"iyi": "faydalı", "kotu": "faydalı değil"}


def _gecersiz() -> ApiHatasi:
    return ApiHatasi(400, "geri-bildirim-gecersiz", "Geri bildirimde cevap ve değer olmalı.")


def _oku(govde) -> dict:
    """Gövdeyi denetler ve temizler. Cevabın kodu ve değer zorunludur. Kod en çok 140, neden en çok 280 harftir."""
    if not isinstance(govde, dict):
        raise _gecersiz()
    mesaj = govde.get("mesaj")
    mesaj = mesaj.strip() if isinstance(mesaj, str) else ""
    if not mesaj or len(mesaj) > MESAJ_EN_UZUN or govde.get("deger") not in DEGERLER:
        raise _gecersiz()
    bildirim = {"mesaj": mesaj, "deger": govde["deger"]}
    neden = govde.get("neden")
    neden = neden.strip()[:NEDEN_EN_UZUN] if isinstance(neden, str) else ""
    if neden:
        bildirim["neden"] = neden
    return bildirim


def kaydet(govde) -> dict:
    """`POST /asistan/geri-bildirim`. Bildirimi kaydeder ve kaydın kodunu döner."""
    b = baglam_al()
    bildirim = _oku(govde)
    ozet = f"Kullanıcı cevabı {DEGER_SOZU[bildirim['deger']]} buldu."
    satir = denetim_yaz(b, ISLEM, BELGE_TURU, bildirim["mesaj"], ozet, bildirim)
    return {"kod": f"GB-{satir.name.split('-', 1)[-1]}"}


def gecerli_bildirim(b: Baglam, mesaj: str) -> dict | None:
    """Kullanıcının bir cevap için geçerli bildirimi. Aynı cevabın son bildirimi geçerlidir."""
    satirlar = frappe.get_all(
        "SP Denetim Kaydi",
        filters={"islem": ISLEM, "kullanici": b.kullanici, "proje": b.proje, "rol": b.rol, "belge_adi": mesaj.strip()},
        fields=["veri"],
        order_by="creation desc, name desc",
        limit=1,
    )
    return frappe.parse_json(satirlar[0].veri) if satirlar else None
