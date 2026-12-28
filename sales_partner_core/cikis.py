"""Gerçek çıkış: ekranın belirteçlerini ve sunucudaki tarayıcı oturumunu birlikte kapatır.

Neden gerekli? Ekran başka bir alan adında durur ve sunucuya belirteçle bağlanır. Kullanıcı parolasını sunucunun giriş
sayfasında yazar. O sayfa tarayıcıda ayrı bir oturum çerezi (`sid`) açar. Yalnız belirteç iptal edilirse çerez açık kalır.
O zaman “Giriş yapın” düğmesi parola sormadan içeri alır.

Çıkış iki adımdır:
1. `POST oturum/cikis`: ekran belirteciyle ister. Sunucu belirteci iptal eder ve tek kullanımlık bir bilet verir.
2. `GET tamamla`: ekran tarayıcıyı bu adrese götürür. Çerez yalnız böyle gelir: tarayıcı onu başka sitenin
   arka plan isteğine ve formuna eklemez. Sunucu oturumu kapatır ve kişiyi ekranın giriş sayfasına döndürür.

Güvenlik:
- Bilet kişinin ve ekranındır. Yalnız o kişinin bu tarayıcıdaki oturumunu kapatır. Başka istemcide geçmez. Süresi iki dakikadır ve bir kez geçer.
- Biletsiz, eski ya da uydurma biletli istek kimseyi çıkarmaz. Başka sitedeki bağlantı bu yüzden işe yaramaz.
- Tarayıcıda başka bir hesap açıksa o hesap sorulmadan kapanmaz. Ekran durumu söyler. Kişi isterse onu da kapatır.
- Dönüş yalnız sitenin kendi ekranınadır. Adres `sp_on_yuz_adresi` ayarındaki adresin `/giris` sayfası olmalıdır.
  OAuth istemcisi de bu adresi tutmalıdır. İstemci kaydı tek başına yetmez. Değilse bilet verilmez ve yönlendirme yapılmaz.
- Biletin kendisi saklanmaz, özeti saklanır. Bu dosya bileti hiçbir günlüğe yazmaz. Web sunucusunun erişim günlüğü adresi
  yazarsa bile bilet o anda harcanmıştır. Yeni bilet adresin `#` bölümünde döner. O bölüm sunucuya hiç gitmez.
"""

import hashlib
import hmac
import json
import re
import secrets

import frappe
from frappe.utils.password import get_encryption_key
from werkzeug.wrappers import Response

from sales_partner_core.baglam import ApiHatasi, oturum_yok
from sales_partner_core.crm.adres import ON_YUZ_AYARI

BILET_SURESI = 120
EKRAN_YOLU = "/giris"
# Ekran bir saatte bir belirteç yeniler. Bu sayı uzun süre açık kalan sekmeye de yeter.
EN_COK_ESKI = 1000
BILET_DESENI = re.compile(r"[A-Za-z0-9_-]{43}")
BELIRTEC_TABLOSU = "OAuth Bearer Token"


def bilet_anahtari(bilet: str) -> bytes:
    return frappe.cache.make_key("sp-cikis-bileti:" + hashlib.sha256(bilet.encode()).hexdigest())


def bilet_ver(kullanici: str, istemci: str) -> str:
    bilet = secrets.token_urlsafe(32)
    frappe.cache.set(bilet_anahtari(bilet), json.dumps([kullanici, istemci]), ex=BILET_SURESI)
    return bilet


def bilet_harca(bilet, istemci: str) -> str | None:
    """Biletin sahibini döner ve bileti siler. Bilet başka istemciye verildiyse geçmez. Okuma ve silme tek adımdır: aynı bilet iki istekte geçmez."""
    if not isinstance(bilet, str) or not BILET_DESENI.fullmatch(bilet):
        return None
    adim = frappe.cache.pipeline(transaction=True)
    adim.get(bilet_anahtari(bilet))
    adim.delete(bilet_anahtari(bilet))
    kayit = adim.execute()[0]
    if not kayit:
        return None
    sahibi, biletin_istemcisi = json.loads(kayit)
    return sahibi if biletin_istemcisi == istemci else None


def hesap_isareti(kullanici: str, istemci: str) -> str:
    """Hesabın gizli işareti. Ekran iki işareti karşılaştırır ve açık hesabın aynı hesap olup olmadığını anlar.

    İşaretten kişinin kim olduğu anlaşılmaz. İşaret hiçbir oturumu kapatmaz, onu yalnız bilet yapar.
    """
    veri = json.dumps(["sp-cikis-hesabi", istemci, kullanici]).encode()
    return hmac.new(get_encryption_key().encode(), veri, hashlib.sha256).hexdigest()[:32]


def istek_belirteci() -> str | None:
    """İsteği yapan ekranın erişim belirteci. Çerezli istekte `None` döner."""
    tur, _, belirtec = (frappe.get_request_header("Authorization") or "").partition(" ")
    if tur.lower() != "bearer" or not belirtec:
        return None
    return frappe.db.get_value(BELIRTEC_TABLOSU, {"name": belirtec.strip(), "user": frappe.session.user}, "name")


def baslat(govde=None) -> dict:
    """`POST oturum/cikis`. Ekranın belirtecini iptal eder ve çıkış bileti verir.

    Frappe belirteci yenilerken eski satırı açık bırakır. Ekran o satırların yenileme belirteçlerini gövdede bildirir.
    Yalnız aynı kişinin aynı istemcideki satırları kapanır. Kişinin öteki cihazları açık kalır.
    """
    kullanici = frappe.session.user
    if not kullanici or kullanici == "Guest":
        raise oturum_yok()
    belirtec = istek_belirteci()
    if not belirtec:
        raise ApiHatasi(400, "belirtec-gerekli", "Bu çıkış yolu yalnız belirteçle giren ekran içindir.")
    # Bilet önce alınır. Bilet verilemezse belirteç de açık kalır ve kişi yeniden dener.
    istemci = frappe.db.get_value(BELIRTEC_TABLOSU, belirtec, "client")
    bilet = bilet_ver(kullanici, istemci)
    # Yenileme belirteci aynı satırdadır. Satır iptal edilince ikisi de ölür.
    frappe.db.set_value(BELIRTEC_TABLOSU, belirtec, "status", "Revoked")
    eskiler = govde.get("eski_yenilemeler") if isinstance(govde, dict) else None
    eskiler = [e for e in eskiler if isinstance(e, str) and e][-EN_COK_ESKI:] if isinstance(eskiler, list) else []
    if eskiler:
        suzgec = {"user": kullanici, "client": istemci, "refresh_token": ("in", eskiler), "status": "Active"}
        frappe.db.set_value(BELIRTEC_TABLOSU, suzgec, "status", "Revoked")
    return {"bilet": bilet, "hesap": hesap_isareti(kullanici, istemci)}


def ekran_adresleri() -> list[str]:
    """Sitenin ekranlarının giriş sayfaları. Ayar yoksa liste boştur ve çıkış adresi hiçbir yere dönmez."""
    ayar = frappe.conf.get(ON_YUZ_AYARI)
    adresler = ayar.values() if isinstance(ayar, dict) else [ayar]
    return [a.rstrip("/") + EKRAN_YOLU for a in adresler if isinstance(a, str) and a.startswith(("https://", "http://"))]


def kayitli_ekran(istemci, donus) -> str | None:
    """Dönüş adresi sitenin ekranıysa ve istemci o adresi tutuyorsa adresi döner. Birebir aynısı aranır."""
    if not (isinstance(istemci, str) and istemci and isinstance(donus, str) and donus in ekran_adresleri()):
        return None
    kayit = frappe.db.get_value("OAuth Client", istemci, ["redirect_uris", "default_redirect_uri"])
    adresler = " ".join(a or "" for a in kayit).split() if kayit else []
    return donus if donus in adresler else None


@frappe.whitelist(allow_guest=True, methods=["GET"])
def tamamla(bilet=None, istemci=None, donus=None, **_):
    """Tarayıcının gittiği adres. Oturumu kapatır ve ekranın giriş sayfasına döner.

    Dönüş adresindeki `cikis` değeri: `tamam`, `baska-hesap` ya da `yarim`. Son ikisinde sunucuda bir oturum açıktır.
    O zaman ekran açık olan hesap için yeni bilet alır. Bilet yalnız kişi ekrandaki düğmeye basınca harcanır.
    Yanında hesabın işareti de döner. Kişinin onayladığı hesap değiştiyse ekran yeniden sorar.
    """
    # Bilet, hata kaydına girebilecek istek girdisinden silinir.
    frappe.local.form_dict.pop("bilet", None)
    ekran = kayitli_ekran(istemci, donus)
    if not ekran:
        return _yanit("Bu çıkış adresi kayıtlı değil. CRM ekranına dönün ve yeniden deneyin.", 400)
    sahibi = bilet_harca(bilet, istemci)
    oturumdaki = frappe.session.user
    if oturumdaki == "Guest":
        return _yanit(adres=f"{ekran}?cikis=tamam")
    if sahibi == oturumdaki:
        # Frappe'nin kendi çıkışıdır. `on_logout` kancaları da burada çalışır.
        frappe.local.login_manager.logout()
        frappe.db.commit()
        return _yanit(adres=f"{ekran}?cikis=tamam")
    sonuc = "baska-hesap" if sahibi else "yarim"
    bolum = f"bilet={bilet_ver(oturumdaki, istemci)}&hesap={hesap_isareti(oturumdaki, istemci)}"
    return _yanit(adres=f"{ekran}?cikis={sonuc}#{bolum}")


def _yanit(metin: str = "", durum: int = 303, adres: str | None = None) -> Response:
    yanit = Response(metin, status=durum, content_type="text/plain; charset=utf-8")
    yanit.headers["Cache-Control"] = "no-store"
    yanit.headers["Referrer-Policy"] = "no-referrer"
    if adres:
        yanit.headers["Location"] = adres
        # Adres kayıtlı ve tamdır. Kütüphane adresi yeniden yazmasın.
        yanit.autocorrect_location_header = False
    return yanit
