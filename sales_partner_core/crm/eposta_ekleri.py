"""E-postanın CC ve BCC adresleri ile dosya ekleri.

Tanıtım, teklif ve kısa e-posta aynı kuralları kullanır:
- Kullanıcı yalnız e-postanın bağlı olduğu kaydın dosyasını ekler. Göremediği dosya bulunamadı sayılır.
- Abonelikten çıkan ya da aranmak istemeyen adres CC ve BCC satırına yazılamaz.
- BCC adresi hiçbir iletinin başlığında görünmez.
"""

import json
import re

import frappe
from frappe.utils import validate_email_address

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import ekler as dosyalar
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.yetki import kullanicinin_projesi

EN_COK_ADRES = 10
EN_COK_EK = 5
EN_BUYUK_TOPLAM = 10 * 1024 * 1024
# Tek ve yalın adres. Boşluk, satır sonu, virgül ve köşeli işaret yoktur. Böylece başlığa yeni satır giremez.
ADRES = re.compile(r"[^\s@<>()\[\],;:\"\\]+@[^\s@<>()\[\],;:\"\\]+\.[^\s@<>()\[\],;:\"\\]+")
ISTEMIYOR = "Alıcı e-posta almak istemiyor. E-posta gönderilmedi."


def _hata(mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, "alan-gecersiz", mesaj)


def _liste(gelen, haric: set[str]) -> list[str]:
    """Adresleri denetler. `haric` kümesindeki ve ikinci kez yazılan adres atılır."""
    if gelen is None:
        return []
    if not isinstance(gelen, list) or not all(isinstance(adres, str) for adres in gelen):
        raise _hata("E-posta adresleri okunamadı. Sayfayı yeniden açın.")
    if len(gelen) > EN_COK_ADRES:
        raise _hata(f"Bir satıra en çok {EN_COK_ADRES} adres yazın.")
    sonuc = []
    for adres in gelen:
        if len(adres) > 140 or not ADRES.fullmatch(adres) or not validate_email_address(adres):
            raise _hata(f"“{adres[:60]}” geçerli bir e-posta adresi değil. Adresi düzeltin.")
        if adres.lower() not in haric:
            haric.add(adres.lower())
            sonuc.append(adres)
    return sonuc


def adresler(govde: dict, alici: str = "") -> tuple[list[str], list[str]]:
    """CC ve BCC adresleri. Alıcının kendisi ve iki satırda da yazan adres bir kez kalır."""
    gorulen = {alici.lower()}
    return _liste(govde.get("cc"), gorulen), _liste(govde.get("bcc"), gorulen)


def abonelikten_cikanlar(adresler_: list[str], belge_turu: str, belge_adi: str) -> set[str]:
    """Bu adreslerden abonelikten çıkanlar, küçük harfle. Kural Frappe kuyruğunun kuralıdır."""
    if not adresler_:
        return set()
    # Sistem işi: kullanıcının bu tabloda izni yoktur. Yalnız kendi yazdığı adresin durumu okunur.
    satirlar = frappe.get_all(
        "Email Unsubscribe",
        filters={"email": ["in", adresler_]},
        fields=["email", "global_unsubscribe", "reference_doctype", "reference_name"],
    )
    return {
        s.email.lower()
        for s in satirlar
        if s.global_unsubscribe or (s.reference_doctype, str(s.reference_name)) == (belge_turu, str(belge_adi))
    }


def istemeyeni_reddet(b: Baglam, adresler_: list[str], belge_turu: str, belge_adi: str) -> None:
    """E-posta almak istemeyen adres varsa hata verir. Aramayın kaydı yalnız kullanıcının projesinde aranır."""
    if not adresler_:
        return
    istemeyen = abonelikten_cikanlar(adresler_, belge_turu, belge_adi)
    # Sistem işi: başka temsilcinin kaydı da sayılır. Yanıtta kaydın kendisi görünmez.
    adaylar = frappe.get_all(
        "CRM Lead", filters={"email": ["in", adresler_], "sp_arama": "aramayin"}, fields=["email", "lead_owner"]
    )
    istemeyen |= {a.email.lower() for a in adaylar if kullanicinin_projesi(a.lead_owner) == b.proje}
    for adres in adresler_:
        if adres.lower() in istemeyen:
            raise _hata(f"Bu adres e-posta almak istemiyor: {adres}. Adresi çıkarın.")


def dosyalari_bul(d: Depo, kayit_turu: str, kayit_kodu: str, gelen) -> list:
    """Seçilen dosyalar. Görülmeyen dosya 404, başka kaydın dosyası 400 verir."""
    if gelen is None:
        return []
    if not isinstance(gelen, list) or not all(isinstance(kod, str) for kod in gelen):
        raise _hata("Dosyalar okunamadı. Sayfayı yeniden açın.")
    kodlar = list(dict.fromkeys(gelen))
    if len(kodlar) > EN_COK_EK:
        raise _hata(f"En çok {EN_COK_EK} dosya ekleyebilirsiniz.")
    secilen = []
    for kod in kodlar:
        satir, kayit = dosyalar.gorunen_ek(d, kod)
        if (kayit["tur"], kayit["kod"]) != (kayit_turu, kayit_kodu):
            raise _hata("Yalnız bu kaydın dosyalarını ekleyebilirsiniz.")
        secilen.append(satir)
    if sum(int(s.boyut or 0) for s in secilen) > EN_BUYUK_TOPLAM:
        raise _hata("Dosyaların toplamı en çok 10 MB olabilir.")
    return secilen


def duran_dosyalar(d: Depo, kayit_turu: str, kayit_kodu: str, kodlar) -> list[str]:
    """Taslaktaki dosyalardan hâlâ eklenebilenler. Silinen dosya taslağı kilitlemez."""
    kalan = []
    for kod in kodlar if isinstance(kodlar, list) else []:
        try:
            dosyalari_bul(d, kayit_turu, kayit_kodu, [kod])
        except ApiHatasi:
            continue
        kalan.append(kod)
    return kalan


def onizleme_satirlari(secilen: list) -> list[dict]:
    return [
        {"ad": s.ad, "tur": s.tur, "aciklama": dosyalar.boyut_cumlesi(int(s.boyut or 0))} for s in secilen
    ]


def icerikler(gonderim) -> list[tuple[str, bytes, str]]:
    """Gönderimin dosyaları: ad, baytlar ve tür. Dosya bu arada silindiyse 404 verir.

    Sistem işi: dosyayı gönderen kullanıcı ekledi. Yetki gönderim kaydı açılırken denetlendi.
    """
    sonuc = []
    for kod in json.loads(gonderim.ekler or "[]"):
        s = frappe.db.get_value(
            dosyalar.TABLO,
            {"name": kod, "belge_turu": gonderim.belge_turu, "belge_adi": gonderim.belge_adi},
            ["ad", "tur", "dosya"],
            as_dict=True,
        )
        if not s or not frappe.db.exists("File", s.dosya):
            raise kayit_yok()
        icerik = frappe.get_doc("File", s.dosya).get_content()
        sonuc.append((s.ad, icerik if isinstance(icerik, bytes) else icerik.encode("utf-8"), s.tur))
    return sonuc
