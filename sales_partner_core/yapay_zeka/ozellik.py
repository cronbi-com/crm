"""Yapay zekâ özelliklerinin ortak çalıştırıcısı.

Her özellik aynı yoldan geçer:
1. Özellik kendi kademesini ve çıktı sınırını buradaki tablodan alır. Özellik model adı bilmez.
2. Aynı kullanıcı aynı girdiyle yeniden sorarsa saklanan cevap döner. Sağlayıcıya ikinci kez gidilmez.
3. Modelin cevabı özelliğin denetiminden geçer. Geçemeyen cevap atılır ve kurallı cevap kullanılır.
4. Cevabın etiketi kimin ürettiğini söyler: `kural` ya da `model`. Kural yedekse nedeni yanında yazar.

Saklanan cevap kullanıcıya ve projeye bağlıdır. Bir kullanıcının cevabı başka kullanıcıya dönmez.
Saklama süresi 10 dakikadır. Saklanan cevap Redis'te durur, veritabanına yazılmaz.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, replace

import frappe

from sales_partner_core.asistan import canli
from sales_partner_core.baglam import Baglam
from sales_partner_core.yapay_zeka import cagri, denetim
from sales_partner_core.yapay_zeka.cekirdek import havuz, istem, uretim
from sales_partner_core.yapay_zeka.cekirdek.alan import OneriGecersiz
from sales_partner_core.yapay_zeka.cekirdek.dogrulama import MetinGecersiz
from sales_partner_core.yapay_zeka.cekirdek.turler import BITIS_TAMAM

ONBELLEK_ON_EKI = "sp_yz_sonuc"
SAKLAMA_SANIYE = 600
# Web isteği sağlayıcıyı sınırsız beklemez: en çok üç deneme ve toplam 45 saniye.
HAVUZ_AYARI = havuz.HavuzAyari(en_cok_deneme=3, toplam_sure=45.0)
SISTEM_EKI = (
    "Siz bir satış ve müşteri yönetimi programının yardımcısısınız. "
    "Kısa ve yalın Türkçe yazın. Hitap “siz” olsun. Her cümlede bir düşünce anlatın. "
    "Sayıları, tarihleri ve adları veriden aynen alın. Veride olmayan sayı yazmayın. "
    "Biçim işareti, başlık ve liste işareti kullanmayın."
)


@dataclass(frozen=True)
class Tanim:
    """Özelliğin kademesi ve sınırları. `cikti_siniri` belirteç (token) sayısıdır."""

    ad: str
    kademe: str
    cikti_siniri: int
    sure_siniri: float = 30.0


OZELLIKLER = {
    t.ad: t
    for t in (
        Tanim("alan-onerisi", "hizli", 300, 20.0),
        Tanim("form-onerisi", "dengeli", 900),
        Tanim("aciklama", "dengeli", 700),
        Tanim("ozet", "dengeli", 700),
        Tanim("taslak", "dengeli", 900),
        Tanim("siradaki-adim", "hizli", 500, 20.0),
        Tanim("akilli-suzgec", "hizli", 400, 20.0),
        Tanim("rapor-anlatisi", "dengeli", 800),
        Tanim("kartvizit", "dengeli", 500, 25.0),
    )
}


class CevapGecersiz(Exception):
    """Modelin cevabı özelliğin denetiminden geçmedi."""


@dataclass(frozen=True)
class Uretilen:
    """`model` doğruysa `deger` modelin denetimden geçmiş cevabıdır. Değilse özellik kurallı cevabını verir."""

    model: bool
    deger: object
    etiket: dict


def _kasa():
    return frappe.cache() if callable(frappe.cache) else frappe.cache


def onbellegi_temizle() -> None:
    _kasa().delete_keys(ONBELLEK_ON_EKI)


def _anahtar(b: Baglam, tanim: Tanim, istek) -> str:
    govde = json.dumps(
        [tanim.ad, tanim.kademe, b.proje, b.kullanici, istek.sistem, [m.metin for m in istek.mesajlar], istek.yapi, istek.en_cok_belirtec],
        ensure_ascii=False,
        sort_keys=True,
        default=str,
    )
    return f"{ONBELLEK_ON_EKI}:{hashlib.sha256(govde.encode()).hexdigest()}"


def _adlar(b: Baglam, saglayici: str, model: str) -> dict:
    return {"saglayici": saglayici, "model": model} if canli.adlari_gorur(b.kullanici) else {}


def uret(b: Baglam, ad: str, gorev: str, veri: str, dogrula, yapi: dict | None = None, sistem_eki: str = SISTEM_EKI, ekler: tuple = ()) -> Uretilen:
    """Özelliğin isteğini modele gönderir ve cevabı denetler.

    `gorev` uygulamanın yazdığı talimattır. `veri` yalnız `istem.veri_blogu` çıktısıdır: kayıt metni talimat olamaz.
    `dogrula` modelin cevabını alır. Cevap uygunsa değeri döner, değilse `CevapGecersiz` verir.
    `ekler` isteğe eklenen dosyalardır. Ekli isteğin cevabı saklanmaz: ek kişisel bilgi taşıyabilir ve metin hep aynıdır.
    Çağıran, bekleyen yazısı olmayan bir işlemde çağırmalıdır: önce okur, sonra modeli çağırır.
    """
    tanim = OZELLIKLER[ad]
    istek = istem.istek_kur(
        gorev=gorev,
        veri=veri,
        sistem_eki=sistem_eki,
        yapi=yapi,
        secenekler={"en_cok_belirtec": tanim.cikti_siniri, "sure_siniri": tanim.sure_siniri},
    )
    if ekler:
        istek = replace(istek, mesajlar=tuple(replace(m, ekler=ekler) for m in istek.mesajlar))
    anahtar = _anahtar(b, tanim, istek)
    # `expires=True`: değer isteğin yerel belleğinde tutulmaz, süresi Redis'te sayılır.
    sakli = None if ekler else _kasa().get_value(anahtar, expires=True)
    if isinstance(sakli, dict) and "deger" in sakli:
        # Saklanan cevap döndü: sağlayıcıya gidilmedi ve belirteç harcanmadı. Denetim kaydı adları yine yazar.
        denetim.cevabi_kaydet(sakli.get("saglayici"), sakli.get("model"))
        etiket = {**uretim.model_etiketi(), "yeniden_kullanildi": True, **_adlar(b, sakli.get("saglayici", ""), sakli.get("model", ""))}
        return Uretilen(model=True, deger=sakli["deger"], etiket=etiket)
    sonuc = cagri.calistir(b, ad, tanim.kademe, istek, ayar=HAVUZ_AYARI)
    if not sonuc.canli:
        return Uretilen(model=False, deger=None, etiket={**uretim.kural_etiketi(uretim.neden_kodu(sonuc.kod)), "yeniden_kullanildi": False})
    # Model cevap verdi. Cevap denetimden geçmese de belirteç harcandı: denetim kaydı sayıyı yazar.
    denetim.cevabi_kaydet(sonuc.yanit.saglayici, sonuc.yanit.model, sonuc.yanit.kullanim.girdi, sonuc.yanit.kullanim.cikti)
    try:
        if sonuc.yanit.bitis != BITIS_TAMAM:
            raise CevapGecersiz("yarim")
        deger = dogrula(sonuc.yanit.yapi if yapi is not None else sonuc.yanit.metin)
    except (CevapGecersiz, OneriGecersiz, MetinGecersiz):
        return Uretilen(model=False, deger=None, etiket={**uretim.kural_etiketi(uretim.NEDEN_DOGRULAMA), "yeniden_kullanildi": False})
    if not ekler:
        _kasa().set_value(anahtar, {"deger": deger, "saglayici": sonuc.yanit.saglayici, "model": sonuc.yanit.model}, expires_in_sec=SAKLAMA_SANIYE)
    etiket = {**uretim.model_etiketi(), "yeniden_kullanildi": False, **_adlar(b, sonuc.yanit.saglayici, sonuc.yanit.model)}
    return Uretilen(model=True, deger=deger, etiket=etiket)


def kuralli(neden_kodu: str | None = None) -> dict:
    """Modele hiç gidilmeyen cevabın etiketi. Örnek: kişisel alan için öneri yapılmaz."""
    return {**uretim.kural_etiketi(neden_kodu), "yeniden_kullanildi": False}
