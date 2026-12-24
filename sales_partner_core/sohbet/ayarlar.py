"""“SP Sohbet Ayarlari” kaydını okur. Giriş kodu ucu ve bildirim göndericisi aynı ayarı kullanır."""

from __future__ import annotations

import frappe
from frappe.utils.password import get_decrypted_password

from sales_partner_core.sohbet import oturum

AYAR = "SP Sohbet Ayarlari"


def oku() -> dict | None:
    """Bağlantı ayarları. Zorunlu dört ayardan biri boşsa `None` döner. İç adres isteğe bağlıdır."""
    ayar = frappe.db.get_singles_dict(AYAR)
    sonuc = {ad: ayar.get(ad) for ad in ("sohbet_adresi", "sohbet_kaynagi", "sohbet_panel_adresi")}
    if not all(sonuc.values()):
        return None
    sonuc["imza_key"] = get_decrypted_password(AYAR, AYAR, "sohbet_imza_anahtari", raise_exception=False)
    if not sonuc["imza_key"]:
        return None
    try:
        sonuc["panel_adresleri"] = oturum.panel_adresleri(sonuc.pop("sohbet_panel_adresi"))
    except ValueError:
        return None
    sonuc["istek_adresi"] = ayar.get("sohbet_ic_adresi") or sonuc["sohbet_adresi"]
    return sonuc
