"""`POST /sohbet/kod` ucu: giriş yapmış kişiye sohbet sitesinden tek kullanımlık kod alır.

- Kişi her zaman oturumdan okunur. İstekte gelen e-posta ya da kişi okunmaz.
- Yanıt kodu ve sohbet sitesinin tarayıcıda açılan adresini taşır. İç adres yanıta girmez.
- Kod yalnız yanıtın gövdesinde döner. Kod adrese, günlüğe ve veritabanına yazılmaz.
- Kod alınamazsa yanıt gövdesiz 404 olur ve nedeni taşımaz. Panel o zaman sohbeti gizler.
- Ayar eksikse sistem yöneticisi 403 `ayar-eksik` alır. Öteki kişiler gövdesiz 404 alır.
- `Administrator` hesabı 403 `site-yoneticisi` alır. Sohbet sitesi bu hesabı hiç içeri almaz, beklemek işe yaramaz.
- İmza ve istek gövdesi `oturum.py` ile `imza.py` dosyalarındadır. O dosyalar Frappe'yi içe aktarmaz.
"""

from __future__ import annotations

import json
import re
import uuid

import frappe
import requests
from werkzeug.wrappers import Response

from sales_partner_core.baglam import ApiHatasi, oturum_yok
from sales_partner_core.sohbet import ayarlar, gonderici, oturum

KOD_YOLU = "/api/method/cronbi_chat.sso.exchange.issue_code"
SURE = 10
# Kişi başına 10 dakikada 60 istek. Her sayfa yenilemesi bir kod ister.
# Telefonunu ve bilgisayarını birlikte kullanan kişi 20 sınırına takılıyordu.
ISTEK_SINIRI = 60
SINIR_SURESI = 600
KOD_DESENI = re.compile(r"[A-Za-z0-9_-]{43}")


def sayac_adi(kisi: str) -> str:
    return frappe.cache.make_key(f"sp-sohbet-kod:{kisi}")


def _yanit(durum: int, govde: dict | None = None) -> Response:
    yanit = Response(json.dumps(govde) if govde else None, status=durum)
    if govde:
        yanit.headers["Content-Type"] = "application/json; charset=utf-8"
    yanit.headers["Cache-Control"] = "no-store"
    return yanit


def _kisi() -> str:
    """Oturumdaki kişinin e-postası. Misafir ve kapalı kullanıcı 401 alır."""
    kullanici = frappe.session.user
    kayit = None
    if kullanici and kullanici != "Guest":
        # Sistem işi: yalnız oturumdaki kişinin kendi kaydı okunur.
        kayit = frappe.db.get_value("User", kullanici, ["enabled", "email"], as_dict=True)
    if not kayit or not kayit.enabled:
        raise oturum_yok()
    return kayit.email or kullanici


def _eksik_ayari_bildir() -> None:
    """Ayarı yalnız sistem yöneticisi doldurur. Nedeni de yalnız sistem yöneticisi okur."""
    if frappe.session.user == "Administrator" or "System Manager" in frappe.get_roles():
        raise ApiHatasi(403, "ayar-eksik", "Sohbet bu sitede henüz kurulmadı. “SP Sohbet Ayarlari” kaydını doldurun.")


def _site_yoneticisini_reddet() -> None:
    """Sohbet sitesi `Administrator` hesabına kod vermez. Kişi nedeni görür ve kendi hesabıyla girer."""
    if frappe.session.user == "Administrator":
        raise ApiHatasi(403, "site-yoneticisi", "Bu hesapla sohbete girilmez. Kendi hesabınızla girin.")


def _siniri_denetle(kisi: str) -> None:
    ad = sayac_adi(kisi)
    frappe.cache.set(ad, 0, ex=SINIR_SURESI, nx=True)
    if frappe.cache.incrby(ad, 1) > ISTEK_SINIRI:
        raise ApiHatasi(429, "cok-istek", "Çok sık istek gönderdiniz. Birkaç dakika bekleyin.")


def _kod_iste(ayar: dict, eposta: str, panel: str) -> str | None:
    """Sohbet sitesinden kod ister. Kod alınamazsa `None` döner ve kayda yalnız hatanın türü yazılır."""
    try:
        basliklar, govde = oturum.kod_istegi(
            ayar["sohbet_kaynagi"], ayar["imza_key"], eposta, panel, str(uuid.uuid4())
        )
        yanit = requests.post(
            ayar["istek_adresi"] + KOD_YOLU, data=govde, headers=basliklar, timeout=SURE, allow_redirects=False
        )
        if oturum.yanit_karari(yanit.status_code) != oturum.KOD_VAR:
            neden = f"durum {yanit.status_code}"
        else:
            kod = yanit.json()["message"]["code"]
            if isinstance(kod, str) and KOD_DESENI.fullmatch(kod):
                return kod
            neden = "yanıtta geçerli kod yok"
    except (requests.RequestException, ValueError, KeyError, TypeError) as hata:
        # Hatanın metni adres ya da başlık taşıyabilir. Yalnız türü yazılır.
        neden = type(hata).__name__
    frappe.logger("sp_sohbet").warning(f"Sohbet kodu alınamadı: {neden}")
    return None


def kod_ver() -> Response:
    eposta = _kisi()
    ayar = ayarlar.oku()
    if not ayar:
        _eksik_ayari_bildir()
        return _yanit(404)
    # Kod, isteğin geldiği panel adresi için alınır. Sohbet sitesi kodu yalnız o adrese açar.
    panel = oturum.istegin_paneli(ayar["panel_adresleri"], frappe.request.headers.get("Origin"))
    if not panel:
        return _yanit(404)
    _site_yoneticisini_reddet()
    _siniri_denetle(frappe.session.user)
    kod = _kod_iste(ayar, eposta, panel)
    if not kod:
        return _yanit(404)
    # Sohbet sitesi yanıt verdi. Bekleyen bildirim varsa şimdi gönderilir.
    gonderici.bekleyen_varsa_gonder()
    return _yanit(200, {"kod": kod, "adres": ayar["sohbet_adresi"]})
