"""Sohbet tek oturumu: giriş yapmış kişi için sohbet sitesinden tek kullanımlık kod isteği.

Bu dosya Frappe'yi içe aktarmaz. Kuralların tamamı sohbet deposundaki `docs/TEK-OTURUM.md`
belgesindedir. Kod 60 saniye geçerlidir ve bir kez kullanılır. CRM sitesi kodu tarayıcıya yalnız
bir yanıtın gövdesinde verir. Kod adrese, günlüğe ve kayda yazılmaz.
"""

from __future__ import annotations

import json
from urllib.parse import urlparse

from sales_partner_core.sohbet import imza

AMAC = "sso.issue"
KOD_VAR = "kod-var"
# Sohbet sitesi kodu vermezse panel sohbeti gizler. Panel hata ekranı göstermez.
SOHBETI_GIZLE = "sohbeti-gizle"


# Şifresiz adres yalnız geliştirici bilgisayarında kabul edilir.
YEREL_ADLAR = ("localhost", "127.0.0.1", "host.docker.internal")


def site_adresi(deger: str) -> str:
    """Site adresini denetler ve sade biçimde döner. Yol, sorgu ve kullanıcı bilgisi taşıyan adres `ValueError` verir."""
    adres = urlparse((deger or "").strip())
    ad = adres.hostname or ""
    yerel = ad in YEREL_ADLAR or ad.endswith(".localhost")
    if not ad or not (adres.scheme == "https" or (adres.scheme == "http" and yerel)):
        raise ValueError("Adres https ile başlamalı.")
    if adres.path not in ("", "/") or adres.query or adres.fragment or adres.username or adres.password:
        raise ValueError("Adres yalnız site adını taşımalı.")
    return f"{adres.scheme}://{adres.netloc}".lower()


def panel_adresleri(deger: str | None) -> list[str]:
    """Panelin adresleri. Her satırda bir adres vardır. Aynı adres bir kez döner. Bozuk adres `ValueError` verir."""
    return list(dict.fromkeys(site_adresi(satir) for satir in (deger or "").splitlines() if satir.strip()))


def istegin_paneli(adresler: list[str], kaynak: str | None) -> str | None:
    """İsteğin geldiği panel adresi. Kaynak listede yoksa `None` döner. Kaynak yazılmamışsa ilk adres geçerlidir."""
    if not kaynak:
        return adresler[0] if adresler else None
    return kaynak.lower() if kaynak.lower() in adresler else None


def kod_istegi_govdesi(eposta: str, panel_adresi: str, istek_kimligi: str) -> dict:
    """İsteğin gövdesini üretir. Eksik ya da yanlış değer `ValueError` verir."""
    eposta = (eposta or "").strip().lower()
    if not eposta or not istek_kimligi:
        raise ValueError("E-posta ve istek kimliği zorunludur.")
    adres = urlparse((panel_adresi or "").strip())
    yalniz_site = adres.scheme in ("http", "https") and adres.netloc and adres.path in ("", "/")
    if not yalniz_site or adres.query or adres.fragment:
        raise ValueError("Panel adresi https://panel.ornek.com biçiminde olmalı.")
    return {
        "purpose": AMAC,
        "request_id": istek_kimligi,
        "email": eposta,
        "origin": f"{adres.scheme}://{adres.netloc}".lower(),
    }


def kod_istegi(
    kaynak: str, imza_key: str, eposta: str, panel_adresi: str, istek_kimligi: str, simdi: float | None = None
) -> tuple[dict[str, str], bytes]:
    """Sohbet sitesine gidecek isteğin başlıklarını ve gövdesini üretir."""
    govde = json.dumps(kod_istegi_govdesi(eposta, panel_adresi, istek_kimligi), ensure_ascii=False).encode("utf-8")
    return imza.istek_basliklari(kaynak, imza_key, istek_kimligi, govde, simdi=simdi), govde


def yanit_karari(durum_kodu: int | None) -> str:
    """Kod yalnız 200 yanıtında vardır. Öteki her durumda panel sohbeti gizler."""
    return KOD_VAR if durum_kodu == 200 else SOHBETI_GIZLE
