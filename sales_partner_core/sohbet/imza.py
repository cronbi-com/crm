"""Sohbet köprüsü isteklerinin imzası. Bu dosya Frappe'yi içe aktarmaz.

İmza kaynağı, zamanı, olay kimliğini ve gövdenin özetini kapsar. Böylece yakalanan bir istek
başka bir kaynak adıyla, başka bir kimlikle, başka bir zamanla ya da başka bir gövdeyle yeniden
gönderilemez. Hesap, sohbet
deposundaki `cronbi_chat/bridge/signature.py` dosyasıyla aynıdır.
"""

from __future__ import annotations

import hashlib
import hmac
import time

BASLIK_KAYNAK = "X-Cronbi-Source"
BASLIK_ZAMAN = "X-Cronbi-Timestamp"
BASLIK_OLAY = "X-Cronbi-Event-Id"
BASLIK_IMZA = "X-Cronbi-Signature"


def imzala(imza_key: str, kaynak: str, zaman: str, olay_kimligi: str, govde: bytes) -> str:
    """İsteğin imzasını üretir. Anahtar boşsa imza üretmez."""
    if not imza_key:
        raise ValueError("İmza anahtarı boş olamaz.")
    govde_ozeti = hashlib.sha256(govde).hexdigest()
    metin = f"v1\n{kaynak}\n{zaman}\n{olay_kimligi}\n{govde_ozeti}".encode()
    return "v1=" + hmac.new(imza_key.encode(), metin, hashlib.sha256).hexdigest()


def istek_basliklari(
    kaynak: str, imza_key: str, olay_kimligi: str, govde: bytes, simdi: float | None = None
) -> dict[str, str]:
    """Sohbet sitesine gidecek isteğin başlıklarını üretir."""
    zaman = str(int(time.time() if simdi is None else simdi))
    return {
        "Content-Type": "application/json",
        BASLIK_KAYNAK: kaynak,
        BASLIK_ZAMAN: zaman,
        BASLIK_OLAY: olay_kimligi,
        BASLIK_IMZA: imzala(imza_key, kaynak, zaman, olay_kimligi, govde),
    }
