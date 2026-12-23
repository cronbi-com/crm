"""Frappe'nin kendi asistanı (Flow) için araçlar. Bu dosya yalnız Frappe 16'da yüklenir.

Frappe 16.60 ve sonrası `flow_tools` kancasındaki araçları kaydeder. Frappe 15 bu kancayı okumaz ve bu dosyayı yüklemez.
Uygulamanın başka hiçbir dosyası bu dosyayı içe aktarmaz: böylece Frappe 15'te `frappe.flow` aranmaz.

Kurallar:
- Araç, oturumdaki kullanıcının adıyla çalışır. Flow aracı çağırmadan önce kullanıcıyı oturum sahibi yapar.
- Araç bu uygulamanın kendi iş kuralını çağırır. Rol, proje yalıtımı ve yazma izni o kuraldadır.
- Yazan araç insan onayı olmadan çalışmaz. Flow'un varsayılan "Auto" kipinde onayı yardımcı bir model verir.
  Bu yeterli değildir. Yazan araç `needs_user=True` ile kaydedilir ve ayrıca oturumun kipine bakar:
  kip "Ask" değilse araç yazmaz ve nedenini söyler.
- Araçlar varsayılan asistana kendiliğinden takılmaz. Sistem yöneticisi araçları masaüstünde bir "Flow Agent" kaydına ekler.
"""

# Bu dosyada `from __future__ import annotations` yoktur: Flow araç şemasını gerçek tür bilgisinden kurar.
from typing import Annotated

import frappe
from frappe.flow import ToolContext, tool

from sales_partner_core.asistan import kurallar
from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.crm import arama, kayitlar
from sales_partner_core.crm.yetki import crm_baglami

# İnsanın her yazma işini kendisi onayladığı oturum kipi.
INSAN_ONAYI_KIPI = "Ask"
ONAY_GEREKLI = "Bu işlem yalnız sizin onayınızla yapılır. Asistan oturumunu “Ask” kipinde açın ve işlemi onaylayın."
SALT_OKUNUR = "Bu oturum salt okunurdur. Kayıt değiştirilemez."


def oturum_kipi(ctx):
    """Flow oturumunun onay kipi: `Ask`, `Auto` ya da `Auto-approve`. Okunamazsa `None` döner ve yazma reddedilir."""
    oturum = getattr(ctx, "session_id", None)
    return frappe.db.get_value("Flow Session", oturum, "approval_mode") if oturum else None


def yazma_engeli(ctx):
    """Yazan araç çalışabilir mi? Çalışamazsa kullanıcıya gösterilecek cümleyi döner."""
    if getattr(ctx, "read_only", False):
        return SALT_OKUNUR
    if oturum_kipi(ctx) != INSAN_ONAYI_KIPI:
        return ONAY_GEREKLI
    return None


def _calistir(is_) -> dict:
    """İşi oturumdaki kullanıcının bağlamıyla çalıştırır. İş kuralının hatası cümle olarak döner."""
    try:
        return is_(crm_baglami())
    except ApiHatasi as hata:
        return {"hata": hata.mesaj, "kod": hata.kod}


@tool(name="crm_ara")
def crm_ara(sorgu: Annotated[str, "Aranacak ad, kurum adı ya da kayıt kodu"], *, ctx: ToolContext) -> dict:
    """CRM kayıtlarında arar: aday, fırsat, kişi ve kurum. Yalnız kullanıcının kendi projesinde görebildiği kayıtlar döner."""
    return _calistir(lambda b: arama.ara(b, sorgu))


@tool(name="hakedis_sor")
def hakedis_sor(soru: Annotated[str, "Hakediş, seviye, ödeme ya da karar hakkında soru"], *, ctx: ToolContext) -> dict:
    """Hakediş sorusunu bu uygulamanın kurallarıyla yanıtlar. Cevap kullanıcının rolüne ve projesine göre hesaplanır. Kayıt değiştirmez."""

    def is_(b):
        cevap = kurallar.cevapla(b, soru, "sor", kurallar.soru_kapsami(b, {}))
        return {"cevap": cevap["cevap"], "kaynaklar": cevap["kaynaklar"], "uretim": "kural"}

    return _calistir(is_)


@tool(
    name="crm_not_ekle",
    requires_confirmation=True,
    needs_user=True,
    # Onay ekranı kaydın türünü, kodunu ve notun tamamını gösterir. Kullanıcı görmediği metni onaylamaz.
    confirm_prompt=lambda girdi: f"{girdi.get('kayit_turu')} kaydı “{girdi.get('kayit_kodu')}”: şu not eklensin mi? {str(girdi.get('metin'))[:1000]}",
)
def crm_not_ekle(
    kayit_turu: Annotated[str, "Kaydın türü: aday, firsat, kisi ya da kurum"],
    kayit_kodu: Annotated[str, "Kaydın kodu"],
    metin: Annotated[str, "Notun metni. En çok 1000 harf."],
    *,
    ctx: ToolContext,
) -> dict:
    """Bir CRM kaydına not ekler. Kullanıcı onay vermeden çalışmaz. Kullanıcının o kayda yazma izni olmalıdır."""
    engel = yazma_engeli(ctx)
    if engel:
        return {"hata": engel, "kod": "onay-gerekli"}
    return _calistir(lambda b: kayitlar.not_ekle(b, {"kayit_turu": kayit_turu, "kayit_kodu": kayit_kodu, "metin": metin}))


ARACLAR = ("crm_ara", "hakedis_sor", "crm_not_ekle")
YAZAN_ARACLAR = ("crm_not_ekle",)
