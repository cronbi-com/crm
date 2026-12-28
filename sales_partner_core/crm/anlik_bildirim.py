"""Anlık bildirim: CRM kapalıyken telefona ve bilgisayara gelen bildirim.

- Kullanıcı bildirimi her cihazda kendisi açar ve kapatır. Yönetici kurulum yapmaz.
- Hangi bildirimlerin geleceğini tercih ekranı belirler (`bildirim_tercihi.py`). Bu dosya yalnız gönderir.
- Bildirimi tarayıcının kendi servisi taşır: Apple, Google, Microsoft ya da Mozilla. Ücretli servis ve üyelik yoktur.
- Bildirim, onu doğuran işlemin ardından kuyruğa girer. Birlikte yazılan bildirimler tek özetle gelir: `ozet_sirala`.

Güvenlik:
- Backend yalnız bilinen dört servisin adresine istek gönderir. Başka adres kaydedilmez. Yönlendirme izlenmez.
- İçerik cihaza özel şifrelenir. Servis içeriği okuyamaz.
- Cihazın adresi ve gizli değeri şifreli saklanır. Hiçbir uç bu değerleri döndürmez.
- Tarayıcıya başka biri girince cihaz ona geçer. Önceki kullanıcının bildirimi o cihaza artık gitmez.
- Kullanıcı oturumunu kapatınca o oturumun cihazı silinir. Hesabı kapatılan kişiye bildirim gitmez.
- Parola değişince eski cihazlara bildirim gitmez. Kayıp telefon böyle susar. Kullanıcının kendi cihazı CRM'i açınca geri gelir.
"""

import hashlib
import json
from urllib.parse import urlsplit

import frappe
import requests
from frappe.utils.password import get_decrypted_password

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import anlik_sifre
from sales_partner_core.crm.adres import on_yuz_adresi
from sales_partner_core.crm.depo import gun

TABLO = "SP CRM Anlik Cihaz"
ANAHTAR = "SP CRM Anlik Anahtar"
BILDIRIM = "SP CRM Bildirim"
SERVISLER = ("fcm.googleapis.com", "updates.push.services.mozilla.com")
SERVIS_SONLARI = (".push.apple.com", ".notify.windows.com")
EN_COK_CIHAZ = 10
EN_UZUN_ADRES = 1000
EN_UZUN_AD = 80
ISTEK_SURESI = 10
# Telefon kapalıysa servis bildirimi bir gün saklar. Daha eski bildirim artık gitmez.
SAKLAMA_SURESI = 86400
CUMLE_SINIRI = 300
YOLLAR = {
    "aday": "/adaylar/",
    "firsat": "/firsatlar/",
    "kisi": "/kisiler/",
    "kurum": "/kurumlar/",
    "teklif": "/teklifler/",
    "talep": "/destek/",
}
BASLIKLAR = {
    "hatirlatma": "Görev hatırlatması",
    "atama": "Yeni kayıt size verildi",
    "teklif": "Teklif haberi",
    "dosya": "Yeni dosya",
    "talep": "Destek talebi",
    "musteri-yaniti": "Müşteri yanıt yazdı",
    "eposta-hatasi": "E-posta gitmedi",
}


# --- Kurulum ------------------------------------------------------------------------------


def _ozel_anahtar() -> str | None:
    try:
        return get_decrypted_password(ANAHTAR, ANAHTAR, "ozel_anahtar", raise_exception=False)
    except frappe.ValidationError:
        # Site yedekten başka bir şifre anahtarıyla açıldıysa eski değer çözülemez.
        frappe.clear_messages()
        return None


def _acik_anahtar() -> str | None:
    return frappe.db.get_single_value(ANAHTAR, "acik_anahtar") or None


def anahtari_kur() -> None:
    """İmza anahtarını bir kez üretir. Kurulum ve göç çağırır. Anahtar varsa hiçbir şey yazmaz."""
    if _acik_anahtar() and _ozel_anahtar():
        return
    acik, ozel = anlik_sifre.anahtar_uret()
    belge = frappe.get_doc(ANAHTAR)
    belge.update({"acik_anahtar": acik, "ozel_anahtar": ozel})
    # Kurulum işi. Kullanıcı isteği bu satıra ulaşmaz.
    belge.save(ignore_permissions=True)
    # Cihazlar eski anahtara bağlıdır. Yeni anahtarla gönderilen bildirimi servis reddeder.
    for kod in frappe.get_all(TABLO, pluck="name", limit=0):
        _sil(kod)


# --- Kullanıcının cihazları ---------------------------------------------------------------


def adres_gecerli(adres) -> bool:
    if not isinstance(adres, str) or not 0 < len(adres) <= EN_UZUN_ADRES or not adres.isascii() or not adres.isprintable():
        return False
    try:
        parca = urlsplit(adres)
        ev_sahibi, kapi = parca.hostname or "", parca.port
    except ValueError:
        return False
    # Ev sahibi adresin içinde tam yazılmalıdır. Ters eğik çizgi ve kullanıcı adı başka adrese götürebilir.
    if parca.scheme != "https" or kapi or parca.netloc != ev_sahibi or "\\" in adres:
        return False
    return ev_sahibi in SERVISLER or ev_sahibi.endswith(SERVIS_SONLARI)


def _ozet(deger: str) -> str:
    return hashlib.sha256(deger.encode("utf-8")).hexdigest()


def _oturum_ozeti() -> str | None:
    """OAuth ile gelen isteğin oturum kaydı yoktur. O zaman çıkışı frontend bildirir."""
    sid = getattr(frappe.session, "sid", None)
    return None if not sid or sid in ("Guest", frappe.session.user) else _ozet(str(sid))


def _parola_izi(kullanici: str) -> str:
    """Parolanın saklanan özetinin izi. Parola değişince iz de değişir. İzden parolaya dönülemez."""
    satir = frappe.db.sql(
        "select password from `__Auth` where doctype='User' and fieldname='password' and encrypted=0 and name=%s", (kullanici,)
    )
    return _ozet(satir[0][0]) if satir and satir[0][0] else ""


def durum(b: Baglam) -> dict:
    """Oturumdaki kullanıcının cihazları. Başkasının cihazı hiçbir uçtan dönmez."""
    cihazlar = frappe.get_all(TABLO, filters={"kullanici": b.kullanici}, fields=["name", "cihaz_adi", "creation"], order_by="creation asc, name asc", limit=0)
    acik = _acik_anahtar()
    return {
        "hazir": bool(acik),
        "acik_anahtar": acik,
        "cihazlar": [{"kod": c.name, "ad": c.cihaz_adi, "eklendi": gun(c.creation)} for c in cihazlar],
        "cumle": f"Anlık bildirim {len(cihazlar)} cihazınızda açık." if cihazlar else "Anlık bildirim hiçbir cihazınızda açık değil.",
    }


def cihaz_ac(b: Baglam, govde) -> dict:
    """Cihazı kaydeder. Aynı cihaz yeniden gelirse kayıt yenilenir, ikinci kayıt açılmaz."""
    if not _acik_anahtar():
        raise ApiHatasi(409, "anlik-hazir-degil", "Anlık bildirim bu sitede henüz hazır değil. Yöneticinize haber verin.")
    alanlar = govde if isinstance(govde, dict) else {}
    adres, acik, gizli = (alanlar.get(ad) for ad in ("adres", "acik_anahtar", "gizli"))
    if not adres_gecerli(adres) or not (isinstance(acik, str) and isinstance(gizli, str) and anlik_sifre.cihaz_anahtari_gecerli(acik, gizli)):
        raise ApiHatasi(400, "cihaz-gecersiz", "Bu tarayıcı anlık bildirim için desteklenmiyor.")
    ad = " ".join(str(alanlar.get("cihaz_adi") or "").split())[:EN_UZUN_AD] or "Adsız cihaz"
    ozet = _ozet(adres)
    sahibi = frappe.db.get_value(TABLO, ozet, "kullanici", for_update=True)
    if sahibi != b.kullanici and frappe.db.count(TABLO, {"kullanici": b.kullanici}) >= EN_COK_CIHAZ:
        raise ApiHatasi(409, "cihaz-siniri", f"En çok {EN_COK_CIHAZ} cihazda açabilirsiniz. Önce bir cihazı kaldırın.")
    belge = frappe.get_doc(TABLO, ozet) if sahibi else frappe.new_doc(TABLO)
    belge.update({"ozet": ozet, "kullanici": b.kullanici, "cihaz_adi": ad, "adres": adres, "acik_anahtar": acik, "gizli": gizli, "oturum_ozeti": _oturum_ozeti(), "parola_izi": _parola_izi(b.kullanici)})
    # İç tablo. Kullanıcı adı istekten değil oturumdan gelir.
    try:
        belge.save(ignore_permissions=True)
    except (frappe.UniqueValidationError, frappe.DuplicateEntryError, frappe.TimestampMismatchError):
        # Aynı cihaz iki sekmeden aynı anda geldi. Öteki istek kaydı yazdı.
        frappe.db.rollback()
        frappe.clear_messages()
    return durum(b)


def cihaz_kapat(b: Baglam, kod: str) -> dict:
    """Cihazı kaldırır. Cihaz zaten yoksa yanıt aynıdır. Başkasının cihazı silinmez."""
    if frappe.db.exists(TABLO, {"name": kod, "kullanici": b.kullanici}):
        _sil(kod)
    return durum(b)


def oturum_kapandi(login_manager=None) -> None:
    """Frappe'nin `on_logout` kancası. Kullanıcı çıkınca o oturumun cihazı silinir. Çıkış hiçbir durumda engellenmez.

    Yönetici bir hesabı kapatınca da Frappe bu kancayı yöneticinin oturumunda çağırır ve kimin çıktığını söylemez.
    Bu yüzden karar oturum silindikten sonra verilir: oturum yerinde duruyorsa çıkan kişi bu kullanıcı değildir.
    """
    try:
        ozet = _oturum_ozeti()
        if ozet and frappe.db.exists(TABLO, {"oturum_ozeti": ozet}):
            sid = str(frappe.session.sid)
            frappe.db.after_commit.add(lambda: _kapanan_oturumu_sil(sid))
    except Exception:
        frappe.logger("sales_partner_core").exception("Çıkışta anlık bildirim cihazı silinemedi.")


def _kapanan_oturumu_sil(sid: str) -> None:
    try:
        # Frappe 15 tabloda `sid` değerini, Frappe 16 değerin SHA-256 özetini tutar. İkisi de aranır.
        if frappe.db.sql("select 1 from `tabSessions` where sid in (%s, %s) limit 1", (sid, _ozet(sid))):
            return
        for kod in frappe.get_all(TABLO, filters={"oturum_ozeti": _ozet(sid)}, pluck="name", limit=0):
            _sil(kod)
        # Frappe oturumu kesinleşen ayrı bir işlemde siler. Cihaz da hemen kesinleşir.
        _kesinlestir()
    except Exception:
        frappe.logger("sales_partner_core").exception("Çıkışta anlık bildirim cihazı silinemedi.")


def _kesinlestir() -> None:
    frappe.db.commit()


def hesap_kapandi(kullanici: str) -> None:
    """Hesabı kapatılan kişinin bütün cihazları silinir. Hesap yeniden açılırsa kişi bildirimi kendisi açar."""
    for kod in frappe.get_all(TABLO, filters={"kullanici": kullanici}, pluck="name", limit=0):
        _sil(kod)


def _sil(kod: str) -> None:
    frappe.db.delete(TABLO, {"name": kod})
    # Şifreli değerler ayrı tabloda durur. Kayıtla birlikte silinir.
    frappe.db.delete("__Auth", {"doctype": TABLO, "name": kod})


def dene(b: Baglam, kod: str) -> dict:
    """Kullanıcının kendi cihazına bir deneme bildirimi gönderir. Sonuç hemen döner."""
    if not frappe.db.exists(TABLO, {"name": kod, "kullanici": b.kullanici}):
        raise kayit_yok()
    sonuc = _cihaza_gonder(kod, {"baslik": "Deneme bildirimi", "metin": "Anlık bildirim bu cihazda çalışıyor.", "yol": "/bildirimler", "etiket": "deneme"}, b.proje)
    if sonuc == "silindi":
        # Yazı kesinleşsin diye hata değil yanıt döner. Hata yanıtında Frappe silmeyi geri alır.
        return {"gonderildi": False, "cumle": "Bu cihazın izni kapanmış. Bildirimi bu cihazda yeniden açın."}
    if sonuc != "gonderildi":
        return {"gonderildi": False, "cumle": "Bildirim gönderilemedi. Biraz sonra yeniden deneyin."}
    return {"gonderildi": True, "cumle": "Deneme bildirimini gönderdik. Bildirim birkaç saniye içinde gelir."}


# --- Gönderim -----------------------------------------------------------------------------


def sirala(bildirim_adi: str) -> None:
    """Bildirimi gönderim kuyruğuna koyar. İş, bildirimi yazan istek kesinleşince başlar.

    Tercihi çağıran denetler: `bildirim_tercihi.kanal_acik`.
    """
    alici = frappe.db.get_value(BILDIRIM, bildirim_adi, "alici")
    if not alici or not frappe.db.exists(TABLO, {"kullanici": alici}):
        return
    frappe.enqueue(
        "sales_partner_core.crm.anlik_bildirim.gonder",
        queue="short",
        timeout=EN_COK_CIHAZ * ISTEK_SURESI + 60,
        enqueue_after_commit=True,
        bildirim_adi=bildirim_adi,
    )


def gonder(bildirim_adi: str) -> dict[str, int]:
    """Kuyruktaki iş. Bir cihazın hatası öteki cihazları durdurmaz."""
    s = frappe.db.get_value(BILDIRIM, bildirim_adi, ["alici", "tur", "cumle", "kayit_turu", "kayit_kodu", "okundu"], as_dict=True)
    # Kullanıcı bildirimi bu arada okuduysa telefon boşuna çalmaz.
    if not s or s.okundu or not frappe.db.get_value("User", s.alici, "enabled"):
        return {}
    ileti = {
        "baslik": BASLIKLAR.get(s.tur, "CRM bildirimi"),
        "metin": (s.cumle or "")[:CUMLE_SINIRI],
        "yol": YOLLAR[s.kayit_turu] + s.kayit_kodu if s.kayit_turu in YOLLAR and s.kayit_kodu else "/bildirimler",
        "etiket": bildirim_adi,
    }
    return _cihazlarina_gonder(s.alici, ileti)


def ozet_sirala(alici: str, metin: str) -> None:
    """Birlikte yazılan bildirimlerin tek özetini kuyruğa koyar. Örnek: “Bugün 3 göreviniz var.”

    Tercihi çağıran denetler: özet yalnız kişinin anlık bildirimini açtığı türleri sayar.
    """
    if not frappe.db.exists(TABLO, {"kullanici": alici}):
        return
    frappe.enqueue(
        "sales_partner_core.crm.anlik_bildirim.ozet_gonder",
        queue="short",
        timeout=EN_COK_CIHAZ * ISTEK_SURESI + 60,
        enqueue_after_commit=True,
        alici=alici,
        metin=metin,
    )


def ozet_gonder(alici: str, metin: str) -> dict[str, int]:
    """Kuyruktaki iş. Özet bildirimler sayfasını açar."""
    if not frappe.db.get_value("User", alici, "enabled"):
        return {}
    return _cihazlarina_gonder(alici, {"baslik": "Bildirimleriniz", "metin": metin[:CUMLE_SINIRI], "yol": "/bildirimler", "etiket": "ozet"})


def _cihazlarina_gonder(alici: str, ileti: dict) -> dict[str, int]:
    sonuclar: dict[str, int] = {}
    proje = frappe.db.get_value("SP Kullanici Profili", {"kullanici": alici}, "proje")
    iz = _parola_izi(alici)
    for c in frappe.get_all(TABLO, filters={"kullanici": alici}, fields=["name", "parola_izi"], limit=0):
        if (c.parola_izi or "") != iz:
            # Parola cihaz açıldıktan sonra değişti. Cihaz artık kullanıcının elinde olmayabilir.
            _sil(c.name)
            sonuc = "silindi"
        else:
            sonuc = _cihaza_gonder(c.name, ileti, proje)
        sonuclar[sonuc] = sonuclar.get(sonuc, 0) + 1
    return sonuclar


def _cihaza_gonder(kod: str, ileti: dict, proje: str | None) -> str:
    """`gonderildi`, `silindi` ya da `hata` döner. Adres ve gizli değer hata kaydına yazılmaz."""
    c = frappe.db.get_value(TABLO, kod, ["acik_anahtar"], as_dict=True)
    acik, ozel = _acik_anahtar(), _ozel_anahtar()
    if not c or not acik or not ozel:
        return "hata"
    try:
        adres = get_decrypted_password(TABLO, kod, "adres")
        if not adres_gecerli(adres):
            _sil(kod)
            return "silindi"
        govde = anlik_sifre.sifrele(json.dumps(ileti, ensure_ascii=False).encode("utf-8"), c.acik_anahtar, get_decrypted_password(TABLO, kod, "gizli"))
        yanit = requests.post(
            adres,
            data=govde,
            headers={
                "Authorization": anlik_sifre.imza_basligi(adres, acik, ozel, on_yuz_adresi(proje)),
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                "TTL": str(SAKLAMA_SURESI),
                "Urgency": "high",
            },
            timeout=ISTEK_SURESI,
            allow_redirects=False,
        )
    except (requests.RequestException, frappe.ValidationError, ValueError) as hata:
        frappe.clear_messages()
        frappe.logger("sales_partner_core").warning("Anlık bildirim gönderilemedi: %s", type(hata).__name__)
        return "hata"
    if yanit.status_code in (404, 410):
        # Kullanıcı izni tarayıcıdan kapatmış ya da uygulamayı silmiş. Servis bu cihazı artık tanımaz.
        _sil(kod)
        return "silindi"
    if 200 <= yanit.status_code < 300:
        return "gonderildi"
    frappe.logger("sales_partner_core").warning("Anlık bildirim reddedildi: %s %s", urlsplit(adres).hostname, yanit.status_code)
    return "hata"
