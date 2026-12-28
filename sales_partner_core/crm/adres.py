"""Sitenin iki açık adresi: ekranların adresi ve backend'in adresi.

- Ekranların adresi `on_yuz_adresi` işlevidir. Değer `sp_on_yuz_adresi` site ayarında durur.
- Backend'in adresi `backend_adresi` işlevidir. Müşteri sayfaları ve takvim izninin dönüşü bu adresi kullanır.

İki adres her sitede aynı değildir:
- istoc.com ve thoptan.com isteği backend'e kendisi iletir. Backend'e bu adresten ulaşılır.
  Frappe'nin bildiği ad ise başkadır. Kullanıcının oturumu yalnız istoc.com adresinde açıktır.
- crm.segika.com yalnız ekran dosyalarını verir. Backend başka bir adrestedir.

Bu yüzden backend, ekranların adresine küçük bir istek gönderir. Yanıt gelirse o adres backend'e ulaşıyordur.
"""

from urllib.parse import urlsplit

import frappe
import requests

UC_YOLU = "/api/method/sales_partner_core.rest.yonlendir"
# Ekranların adresi bu site ayarından okunur. Ayar yoksa Frappe sitesinin adresi kullanılır.
# Ayar tek adres ya da proje kodundan adrese sözlük olabilir. Sözlükte her projenin kendi adresi yazar.
ON_YUZ_AYARI = "sp_on_yuz_adresi"
YOKLAMA_YOLU = "/api/method/ping"
YOKLAMA_SURESI = 5
# Sonuç bir gün saklanır. Adrese hiç ulaşılamadıysa beş dakika sonra yeniden denenir.
SAKLAMA_SANIYESI = 86400
HATA_SAKLAMA_SANIYESI = 300


def on_yuz_adresi(proje: str | None = None) -> str:
    """Kullanıcının ekranları açtığı sitenin adresi. Sonunda eğik çizgi yoktur.

    Ayar sözlükse projenin kendi adresi okunur. Böylece bir projenin bağlantısı öteki projenin alan adını taşımaz.
    Projenin adresi yazılmamışsa Frappe sitesinin adresi kullanılır.
    """
    ayar = frappe.conf.get(ON_YUZ_AYARI)
    if isinstance(ayar, dict):
        ayar = ayar.get(proje) if proje else None
    return str(ayar or frappe.utils.get_url()).rstrip("/")


def _kok(adres: str) -> str:
    parca = urlsplit(adres)
    return f"{parca.scheme}://{parca.netloc}"


def _backende_ulasiyor(kok: str) -> bool:
    """Bu adres isteği backend'e iletiyor mu? Adres site ayarından gelir, istemciden gelmez."""
    anahtar = f"sp_backend_adresi:{kok}"
    sakli = frappe.cache().get_value(anahtar, expires=True)
    if sakli is not None:
        return bool(sakli)
    try:
        yanit = requests.get(kok + YOKLAMA_YOLU, timeout=YOKLAMA_SURESI)
        sonuc, sure = _pong_mu(yanit), SAKLAMA_SANIYESI
        kesin = yanit.status_code < 500
    except requests.RequestException:
        kesin = False
    if kesin:
        frappe.cache().set_value(f"{anahtar}:son", int(sonuc))
    else:
        # Backend o anda kapalı olabilir ya da sunucu kendi dış adresine ulaşamıyordur. Karar uzun süre saklanmaz.
        # Son kesin sonuç geçerlidir. O da yoksa ayardaki adrese güvenilir.
        son = frappe.cache().get_value(f"{anahtar}:son")
        sonuc, sure = son is None or bool(son), HATA_SAKLAMA_SANIYESI
    frappe.cache().set_value(anahtar, int(sonuc), expires_in_sec=sure)
    return sonuc


def _pong_mu(yanit) -> bool:
    try:
        govde = yanit.json()
    except ValueError:
        return False
    return isinstance(govde, dict) and govde.get("message") == "pong"


def backend_adresi(proje: str | None = None) -> str:
    """Backend'in dışarıdan açılan adresi. Yol taşımaz. Örnek: `https://istoc.com`."""
    kok = _kok(on_yuz_adresi(proje))
    kendi = _kok(frappe.utils.get_url())
    return kok if kok == kendi or _backende_ulasiyor(kok) else kendi


def sakli_backend_adresi(proje: str | None = None) -> str:
    """`backend_adresi` ile aynı iştir, ama ağ isteği yapmaz. E-posta kuyruğu gibi beklememesi gereken işler kullanır.

    Saklı yanıt yoksa ekranın ayrı bir adreste olduğu varsayılır. Bu yolda yalnız düz metindeki bağlantının biçimi değişir.
    """
    kok = _kok(on_yuz_adresi(proje))
    anahtar = f"sp_backend_adresi:{kok}"
    sakli = frappe.cache().get_value(anahtar, expires=True)
    if sakli is None:
        sakli = frappe.cache().get_value(f"{anahtar}:son")
    return kok if sakli else _kok(frappe.utils.get_url())


def acik_sayfa_adresi(yol: str, proje: str | None = None) -> str:
    """Müşterinin açacağı sayfanın tam adresi. Sayfayı backend çizer.

    Frontend'in yolu her sitede yoktur: istoc.com ve thoptan.com adreslerinde `/teklif/…` yolu 404 verir.
    Frappe'nin yöntem adresi her sitede çalışır ve ek sunucu ayarı istemez.
    """
    return f"{backend_adresi(proje)}{UC_YOLU}?yol={yol}"
