"""OpenAPI yollarının yönlendiricisi.

nginx (ya da `/panel` ön yüzünün kendisi) `/api/v1/<yol>` isteğini şu adrese çevirir:
`/api/method/sales_partner_core.rest.yonlendir?yol=<yol>`.
HTTP yöntemi ve sorgu parametreleri değişmez. Gövde Frappe'nin `{message: ...}`
zarfına girmez. Gövde OpenAPI şemasıyla birebir aynıdır.

Aynı işler `/api/method/sales_partner_core.api.*` adreslerinden de çağrılabilir.
"""

import json
import re

import frappe
from werkzeug.wrappers import Response

from sales_partner_core import cikis, hesabim, kararlar, taslaklar
from sales_partner_core.asistan import calisma, canli, gercek, geri_bildirim, kurallar
from sales_partner_core.baglam import ApiHatasi, Baglam, ayni_anda_yazmaya_izin_ver, baglam_al
from sales_partner_core.crm import ozet_yollari
from sales_partner_core.crm import yollar as crm_yollari
from sales_partner_core.crm.yetki import acik_resim, crm_baglami
from sales_partner_core.hakedis import yollar as hakedis_yollari
from sales_partner_core.sohbet import kod_ucu as sohbet_kod_ucu
from sales_partner_core.sohbet import urun_ucu as sohbet_urun_ucu
from sales_partner_core.yapay_zeka import yetki as yapay_zeka_yetkisi
from sales_partner_core.yapay_zeka import yollar as yapay_zeka_yollari
from sales_partner_core.yetkiler import ekran_yetkileri

ORNEK_VERI_BASLIGI = "X-Ornek-Veri"
KAYIT_MESGUL = "Bu kaydı şu anda başka biri değiştiriyor. Biraz sonra yeniden deneyin."


def taslak_hazir_olmali() -> None:
    """Karar ve kural taslağı yalnız örnek veri dosyasını okur. Gerçek sitede uydurma tutar söylemesin diye durur.

    BORC(mvp): Taslak ucu gerçek hakediş kayıtlarını okumaz. Etkisi: gerçek sitede taslak ucu 409 döner.
    Sorumlu: proje sahibi. Kapanma koşulu: `taslaklar.py` hakediş deposunu okur.
    """
    if not kararlar.ornek_veri_mi():
        raise ApiHatasi(
            409, "asistan-hazir-degil", "Taslak hazırlama bu sitede henüz gerçek kayıtlara bağlı değil. Kararı ekranda siz verirsiniz."
        )


def _basligi_yaz(yanit: Response) -> None:
    """Örnek veri yüklüyse başlığı yazar. Ekran o yanıtı "Örnek" diye gösterir."""
    if kararlar.ornek_veri_mi():
        yanit.headers[ORNEK_VERI_BASLIGI] = "1"


def json_yaniti(govde, durum: int = 200) -> Response:
    yanit = Response(
        json.dumps(govde, ensure_ascii=False),
        status=durum,
        content_type="application/json; charset=utf-8",
    )
    yanit.headers["Cache-Control"] = "no-store"
    _basligi_yaz(yanit)
    return yanit


def bos_yanit(durum: int = 204) -> Response:
    yanit = Response(status=durum)
    yanit.headers["Cache-Control"] = "no-store"
    _basligi_yaz(yanit)
    return yanit


def hata_yaniti(h: ApiHatasi) -> Response:
    return json_yaniti({"kod": h.kod, "mesaj": h.mesaj}, h.durum)


def govde_oku():
    try:
        ham = frappe.request.get_data(as_text=True)
        return json.loads(ham) if ham else None
    except (ValueError, TypeError):
        return None


def sorgu(ad: str):
    return frappe.request.args.get(ad)


def calistir(is_) -> Response:
    """İşi çalıştırır. `ApiHatasi` gelirse değişiklikleri geri alır ve hata gövdesi döner."""
    try:
        return is_()
    except ApiHatasi as h:
        frappe.db.rollback()
        return hata_yaniti(h)
    except (frappe.QueryDeadlockError, frappe.QueryTimeoutError):
        # İki istek aynı kayıtları ters sırayla kilitledi ya da kilit çok bekledi. Hiçbir satır yazılmadı.
        frappe.db.rollback()
        frappe.clear_messages()
        return hata_yaniti(ApiHatasi(409, "kayit-mesgul", KAYIT_MESGUL))


# ---------------------------------------------------------------------------
# İşler
# ---------------------------------------------------------------------------


def proje_adi(proje: str | None) -> str | None:
    """Projenin ekranda yazan adı. Örnek: `Segika`. Ad boşsa `None` döner: frontend o zaman projenin kodunu yazar."""
    # Sistem işi: `SP Proje` tablosunu yalnız yönetici okur. Yanıta yalnız oturumdaki projenin adı çıkar.
    ad = frappe.db.get_value("SP Proje", proje, "ad") if proje else None
    return (ad.strip() or None) if isinstance(ad, str) else None


def ortak_adi(b: Baglam) -> str | None:
    """Oturumdaki ortağın ekranda yazan adı. Kullanıcı ortak değilse ya da ortak kaydı yoksa `None` döner."""
    if not b.ortak_kodu:
        return None
    # Sistem işi: kod oturumdan gelir. Yanıta yalnız kullanıcının kendi ortak kaydının adı çıkar.
    ad = frappe.db.get_value("SP HK Ortak", {"name": b.ortak_kodu, "proje": b.proje}, "ad")
    return (ad.strip() or None) if isinstance(ad, str) else None


def oturum_govdesi(b: Baglam, csrf: str) -> dict:
    """Sözleşmedeki `Oturum` gövdesi. `proje` her zaman doludur. `ortak_kodu` yönetim ekibinde boştur.

    `proje_adi` projenin adıdır. Frontend adı proje kodundan türetmez ve kod listesi tutmaz.
    Profili olmayan yöneticide ad, varsayılan projenin adıdır. Proje belirlenemiyorsa bu gövde hiç dönmez.
    """
    eposta, resim = frappe.db.get_value("User", b.kullanici, ["email", "user_image"]) or (None, None)
    return {
        "kullanici": {"ad": b.ad, "eposta": eposta or b.kullanici, "resim": acik_resim(resim)},
        "roller": [b.rol],
        "aktif_rol": b.rol,
        "ortak_kodu": b.ortak_kodu,
        "ortak_adi": ortak_adi(b),
        "proje": b.proje,
        "proje_adi": proje_adi(b.proje),
        # Yapay zekâ ayar ekranını açabilir mi? Kural ayar uçlarındaki kuralla aynıdır. Asıl denetim yine o uçlardadır.
        "sistem_yoneticisi": yapay_zeka_yetkisi.super_yonetici_mi(b.kullanici),
        "csrf_belirteci": csrf,
    }


def oturum_getir() -> Response:
    # Profili olmayan kullanıcının rolü Frappe rollerinden bulunur (CRM modül rolleri ve eski takma adlar).
    # Projesi site ayarından ya da tek proje kaydından gelir. Proje belirlenemiyorsa 403 döner.
    b = crm_baglami()
    from frappe.sessions import get_csrf_token

    csrf = get_csrf_token()
    frappe.db.commit()
    return json_yaniti(oturum_govdesi(b, csrf))


def cikis_baslat() -> Response:
    return json_yaniti(cikis.baslat(govde_oku()))


def hesabim_getir() -> Response:
    b = crm_baglami()
    return json_yaniti(hesabim.hesap(b, proje_adi(b.proje)))


def hesabim_guncelle() -> Response:
    hesabim.guncelle(crm_baglami(), govde_oku())
    return hesabim_getir()


def parola_degistir() -> Response:
    b = crm_baglami()
    kapandi = hesabim.parola_degistir(b, govde_oku())
    return json_yaniti({**hesabim.hesap(b, proje_adi(b.proje)), "diger_oturumlar_kapandi": kapandi})


def diger_oturumlari_kapat() -> Response:
    hesabim.digerlerini_kapat(crm_baglami().kullanici)
    return bos_yanit(204)


def oneriler_getir() -> Response:
    b = baglam_al()
    return json_yaniti({"oneriler": kurallar.oneriler(b) if kurallar.ornekten_mi(b) else gercek.oneriler(b)})


def sor() -> Response:
    """1. sürüm uyumluluğu. Cevap tek seferde ve sabit kurallarla döner. Çalışma kaydı tutulmaz."""
    b = baglam_al()
    govde = govde_oku()
    soru = govde.get("soru") if isinstance(govde, dict) else None
    soru = soru.strip() if isinstance(soru, str) else ""
    if not soru:
        raise ApiHatasi(400, "soru-bos", "Lütfen bir soru yazın.")
    kip = kurallar.kip_al(govde)
    ornek = kurallar.ornekten_mi(b)
    kapsam = kurallar.soru_kapsami(b, govde) if ornek else gercek.soru_kapsami(govde)
    c = (kurallar if ornek else gercek).cevapla(b, soru, kip, kapsam)
    # Hazır anahtar varsa soruyu model cevaplar. Yoksa cevap kurallıdır ve gövde bugünküyle aynıdır.
    yazilan = canli.cevabi_yaz(b, soru, kip, c, kapsam, govde.get("adres"), calisma.gecmis(b, govde.get("onceki_calisma")))
    return json_yaniti(
        {
            "soru": soru,
            # Model cevabının adı `model` adıdır. Eski istemci `X-Uretim-Surumu: 1` başlığıyla `yapay_zeka` alır.
            "uretim": canli.uretim_gorunumu(yazilan["uretim"]),
            "kip": kip,
            "zaman": kurallar.zaman() if ornek else gercek.zaman(),
            "cevap": yazilan["metin"],
            "kaynaklar": yazilan["kaynaklar"],
            "kartlar": yazilan["kartlar"],
            "adimlar": [{**a, "sira": i + 1} for i, a in enumerate(yazilan["adimlar"])],
            **yazilan["ek"],
        }
    )


def calisma_baslat() -> Response:
    govde = govde_oku()
    sonuc = calisma.baslat(govde, frappe.get_request_header("Idempotency-Key"))
    return json_yaniti(sonuc, 202)


def _sse(olaylar: list) -> str:
    parcalar = ["retry: 1000\n\n"]
    for o in olaylar:
        parcalar.append(f"id: {o['sira']}\nevent: {o['tur']}\ndata: {json.dumps(o, ensure_ascii=False)}\n\n")
    return "".join(parcalar)


def calisma_olaylari(kod: str) -> Response:
    sonra = sorgu("sonra")
    if sonra is None:
        sonra = frappe.get_request_header("Last-Event-ID")
    liste, bitti = calisma.olaylar(kod, sonra)
    kabul = frappe.get_request_header("Accept") or ""
    if "text/event-stream" in kabul and "application/json" not in kabul:
        # 2. aşamada akış açık tutulmaz. O ana kadarki olaylar SSE çerçevesi olarak döner.
        # İstemci `sonra` ile yeniden bağlanır ya da JSON yoluna geçer.
        yanit = Response(_sse(liste), status=200, content_type="text/event-stream; charset=utf-8")
        yanit.headers["Cache-Control"] = "no-store"
        _basligi_yaz(yanit)
        return yanit
    return json_yaniti({"olaylar": liste, "bitti": bitti})


def calisma_iptal(kod: str) -> Response:
    calisma.iptal(kod)
    return bos_yanit(204)


def geri_bildirim_gonder() -> Response:
    """Geri bildirim kaydedilir. İstek ekranı bekletmez, bu yüzden yanıt 202 olur."""
    return json_yaniti(geri_bildirim.kaydet(govde_oku()), 202)


def taslak_hazirla() -> Response:
    baglam_al()
    taslak_hazir_olmali()
    return json_yaniti(taslaklar.taslak_hazirla(govde_oku()), 201)


def taslak_getir(kimlik: str) -> Response:
    return json_yaniti(taslaklar.taslak_getir(kimlik))


def taslak_reddet(kimlik: str) -> Response:
    return json_yaniti(taslaklar.taslak_reddet(kimlik, govde_oku()))


def yetkiler_getir() -> Response:
    b = baglam_al()
    return json_yaniti(ekran_yetkileri(b, sorgu("ekran")))


def yardim_kisileri_getir() -> Response:
    """Yardım ekranının iletişim kişileri. Oturumu açık her rol okur. Kişiler projenin e-posta ayarında durur.

    Bağlam CRM uçlarındaki bağlamdır. Böylece profili olmayan CRM kullanıcısı da kime yazacağını görür.
    """
    from sales_partner_core.crm import yardim

    return json_yaniti(yardim.yardim_kisileri(crm_baglami()))


def kararlari_getir() -> Response:
    return json_yaniti(kararlar.kararlari_getir())


def karar_ver() -> Response:
    return json_yaniti(kararlar.karar_ver(govde_oku()))


# ---------------------------------------------------------------------------
# Yol tablosu
# ---------------------------------------------------------------------------

YOLLAR = [
    ("GET", r"oturum", oturum_getir),
    # Belirteçle giren ekranın çıkışı. İkinci adım `cikis.tamamla` adresidir.
    ("POST", r"oturum/cikis", cikis_baslat),
    # Kişinin kendi hesabı. Her rol açar.
    ("GET", r"hesabim", hesabim_getir),
    ("PUT", r"hesabim", hesabim_guncelle),
    ("POST", r"hesabim/parola", parola_degistir),
    ("POST", r"hesabim/diger-oturumlar/kapat", diger_oturumlari_kapat),
    ("GET", r"asistan/oneriler", oneriler_getir),
    ("POST", r"asistan/sor", sor),
    ("POST", r"asistan/calismalar", calisma_baslat),
    ("GET", r"asistan/calismalar/(?P<kod>[A-Za-z0-9_-]+)/olaylar", calisma_olaylari),
    ("POST", r"asistan/calismalar/(?P<kod>[A-Za-z0-9_-]+)/iptal", calisma_iptal),
    ("POST", r"asistan/geri-bildirim", geri_bildirim_gonder),
    ("POST", r"taslaklar", taslak_hazirla),
    ("GET", r"taslaklar/(?P<kimlik>[^/]+)", taslak_getir),
    ("POST", r"taslaklar/(?P<kimlik>[^/]+)/reddet", taslak_reddet),
    ("GET", r"yetkiler", yetkiler_getir),
    ("GET", r"yonetim/kararlar", kararlari_getir),
    ("PATCH", r"yonetim/kararlar", karar_ver),
    ("GET", r"yardim/kisiler", yardim_kisileri_getir),
    # Sohbetin tek oturumu: giriş yapmış kişi kendisi için tek kullanımlık kod alır.
    ("POST", r"sohbet/kod", sohbet_kod_ucu.kod_ver),
    # Sohbette “/” ile ürün arama: ucu yalnız sohbet sitesi ortak imzayla çağırır. Kişi oturumu aranmaz.
    ("POST", r"sohbet/urunler", sohbet_urun_ucu.urunleri_ver),
    # Yapay zekâ ayar uçlarını yalnız sistem yöneticisi açar. `yapay-zeka/durum` ucunu her rol okur.
    *yapay_zeka_yollari.YOLLAR,
    # CRM uçları kendi modülündedir. E-posta ve teklif PDF uçları bu tabloda yoktur.
    *crm_yollari.YOLLAR,
    # Bugün ve Dashboard sayfalarının altı ucu. Yalnız okurlar. Yol tablosu `crm/ozet_yollari.py` dosyasındadır.
    *ozet_yollari.YOLLAR,
    # Hakediş uçları kendi modülündedir. Yolların CRM ve asistan yollarıyla çakışmadığı testle denetlenir.
    *hakedis_yollari.HAKEDIS_YOLLARI,
    # Kurallı uçlar: süren işler, arama, süzgeç, açıklama ve rapor. İşleri hakediş modülündedir.
    *hakedis_yollari.KURALLI_YOLLAR,
]


@frappe.whitelist(allow_guest=True, methods=["GET", "POST", "PATCH", "PUT", "DELETE"])
def yonlendir(yol: str | None = None, **_):
    # JSON gövdeli isteklerde Frappe sorgu parametresini işlev girdisine koymaz.
    # Bu yüzden yol doğrudan adres sorgusundan okunur.
    yol = (frappe.request.args.get("yol") or yol or "").strip("/")
    ayni_anda_yazmaya_izin_ver()
    yanit = _yonlendir(yol)
    # CRM yanıtı örnek veri başlığını yalnız örnek CRM verisi yüklüyken taşır.
    # Yardım kişileri de CRM'in e-posta ayarından gelir. Canlı sitede bu yanıt örnek veri değildir.
    if yol.startswith(("crm/", "yardim/")):
        if crm_yollari.ornek_veri_mi():
            yanit.headers[ORNEK_VERI_BASLIGI] = "1"
        else:
            yanit.headers.pop(ORNEK_VERI_BASLIGI, None)
    return yanit


def _yonlendir(yol: str) -> Response:
    yontem = frappe.request.method
    yol_var = False
    for y, desen, is_ in YOLLAR:
        eslesme = re.fullmatch(desen, yol)
        if not eslesme:
            continue
        yol_var = True
        if y == yontem:
            return calistir(lambda: is_(**eslesme.groupdict()))
    if yol_var:
        return hata_yaniti(ApiHatasi(405, "yontem-yok", "Bu adres bu yöntemi kabul etmez."))
    return hata_yaniti(ApiHatasi(404, "uc-yok", "Bu adres bu sunucuda yok."))
