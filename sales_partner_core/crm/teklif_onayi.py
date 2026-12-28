"""Müşterinin açık teklif sayfası: belgeyi okuma, ilk açılma bildirimi ve onay.

Kural:
- Müşteri belgeyi ve tutarı görür. Onay ayrı bir adımdadır ve yalnız `POST` isteğiyle yazılır.
  Tarayıcının, posta kutusunun ya da önizleme robotunun `GET` isteği teklifi onaylamaz.
- Onay bir kez işlenir. Aynı isteğin tekrarı aynı yanıtı alır, yeni kayıt ve bildirim yazmaz.
- İki istek aynı anda gelirse ikincisi teklifin kilidini bekler. Sonra teklifi onaylanmış görür.
- Seçenekli teklifte müşteri önce paketi seçer, sonra adını ve fiyatını görüp onaylar. İki adım da betiksiz çalışır.
- Seçenekli teklifte müşteri tek paket seçer. Seçim onayla aynı kilitte yazılır. Tekrarlanan onay seçimi değiştirmez.
- Müşterinin ekranındaki belge eskiyse onay yazılmaz. Müşteri önce yeni belgeyi okur.
- İptal edilen ve süresi dolan bağlantı 404 alır. Okuma ve onay aynı istek sınırına girer.
- Sayfanın ilk açılması ve onay fırsatın sorumlusuna bildirilir. Açılmanın yalnız zamanı saklanır.
  Müşterinin adresi ve cihazı saklanmaz. Robotun ve CRM ekibinin isteği açılma sayılmaz.
- Onay fırsatı değiştirmez. Fırsatın sorumlusu teklif sayfasında karar verir: `teklif_islemleri.firsata_isle`.
"""

import hashlib
import hmac
import html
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


def _hazir_mi(s, t, hesap: dict) -> None:
    """Müşteri yalnız doğru belgeyi görür ve onaylar.

    Tutarı 0 olan paket açılmaz. Belgesi canlı teklifle uyuşmayan bağlantı da açılmaz.
    """
    if t.durum not in ONAYLANABILIR:
        return
    icerik = {**hesap, "gecerlilik_tarihi": gun(t.gecerlilik_tarihi), "kapak_yazisi": t.kapak_yazisi or None, "kosullar": t.kosullar or None}
    if teklif.fiyatsiz_paketler(hesap) or not teklif.iz_uyuyor_mu(icerik, s.teklif_izi):
        raise ApiHatasi(409, "teklif-hazir-degil", "Bu teklif henüz hazır değil. Teklifi gönderen kişiye haber verin.")


def _kosullar(belge_html: str | None) -> list[str]:
    """Müşterinin okuduğu belgedeki koşullar. İlk madde teklifin son günüdür.

    Koşullar belgeden okunur. Böylece onay adımı ile belge hiçbir zaman farklı koşul göstermez.
    """
    listeler = "".join(re.findall(r'<ul class="m"[^>]*>(.*?)</ul>', belge_html or "", re.DOTALL))
    return [html.unescape(madde) for madde in re.findall(r"<li>(.*?)</li>", listeler, re.DOTALL)]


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
        TEKLIF,
        kod,
        [
            "name", "durum", "para_birimi", "kur", "firsat", "sunum", "secilen_paket",
            "gecerlilik_tarihi", "kapak_yazisi", "kosullar", "kabul_belgesi", "kabul_tarihi",
        ],
        as_dict=True,
        for_update=kilitle,
    )


def _hesap(t) -> dict:
    return teklif.hesapla(teklif.kalemleri_oku([t.name]).get(t.name, []), t.para_birimi, float(t.kur or 1), t.sunum or "toplam")


def _tutar_cumlesi(t, hesap: dict) -> str:
    """Müşterinin onayladığı şey: tek toplam ya da paketlerden biri."""
    if hesap["sunum"] != "secenek":
        return f"Teklifin KDV dahil toplamı {eposta.para(hesap['genel_toplam'], hesap['para_birimi'])}."
    secilen = next((k for k in hesap["kalemler"] if k["sira"] == t.secilen_paket), None)
    if secilen:
        return f"Seçilen paket: {secilen['urun_adi']}. Fiyatı {secilen['fiyat_metni']}."
    sayi = f"Bu teklifte {len(hesap['kalemler'])} paket var."
    return f"{sayi} Birini seçin." if t.durum in ONAYLANABILIR else sayi


def _paketler(hesap: dict) -> list[dict]:
    """Müşterinin seçeceği paketler. Tek toplamlı teklifte liste boştur."""
    if hesap["sunum"] != "secenek":
        return []
    return [
        {"sira": k["sira"], "ad": k["urun_adi"], "fiyat_metni": k["fiyat_metni"], "notlar": k["notlar"], "ozellikler": k["ozellikler"]}
        for k in hesap["kalemler"]
    ]


def _onay(s, t, hesap: dict) -> dict:
    if t.durum in ONAYLANABILIR:
        durum, cumle = "bekliyor", "Onayınız teklifi hazırlayan ekibe iletilir. Bu onay ödeme değildir."
    elif t.durum == "kabul":
        durum = "onaylandi"
        if s.onay_zamani:
            cumle = f"Bu teklifi {gun_metni(gun(s.onay_zamani))} günü onayladınız."
        else:
            cumle = f"Bu teklif {gun_metni(gun(t.kabul_tarihi))} günü onaylandı." if t.kabul_tarihi else "Bu teklif onaylandı."
    else:
        durum, cumle = "kapali", "Bu teklif kapandı. Teklifi gönderen kişiden yeni teklif isteyin."
    return {
        "durum": durum,
        "cumle": cumle,
        "toplam_cumlesi": _tutar_cumlesi(t, hesap),
        "paketler": _paketler(hesap),
        "secilen_paket": t.secilen_paket or None,
        "kosullar": _kosullar(_belge(s, t)),
        "belge_surumu": belge_surumu(_belge(s, t)),
    }


def _belge(s, t) -> str:
    """Müşterinin okuduğu belge. Kabul edilen teklifte sabitlenen belgedir."""
    return (t.kabul_belgesi if t.durum == "kabul" else None) or s.belge_html or ""


def _yanit(s, t) -> dict:
    return {
        "belge_html": _belge(s, t),
        "cumle": baglanti_cumlesi(gun(s.bitis_tarihi)),
        "onay": _onay(s, t, _hesap(t)),
    }


def acik_teklif(belirtec: str) -> dict:
    """Web bağlantısıyla teklif belgesini ve onay bilgisini verir. Oturum istemez."""

    def is_():
        s = satir_oku(belirtec)
        t = _teklif_oku(s.teklif)
        _hazir_mi(s, t, _hesap(t))
        _acilmayi_yaz(s)
        return _yanit(s, t)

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


def onayla(belirtec: str, gelen_surum, paket=None) -> dict:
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
        _hazir_mi(s, t, _hesap(t))
        if not isinstance(gelen_surum, str) or not hmac.compare_digest(gelen_surum.encode(), belge_surumu(s.belge_html).encode()):
            raise teklif_degisti()
        _onayi_yaz(s, t, paket)
        return _yanit(satir_oku(belirtec), _teklif_oku(kod))

    return sayacla(is_)


def _onayi_yaz(s, t, paket) -> None:
    belge = frappe.get_doc(TEKLIF, t.name)
    belge.secilen_paket = teklif.paketi_dogrula(belge.sunum, len(belge.kalemler), paket)
    belge.durum = "kabul"
    belge.kabul_belgesi = s.belge_html
    belge.kabul_tarihi = bugun()
    # Açık uç: yetkiyi belirteç verir. Belirteç yalnız bu teklifin durumunu değiştirir.
    belge.save(ignore_permissions=True)
    frappe.db.set_value(TABLO, s.name, "onay_zamani", simdi(), update_modified=False)
    cumle = f"Müşteri {t.name} numaralı teklifi web sayfasından onayladı.{teklif.secim_cumlesi(belge.kalemler, belge.secilen_paket)}"
    if t.firsat:
        frappe.get_doc(
            {
                "doctype": "SP CRM Hareket",
                "kayit_turu": "firsat",
                "belge_turu": "CRM Deal",
                "belge_adi": t.firsat,
                "tur": "teklif",
                "ek": MUSTERI_TEKLIF_ONAYI,
                "ozet": teklif.secim_cumlesi(belge.kalemler, belge.secilen_paket).strip() or None,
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
.kalemler b{margin-left:auto}
main:has(.paketler){max-width:64rem}
main{padding-inline:max(min(1rem,5vw),env(safe-area-inset-left)) max(min(1rem,5vw),env(safe-area-inset-right));overflow-wrap:break-word}
.paketler{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,15rem),1fr));gap:.75rem;min-width:0;margin:0 0 1rem;padding:0;border:0}
.kosullar{margin:0 0 1rem;padding:0 0 0 1.25rem}
.kosullar li{margin:0 0 .5rem}
.paketler .uyari{grid-column:1/-1;margin:0}
.paketler legend{padding:0;margin:0 0 .75rem;font-size:1.125rem;font-weight:700}
.paket{display:flex;flex-wrap:wrap;gap:.5rem .75rem;align-content:flex-start;align-items:flex-start;min-width:0;padding:min(1rem,5vw);border:1px solid var(--sinir);border-radius:.5rem;background:var(--yuzey)}
label.paket{cursor:pointer}
.paket>div{flex:1 1 9rem;min-width:0}
.paket input{flex:none;width:1.5rem;height:1.5rem;margin:0;accent-color:var(--ana)}
.paket:has(input:checked){background:%(nane)s;border-color:var(--ana)}
.paket b,.paket strong{display:block}
.paket strong{margin:.25rem 0;font-size:1.25rem;color:var(--ana)}
.paket ul{margin:.5rem 0 0;padding:0;list-style:none}
.paket li{padding:.125rem 0}
label.paket:hover b{text-decoration:underline}
.paket input:focus-visible+div b{text-decoration:underline;text-decoration-thickness:3px;text-underline-offset:4px}
@media (forced-colors:active){.paket input:focus-visible+div{outline:2px solid CanvasText}}</style>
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
        eylem = "Paketinizi seçin" if onay["paketler"] else "Teklifi onaylayın"
        govde = f'<p>{escape_html(onay["toplam_cumlesi"])}</p><a href="{_bag(belirtec, "/onay")}">{eylem}</a>'
    else:
        paket = f"<p>{escape_html(onay['toplam_cumlesi'])}</p>" if onay["durum"] == "onaylandi" and onay["secilen_paket"] else ""
        govde = f"<p>{escape_html(onay['cumle'])}</p>{paket}"
    cubuk = f'<style>{CUBUK_STILI % renk}</style><div class="onay-cubugu">{govde}</div>'
    # Belge A4 genişliğinde çizilir. Telefon bu değerle sayfanın tamamını ekrana sığdırır.
    belge = veri["belge_html"].replace('content="width=device-width, initial-scale=1"', 'content="width=794"', 1)
    govde, kapanis, son = belge.rpartition("</body>")
    return f"{govde}{cubuk}{kapanis}{son}" if kapanis else belge + cubuk


BASLIKLAR = {"bekliyor": "Teklifi onaylayın", "onaylandi": "Teklif onaylandı", "kapali": "Teklif kapandı"}


def _paket_ici(p: dict) -> str:
    notlar = "".join(f'<span class="soluk">{escape_html(n)}</span><br>' for n in p["notlar"])
    ozellikler = "".join(f"<li>✓ {escape_html(o)}</li>" for o in p["ozellikler"])
    return (
        f"<b>{escape_html(p['ad'])}</b><strong>{escape_html(p['fiyat_metni'])}</strong>{notlar}"
        + (f"<ul>{ozellikler}</ul>" if ozellikler else "")
    )


def _paket_secimi(paketler: list[dict], secilen: int | None, uyari: str | None) -> str:
    """Paketlerin radyo listesi. Seçimi müşteri yapar. Yalnız geri dönen müşterinin seçimi işaretli gelir.

    Uyarı grubun içindedir ve gruba bağlıdır. Ekran okuyucu uyarıyı ilk paketle birlikte okur.
    """
    satirlar = "".join(
        f'<label class="paket"><input type="radio" name="paket" value="{p["sira"]}"{" checked" if p["sira"] == secilen else ""} required'
        f'{" autofocus" if uyari and i == 0 else ""}><div>{_paket_ici(p)}</div></label>'
        for i, p in enumerate(paketler)
    )
    bagli = ' aria-describedby="paket-uyarisi"' if uyari else ""
    uyari_satiri = f'<p id="paket-uyarisi" class="uyari" role="alert">{escape_html(uyari)}</p>' if uyari else ""
    return f'<fieldset class="paketler"{bagli}><legend>Hangi paketi istiyorsunuz?</legend>{uyari_satiri}{satirlar}</fieldset>'


def _paket_listesi(paketler: list[dict]) -> str:
    return '<div class="paketler">' + "".join(f'<div class="paket"><div>{_paket_ici(p)}</div></div>' for p in paketler) + "</div>"


def _onay_formu(belirtec: str, onay: dict, csrf: str | None, dugme: str, paket: int | None = None) -> str:
    # Pazaryerinde oturumu açık olan müşteride Frappe bu belirteci ister.
    gizli = f'<input type="hidden" name="csrf_token" value="{escape_html(csrf)}">' if csrf else ""
    secim = f'<input type="hidden" name="paket" value="{paket}">' if paket else ""
    return (
        f'<form method="post" action="{_bag(belirtec, "/onay")}">{gizli}{secim}'
        f'<input type="hidden" name="belge_surumu" value="{onay["belge_surumu"]}">'
        f'<button class="dugme birincil" type="submit">{dugme}</button></form>'
    )


def _secim_formu(belirtec: str, onay: dict, secilen: int | None, uyari: str | None, kosullar: str) -> str:
    """Birinci adım. Form yalnız ikinci adımı açar, hiçbir şey yazmaz."""
    return (
        f'<form method="get" action=""><input type="hidden" name="yol" value="teklif/{escape_html(belirtec)}/onay">'
        f'<input type="hidden" name="adim" value="onay"><input type="hidden" name="surum" value="{onay["belge_surumu"]}">'
        f"{_paket_secimi(onay['paketler'], secilen, uyari)}{kosullar}"
        '<button class="dugme birincil" type="submit">Devam edin</button></form>'
    )


def onay_sayfasi(
    belirtec: str,
    uyari: str | None = None,
    csrf: str | None = None,
    paket: int | None = None,
    ikinci_adim: bool = False,
    surum: str | None = None,
) -> str:
    """Müşterinin onay sayfası: ürünler ya da paketler, koşullar ve onay düğmesi. Sayfa telefonda da okunur.

    Seçenekli teklif iki adımdır. Birinci adımda müşteri paketi seçer. İkinci adımda adını ve fiyatını görüp onaylar.
    """
    onay = acik_teklif(belirtec)["onay"]
    s = satir_oku(belirtec)
    # Marka, belgedeki markayla aynıdır.
    kol = eposta.metin_projesi(_proje(s))
    baslik = BASLIKLAR[onay["durum"]]
    paketler = onay["paketler"]
    musteri_onaylar = onay["durum"] == "bekliyor" and not _ekipten_mi()
    kosullar = ""
    if onay["kosullar"] and onay["durum"] != "kapali":
        maddeler = "".join(f"<li>{escape_html(k)}</li>" for k in onay["kosullar"])
        kosullar = f'<h2>Koşullar</h2><ul class="kosullar">{maddeler}</ul>'
    secilen = next((p for p in paketler if p["sira"] == paket), None)
    if musteri_onaylar and paketler and ikinci_adim and not uyari:
        # Müşteri seçerken belge değiştiyse seçim eski belgeye aittir.
        if surum != onay["belge_surumu"]:
            uyari, secilen = teklif_degisti().mesaj, None
        elif not secilen:
            uyari = "Bir paket seçin."
    secim_adimi = musteri_onaylar and bool(paketler) and not (ikinci_adim and secilen and not uyari)

    parcalar = [
        SAYFA_STILI.replace("%(nane)s", eposta_sablonu.renkler({"proje": kol})["nane"]),
        f'<p class="marka">{escape_html(eposta_sablonu.marka(kol))}</p><h1>{baslik}</h1>',
        # Seçim adımında uyarı paketlerin yanındadır.
        f'<p class="uyari" role="alert">{escape_html(uyari)}</p>' if uyari and not secim_adimi else "",
        f"<p>Teklif numarası: {escape_html(s.teklif)}</p>",
    ]
    cumle = f"<p>{escape_html(onay['cumle'])}</p>"
    tutar = f'<p class="buyuk">{escape_html(onay["toplam_cumlesi"])}</p>'
    if secim_adimi:
        parcalar.append(_secim_formu(belirtec, onay, secilen["sira"] if secilen else None, uyari, kosullar))
    elif musteri_onaylar and secilen:
        soru = f"“{secilen['ad']}” paketini onaylıyor musunuz? Fiyatı {secilen['fiyat_metni']}."
        parcalar += [
            f'<p class="buyuk">{escape_html(soru)}</p>',
            _paket_listesi([secilen]),
            kosullar,
            cumle,
            _onay_formu(belirtec, onay, csrf, "Evet, bu paketi onaylıyorum", secilen["sira"]),
            f'<a class="dugme" href="{_bag(belirtec, "/onay")}&amp;paket={secilen["sira"]}">Başka paket seçin</a>',
        ]
    else:
        if paketler:
            parcalar.append(_paket_listesi([p for p in paketler if onay["secilen_paket"] in (None, p["sira"])]))
        else:
            hesap = _hesap(_teklif_oku(s.teklif))
            kalemler = "".join(
                f"<li>{escape_html(k['urun_adi'])} <span>{k['miktar']} adet</span> <b>{eposta.para(k['toplam'], hesap['para_birimi'])}</b></li>"
                for k in hesap["kalemler"]
            )
            parcalar.append(f'<ul class="kalemler" aria-label="Teklifteki ürünler">{kalemler}</ul>')
        parcalar += [tutar, kosullar, cumle]
        if musteri_onaylar:
            parcalar.append(_onay_formu(belirtec, onay, csrf, "Evet, teklifi onaylıyorum"))
        elif onay["durum"] == "bekliyor":
            parcalar.append("<p>Onay düğmesini yalnız müşteriniz görür.</p>")
    parcalar.append(f'<a class="dugme" href="{_bag(belirtec)}">Teklif belgesini açın</a>')
    return randevu._belge(kol, baslik, "".join(parcalar))
