"""Destek yanıtına bağlanan dosyalar.

Dosya önce talebe eklenir (`POST /crm/ekler`). Tür, boyut ve PDF kuralı orada uygulanır.
Yanıt isteği yalnız dosyaların kodunu taşır. Dosya bu talebin dosyası değilse istek reddedilir.
Böylece kullanıcı göremediği bir kaydın dosyasını müşteriye gönderemez.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm.ekler import TABLO, TURLER

EN_COK = 5
# E-posta sağlayıcısı 25 MB kabul eder. Dosya e-postada üçte bir büyür.
TOPLAM_EN_BUYUK = 15 * 1024 * 1024


def yanit_ekleri(belge_turu: str, belge_adi: str, kodlar) -> list:
    """Yanıtla gidecek dosyalar, isteğin sırasıyla. Liste gelmediyse boştur."""
    if kodlar is None:
        return []
    if not isinstance(kodlar, list) or len(kodlar) > EN_COK or not all(isinstance(k, str) and k for k in kodlar):
        raise ApiHatasi(400, "ek-gecersiz", f"Bir yanıta en çok {EN_COK} dosya ekleyebilirsiniz.")
    if not kodlar:
        return []
    # İç tablo. Süzgeç yalnız bu talebin dosyalarını verir. Talep görme kuralından geçti.
    satirlar = {
        s.name: s
        for s in frappe.get_all(
            TABLO,
            filters={"name": ("in", kodlar), "belge_turu": belge_turu, "belge_adi": belge_adi},
            fields=["name", "ad", "dosya", "boyut"],
            limit=EN_COK,
        )
    }
    if any(k not in satirlar for k in kodlar):
        raise ApiHatasi(400, "ek-bulunamadi", "Seçtiğiniz dosya bulunamadı. Dosyayı yeniden ekleyin.")
    secilen = [satirlar[k] for k in dict.fromkeys(kodlar)]
    if sum(int(s.boyut or 0) for s in secilen) > TOPLAM_EN_BUYUK:
        raise ApiHatasi(400, "ek-buyuk", "Dosyalar birlikte en çok 15 MB olabilir.")
    return secilen


def yanita_bagla(iletisim_adi: str, secilen: list) -> list[str]:
    """Dosyaları yanıtın `Communication` kaydına bağlar. Bağlanan `File` kayıtlarının adını döner.

    Diskteki dosya kopyalanmaz. Frappe ortak dosyayı son kaydı silinene kadar tutar.
    """
    adlar = []
    for s in secilen:
        belge = frappe.get_doc(
            {
                "doctype": "File",
                "file_name": s.ad,
                "file_url": frappe.db.get_value("File", s.dosya, "file_url"),
                "is_private": 1,
                "attached_to_doctype": "Communication",
                "attached_to_name": iletisim_adi,
            }
        )
        # Sistem işi: dosya bu talebindir. Rolü ve talebi çağıran denetledi.
        belge.insert(ignore_permissions=True)
        adlar.append(belge.name)
    return adlar


def yanitin_dosyalari(iletisim_adi: str | None) -> list[str]:
    """Yanıta bağlı `File` kayıtlarının adları. Yanıt yeniden gönderilirken aynı dosyalar gider."""
    if not iletisim_adi:
        return []
    # Sistem işi: gönderim kaydının kendi yanıtına bağlı dosyalar okunur.
    return frappe.get_all(
        "File",
        filters={"attached_to_doctype": "Communication", "attached_to_name": iletisim_adi},
        pluck="name",
        order_by="creation asc, name asc",
        limit=EN_COK,
    )


def mailgun_dosyalari(iletisim_adi: str | None) -> list[tuple]:
    """Yanıtın dosyaları, Mailgun isteğinin beklediği biçimde."""
    dosyalar = []
    for ad in yanitin_dosyalari(iletisim_adi):
        belge = frappe.get_doc("File", ad)
        icerik = belge.get_content()
        ham = icerik if isinstance(icerik, bytes) else icerik.encode("utf-8")
        uzanti = belge.file_name.rsplit(".", 1)[-1].lower()
        dosyalar.append(("attachment", (belge.file_name, ham, TURLER.get(uzanti, "application/octet-stream"))))
    return dosyalar
