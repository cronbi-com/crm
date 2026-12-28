"""Gerçek çıkış: ekranın belirteçlerini ve sunucudaki tarayıcı oturumunu birlikte kapatır.

Neden gerekli? Ekran başka bir alan adında durur ve sunucuya belirteçle bağlanır. Kullanıcı parolasını sunucunun giriş
sayfasında yazar. O sayfa tarayıcıda ayrı bir oturum çerezi (`sid`) açar. Yalnız belirteç iptal edilirse çerez açık kalır.
O zaman “Giriş yapın” düğmesi parola sormadan içeri alır.

Çıkış iki adımdır:
1. `POST oturum/cikis`: ekran belirteciyle ister. Sunucu belirteci iptal eder ve tek kullanımlık bir bilet verir.
2. `GET tamamla`: ekran tarayıcıyı bu adrese götürür. Çerez yalnız böyle gelir: tarayıcı onu başka sitenin
   arka plan isteğine ve formuna eklemez. Sunucu oturumu kapatır ve kişiyi ekranın giriş sayfasına döndürür.

Güvenlik:
- Bilet kişinindir. Yalnız o kişinin bu tarayıcıdaki oturumunu kapatır. Süresi iki dakikadır ve bir kez geçer.
- Biletsiz, eski ya da uydurma biletli istek kimseyi çıkarmaz. Başka sitedeki bağlantı bu yüzden işe yaramaz.
- Tarayıcıda başka bir hesap açıksa o hesap sorulmadan kapanmaz. Ekran durumu söyler. Kişi isterse onu da kapatır.
- Dönüş adresi, OAuth istemcisinde kayıtlı adreslerden birinin aynısı olmalıdır. Değilse yönlendirme yapılmaz.
- Biletin kendisi saklanmaz, özeti saklanır. Bu dosya bileti hiçbir günlüğe yazmaz. Web sunucusunun erişim günlüğü adresi
  yazarsa bile bilet o anda harcanmıştır. Yeni bilet adresin `#` bölümünde döner. O bölüm sunucuya hiç gitmez.
"""

import hashlib
import re
import secrets

import frappe
from werkzeug.wrappers import Response

from sales_partner_core.baglam import ApiHatasi, oturum_yok

BILET_SURESI = 120
BILET_DESENI = re.compile(r"[A-Za-z0-9_-]{43}")
BELIRTEC_TABLOSU = "OAuth Bearer Token"


def bilet_anahtari(bilet: str) -> bytes:
    return frappe.cache.make_key("sp-cikis-bileti:" + hashlib.sha256(bilet.encode()).hexdigest())


def bilet_ver(kullanici: str) -> str:
    bilet = secrets.token_urlsafe(32)
    frappe.cache.set(bilet_anahtari(bilet), kullanici, ex=BILET_SURESI)
    return bilet


def bilet_harca(bilet) -> str | None:
    """Biletin sahibini döner ve bileti siler. Okuma ve silme tek adımdır: aynı bilet iki istekte geçmez."""
    if not isinstance(bilet, str) or not BILET_DESENI.fullmatch(bilet):
        return None
    adim = frappe.cache.pipeline(transaction=True)
    adim.get(bilet_anahtari(bilet))
    adim.delete(bilet_anahtari(bilet))
    sahibi = adim.execute()[0]
    return sahibi.decode() if sahibi else None


def istek_belirteci() -> str | None:
    """İsteği yapan ekranın erişim belirteci. Çerezli istekte `None` döner."""
    tur, _, belirtec = (frappe.get_request_header("Authorization") or "").partition(" ")
    if tur.lower() != "bearer" or not belirtec:
        return None
    return frappe.db.get_value(BELIRTEC_TABLOSU, {"name": belirtec.strip(), "user": frappe.session.user}, "name")


def baslat() -> dict:
    """`POST oturum/cikis`. Ekranın belirtecini iptal eder ve çıkış bileti verir."""
    kullanici = frappe.session.user
    if not kullanici or kullanici == "Guest":
        raise oturum_yok()
    belirtec = istek_belirteci()
    if not belirtec:
        raise ApiHatasi(400, "belirtec-gerekli", "Bu çıkış yolu yalnız belirteçle giren ekran içindir.")
    # Bilet önce alınır. Bilet verilemezse belirteç de açık kalır ve kişi yeniden dener.
    bilet = bilet_ver(kullanici)
    # Yenileme belirteci aynı satırdadır. Satır iptal edilince ikisi de ölür.
    frappe.db.set_value(BELIRTEC_TABLOSU, belirtec, "status", "Revoked")
    return {"bilet": bilet}


def kayitli_ekran(istemci, donus) -> str | None:
    """Dönüş adresi istemcide kayıtlıysa adresi döner. Benzer adres kabul edilmez, birebir aynısı aranır."""
    if not (isinstance(istemci, str) and istemci and isinstance(donus, str) and donus):
        return None
    kayit = frappe.db.get_value("OAuth Client", istemci, ["redirect_uris", "default_redirect_uri"])
    adresler = " ".join(a or "" for a in kayit).split() if kayit else []
    return donus if donus in adresler and donus.startswith(("https://", "http://")) else None


@frappe.whitelist(allow_guest=True, methods=["GET"])
def tamamla(bilet=None, istemci=None, donus=None, **_):
    """Tarayıcının gittiği adres. Oturumu kapatır ve ekranın giriş sayfasına döner.

    Dönüş adresindeki `cikis` değeri: `tamam`, `baska-hesap` ya da `yarim`. Son ikisinde sunucuda bir oturum açıktır.
    O zaman ekran açık olan hesap için yeni bilet alır. Bilet yalnız kişi ekrandaki düğmeye basınca harcanır.
    """
    # Bilet, hata kaydına girebilecek istek girdisinden silinir.
    frappe.local.form_dict.pop("bilet", None)
    ekran = kayitli_ekran(istemci, donus)
    if not ekran:
        return _yanit("Bu çıkış adresi kayıtlı değil. CRM ekranına dönün ve yeniden deneyin.", 400)
    sahibi = bilet_harca(bilet)
    oturumdaki = frappe.session.user
    if oturumdaki == "Guest":
        return _yanit(adres=f"{ekran}?cikis=tamam")
    if sahibi == oturumdaki:
        # Frappe'nin kendi çıkışıdır. `on_logout` kancaları da burada çalışır.
        frappe.local.login_manager.logout()
        frappe.db.commit()
        return _yanit(adres=f"{ekran}?cikis=tamam")
    sonuc = "baska-hesap" if sahibi else "yarim"
    return _yanit(adres=f"{ekran}?cikis={sonuc}#bilet={bilet_ver(oturumdaki)}")


def _yanit(metin: str = "", durum: int = 303, adres: str | None = None) -> Response:
    yanit = Response(metin, status=durum, content_type="text/plain; charset=utf-8")
    yanit.headers["Cache-Control"] = "no-store"
    yanit.headers["Referrer-Policy"] = "no-referrer"
    if adres:
        yanit.headers["Location"] = adres
        # Adres kayıtlı ve tamdır. Kütüphane adresi yeniden yazmasın.
        yanit.autocorrect_location_header = False
    return yanit
