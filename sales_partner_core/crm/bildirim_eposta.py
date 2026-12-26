"""Bildirimin e-posta kanalı.

- E-posta yalnız alıcı o bildirim türünde e-postayı açtıysa gider. Kararı `bildirim_tercihi.kanal_acik` verir.
- Gönderim, projenin e-posta ayarını ve gönderen adresini kullanır. Yol CRM e-postasının yoludur: `eposta.py`.
- E-posta isteğin içinde gitmez. İstek kesinleşince arka plan işi e-postayı kuyruğa koyar.
  İş geri alınırsa e-posta da gitmez. İşi kullanıcının hareketi başlatır, zamanlanmış iş yoktur.
- Bir istekte aynı kişiye yazılan bildirimler tek e-postada gider. Örneğin on görevin günü birlikte gelmiş olabilir.
- Aynı bildirim iki kez gitmez. Gönderimin anahtarı ilk bildirimin adıdır: `bildirim:BLD-0001`.
- E-posta ayarı eksikse ya da alıcının hesabı kapalıysa hiçbir şey gönderilmez ve hata çıkmaz.
"""

import html

import frappe
from frappe.utils import now_datetime

from sales_partner_core.baglam import ayni_anda_yazmaya_izin_ver
from sales_partner_core.crm import bildirim_tercihi, eposta
from sales_partner_core.crm.adres import on_yuz_adresi
from sales_partner_core.crm.yetki import kullanicinin_projesi

BILDIRIM_TABLOSU = "SP CRM Bildirim"
BEKLEYENLER = "sp_bildirim_epostalari"
# Bir e-postada yazan bildirim sayısı. Ötekilerin yalnız sayısı yazar.
EN_COK_SATIR = 20
SAYFALAR = {
    "aday": "adaylar",
    "firsat": "firsatlar",
    "kisi": "kisiler",
    "kurum": "kurumlar",
    "teklif": "teklifler",
    "talep": "destek",
}


def sirala(bildirim_adi: str, alici: str) -> None:
    """Bildirimi bu isteğin e-posta listesine ekler. İstek kesinleşince alıcı başına bir iş başlar."""
    bekleyen = getattr(frappe.local, BEKLEYENLER, None)
    if bekleyen is None:
        bekleyen = {}
        setattr(frappe.local, BEKLEYENLER, bekleyen)
        frappe.db.after_commit.add(ise_ver)
        frappe.db.after_rollback.add(_unut)
    bekleyen.setdefault(alici, []).append(bildirim_adi)


def _unut() -> None:
    setattr(frappe.local, BEKLEYENLER, None)


def ise_ver() -> None:
    """İstek kesinleşti. Bekleyen bildirimleri arka plan işine verir."""
    bekleyen = getattr(frappe.local, BEKLEYENLER, None) or {}
    _unut()
    for adlar in bekleyen.values():
        try:
            frappe.enqueue(
                "sales_partner_core.crm.bildirim_eposta.gonder", queue="short", timeout=120, bildirimler=adlar
            )
        except Exception:  # noqa: BLE001 - kullanıcının işi kaydedildi, kuyruğun hatası yanıtı bozmamalıdır
            frappe.logger("sales_partner_core").exception("Bildirim e-postası arka plan işine verilemedi.")


def gonder(bildirimler: list[str]) -> str | None:
    """Arka plan işi. Bildirimleri tek e-postayla kuyruğa koyar. Gönderim kaydının adını döner.

    Tercih, hesap ve ayar yeniden okunur. Kullanıcı arada e-postayı kapattıysa e-posta gitmez.
    """
    ayni_anda_yazmaya_izin_ver()
    # Sistem işi: arka plan işinin oturumu alıcının oturumu değildir. Yalnız alıcının kendi bildirimleri okunur.
    satirlar = frappe.get_all(
        BILDIRIM_TABLOSU,
        filters={"name": ("in", bildirimler)},
        fields=["name", "alici", "tur", "cumle", "kayit_turu", "kayit_kodu"],
        order_by="creation asc, name asc",
        limit=0,
    )
    if not satirlar:
        return None
    alici = satirlar[0].alici
    satirlar = [s for s in satirlar if s.alici == alici and bildirim_tercihi.kanal_acik(alici, s.tur, "eposta")]
    hesap_bilgisi = frappe.db.get_value("User", alici, ["enabled", "email", "full_name"], as_dict=True)
    if not satirlar or not hesap_bilgisi or not hesap_bilgisi.enabled or not hesap_bilgisi.email:
        return None
    proje = kullanicinin_projesi(alici)
    ayar = eposta.ayar_belgesi(proje)
    if not eposta.gonderim_hesabi_hazir(ayar, proje):
        return None
    # Aynı iş iki kez başlarsa ikincisi burada bekler. Sonra ilk işin gönderim kaydını görür ve durur.
    frappe.db.get_value(BILDIRIM_TABLOSU, satirlar[0].name, "name", for_update=True)
    anahtar = f"bildirim:{satirlar[0].name}"
    if frappe.db.exists(eposta.GONDERIM_TABLOSU, {"kullanici": alici, "anahtar": anahtar}):
        return None
    konu, govde_html, duz_metin = icerik(satirlar, hesap_bilgisi.full_name or "", on_yuz_adresi(proje))
    api_yolu = ayar.gonderim_yolu == "mailgun-api"
    kayit = frappe.get_doc(
        {
            "doctype": eposta.GONDERIM_TABLOSU,
            "durum": "kuyrukta",
            "cumle": eposta.KUYRUK_CUMLESI,
            "zaman": now_datetime().replace(microsecond=0),
            "kullanici": alici,
            "anahtar": anahtar,
            "proje": proje,
            "tur": "bildirim",
            "belge_turu": BILDIRIM_TABLOSU,
            "belge_adi": satirlar[0].name,
            "gonderim_yolu": ayar.gonderim_yolu,
            "alici_adresi": hesap_bilgisi.email,
            # Bildirimi sistem gönderir. Gönderen, projenin gönderen adresidir. Olayı yapan kişi değildir.
            "gonderen": f"{ayar.gonderen_adi or ''} <{ayar.gonderen_adresi}>",
            "yanit_adresi": ayar.yanit_adresi or ayar.gonderen_adresi,
            "konu": konu,
            "html": govde_html,
            "duz_metin": duz_metin,
        }
    )
    # İç tablo. Alıcı bildirimin kendisinden gelir.
    kayit.insert(ignore_permissions=True)
    if api_yolu:
        frappe.enqueue(
            "sales_partner_core.crm.eposta.mailgun_ile_gonder",
            queue="short",
            timeout=120,
            enqueue_after_commit=True,
            gonderim=kayit.name,
        )
        return kayit.name
    onizleme = {
        "alici_adresi": kayit.alici_adresi,
        "gonderen": kayit.gonderen,
        "konu": konu,
        "duz_metin": duz_metin,
        "yanit_adresi": kayit.yanit_adresi,
    }
    hesap = eposta.eposta_hesabi(ayar.eposta_hesabi, proje)
    eposta._frappe_kuyruguna_al(kayit, {"onizleme": onizleme, "teklif": None}, hesap, None, govde_html)
    return kayit.name


def icerik(satirlar: list, ad: str, kok: str) -> tuple[str, str, str]:
    """E-postanın konusu, HTML gövdesi ve düz metni. Cümleler uygulamadaki bildirimin cümleleridir."""
    gorunen, kalan = satirlar[:EN_COK_SATIR], len(satirlar) - EN_COK_SATIR
    # Konuda müşteri adı yazmaz. Konu, telefonun kilit ekranında başkasına görünebilir.
    konu = "Yeni bildiriminiz var" if len(satirlar) == 1 else f"{len(satirlar)} yeni bildiriminiz var"
    selam = f"Merhaba {ad}," if ad else "Merhaba,"
    tercih_adresi = f"{kok}/crm/bildirimler"
    kapanis = "Bu e-postayı siz istediniz. E-postaları “Bildirimler” sayfasından kapatabilirsiniz."
    fazlasi = f"Ayrıca {kalan} bildiriminiz daha var." if kalan > 0 else ""

    def adres(s) -> str:
        return f"{kok}/crm/{SAYFALAR[s.kayit_turu]}/{s.kayit_kodu}"

    def baglanti(hedef: str, yazi: str) -> str:
        return f'<a href="{html.escape(hedef)}">{html.escape(yazi)}</a>'

    parcalar = [f"<p>{html.escape(selam)}</p>"]
    parcalar += [f"<p>{html.escape(s.cumle)}<br>{baglanti(adres(s), 'Kaydı açın')}</p>" for s in gorunen]
    if fazlasi:
        parcalar.append(f"<p>{html.escape(fazlasi)}</p>")
    parcalar.append(f"<p>{html.escape(kapanis)}<br>{baglanti(tercih_adresi, 'Bildirimler sayfasını açın')}</p>")
    duz = [selam, *(f"{s.cumle}\n{adres(s)}" for s in gorunen), *([fazlasi] if fazlasi else []), f"{kapanis}\n{tercih_adresi}"]
    return konu, "".join(parcalar), "\n\n".join(duz) + "\n"
