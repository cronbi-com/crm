"""Yardım ekranının iletişim kişileri.

Kural frontend'in örnek API'sindeki kuraldır. Kaynak: `src/baglanti/api/mock/yardim.ts`.
- Oturumu açık her rol okur. Kişiler oturumdaki projenin kişileridir.
- Liste her zaman üç kişi taşır. Sıra sabittir: muhasebe, operasyon ve işletme sahibi.
- Adresleri işletme sahibi “Yardım ekranındaki kişiler” ayarında girer. Değerler projenin e-posta ayarı kaydında durur.
- Adresi girilmemiş kişide `eposta` boştur. Cümle adresin girilmediğini ve adresi kimin gireceğini söyler.

Bu dosyada ad ve adres yoktur. Örnek adresler yalnız örnek veridedir: `crm/tohum.py`.
Ayar kaydı olmayan proje üç kişiyi de "girilmedi" diye döner. Canlı site hiçbir örnek adres göstermez.
Uç yalnız okur. Ayar kaydı yoksa kayıt açmaz.
"""

import frappe

from sales_partner_core.baglam import Baglam

AYAR_TABLOSU = "SP Eposta Ayarlari"
# Kişilerin ekrandaki sırası ve adı girilmemişse konuya bakan ekibin adı.
ROLLER = (
    ("muhasebe", "muhasebe ekibi"),
    ("operasyon", "operasyon ekibi"),
    ("sahip", "işletme sahibi"),
)
ALANLAR = [f"yardim_{rol}_{ek}" for rol, _ in ROLLER for ek in ("adi", "eposta")]
GIRILMEDI = "Bu e-posta adresi henüz girilmedi. Adresi işletme sahibi girer."
# İşletme sahibi adresi kendisi girer. Cümle ona ekranın adını söyler.
GIRILMEDI_SAHIP = "Bu e-posta adresi henüz girilmedi. Adresi “Yardım ekranındaki kişiler” ekranında girin."


def _deger(ayar, alan: str) -> str | None:
    """Baştaki ve sondaki boşluk atılır. Yalnız boşluk olan değer girilmemiş sayılır."""
    deger = ayar.get(alan) if ayar else None
    return (deger.strip() or None) if isinstance(deger, str) else None


def kisi(b: Baglam, ayar, rol: str, ekip: str) -> dict:
    ad = _deger(ayar, f"yardim_{rol}_adi")
    eposta = _deger(ayar, f"yardim_{rol}_eposta")
    if eposta is None:
        cumle = GIRILMEDI_SAHIP if b.rol == "sahip" else GIRILMEDI
        return {"rol": rol, "ad": ad, "eposta": None, "ayarli": False, "cumle": cumle}
    return {"rol": rol, "ad": ad, "eposta": eposta, "ayarli": True, "cumle": f"Bu konuya {ad or ekip} bakar."}


def yardim_kisileri(b: Baglam) -> dict:
    """Oturumdaki projenin üç iletişim kişisi. Sözleşmedeki `YardimKisileri` gövdesi."""
    # Sistem işi: ayar tablosu iç tablodur, kullanıcıların tabloda izni yoktur.
    # Kayıt adıyla okunur. Ad projenin kodudur ve oturumdan gelir. Başka projenin kaydı okunamaz.
    # Yanıta yalnız altı yardım alanı çıkar. Gönderim ayarı ve anahtar çıkmaz.
    ayar = frappe.db.get_value(AYAR_TABLOSU, b.proje, ALANLAR, as_dict=True) if b.proje else None
    return {"kisiler": [kisi(b, ayar, rol, ekip) for rol, ekip in ROLLER]}
