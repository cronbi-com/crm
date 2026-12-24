"""Sohbet sitesine gidecek olayın gövdesi ve yanıt kararı. Bu dosya Frappe'yi içe aktarmaz.

Alan adları İngilizcedir, çünkü sohbet sitesinin sözleşmesi öyledir. Sözleşme sohbet deposundaki
`docs/KOPRU.md` belgesindedir.
"""

from __future__ import annotations

import json
import re

OLAY_TURLERI = (
    "ticket.created",
    "ticket.customer_message",
    "ticket.agent_reply",
    "ticket.assigned",
    "ticket.status_changed",
)
# Sohbet sitesi 1500 karakterden uzun metni keser. Gövde sınırı 64 KB'tır.
EN_UZUN_METIN = 1500
EN_BUYUK_GOVDE = 64 * 1024

BITTI = "bitti"
YENIDEN = "yeniden"
BIRAK = "birak"

# Bu yanıtlar yeniden denense de değişmez: gövde bozuktur ya da kanal tanımlı değildir.
_KALICI_HATALAR = (400, 413, 422)
_ADRES = re.compile(r"[^\s<>()\[\],;:\"'@]+@[^\s<>()\[\],;:\"'@]+")


def adresleri_gizle(metin: str) -> str:
    """Müşterinin adresi sohbete gitmez. Adres alıntıda, imzada ve konuda da geçebilir."""
    return _ADRES.sub("[e-posta adresi]", metin)


def olay_govdesi(
    tur: str,
    proje: str,
    talep: dict,
    olay_kimligi: str,
    zaman: str,
    musteri: str | None = None,
    yapan: str | None = None,
    sorumlu: str | None = None,
    metin: str | None = None,
) -> dict:
    """Olayın gövdesini üretir. Eksik ya da bilinmeyen değer `ValueError` verir."""
    if tur not in OLAY_TURLERI:
        raise ValueError(f"Bilinmeyen olay türü: {tur}")
    if not proje or not olay_kimligi:
        raise ValueError("Proje ve olay kimliği zorunludur.")
    for alan in ("kod", "konu", "adres"):
        if not str(talep.get(alan) or "").strip():
            raise ValueError(f"Talebin {alan} alanı boş.")

    govde: dict = {
        "event_id": olay_kimligi,
        "type": tur,
        "project": proje,
        "occurred_at": zaman,
        "ticket": {
            "code": talep["kod"],
            "subject": adresleri_gizle(talep["konu"]),
            "status": talep.get("durum") or "",
            "url": talep["adres"],
        },
    }
    for alan, ad in (("customer", musteri), ("actor", yapan), ("assignee", sorumlu)):
        if ad and ad.strip():
            govde[alan] = {"name": adresleri_gizle(ad.strip())}
    if metin and metin.strip():
        govde["text"] = adresleri_gizle(metin.strip())[:EN_UZUN_METIN]
    return govde


def govde_baytlari(govde: dict) -> bytes:
    """Gövdeyi imzalanacak ve gönderilecek baytlara çevirir. İmza bu baytlar üzerinden hesaplanır."""
    return json.dumps(govde, ensure_ascii=False, sort_keys=True).encode("utf-8")


def yanit_karari(durum_kodu: int | None) -> str:
    """Sohbet sitesinin yanıtına göre gönderici ne yapar?

    `None`, yanıtın hiç gelmediğini gösterir. Örneğin bağlantı kurulamamıştır.
    """
    if durum_kodu is not None and 200 <= durum_kodu < 300:
        return BITTI
    if durum_kodu in _KALICI_HATALAR:
        return BIRAK
    return YENIDEN
