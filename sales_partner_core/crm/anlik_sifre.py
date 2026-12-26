"""Anlık bildirimin şifresi ve imzası. Bu dosya ağa çıkmaz ve veritabanı okumaz.

Tarayıcının bildirim servisi (Apple, Google, Microsoft, Mozilla) iletinin içeriğini okuyamaz:
- İçerik yalnız cihazın açabileceği biçimde şifrelenir. Kural: RFC 8291 ve RFC 8188 (`aes128gcm`).
- Gönderen kendini imzalı bir belirteçle tanıtır. Kural: RFC 8292 (VAPID).

Frappe'nin kendi paketleri yeter: `cryptography` ve `PyJWT`. Yeni paket kurulmaz.
"""

import base64
import os
import struct
import time
from urllib.parse import urlsplit

import jwt
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

EGRI = ec.SECP256R1()
# Servisler en az 4096 baytlık iletiyi kabul eder. Başlık 86, şifre eki 17 bayttır. Kalan yer metnindir.
EN_UZUN_METIN = 3000
KAYIT_BOYU = 4096
# RFC 8292 en çok 24 saate izin verir. Apple da bu sınırı denetler.
IMZA_SURESI = 12 * 3600


def b64(deger: bytes) -> str:
    return base64.urlsafe_b64encode(deger).rstrip(b"=").decode("ascii")


def b64_coz(metin: str) -> bytes:
    return base64.b64decode(metin + "=" * (-len(metin) % 4), altchars=b"-_", validate=True)


def _nokta(anahtar) -> bytes:
    return anahtar.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)


def anahtar_uret() -> tuple[str, str]:
    """`(açık anahtar, özel anahtar)` döner. İkisi de URL'de güvenli base64 metnidir."""
    ozel = ec.generate_private_key(EGRI)
    return b64(_nokta(ozel.public_key())), b64(ozel.private_numbers().private_value.to_bytes(32, "big"))


def ozel_anahtar(metin: str):
    return ec.derive_private_key(int.from_bytes(b64_coz(metin), "big"), EGRI)


def cihaz_anahtari_gecerli(acik: str, gizli: str) -> bool:
    """Cihazın verdiği iki değer gerçekten anahtar mı? Eğrinin dışındaki nokta reddedilir."""
    try:
        ec.EllipticCurvePublicKey.from_encoded_point(EGRI, b64_coz(acik))
        return len(b64_coz(acik)) == 65 and len(b64_coz(gizli)) == 16
    except ValueError:
        return False


def _hkdf(tuz: bytes, girdi: bytes, bilgi: bytes, boy: int) -> bytes:
    return HKDF(algorithm=hashes.SHA256(), length=boy, salt=tuz, info=bilgi).derive(girdi)


def sifrele(metin: bytes, acik: str, gizli: str, gecici=None, tuz: bytes | None = None) -> bytes:
    """İletiyi cihazın anahtarıyla şifreler. `gecici` ve `tuz` yalnız standardın örneğini denemek içindir."""
    if len(metin) > EN_UZUN_METIN:
        raise ValueError("Bildirim metni çok uzun.")
    gecici = gecici or ec.generate_private_key(EGRI)
    tuz = tuz or os.urandom(16)
    cihaz_noktasi, gecici_nokta = b64_coz(acik), _nokta(gecici.public_key())
    ortak = gecici.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(EGRI, cihaz_noktasi))
    girdi = _hkdf(b64_coz(gizli), ortak, b"WebPush: info\x00" + cihaz_noktasi + gecici_nokta, 32)
    anahtar = _hkdf(tuz, girdi, b"Content-Encoding: aes128gcm\x00", 16)
    tek_sayi = _hkdf(tuz, girdi, b"Content-Encoding: nonce\x00", 12)
    baslik = tuz + struct.pack("!IB", KAYIT_BOYU, len(gecici_nokta)) + gecici_nokta
    # 0x02 son kaydın işaretidir. İleti tek kayıttır.
    return baslik + AESGCM(anahtar).encrypt(tek_sayi, metin + b"\x02", None)


def imza_basligi(adres: str, acik: str, ozel: str, gonderen: str, simdi: int | None = None) -> str:
    """Bildirim servisinin istediği `Authorization` başlığı. İmza yalnız o servis için geçerlidir."""
    parca = urlsplit(adres)
    belirtec = jwt.encode(
        {"aud": f"{parca.scheme}://{parca.netloc}", "exp": (simdi or int(time.time())) + IMZA_SURESI, "sub": gonderen},
        ozel_anahtar(ozel),
        algorithm="ES256",
    )
    return f"vapid t={belirtec}, k={acik}"
