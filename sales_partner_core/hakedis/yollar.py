"""Hakediş uçlarının yol tablosu. `rest.py` bu tabloyu kendi tablosuna ekler.

Ekleme satırı `rest.py` içindeki `YOLLAR` listesine yazılır:

    *hakedis_yollari.HAKEDIS_YOLLARI,

Dosyanın başına da şu satır eklenir:

    from sales_partner_core.hakedis import yollar as hakedis_yollari

Her yol üç parçadır: yöntem, yol deseni ve iş. Biçim `rest.YOLLAR` ile aynıdır.

Bu dosya içe aktarılırken Frappe gerekmez. Frappe yalnız istek gelince içe aktarılır.
Böylece tablo Frappe kurulu olmadan da denenir.
"""

from __future__ import annotations

import inspect
import json

from . import uclar_aciklama as uac
from . import uclar_asistan as ua
from . import uclar_hakedis as uh
from . import uclar_kisiler as uk
from . import uclar_kurallar as ukr
from . import uclar_odeme as uo
from . import uclar_rapor as ur
from . import uclar_suzgec as us
from .hata import Hata

ORNEK_VERI_AYARI = "sp_hk_ornek_veri"
ORNEK_VERI_BASLIGI = "X-Ornek-Veri"
GOVDELI_YONTEMLER = ("POST", "PUT", "PATCH")
# Bu girdileri uç sorgudan okumaz. Sarmalayıcı ayrıca doldurur.
OZEL_GIRDILER = ("depo", "b", "govde", "izinler", "eposta", "dosya", "belge_no", "taslak_denetle")

_KOD = r"(?P<kod>[^/]+)"
_AY = r"(?P<ay>[^/]+)"

TABLO = [
    # Hakediş, özet ve son olaylar
    ("GET", r"hakedis", uh.ay_getir),
    ("GET", r"hakedis/aylar", uh.aylari_getir),
    ("GET", r"hakedis/prim", uh.primleri_getir),
    ("GET", r"hakedis/oduller", uh.odulleri_getir),
    ("GET", r"hakedis/(?P<id>[^/]+)/aciklama", uh.aciklama_getir),
    ("GET", r"ozet", uh.ozet_getir),
    ("GET", r"hareketler", uh.hareketleri_getir),
    # Müşteriler
    ("GET", r"musteriler", uk.musterileri_getir),
    ("GET", rf"musteriler/{_KOD}", uk.musteri_getir),
    ("GET", rf"musteriler/{_KOD}/odemeler", uk.musteri_odemelerini_getir),
    # Ortaklar ve ağ
    ("GET", r"ortaklar", uk.ortaklari_getir),
    ("GET", rf"ortaklar/{_KOD}", uk.ortak_getir),
    ("GET", rf"ortaklar/{_KOD}/odemeler", uk.ortak_odemelerini_getir),
    ("GET", r"ag", uk.agi_getir),
    ("GET", r"ag/(?P<ortak_kodu>[^/]+)", uk.ag_ortagini_getir),
    # Profil ve bağlantılar
    ("GET", r"profil", uk.profili_getir),
    ("PUT", r"profil", uk.profili_guncelle),
    ("GET", r"baglantilar", uk.baglantilari_getir),
    ("GET", r"baglantilar/huni", uk.huniyi_getir),
    # Ay kapanışı ve takvim
    ("GET", rf"yonetim/ay-kapanisi/{_AY}", uo.kapanisi_getir),
    ("PATCH", rf"yonetim/ay-kapanisi/{_AY}", uo.kapanisi_ilerlet),
    ("POST", rf"ay-kapanisi/{_AY}/baslat", uo.kapanisi_baslat),
    ("GET", r"takvim", uo.takvimi_getir),
    # Ödemeler, belgeler ve vergi
    ("GET", r"odemeler", uo.odemeleri_getir),
    ("GET", r"yonetim/odemeler", uo.yonetim_odemelerini_getir),
    ("PATCH", r"yonetim/odemeler", uo.odemeleri_toplu_onayla),
    ("PATCH", r"yonetim/odemeler/(?P<no>[^/]+)", uo.odemeyi_isle),
    ("GET", r"belgeler", uo.belgeleri_getir),
    ("POST", r"belgeler", uo.belge_yukle),
    ("GET", r"vergi/profiller", uo.vergi_profillerini_getir),
    ("GET", r"karlilik", uo.karliligi_getir),
    # Ortak türleri, kural setleri, şemalar ve senaryolar
    *ukr.YOLLAR,
]

# Kurallı uçlar: süren işler, arama, açıklama, rapor ve süzgeç. Sabit kurallarla çalışırlar, model kullanmazlar.
# Yanıtları asistan uçları gibi her zaman örnek veri başlığını taşır.
_NESNE = r"(?P<nesne>[^/]+)/(?P<kimlik>[^/]+)"
KURALLI_TABLO = [
    ("GET", r"asistan/isler", ua.isleri_getir),
    ("GET", r"asistan/arama", ua.kayit_ara),
    ("POST", r"suzgec/cozumle", us.cumleyi_cozumle),
    ("GET", r"suzgec/oneriler", us.onerileri_getir),
    ("GET", rf"aciklama/{_NESNE}", uac.aciklama_getir),
    ("GET", rf"rapor/{_NESNE}", ur.rapor_getir),
]


def _girdiler(is_) -> list:
    return list(inspect.signature(is_).parameters)


def sorgu_adlari(is_, yol_girdileri=()) -> list:
    """İşin adres sorgusundan okuduğu girdiler. Örneğin `ay` ve `durum`."""
    return [ad for ad in _girdiler(is_) if ad not in OZEL_GIRDILER and ad not in yol_girdileri]


def _depo():
    from .frappe_depo import FrappeDepo

    return FrappeDepo()


def _yanit(govde, durum: int, kuralli: bool = False):
    import frappe
    from werkzeug.wrappers import Response

    yanit = Response(json.dumps(govde, ensure_ascii=False), status=durum, content_type="application/json; charset=utf-8")
    yanit.headers["Cache-Control"] = "no-store"
    # Örnek veri yüklüyse ekran veriyi "Örnek" diye yazar. Kurallı uç başlığı her zaman taşır.
    if kuralli or frappe.db.get_default(ORNEK_VERI_AYARI):
        yanit.headers[ORNEK_VERI_BASLIGI] = "1"
    return yanit


def _govde_oku():
    import frappe

    try:
        ham = frappe.request.get_data(as_text=True)
        return json.loads(ham) if ham else None
    except (ValueError, TypeError):
        return None


def _dosya_oku():
    """Yüklenen dosyanın bilgisi ve içeriği. Dosya yoksa `(None, None)` döner."""
    import frappe

    dosya = frappe.request.files.get("dosya") if frappe.request.files else None
    if not dosya or not dosya.filename:
        return None, None
    icerik = dosya.stream.read()
    return {"ad": dosya.filename, "tur": dosya.mimetype or "", "boyut": len(icerik)}, icerik


def _dosyayi_sakla(b, talep_no: str, bilgi: dict, icerik: bytes) -> None:
    """Belgenin içeriğini gizli Frappe dosyası olarak saklar ve ödeme talebine bağlar."""
    import frappe

    frappe.get_doc(
        {
            "doctype": "File",
            "file_name": bilgi["ad"],
            "content": icerik,
            "is_private": 1,
            "attached_to_doctype": "SP HK Odeme Talebi",
            "attached_to_name": talep_no,
        }
    ).insert(ignore_permissions=True)


def _taslak_denetle(b, bag, **adli):
    """Kural taslağının asistan taslağıyla bağını denetler. İş `taslaklar.py` dosyasındadır.

    Bağ geçerliyse kayıttan sonra çağrılacak işlev döner. O işlev asistan taslağını onaylandı yapar.
    """
    from sales_partner_core import taslaklar

    sonuc = taslaklar.taslak_bagini_denetle(b, bag, **adli)
    if not sonuc:
        return None
    return lambda: taslaklar.onaylandi_isaretle(b, sonuc["kimlik"])


def sar(yontem: str, is_, kuralli: bool = False):
    """Saf işi Frappe isteğine bağlar: oturumu okur, girdileri toplar ve gövdeyi yanıta çevirir.

    `kuralli` doğruysa yanıt örnek veri başlığını her zaman taşır.
    """
    girdiler = _girdiler(is_)

    def uc(**yol_girdileri):
        import frappe

        from sales_partner_core.baglam import ApiHatasi, baglam_al, hakedis_kapisi

        # Bütün hakediş uçlarının tek kapısı. Hakedişi göremeyen rol burada 403 alır.
        b = hakedis_kapisi(baglam_al())
        adli = dict(yol_girdileri)
        for ad in sorgu_adlari(is_, yol_girdileri):
            adli[ad] = frappe.request.args.get(ad)
        if "govde" in girdiler and yontem in GOVDELI_YONTEMLER:
            adli["govde"] = _govde_oku()
        if "izinler" in girdiler:
            from sales_partner_core.yetkiler import BUGUN_IZINLERI

            adli["izinler"] = BUGUN_IZINLERI.get(b.rol, [])
        if "eposta" in girdiler:
            adli["eposta"] = frappe.db.get_value("User", b.kullanici, "email") or b.kullanici
        if "taslak_denetle" in girdiler:
            adli["taslak_denetle"] = _taslak_denetle
        icerik = None
        if "dosya" in girdiler:
            adli["belge_no"] = frappe.request.form.get("belge_no")
            adli["dosya"], icerik = _dosya_oku()
        try:
            durum, govde = is_(_depo(), b, **adli)
            if icerik is not None:
                _dosyayi_sakla(b, govde["odeme_talebi_no"], adli["dosya"], icerik)
        except Hata as h:
            raise ApiHatasi(h.durum, h.kod, h.mesaj) from h
        frappe.db.commit()
        return _yanit(govde, durum, kuralli)

    uc.__name__ = getattr(is_, "__name__", "uc")
    uc.__doc__ = is_.__doc__
    return uc


HAKEDIS_YOLLARI = [(yontem, desen, sar(yontem, is_)) for yontem, desen, is_ in TABLO]
KURALLI_YOLLAR = [(yontem, desen, sar(yontem, is_, kuralli=True)) for yontem, desen, is_ in KURALLI_TABLO]
