"""Özelliklerin yapay zekâya açılan tek kapısı.

Özellik model adı ve anahtar bilmez. Özellik bir kademe ister: `hizli`, `dengeli` ya da `guclu`.
Hazır anahtar yoksa ya da katman kapalıysa işlev cevap dönmez. Özellik o zaman etiketli kurallı cevabını verir.
Kurallı ya da örnek cevap hiçbir zaman yapay zekâ cevabı gibi sunulmaz.

Çağıran, bekleyen yazısı olmayan bir işlemde çağırmalıdır. Depo durum ve kullanım yazılarını hemen kesinleştirir.
"""

from __future__ import annotations

import hashlib
from dataclasses import dataclass, replace

import frappe

from sales_partner_core.baglam import Baglam
from sales_partner_core.yapay_zeka.cekirdek import guvenlik, hatalar, havuz, sozler, uyarlayici
from sales_partner_core.yapay_zeka.cekirdek.hatalar import IstekReddedildi, YapayZekaKullanilamaz
from sales_partner_core.yapay_zeka.cekirdek.turler import CagriBaglami, Istek, Yanit
from sales_partner_core.yapay_zeka.depo import FrappeDeposu


@dataclass(frozen=True)
class Sonuc:
    """`yanit` doluysa cevap modelden geldi. Boşsa `kod` ve `cumle` nedenini söyler."""

    yanit: Yanit | None
    kod: str | None = None
    cumle: str | None = None

    @property
    def canli(self) -> bool:
        return self.yanit is not None


def tasiyici():
    """Sağlayıcıya giden taşıyıcı. `None` dönerse havuz `requests` ile çalışan taşıyıcıyı kullanır. Testler bu işlevi değiştirir."""
    return None


class EkOkuyanDepo(FrappeDeposu):
    """Yalnız dosya eki okuyabilen sağlayıcıları verir. Ekli istek okuyamayan sağlayıcıya giderse iş orada biterdi."""

    def saglayicilar(self):
        return [ayar for ayar in super().saglayicilar() if uyarlayici.ek_destekler(ayar.api)]


def kullanici_izi(kullanici: str | None) -> str | None:
    """Sağlayıcıya giden kullanıcı izi. E-posta sağlayıcıya gitmez. Tuz sitenin şifreleme anahtarından türer."""
    secret_kaynak = str(frappe.conf.get("encryption_key") or frappe.local.site)
    # Şifreleme anahtarının kendisi kullanılmaz. Ondan türeyen ayrı bir tuz kullanılır.
    secret_tuz = hashlib.sha256(f"yz-kullanici-izi:{secret_kaynak}".encode()).hexdigest()
    return guvenlik.kullanici_izi(kullanici, secret_tuz)


def calistir(b: Baglam, ozellik: str, kademe: str, istek: Istek, ayar: havuz.HavuzAyari | None = None) -> Sonuc:
    """İsteği modele gönderir. Model yanıt veremezse nedenini döner, hata vermez."""
    baglam = CagriBaglami(proje=b.proje, kullanici=b.kullanici, ozellik=ozellik)
    istek = replace(istek, kullanici_izi=kullanici_izi(b.kullanici))
    depo = EkOkuyanDepo() if any(m.ekler for m in istek.mesajlar) else FrappeDeposu()
    try:
        return Sonuc(yanit=havuz.calistir(depo, istek, kademe, baglam, tasiyici=tasiyici(), ayar=ayar))
    except YapayZekaKullanilamaz as kullanilamaz:
        return Sonuc(yanit=None, kod=kullanilamaz.kod, cumle=kullanilamaz.cumle)
    except IstekReddedildi as reddedildi:
        return Sonuc(yanit=None, kod=reddedildi.sinif, cumle=reddedildi.cumle)
    except Exception:  # noqa: BLE001
        # Bilerek geniş yakalanır: yapay zekâ katmanındaki beklenmeyen bir hata özelliği düşürmemelidir.
        # Özellik kurallı cevabını verir. Hata yutulmaz, hata kaydına yazılır.
        frappe.db.rollback()
        # Kayda değişken değerleri yazılmaz: isteğin içinde müşteri metni vardır. Yalnız hatanın yeri ve türü yazılır.
        frappe.log_error(title="Yapay zekâ çağrısı beklenmeyen hata verdi", message=frappe.get_traceback(with_context=False))
        frappe.db.commit()
        return Sonuc(yanit=None, kod=hatalar.KOD_HEPSI_KULLANILAMAZ, cumle=sozler.KULLANILAMAZ[hatalar.KOD_HEPSI_KULLANILAMAZ])


def kullanilabilirlik(kademe: str = "dengeli") -> havuz.Kullanilabilirlik:
    """Yapay zekâ şu anda kullanılabilir mi? Sağlayıcıya istek göndermez."""
    return havuz.kullanilabilirlik(FrappeDeposu(), kademe)
