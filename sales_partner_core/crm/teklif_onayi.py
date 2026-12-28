"""Müşterinin açık teklif sayfası: belgeyi okuma, ilk açılma bildirimi ve onay.

Kural:
- Müşteri belgeyi ve tutarı görür. Onay ayrı bir adımdadır ve yalnız `POST` isteğiyle yazılır.
  Tarayıcının, posta kutusunun ya da önizleme robotunun `GET` isteği teklifi onaylamaz.
- Onay bir kez işlenir. Aynı isteğin tekrarı aynı yanıtı alır, yeni kayıt ve bildirim yazmaz.
- İki istek aynı anda gelirse ikincisi teklifin kilidini bekler. Sonra teklifi onaylanmış görür.
- Müşterinin ekranındaki belge eskiyse onay yazılmaz. Müşteri önce yeni belgeyi okur.
- İptal edilen ve süresi dolan bağlantı 404 alır. Okuma ve onay aynı istek sınırına girer.
- Sayfanın ilk açılması ve onay fırsatın sorumlusuna bildirilir. Açılmanın yalnız zamanı saklanır.
  Müşterinin adresi ve cihazı saklanmaz. Robotun ve CRM ekibinin isteği açılma sayılmaz.
- Onay fırsatı değiştirmez. Fırsatın sorumlusu teklif sayfasında karar verir: `teklif_islemleri.firsata_isle`.
"""

import hashlib
import hmac
import re

import frappe
from frappe.utils import escape_html

from sales_partner_core.baglam import ApiHatasi, varsayilan_proje
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm import bildirim, eposta, eposta_sablonu, randevu, teklif
from sales_partner_core.crm.denetim import TABLO as DENETIM_TABLOSU
from sales_partner_core.crm.depo import bugun, gun, simdi
from sales_partner_core.crm.kayitlar import MUSTERI_TEKLIF_ONAYI
from sales_partner_core.crm.teklif_baglantisi import TABLO, baglanti_cumlesi, satir_oku, sayacla
from sales_partner_core.crm.yetki import crm_baglami

TEKLIF = "SP CRM Teklif"
# Paylaşılan taslak da onaylanır: kullanıcı bağlantıyı müşteriye kendisi verir.
ONAYLANABILIR = ("taslak", "gonderildi")
# Bağlantının önizlemesini hazırlayan programlar. Ad yalnız o anda okunur, saklanmaz.
ROBOTLAR = re.compile(r"bot|crawl|spider|preview|externalhit|whatsapp|slack|skype|telegram|curl|wget|python|scan", re.IGNORECASE)


def teklif_degisti() -> ApiHatasi:
    return ApiHatasi(409, "teklif-degisti", "Teklif değişti. Yeni teklifi okuyun ve yeniden onaylayın.")


def belge_surumu(belge_html: str | None) -> str:
    """Müşterinin okuduğu belgenin kısa özeti. Onay bu değerle gelir."""
    return hashlib.sha256((belge_html or "").encode("utf-8")).hexdigest()[:16]


def _ekipten_mi() -> bool:
    """İsteği CRM ekibinden biri mi yaptı? Pazaryerinde oturum açmış müşteri ekipten sayılmaz."""
    if frappe.session.user == "Guest":
        return False
    try:
        crm_baglami()
    except (ApiHatasi, frappe.PermissionError):
        frappe.clear_messages()
        return False
    return True


# --- Okuma -------------------------------------------------------------------------


def _teklif_oku(kod: str, kilitle: bool = False):
    # Açık uç: teklifin kodu geçerli bağlantıdan gelir. Alan listesi yanıta çıkmaz.
    return frappe.db.get_value(
        TEKLIF, kod, ["name", "durum", "para_birimi", "kur", "firsat"], as_dict=True, for_update=kilitle
    )


def _hesap(t) -> dict:
    return teklif.hesapla(teklif.kalemleri_oku([t.name]).get(t.name, []), t.para_birimi, float(t.kur or 1))


def _onay(s, t, hesap: dict) -> dict:
    if t.durum in ONAYLANABILIR:
        durum, cumle = "bekliyor", "Onayınız teklifi hazırlayan ekibe iletilir. Bu onay ödeme değildir."
    elif t.durum == "kabul":
        durum = "onaylandi"
        cumle = f"Bu teklifi {gun_metni(gun(s.onay_zamani))} günü onayladınız." if s.onay_zamani else "Bu teklif onaylandı."
    else:
        durum, cumle = "kapali", "Bu teklif kapandı. Teklifi gönderen kişiden yeni teklif isteyin."
    return {
        "durum": durum,
        "cumle": cumle,
        "toplam_cumlesi": f"Teklifin KDV dahil toplamı {eposta.para(hesap['genel_toplam'], hesap['para_birimi'])}.",
        "belge_surumu": belge_surumu(s.belge_html),
    }


def _yanit(s, t) -> dict:
    return {
        "belge_html": s.belge_html or "",
        "cumle": baglanti_cumlesi(gun(s.bitis_tarihi)),
        "onay": _onay(s, t, _hesap(t)),
    }


def acik_teklif(belirtec: str) -> dict:
    """Web bağlantısıyla teklif belgesini ve onay bilgisini verir. Oturum istemez."""

    def is_():
        s = satir_oku(belirtec)
        _acilmayi_yaz(s)
        return _yanit(s, _teklif_oku(s.teklif))

    return sayacla(is_)


# --- Yazma -------------------------------------------------------------------------


def _sorumlu(firsat: str | None) -> str | None:
    return frappe.db.get_value("CRM Deal", firsat, "deal_owner") if firsat else None


def _bildir(s, t, cumle: str, olay: str) -> None:
    alici = _sorumlu(t.firsat) or s.olusturan
    if alici and frappe.db.exists("User", {"name": alici, "enabled": 1}):
        # Tekrarı `kaynak` alanı önler. Aynı anda gelen iki istek tek bildirim yazar.
        bildirim.bildirim_yaz(alici, "teklif", cumle, "teklif", t.name, kaynak=f"teklif-{olay}:{s.name}")


def _acilmayi_yaz(s) -> None:
    if s.ilk_acilma or ROBOTLAR.search(frappe.get_request_header("User-Agent") or "") or _ekipten_mi():
        return
    # `modified` değişmez. Müşterinin okuması kaydı düzenlemek değildir.
    frappe.db.set_value(TABLO, s.name, "ilk_acilma", simdi(), update_modified=False)
    _bildir(s, _teklif_oku(s.teklif), f"Müşteri {s.teklif} numaralı teklifin sayfasını ilk kez açtı.", "acildi")
    # Frappe `GET` isteğinin yazdıklarını bu bayrak olmadan geri alır.
    frappe.local.flags.commit = True


def onayla(belirtec: str, gelen_surum) -> dict:
    """Müşterinin onayını yazar. Yanıt açık teklifin yeni hâlidir."""

    def is_():
        kod = satir_oku(belirtec).teklif
        if _ekipten_mi():
            raise ApiHatasi(403, "ekip-onaylayamaz", "Bu sayfayı müşteriniz onaylar. Siz durumu teklif sayfasından değiştirin.")
        # Önce teklif, sonra bağlantı kilitlenir. Teklifi düzenleyen istek de aynı sırayı izler.
        t = _teklif_oku(kod, kilitle=True)
        s = satir_oku(belirtec, kilitle=True)
        if t.durum == "kabul":
            return _yanit(s, t)
        if t.durum not in ONAYLANABILIR:
            raise ApiHatasi(409, "teklif-kapandi", "Bu teklif kapandı. Teklifi gönderen kişiden yeni teklif isteyin.")
        if not isinstance(gelen_surum, str) or not hmac.compare_digest(gelen_surum.encode(), belge_surumu(s.belge_html).encode()):
            raise teklif_degisti()
        _onayi_yaz(s, t)
        return _yanit(satir_oku(belirtec), _teklif_oku(kod))

    return sayacla(is_)


def _onayi_yaz(s, t) -> None:
    belge = frappe.get_doc(TEKLIF, t.name)
    belge.durum = "kabul"
    # Açık uç: yetkiyi belirteç verir. Belirteç yalnız bu teklifin durumunu değiştirir.
    belge.save(ignore_permissions=True)
    frappe.db.set_value(TABLO, s.name, "onay_zamani", simdi(), update_modified=False)
    cumle = f"Müşteri {t.name} numaralı teklifi web sayfasından onayladı."
    if t.firsat:
        frappe.get_doc(
            {
                "doctype": "SP CRM Hareket",
                "kayit_turu": "firsat",
                "belge_turu": "CRM Deal",
                "belge_adi": t.firsat,
                "tur": "teklif",
                "ek": MUSTERI_TEKLIF_ONAYI,
                # Alan kullanıcı ister. Olayı müşteri yaptı, kaydın sorumlusu yazılır.
                "yapan": _sorumlu(t.firsat) or s.olusturan,
                "tarih": bugun(),
            }
        ).insert(ignore_permissions=True)
    frappe.get_doc(
        {
            "doctype": DENETIM_TABLOSU,
            "zaman": simdi(),
            "kullanici": "Guest",
            "yapan_adi": "Müşteri",
            "proje": _proje(s),
            "eylem": "kayit-degisikligi",
            "cumle": cumle,
            "kayit_kodu": t.name,
            "kayit_adi": f"{t.name} numaralı teklif",
        }
    ).insert(ignore_permissions=True)
    _bildir(s, t, cumle, "onaylandi")


def _proje(s) -> str | None:
    """Bağlantıyı oluşturan kişinin projesi. Teklif o projenin teklifidir."""
    # Sistem işi: profil tablosu iç eşlemedir. Yalnız proje okunur.
    return frappe.db.get_value("SP Kullanici Profili", {"kullanici": s.olusturan}, "proje") or varsayilan_proje()


# --- Sayfalar ----------------------------------------------------------------------

CUBUK_STILI = """
.onay-cubugu{position:sticky;bottom:0;display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;justify-content:center;padding:12px 24px max(12px,env(safe-area-inset-bottom));background:%(yuzey)s;color:%(murekkep)s;box-shadow:0 -2px 12px rgba(0,0,0,.16);font:400 18px/1.4 Roboto,system-ui,Arial,sans-serif}
.onay-cubugu p{margin:0}
.onay-cubugu a{display:inline-flex;align-items:center;min-height:48px;padding:0 24px;border-radius:8px;background:%(yesil)s;color:#fff;font-weight:700;text-decoration:none}
.onay-cubugu a:hover,.onay-cubugu a:focus-visible{text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:4px}
.onay-cubugu a:focus{outline:0}
@media (max-device-width:700px){.onay-cubugu{font-size:42px}.onay-cubugu a{min-height:120px;padding:0 56px;border-radius:20px}}
@media (forced-colors:active){.onay-cubugu a:focus-visible{outline:2px solid CanvasText}}
@media print{.onay-cubugu{display:none}}
"""

SAYFA_STILI = """
<style>.kalemler{margin:0 0 1rem;padding:0;list-style:none}
.kalemler li{display:flex;flex-wrap:wrap;gap:.25rem 1rem;justify-content:space-between;padding:.75rem 0;border-bottom:1px solid var(--sinir)}
.kalemler span{color:var(--soluk)}
.kalemler b{margin-left:auto}</style>
"""


def _bag(belirtec: str, adim: str = "") -> str:
    # Belirteç yalnız adrese güvenli harflerdir. Bu denetim `satir_oku` içindedir.
    return escape_html(f"?yol=teklif/{belirtec}{adim}")


def belge_sayfasi(belirtec: str) -> str:
    """Teklif belgesi ve altındaki onay çubuğu. Çubuk yalnız onay sayfasına götürür, teklifi onaylamaz."""
    veri = acik_teklif(belirtec)
    onay = veri["onay"]
    renk = eposta_sablonu.renkler({"proje": eposta.metin_projesi(_proje(satir_oku(belirtec)))})
    if onay["durum"] == "bekliyor":
        govde = f'<p>{escape_html(onay["toplam_cumlesi"])}</p><a href="{_bag(belirtec, "/onay")}">Teklifi onaylayın</a>'
    else:
        govde = f"<p>{escape_html(onay['cumle'])}</p>"
    cubuk = f'<style>{CUBUK_STILI % renk}</style><div class="onay-cubugu">{govde}</div>'
    # Belge A4 genişliğinde çizilir. Telefon bu değerle sayfanın tamamını ekrana sığdırır.
    belge = veri["belge_html"].replace('content="width=device-width, initial-scale=1"', 'content="width=794"', 1)
    govde, kapanis, son = belge.rpartition("</body>")
    return f"{govde}{cubuk}{kapanis}{son}" if kapanis else belge + cubuk


BASLIKLAR = {"bekliyor": "Teklifi onaylayın", "onaylandi": "Teklif onaylandı", "kapali": "Teklif kapandı"}


def onay_sayfasi(belirtec: str, uyari: str | None = None, csrf: str | None = None) -> str:
    """Müşterinin ikinci adımı: kalemler, toplam ve onay düğmesi. Sayfa telefonda da okunur."""
    onay = acik_teklif(belirtec)["onay"]
    s = satir_oku(belirtec)
    hesap = _hesap(_teklif_oku(s.teklif))
    # Marka, belgedeki markayla aynıdır.
    kol = eposta.metin_projesi(_proje(s))
    baslik = BASLIKLAR[onay["durum"]]
    kalemler = "".join(
        f"<li>{escape_html(k['urun_adi'])} <span>{k['miktar']} adet</span> <b>{eposta.para(k['toplam'], hesap['para_birimi'])}</b></li>"
        for k in hesap["kalemler"]
    )
    parcalar = [
        SAYFA_STILI,
        f'<p class="marka">{escape_html(eposta_sablonu.marka(kol))}</p><h1>{baslik}</h1>',
        f'<p class="uyari" role="alert">{escape_html(uyari)}</p>' if uyari else "",
        f"<p>Teklif numarası: {escape_html(s.teklif)}</p>",
        f'<ul class="kalemler" aria-label="Teklifteki ürünler">{kalemler}</ul>',
        f'<p class="buyuk">{escape_html(onay["toplam_cumlesi"])}</p>',
        f"<p>{escape_html(onay['cumle'])}</p>",
    ]
    if onay["durum"] == "bekliyor" and _ekipten_mi():
        parcalar.append("<p>Onay düğmesini yalnız müşteriniz görür.</p>")
    elif onay["durum"] == "bekliyor":
        # Pazaryerinde oturumu açık olan müşteride Frappe bu belirteci ister.
        gizli = f'<input type="hidden" name="csrf_token" value="{escape_html(csrf)}">' if csrf else ""
        parcalar.append(
            f'<form method="post" action="{_bag(belirtec, "/onay")}">{gizli}'
            f'<input type="hidden" name="belge_surumu" value="{onay["belge_surumu"]}">'
            '<button class="dugme birincil" type="submit">Evet, teklifi onaylıyorum</button></form>'
        )
    parcalar.append(f'<a class="dugme" href="{_bag(belirtec)}">Teklif belgesini açın</a>')
    return randevu._belge(kol, baslik, "".join(parcalar))
