"""Yapay zekâ ayarlarının iş kuralları: sağlayıcılar, anahtarlar, sıra, kademe modelleri, deneme ve özetler.

Her işlev önce sistem yöneticisini denetler. Her değişiklik denetim kaydına bir satır yazar.
Hiçbir işlev anahtarın değerini dönmez. Yanıtta yalnız etiket, son dört harf ve durum vardır.

Gizlilik kuralı: anahtar istek gövdesinde `api_key` alanıyla gelir. Alan adı bilerek böyledir:
Frappe hata kaydında adı `key` içeren alanı ve değişkeni gizler. Gövdeyi tutan değişkenin adı `secret_` ile başlar.
"""

from __future__ import annotations

import re

import frappe
from frappe.query_builder import Case
from frappe.query_builder.functions import Count, Sum
from frappe.utils import add_days, cint, today

from sales_partner_core.bicim import json_kaydi
from sales_partner_core.baglam import ApiHatasi, denetim_yaz
from sales_partner_core.sales_partner_core.doctype.sp_yz_anahtar.sp_yz_anahtar import DURUM_SIFIR
from sales_partner_core.yapay_zeka import depo as depo_modulu
from sales_partner_core.yapay_zeka import yetki
from sales_partner_core.yapay_zeka.cekirdek import durum as durum_kurallari
from sales_partner_core.yapay_zeka.cekirdek import havuz, saglayicilar, sozler
from sales_partner_core.yapay_zeka.cekirdek.turler import API_TURLERI, KADEMELER, CagriBaglami, SaglayiciAyari
from sales_partner_core.yapay_zeka.depo import ANAHTAR, AYAR, GECIS, KULLANIM, SAGLAYICI, FrappeDeposu

KADEME_ADLARI = {"hizli": "Hızlı", "dengeli": "Dengeli", "guclu": "Güçlü"}
ETIKET_EN_COK = 80
ANAHTAR_EN_AZ, ANAHTAR_EN_COK = 8, 500
MODEL_EN_COK = 120
IZINLI_MODEL_EN_COK = 20
SINIR_EN_COK = 1_000_000
TAVAN_EN_COK = 2_000_000_000
SAKLAMA_EN_COK = 3650
OZET_GUN_EN_COK = 90
GECIS_SAYFA_BOYUTU = 50
FLOW_YONETIMI = "Bu anahtar sistem yönetimi ekranında durur. Değişikliği o ekranda yapın."


def _hata(durum: int, kod: str, mesaj: str) -> ApiHatasi:
    return ApiHatasi(durum, kod, mesaj)


def _nesne(secret_govde) -> dict:
    if not isinstance(secret_govde, dict):
        raise _hata(400, "govde-gecersiz", "İstek gövdesi bir JSON nesnesi olmalı.")
    return secret_govde


def _zaman(damga: float | None) -> str | None:
    return depo_modulu.iso_yerel(depo_modulu.yerel_an(damga)) if damga else None


def ekran_durumu(a, simdi: float) -> str:
    """Anahtarın ekranda yazılacak tek durumu. `kapali` ve `dinleniyor` saklanan durumdan türetilir."""
    if not a.etkin:
        return "kapali"
    gorunen = durum_kurallari.gorunen_durum(a.durum, simdi)
    if gorunen == "hazir" and durum_kurallari.devre_acik(a.durum, simdi):
        return "dinleniyor"
    return gorunen


def _denetim(islem: str, tur: str, ad: str, ozet: str, veri: dict | None = None) -> None:
    denetim_yaz(None, islem, tur, ad, ozet, veri)


# ---------------------------------------------------------------------------
# Görünüm
# ---------------------------------------------------------------------------


def anahtar_gorunumu(a, simdi: float) -> dict:
    dis = depo_modulu.dis_kaynak(a.kimlik)
    devre_acik = durum_kurallari.devre_acik(a.durum, simdi)
    gorunen = durum_kurallari.gorunen_durum(a.durum, simdi)
    bekleme = a.durum.bitis if gorunen != "hazir" else (a.durum.devre_bitis if devre_acik else None)
    return {
        "kimlik": a.kimlik,
        "etiket": a.etiket,
        "son_dort": a.son_dort,
        "sira": a.sira,
        "etkin": a.etkin,
        "kaynak": dis[2] if dis else depo_modulu.KAYNAK_KENDI,
        "proje": a.proje,
        "izinli_modeller": list(a.izinli_modeller),
        "durum": gorunen,
        # `kapali`: anahtar kapalı. `dinleniyor`: art arda hata verdi ve kısa süre denenmiyor.
        "ekran_durumu": ekran_durumu(a, simdi),
        "kullanilabilir": a.etkin and durum_kurallari.kullanilabilir(a.durum, simdi),
        "durum_cumlesi": sozler.anahtar_durumu_cumlesi(a.durum, a.etkin, simdi, depo_modulu.yerel_an, devre_acik),
        "bekleme_bitis": _zaman(bekleme),
        "son_kullanim": _zaman(a.durum.son_kullanim),
        "son_hata_sinifi": a.durum.son_hata_sinifi,
        "son_hata_cumlesi": sozler.SINIF.get(a.durum.son_hata_sinifi) if a.durum.son_hata_sinifi else None,
    }


def ayar_gorunumu() -> dict:
    """Ayar ekranının bütün verisi. Anahtarın değeri yoktur."""
    yetki.super_yonetici_sart()
    depo = FrappeDeposu()
    simdi = depo.simdi()
    liste = depo.saglayicilar()
    # Sistem işi: sağlayıcının ekrandaki adı okunur. İşlev başında rol denetlendi.
    adlar = {s.name: s.ad for s in frappe.get_all(SAGLAYICI, fields=["name", "ad"])}
    kendi_kodlar = set(adlar)
    flow_kodlar = {str(s.get("provider") or s.get("name")) for s in depo_modulu.flow_satirlari()}
    birincil = next((s.kod for s in liste if s.etkin), None)
    saglayici_gorunumleri = []
    for s in liste:
        anahtarlar = [anahtar_gorunumu(a, simdi) for a in depo.anahtarlar(s.kod)]
        kaynaklar = [k for k, var in ((depo_modulu.KAYNAK_KENDI, s.kod in kendi_kodlar), (depo_modulu.KAYNAK_FLOW, s.kod in flow_kodlar)) if var]
        saglayici_gorunumleri.append(
            {
                "kod": s.kod,
                "ad": adlar.get(s.kod) or saglayicilar.saglayici_adi(s.kod),
                "api": s.api,
                "taban_adres": s.taban_adres,
                "etkin": s.etkin,
                "sira": s.sira,
                "birincil": s.kod == birincil,
                "kaynaklar": kaynaklar,
                "modeller": {k: s.modeller.get(k) or None for k in KADEMELER},
                "hazir_anahtar_sayisi": sum(1 for a in anahtarlar if a["kullanilabilir"]),
                "anahtarlar": anahtarlar,
            }
        )
    var_olanlar = {s.kod for s in liste}
    durum = havuz.kullanilabilirlik(depo)
    return {
        **depo_modulu.ayarlar(),
        "kullanilabilir": durum.kullanilabilir,
        "durum_kodu": durum.kod,
        "durum_cumlesi": durum.cumle,
        "saglayicilar": saglayici_gorunumleri,
        "eklenebilir_saglayicilar": [
            {"kod": kod, "ad": tanim[0], "api": tanim[1], "taban_adres": tanim[2], "adres_gerekli": not tanim[2], "modeller": tanim[3]}
            for kod, tanim in saglayicilar.BILINEN.items()
            if kod not in var_olanlar
        ],
        "kademeler": [{"kod": k, "ad": KADEME_ADLARI[k]} for k in KADEMELER],
        "api_turleri": list(API_TURLERI),
        "frappe_ekrani": {"var": depo_modulu.flow_var_mi(), "eslenemeyenler": depo.flow_atlananlar},
    }


# ---------------------------------------------------------------------------
# Site ayarı
# ---------------------------------------------------------------------------


def _sinir_oku(govde: dict, alan: str, en_cok: int = SINIR_EN_COK) -> int:
    deger = govde[alan]
    if isinstance(deger, bool) or not isinstance(deger, int) or not 0 <= deger <= en_cok:
        raise _hata(400, "sinir-gecersiz", f"Sınır 0 ile {en_cok} arasında bir tam sayı olmalı. 0 sınırı kaldırır.")
    return deger


def ayar_degistir(govde) -> dict:
    yetki.super_yonetici_sart()
    govde = _nesne(govde)
    kayit = frappe.get_single(AYAR)
    degisen = {}
    if "etkin" in govde:
        if not isinstance(govde["etkin"], bool):
            raise _hata(400, "etkin-gecersiz", "Açık ya da kapalı değeri `true` ya da `false` olmalı.")
        degisen["etkin"] = 1 if govde["etkin"] else 0
    for alan in ("gunluk_proje_siniri", "gunluk_kullanici_siniri", "belge_belirtec_tavani"):
        if alan in govde:
            degisen[alan] = _sinir_oku(govde, alan, SINIR_EN_COK if alan != "belge_belirtec_tavani" else TAVAN_EN_COK)
    if "kullanim_saklama_gunu" in govde:
        degisen["kullanim_saklama_gunu"] = _sinir_oku(govde, "kullanim_saklama_gunu", SAKLAMA_EN_COK)
    if "saglayici_adini_goster" in govde:
        if not isinstance(govde["saglayici_adini_goster"], bool):
            raise _hata(400, "etkin-gecersiz", "Açık ya da kapalı değeri `true` ya da `false` olmalı.")
        degisen["saglayici_adini_goster"] = 1 if govde["saglayici_adini_goster"] else 0
    if not degisen:
        raise _hata(400, "degisiklik-yok", "Değiştirilecek bir alan gönderin.")
    kayit.update(degisen)
    kayit.save()
    _denetim("yz.ayar-degistir", AYAR, AYAR, "Yapay zekâ site ayarı değişti.", degisen)
    return ayar_gorunumu()


# ---------------------------------------------------------------------------
# Sağlayıcılar
# ---------------------------------------------------------------------------


def _model_oku(deger) -> str | None:
    if deger is None or deger == "":
        return None
    if not isinstance(deger, str) or len(deger.strip()) > MODEL_EN_COK or re.search(r"\s", deger.strip()):
        raise _hata(400, "model-gecersiz", f"Model adı boşluksuz ve en çok {MODEL_EN_COK} harf olmalı.")
    return deger.strip()


def _ad_oku(deger) -> str | None:
    if deger is None or deger == "":
        return None
    if not isinstance(deger, str) or len(deger.strip()) > ETIKET_EN_COK:
        raise _hata(400, "ad-gecersiz", f"Sağlayıcının adı en çok {ETIKET_EN_COK} harf olabilir.")
    return deger.strip() or None


def _modelleri_oku(deger) -> dict:
    if not isinstance(deger, dict) or any(k not in KADEMELER for k in deger):
        raise _hata(400, "kademe-gecersiz", "Modeller `hizli`, `dengeli` ve `guclu` kademeleriyle yazılmalı.")
    return {k: _model_oku(m) for k, m in deger.items()}


def _saglayici_kaydi(kod: str):
    """Sağlayıcının kendi kaydımız. Sağlayıcı yalnız Frappe ekranındaysa kayıt o değerlerle açılır."""
    if frappe.db.exists(SAGLAYICI, kod):
        return frappe.get_doc(SAGLAYICI, kod)
    ayar = next((s for s in FrappeDeposu().saglayicilar() if s.kod == kod), None)
    if ayar is None:
        raise _hata(404, "saglayici-yok", "Bu sağlayıcı bulunamadı.")
    return _saglayici_ac(ayar)


def _sonraki_sira(tablo: str, suzgec: dict | None = None) -> int:
    # Sistem işi: yalnız en büyük sıra numarası okunur. İşlevi çağıran uç rolü denetledi.
    en_buyuk = frappe.get_all(tablo, filters=suzgec or {}, pluck="sira", order_by="sira desc", limit=1)
    return cint(en_buyuk[0]) + 1 if en_buyuk else 1


def _saglayici_ac(ayar: SaglayiciAyari, sira: int | None = None, ad: str | None = None):
    kayit = frappe.get_doc(
        {
            "doctype": SAGLAYICI,
            "saglayici": ayar.kod,
            "ad": ad,
            "api": ayar.api,
            "taban_adres": ayar.taban_adres,
            "etkin": 1 if ayar.etkin else 0,
            "sira": sira if sira is not None else _sonraki_sira(SAGLAYICI),
            **{f"model_{k}": ayar.modeller.get(k) for k in KADEMELER},
            "secenekler": json_kaydi(ayar.secenekler) if ayar.secenekler else None,
        }
    )
    kayit.insert()
    return kayit


def saglayici_ekle(govde) -> dict:
    yetki.super_yonetici_sart()
    govde = _nesne(govde)
    kod = govde.get("kod")
    if not isinstance(kod, str) or not saglayicilar.KOD_KALIBI.match(kod):
        raise _hata(400, "kod-gecersiz", "Sağlayıcı kodu küçük harf, rakam, tire ve alt çizgiden oluşmalı.")
    if any(s.kod == kod for s in FrappeDeposu().saglayicilar()):
        raise _hata(409, "saglayici-var", "Bu sağlayıcı zaten ekli.")
    varsayilan = saglayicilar.varsayilan_ayar(kod)
    ayar = SaglayiciAyari(
        kod=kod,
        api=govde.get("api") or (varsayilan.api if varsayilan else ""),
        taban_adres=govde.get("taban_adres") or (varsayilan.taban_adres if varsayilan else ""),
        modeller={**(varsayilan.modeller if varsayilan else {}), **{k: m for k, m in _modelleri_oku(govde.get("modeller") or {}).items() if m}},
        secenekler=dict(varsayilan.secenekler) if varsayilan else {},
    )
    hata = saglayicilar.ayar_hatasi(ayar)
    if hata:
        raise _hata(400, "saglayici-gecersiz", hata)
    _saglayici_ac(ayar, ad=_ad_oku(govde.get("ad")))
    _denetim("yz.saglayici-ekle", SAGLAYICI, kod, f"“{saglayicilar.saglayici_adi(kod)}” sağlayıcısı eklendi.", {"api": ayar.api})
    return ayar_gorunumu()


def saglayici_degistir(kod: str, govde) -> dict:
    yetki.super_yonetici_sart()
    govde = _nesne(govde)
    kayit = _saglayici_kaydi(kod)
    degisen = {}
    if "etkin" in govde:
        if not isinstance(govde["etkin"], bool):
            raise _hata(400, "etkin-gecersiz", "Açık ya da kapalı değeri `true` ya da `false` olmalı.")
        degisen["etkin"] = 1 if govde["etkin"] else 0
    if "ad" in govde:
        degisen["ad"] = _ad_oku(govde["ad"])
    if "taban_adres" in govde:
        degisen["taban_adres"] = govde["taban_adres"] if isinstance(govde["taban_adres"], str) else ""
    if "api" in govde:
        if kod in saglayicilar.BILINEN:
            raise _hata(409, "api-degismez", "Bilinen sağlayıcının konuşma biçimi değişmez.")
        degisen["api"] = govde["api"]
    if "modeller" in govde:
        degisen.update({f"model_{k}": m for k, m in _modelleri_oku(govde["modeller"]).items()})
    if not degisen:
        raise _hata(400, "degisiklik-yok", "Değiştirilecek bir alan gönderin.")
    kayit.update(degisen)
    try:
        kayit.save()
    except frappe.ValidationError as dogrulama:
        raise _hata(400, "saglayici-gecersiz", _dogrulama_metni(dogrulama)) from None
    _denetim("yz.saglayici-degistir", SAGLAYICI, kod, f"“{saglayicilar.saglayici_adi(kod)}” sağlayıcısının ayarı değişti.", degisen)
    return ayar_gorunumu()


def _dogrulama_metni(dogrulama: Exception) -> str:
    """Kayıt kuralının cümlesi. Cümleler bu uygulamanın sabit metinleridir, kullanıcı girdisi taşımaz."""
    frappe.clear_last_message()
    return str(dogrulama) or "Kayıt kurala uymuyor."


def saglayici_sil(kod: str) -> None:
    yetki.super_yonetici_sart()
    if not frappe.db.exists(SAGLAYICI, kod):
        raise _hata(404, "saglayici-yok", "Bu sağlayıcı bulunamadı.")
    if frappe.db.exists(ANAHTAR, {"saglayici": kod, "kaynak": depo_modulu.KAYNAK_KENDI}):
        raise _hata(409, "anahtar-var", "Bu sağlayıcının anahtarları var. Önce anahtarları silin.")
    frappe.delete_doc(SAGLAYICI, kod)
    _denetim("yz.saglayici-sil", SAGLAYICI, kod, f"“{saglayicilar.saglayici_adi(kod)}” sağlayıcısı silindi.")


def sira_degistir(govde) -> dict:
    """Sağlayıcıların sırasını yazar. Listenin ilk açık sağlayıcısı birincil olur."""
    yetki.super_yonetici_sart()
    govde = _nesne(govde)
    sira = govde.get("sira")
    kodlar = [s.kod for s in FrappeDeposu().saglayicilar()]
    gecerli = isinstance(sira, list) and all(isinstance(kod, str) for kod in sira)
    if not gecerli or sorted(sira) != sorted(kodlar) or len(set(sira)) != len(sira):
        raise _hata(400, "sira-gecersiz", "Sıra listesi bütün sağlayıcıları birer kez taşımalı.")
    for no, kod in enumerate(sira, start=1):
        kayit = _saglayici_kaydi(kod)
        if cint(kayit.sira) != no:
            kayit.sira = no
            kayit.save()
    _denetim("yz.sira-degistir", SAGLAYICI, sira[0] if sira else "", "Sağlayıcıların sırası değişti.", {"sira": sira})
    return ayar_gorunumu()


# ---------------------------------------------------------------------------
# Anahtarlar
# ---------------------------------------------------------------------------


def _etiket_oku(deger) -> str:
    if not isinstance(deger, str) or not deger.strip() or len(deger.strip()) > ETIKET_EN_COK:
        raise _hata(400, "etiket-gecersiz", f"Etiket boş olamaz ve en çok {ETIKET_EN_COK} harf olabilir.")
    return deger.strip()


def _anahtar_degeri_oku(key_degeri) -> str:
    gecerli = isinstance(key_degeri, str) and ANAHTAR_EN_AZ <= len(key_degeri.strip()) <= ANAHTAR_EN_COK and not re.search(r"\s", key_degeri.strip())
    if not gecerli:
        raise _hata(400, "anahtar-gecersiz", f"Anahtar boşluksuz olmalı ve {ANAHTAR_EN_AZ} ile {ANAHTAR_EN_COK} harf arasında olmalı.")
    return key_degeri.strip()


def _izinli_modelleri_oku(deger) -> str:
    if deger is None:
        return ""
    if not isinstance(deger, list) or len(deger) > IZINLI_MODEL_EN_COK:
        raise _hata(400, "izinli-modeller-gecersiz", f"İzinli modeller en çok {IZINLI_MODEL_EN_COK} adlık bir liste olmalı.")
    return "\n".join(m for m in (_model_oku(d) for d in deger) if m)


def _proje_oku(deger) -> str | None:
    """Anahtarı yalnız bir projeye ayırır. Boş değer anahtarı bütün projelere açar."""
    if deger is None or deger == "":
        return None
    if not isinstance(deger, str) or not frappe.db.exists("SP Proje", deger):
        raise _hata(400, "proje-gecersiz", "Proje bu sitede kayıtlı bir proje olmalı.")
    return deger


def _anahtar_yaniti(kimlik: str) -> dict:
    depo = FrappeDeposu()
    # Anahtar bütün sağlayıcıların listesinde aranır: Frappe'nin kendi kaydındaki anahtarın satırı tabloda olmayabilir.
    bilgi = next((a for sag in depo.saglayicilar() for a in depo.anahtarlar(sag.kod) if a.kimlik == kimlik), None)
    if bilgi is None:
        raise _hata(404, "anahtar-yok", "Bu anahtar bulunamadı.")
    return anahtar_gorunumu(bilgi, depo.simdi())


def _kendi_anahtari(kimlik: str):
    if bool(depo_modulu.dis_kaynak(kimlik)):
        raise _hata(409, "frappe-anahtari", FLOW_YONETIMI)
    if not frappe.db.exists(ANAHTAR, kimlik):
        raise _hata(404, "anahtar-yok", "Bu anahtar bulunamadı.")
    # Satır kilitli okunur. Böylece aynı anda yazılan durum bu kaydın eski değerleriyle ezilmez.
    return frappe.get_doc(ANAHTAR, kimlik, for_update=True)


def anahtar_ekle(kod: str, secret_govde) -> dict:
    yetki.super_yonetici_sart()
    secret_govde = _nesne(secret_govde)
    etiket = _etiket_oku(secret_govde.get("etiket"))
    key_degeri = _anahtar_degeri_oku(secret_govde.get("api_key"))
    izinli = _izinli_modelleri_oku(secret_govde.get("izinli_modeller"))
    proje = _proje_oku(secret_govde.get("proje"))
    if not any(s.kod == kod for s in FrappeDeposu().saglayicilar()):
        varsayilan = saglayicilar.varsayilan_ayar(kod)
        if varsayilan is None or saglayicilar.ayar_hatasi(varsayilan):
            raise _hata(404, "saglayici-yok", "Bu sağlayıcı bulunamadı. Önce sağlayıcıyı ekleyin.")
        # Bilinen sağlayıcıya ilk anahtar eklenirken sağlayıcı kaydı varsayılanlarla açılır.
        _saglayici_ac(varsayilan)
        _denetim("yz.saglayici-ekle", SAGLAYICI, kod, f"“{saglayicilar.saglayici_adi(kod)}” sağlayıcısı eklendi.", {"api": varsayilan.api})
    if frappe.db.exists(ANAHTAR, {"saglayici": kod, "etiket": etiket}):
        raise _hata(409, "etiket-var", "Bu sağlayıcıda aynı etiketle başka bir anahtar var.")
    kayit = frappe.new_doc(ANAHTAR)
    kayit.update(
        {
            "kimlik": f"yz-{frappe.generate_hash(length=12)}",
            "saglayici": kod,
            "etiket": etiket,
            "kaynak": depo_modulu.KAYNAK_KENDI,
            "sira": _sonraki_sira(ANAHTAR, {"saglayici": kod}),
            "etkin": 1,
            "izinli_modeller": izinli,
            "proje": proje,
        }
    )
    # Değer sözlükle değil alan atamasıyla yazılır. Sözlük, çağrılan işlevlerin girdi demetinde açık dururdu.
    kayit.api_key = key_degeri
    key_degeri = ""
    kayit.insert()
    _denetim("yz.anahtar-ekle", ANAHTAR, kayit.name, f"“{saglayicilar.saglayici_adi(kod)}” sağlayıcısına “{etiket}” anahtarı eklendi.", {"saglayici": kod, "etiket": etiket})
    return _anahtar_yaniti(kayit.name)


def anahtar_degistir(kimlik: str, secret_govde) -> dict:
    yetki.super_yonetici_sart()
    secret_govde = _nesne(secret_govde)
    if bool(depo_modulu.dis_kaynak(kimlik)):
        # Frappe ekranındaki anahtarda yalnız durum sıfırlanabilir.
        if set(secret_govde) != {"yeniden_ac"} or secret_govde["yeniden_ac"] is not True:
            raise _hata(409, "frappe-anahtari", FLOW_YONETIMI)
        _anahtar_yaniti(kimlik)
        FrappeDeposu().durum_guncelle(kimlik, durum_kurallari.yeniden_ac())
        _denetim("yz.anahtar-yeniden-ac", ANAHTAR, kimlik, "Sistem yönetimi ekranındaki anahtar yeniden açıldı.")
        return _anahtar_yaniti(kimlik)
    kayit = _kendi_anahtari(kimlik)
    degisen: dict = {}
    if "etiket" in secret_govde:
        degisen["etiket"] = _etiket_oku(secret_govde["etiket"])
    if "etkin" in secret_govde:
        if not isinstance(secret_govde["etkin"], bool):
            raise _hata(400, "etkin-gecersiz", "Açık ya da kapalı değeri `true` ya da `false` olmalı.")
        degisen["etkin"] = 1 if secret_govde["etkin"] else 0
    if "sira" in secret_govde:
        if isinstance(secret_govde["sira"], bool) or not isinstance(secret_govde["sira"], int) or not 0 <= secret_govde["sira"] <= 10_000:
            raise _hata(400, "anahtar-sirasi-gecersiz", "Sıra 0 ile 10000 arasında bir tam sayı olmalı.")
        degisen["sira"] = secret_govde["sira"]
    if "izinli_modeller" in secret_govde:
        degisen["izinli_modeller"] = _izinli_modelleri_oku(secret_govde["izinli_modeller"])
    if "proje" in secret_govde:
        degisen["proje"] = _proje_oku(secret_govde["proje"])
    yeni_deger = "api_key" in secret_govde
    yeniden_ac = secret_govde.get("yeniden_ac") is True
    if not degisen and not yeni_deger and not yeniden_ac:
        raise _hata(400, "degisiklik-yok", "Değiştirilecek bir alan gönderin.")
    kayit.update(degisen)
    if yeni_deger:
        # Kayıt kuralı yeni değerde son dört harfi yeniler, sürümü artırır ve durumu sıfırlar.
        kayit.api_key = _anahtar_degeri_oku(secret_govde["api_key"])
    elif yeniden_ac:
        # Durum aynı kayıtla ve aynı işlemde sıfırlanır. Böylece değişiklik ile denetim satırı birlikte yazılır.
        kayit.update(DURUM_SIFIR)
    try:
        kayit.save()
    except frappe.ValidationError as dogrulama:
        raise _hata(409, "etiket-var", _dogrulama_metni(dogrulama)) from None
    islem = "yz.anahtar-yenile" if yeni_deger else ("yz.anahtar-yeniden-ac" if yeniden_ac and not degisen else "yz.anahtar-degistir")
    _denetim(islem, ANAHTAR, kimlik, f"“{kayit.etiket}” anahtarı değişti.", {**degisen, "deger_yenilendi": yeni_deger, "yeniden_acildi": yeniden_ac})
    return _anahtar_yaniti(kimlik)


def anahtar_sil(kimlik: str) -> None:
    yetki.super_yonetici_sart()
    kayit = _kendi_anahtari(kimlik)
    etiket, saglayici = kayit.etiket, kayit.saglayici
    frappe.delete_doc(ANAHTAR, kimlik)
    _denetim("yz.anahtar-sil", ANAHTAR, kimlik, f"“{etiket}” anahtarı silindi.", {"saglayici": saglayici, "etiket": etiket})


def anahtar_dene(kimlik: str, tasiyici=None) -> dict:
    """Anahtarı küçük bir canlı istekle dener. Sonuç sınıflandırılmış döner. Sağlayıcının ham iletisi dönmez."""
    kullanici = yetki.super_yonetici_sart()
    _anahtar_yaniti(kimlik)
    depo = FrappeDeposu()
    sonuc = havuz.anahtar_dene(depo, kimlik, tasiyici=tasiyici, baglam=CagriBaglami(proje=None, kullanici=kullanici, ozellik=havuz.DENEME_OZELLIGI))
    _denetim("yz.anahtar-dene", ANAHTAR, kimlik, "Anahtar canlı istekle denendi.", {"tamam": sonuc.tamam, "sinif": sonuc.sinif})
    return {
        "tamam": sonuc.tamam,
        "sinif": sonuc.sinif,
        "cumle": sonuc.cumle,
        "saglayici": sonuc.saglayici,
        "model": sonuc.model,
        "sure_ms": sonuc.sure_ms,
        "istek_kimligi": sonuc.istek_kimligi,
        "anahtar": _anahtar_yaniti(kimlik),
    }


# ---------------------------------------------------------------------------
# Özetler
# ---------------------------------------------------------------------------


def kullanim_ozeti(gun_sayisi) -> dict:
    """Son günlerin kullanımı: proje, kullanıcı, özellik, sağlayıcı ve modele göre. İçerik yoktur."""
    yetki.super_yonetici_sart()
    gun = int(gun_sayisi) if isinstance(gun_sayisi, str) and gun_sayisi.isdigit() else 7
    gun = min(max(gun, 1), OZET_GUN_EN_COK)
    baslangic = add_days(today(), -(gun - 1))
    # Sistem işi: kullanım kaydını yalnız sistem yöneticisi okur. İşlev başında rol denetlendi.
    # Toplamlar sorgu kurucuyla alınır: bu yazım Frappe 15 ve 16'da aynı çalışır.
    t = frappe.qb.DocType(KULLANIM)
    gruplar = (t.proje, t.kullanici, t.ozellik, t.saglayici, t.model, t.sonuc)
    sorgu = (
        frappe.qb.from_(t)
        .select(*gruplar, Count(t.name).as_("istek"), Sum(t.girdi_belirtec).as_("girdi_belirtec"), Sum(t.cikti_belirtec).as_("cikti_belirtec"))
        .where(t.gun >= baslangic)
        .groupby(*gruplar)
    )
    for grup in gruplar:
        sorgu = sorgu.orderby(grup)
    satirlar = sorgu.run(as_dict=True)
    kalemler = [
        {
            "proje": s.proje or None,
            "kullanici": s.kullanici or None,
            "ozellik": s.ozellik,
            "saglayici": s.saglayici,
            "model": s.model,
            "sonuc": s.sonuc,
            "sonuc_cumlesi": "İstek yanıtlandı." if s.sonuc == havuz.SONUC_TAMAM else sozler.SINIF.get(s.sonuc, s.sonuc),
            "istek": cint(s.istek),
            "girdi_belirtec": cint(s.girdi_belirtec),
            "cikti_belirtec": cint(s.cikti_belirtec),
        }
        for s in satirlar
    ]
    tamamlar = [k for k in kalemler if k["sonuc"] == havuz.SONUC_TAMAM]
    return {
        "gun_sayisi": gun,
        "baslangic": str(baslangic),
        "toplam": {
            "istek": sum(k["istek"] for k in kalemler),
            "yanitlanan": sum(k["istek"] for k in tamamlar),
            "girdi_belirtec": sum(k["girdi_belirtec"] for k in kalemler),
            "cikti_belirtec": sum(k["cikti_belirtec"] for k in kalemler),
        },
        "kalemler": kalemler,
        "cumle": "Bu günlerde yapay zekâ isteği yok." if not kalemler else f"Son {gun} günde {sum(k['istek'] for k in kalemler)} deneme yapıldı.",
    }


RAPOR_GRUPLARI = {"ozellik": "ozellik", "saglayici": "saglayici", "anahtar": "anahtar_etiketi", "gun": "gun", "proje": "proje"}


def kullanim_raporu(gun_sayisi, grup) -> dict:
    """Belirteç raporu: özelliğe, sağlayıcıya, anahtara, güne ya da projeye göre. İçerik yoktur.

    Girdi belirteci önbellekten okunan ve önbelleğe yazılan belirteçleri içerir. Rapor üçünü ayrı gösterir.
    Para tutarı hesaplanmaz: fiyat ayarı yoktur.
    """
    yetki.super_yonetici_sart()
    if grup not in RAPOR_GRUPLARI:
        raise _hata(400, "grup-gecersiz", "Grup şunlardan biri olmalı: " + ", ".join(RAPOR_GRUPLARI) + ".")
    gun = int(gun_sayisi) if isinstance(gun_sayisi, str) and gun_sayisi.isdigit() else 7
    gun = min(max(gun, 1), OZET_GUN_EN_COK)
    baslangic = add_days(today(), -(gun - 1))
    t = frappe.qb.DocType(KULLANIM)
    alan = t[RAPOR_GRUPLARI[grup]]
    tamam = Sum(Case().when(t.sonuc == havuz.SONUC_TAMAM, 1).else_(0))
    # Sistem işi: kullanım kaydını yalnız sistem yöneticisi okur. İşlev başında rol denetlendi.
    satirlar = (
        frappe.qb.from_(t)
        .select(
            alan.as_("anahtar"),
            Count(t.name).as_("deneme"),
            tamam.as_("yanitlanan"),
            Sum(t.girdi_belirtec).as_("girdi"),
            Sum(t.cikti_belirtec).as_("cikti"),
            Sum(t.onbellek_okuma).as_("onbellek_okuma"),
            Sum(t.onbellek_yazma).as_("onbellek_yazma"),
        )
        .where(t.gun >= baslangic)
        .groupby(alan)
        .orderby(alan)
        .run(as_dict=True)
    )
    kalemler = []
    for s in satirlar:
        girdi, okuma = cint(s.girdi), cint(s.onbellek_okuma)
        kalemler.append(
            {
                "anahtar": str(s.anahtar) if s.anahtar is not None else None,
                "deneme": cint(s.deneme),
                "yanitlanan": cint(s.yanitlanan),
                "girdi_belirtec": girdi,
                "cikti_belirtec": cint(s.cikti),
                "onbellek_okuma": okuma,
                "onbellek_yazma": cint(s.onbellek_yazma),
                # Girdinin yüzde kaçı önbellekten okundu? Tam sayıya yuvarlanır.
                "onbellek_yuzdesi": round(100 * okuma / girdi) if girdi else 0,
            }
        )
    return {
        "gun_sayisi": gun,
        "baslangic": str(baslangic),
        "grup": grup,
        "kalemler": kalemler,
        "toplam": {alan_: sum(k[alan_] for k in kalemler) for alan_ in ("deneme", "yanitlanan", "girdi_belirtec", "cikti_belirtec", "onbellek_okuma", "onbellek_yazma")},
        "para_cumlesi": "Para tutarı hesaplanmaz. Bu sitede fiyat ayarı yoktur.",
    }


def gecis_listesi(sayfa) -> dict:
    """Son geçişler. Yeni satır önce gelir. İstek içeriği yoktur."""
    yetki.super_yonetici_sart()
    no = int(sayfa) if isinstance(sayfa, str) and sayfa.isdigit() and int(sayfa) > 0 else 1
    toplam = frappe.db.count(GECIS)
    # Sistem işi: geçiş kaydını yalnız sistem yöneticisi okur. İşlev başında rol denetlendi.
    satirlar = frappe.get_all(
        GECIS,
        fields=["name", "zaman", "kullanici", "proje", "ozellik", "onceki_saglayici", "onceki_anahtar", "sonraki_saglayici", "sonraki_anahtar", "neden", "bekleme_bitis"],
        order_by="zaman desc, creation desc, name desc",
        limit_start=(no - 1) * GECIS_SAYFA_BOYUTU,
        limit=GECIS_SAYFA_BOYUTU,
    )
    return {
        "toplam": toplam,
        "sayfa": no,
        "sayfa_boyutu": GECIS_SAYFA_BOYUTU,
        "gecisler": [
            {
                "kod": s.name,
                "zaman": depo_modulu.iso_yerel(s.zaman),
                "kullanici": s.kullanici or None,
                "proje": s.proje or None,
                "ozellik": s.ozellik,
                "onceki": {"saglayici": s.onceki_saglayici, "anahtar": s.onceki_anahtar},
                "sonraki": {"saglayici": s.sonraki_saglayici, "anahtar": s.sonraki_anahtar} if s.sonraki_saglayici else None,
                "neden": s.neden,
                "neden_cumlesi": sozler.GECIS_NEDENI.get(s.neden, s.neden),
                "bekleme_bitis": depo_modulu.iso_yerel(s.bekleme_bitis),
                "cumle": _gecis_cumlesi(s),
            }
            for s in satirlar
        ],
    }


def _gecis_cumlesi(s) -> str:
    neden = sozler.GECIS_NEDENI.get(s.neden, "Anahtar yanıt veremedi.")
    onceki = f"“{s.onceki_anahtar}” ({saglayicilar.saglayici_adi(s.onceki_saglayici)})"
    if not s.sonraki_saglayici:
        return f"{neden} {onceki} anahtarından sonra hazır anahtar kalmadı."
    return f"{neden} İstek {onceki} anahtarından “{s.sonraki_anahtar}” ({saglayicilar.saglayici_adi(s.sonraki_saglayici)}) anahtarına geçti."
