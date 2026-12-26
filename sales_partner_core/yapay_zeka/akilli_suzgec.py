"""Akıllı süzgeç: düz cümleyi ekranın süzgeç nesnesine çevirir.

Sonuç her zaman denetlenmiş bir süzgeç nesnesidir: `{anahtar: değer}`. SQL ya da serbest sorgu hiçbir zaman dönmez.
Her ekranın şeması buradadır: hangi anahtar var ve hangi değerleri alabilir. Şema uygulamanın liste uçlarının
kabul ettiği adres süzgeciyle aynıdır. Şemada olmayan anahtar ve değer sonuca giremez.

Önce kurallar dener. Kurallar cümleyi tam anladıysa modele gidilmez. Anlamadığı kelime kaldıysa model dener.
Modele kayıt gitmez: yalnız ekranın şeması ve kullanıcının cümlesi gider. Cümledeki e-posta ve uzun numara maskelenir.
Hakediş ekranlarında kurallar bugünkü süzgeç motorudur: `hakedis/uclar_suzgec.py`.
"""

from __future__ import annotations

from sales_partner_core.baglam import ApiHatasi, Baglam, hakedis_kapisi
from sales_partner_core.crm.sabitler import (
    ADAY_DURUM_ADLARI,
    TALEP_DURUM_ADLARI,
    TALEP_ONCELIK_ADLARI,
)
from sales_partner_core.hakedis import uclar_suzgec
from sales_partner_core.hakedis.frappe_depo import FrappeDepo
from sales_partner_core.hakedis.gorunum import Gorunum
from sales_partner_core.hakedis.hata import Hata
from sales_partner_core.yapay_zeka import ozellik
from sales_partner_core.yapay_zeka.cekirdek import dogrulama, istem

ANLASILMADI = uclar_suzgec.ANLASILMADI
CUMLE_EN_UZUN = uclar_suzgec.CUMLE_EN_UZUN
ARA = "ara"
ARA_HARF = 60
# CRM listelerinin süzgeç şeması: liste uçlarının kabul ettiği adres süzgeci. `ara` serbest metindir.
CRM_EKRANLARI = {
    "crm-adaylar": {"isim": "adaylar", "anahtarlar": {"durum": ("Durum", ADAY_DURUM_ADLARI)}, "ara_var": False},
    "crm-gorevler": {"isim": "görevler", "anahtarlar": {"durum": ("Durum", {"acik": "Açık", "tamamlandi": "Tamamlanan"})}, "ara_var": False},
    "crm-destek": {
        "isim": "talepler",
        "anahtarlar": {
            "durum": ("Durum", TALEP_DURUM_ADLARI),
            "oncelik": ("Öncelik", TALEP_ONCELIK_ADLARI),
            "kapsam": ("Kapsam", {"hepsi": "Hepsi", "benim": "Bana atananlar", "atanmamis": "Atanmamış"}),
        },
        "ara_var": True,
    },
}
EKRANLAR = (*CRM_EKRANLARI, *uclar_suzgec.EKRANLAR)
GOREV = (
    "Kullanıcının cümlesini ekranın süzgecine çevirin. Ekranın şeması `sema` bloğundadır. Cümle `cumle` bloğundadır. "
    "Yalnız şemadaki anahtarları ve o anahtarın şemadaki değer kodlarını kullanın. Her anahtarı en çok bir kez yazın. "
    "`ara` anahtarı varsa değeri cümlede geçen bir ad ya da kelime olmalı. "
    "Cümlede karşılığı olmayan süzgeç yazmayın. Hiçbir şey çıkmıyorsa boş liste dönün."
)
CIKTI = {
    "type": "object",
    "properties": {
        "parcalar": {
            "type": "array",
            "items": {"type": "object", "properties": {"anahtar": {"type": "string"}, "deger": {"type": "string"}}, "required": ["anahtar", "deger"], "additionalProperties": False},
        }
    },
    "required": ["parcalar"],
    "additionalProperties": False,
}


def _ekran_hatasi() -> ApiHatasi:
    return ApiHatasi(400, "ekran-gecersiz", "Bu ekranın akıllı süzgeci yok.")


def _hakedis_semasi(b: Baglam, ekran: str) -> tuple[dict, dict]:
    """Hakediş ekranının şemasını bugünkü kural tablosundan çıkarır. `(şema, kural)` döner."""
    g = Gorunum(FrappeDepo(), b.proje)
    kural = uclar_suzgec.ekran_kurali(ekran, g.turler, g.bu_ay)
    anahtarlar: dict = {}
    for kalip in kural["kaliplar"]:
        ad = kural["anahtar_adlari"].get(kalip["anahtar"], kalip["anahtar"])
        anahtarlar.setdefault(kalip["anahtar"], (ad, {}))[1][kalip["deger"]] = kalip["deger_adi"]
    return {"isim": kural["isim"], "anahtarlar": anahtarlar, "ara_var": bool(kural["ara_var"])}, {"turler": g.turler, "bu_ay": g.bu_ay}


def sema(b: Baglam, ekran) -> dict:
    """Ekranın süzgeç şeması. Ekran tanınmıyorsa 400, kullanıcı ekranı kullanamıyorsa 403 verir."""
    if not isinstance(ekran, str) or ekran not in EKRANLAR:
        raise _ekran_hatasi()
    if ekran in CRM_EKRANLARI:
        return CRM_EKRANLARI[ekran]
    hakedis_kapisi(b)
    try:
        uclar_suzgec._ekran_sart(b, ekran)
    except Hata as hata:
        raise ApiHatasi(hata.durum, hata.kod, hata.mesaj) from hata
    return _hakedis_semasi(b, ekran)[0]


def _parca(sema_: dict, anahtar: str, deger: str) -> dict:
    if anahtar == ARA:
        return {"anahtar": ARA, "deger": deger, "etiket": f"Arama: {deger}"}
    ad, degerler = sema_["anahtarlar"][anahtar]
    return {"anahtar": anahtar, "deger": deger, "etiket": f"{ad}: {degerler[deger]}"}


def _crm_kurali(sema_: dict, cumle: str) -> tuple[list, list]:
    """CRM ekranının kuralı: değerin adı cümlede geçiyorsa süzgeç olur. `(parçalar, anlaşılmayan kelimeler)` döner."""
    kucuk = uclar_suzgec.kucuk(cumle)
    kelimeler = [k.strip(".,;:!?“”\"'()") for k in kucuk.split()]
    kullanilan: set = set()
    parcalar = []
    for anahtar, (_, degerler) in sema_["anahtarlar"].items():
        for deger, ad in degerler.items():
            kokler = [uclar_suzgec.kok(k) for k in uclar_suzgec.kucuk(ad).split()]
            eslesen = [k for k in kelimeler if k and any(k.startswith(kok) for kok in kokler)]
            if len({kok for kok in kokler if any(k.startswith(kok) for k in kelimeler)}) == len(kokler):
                parcalar.append(_parca(sema_, anahtar, deger))
                kullanilan.update(eslesen)
                break
    isim_koku = uclar_suzgec.kok(uclar_suzgec.kucuk(sema_["isim"]))
    dolgu = uclar_suzgec.DOLGU
    kalan = [k for k in kelimeler if k and k not in kullanilan and k not in dolgu and not k.startswith(isim_koku) and not any(k.startswith(d) for d in uclar_suzgec.DOLGU_KOKLERI)]
    return parcalar, kalan


def _model_parcalari(sema_: dict, cumle: str, yapi) -> list:
    """Modelin cevabını şemayla denetler. Tek bir geçersiz parça bütün cevabı attırır: süzgeç yarım uygulanmaz."""
    if not isinstance(yapi, dict) or not isinstance(yapi.get("parcalar"), list):
        raise ozellik.CevapGecersiz("bicim")
    parcalar, gorulen = [], set()
    kucuk_cumle = uclar_suzgec.kucuk(cumle)
    for ham in yapi["parcalar"]:
        if not isinstance(ham, dict) or not isinstance(ham.get("anahtar"), str) or not isinstance(ham.get("deger"), str):
            raise ozellik.CevapGecersiz("bicim")
        anahtar, deger = ham["anahtar"], ham["deger"].strip()
        if anahtar in gorulen:
            raise ozellik.CevapGecersiz("yinelenen-anahtar")
        gorulen.add(anahtar)
        if anahtar == ARA and sema_["ara_var"]:
            # Arama kelimesi kullanıcının cümlesinde geçmelidir: model kelime uyduramaz.
            if not deger or len(deger) > ARA_HARF or uclar_suzgec.kucuk(deger) not in kucuk_cumle or any(ord(h) < 32 for h in deger):
                raise ozellik.CevapGecersiz("arama-gecersiz")
        elif anahtar not in sema_["anahtarlar"] or deger not in sema_["anahtarlar"][anahtar][1]:
            raise ozellik.CevapGecersiz("sema-disi")
        parcalar.append(_parca(sema_, anahtar, deger))
    return parcalar


def _cevap(ekran: str, sema_: dict, parcalar: list, anlasilmayan: list, etiket: dict) -> dict:
    aciklama = f"{', '.join(p['etiket'] for p in parcalar)} süzgeciyle {sema_['isim']} gösteriliyor." if parcalar else ANLASILMADI
    return {"ekran": ekran, "arama": {p["anahtar"]: p["deger"] for p in parcalar}, "parcalar": parcalar, "aciklama": aciklama, "anlasilmayan": anlasilmayan, **etiket}


def coz(b: Baglam, govde) -> dict:
    """`POST /yapay-zeka/suzgec`. Gövde: `{ekran, cumle}`. Denetlenmiş süzgeç nesnesi döner."""
    govde = govde if isinstance(govde, dict) else {}
    ekran = govde.get("ekran")
    sema_ = sema(b, ekran)
    cumle = govde.get("cumle")
    cumle = cumle.strip() if isinstance(cumle, str) else ""
    if not cumle or len(cumle) > CUMLE_EN_UZUN:
        raise ApiHatasi(400, "cumle-gecersiz", uclar_suzgec.CUMLE_HATASI)
    if ekran in CRM_EKRANLARI:
        parcalar, anlasilmayan = _crm_kurali(sema_, cumle)
        kuralli = _cevap(ekran, sema_, parcalar, anlasilmayan, {})
    else:
        _, kural = _hakedis_semasi(b, ekran)
        kuralli = uclar_suzgec.cumleyi_coz(ekran, cumle, kural["turler"], kural["bu_ay"])
        kuralli = {ad: deger for ad, deger in kuralli.items() if ad != "uretim"}
    if kuralli["parcalar"] and not kuralli["anlasilmayan"]:
        # Kurallar cümleyi tam anladı. Kural burada yedek değildir: modele gidilmez.
        return {**kuralli, **ozellik.kuralli()}
    tanitim = {
        "ekran": sema_["isim"],
        "anahtarlar": [{"anahtar": anahtar, "ad": ad, "degerler": [{"kod": kod, "ad": deger_adi} for kod, deger_adi in degerler.items()]} for anahtar, (ad, degerler) in sema_["anahtarlar"].items()],
        "ara_var": sema_["ara_var"],
    }
    veri = istem.veri_blogu("sema", tanitim) + "\n\n" + istem.veri_blogu("cumle", dogrulama.kisisel_maskele(cumle))
    uretilen = ozellik.uret(b, "akilli-suzgec", GOREV, veri, lambda yapi: _model_parcalari(sema_, cumle, yapi), yapi=CIKTI)
    if not uretilen.model:
        return {**kuralli, **uretilen.etiket}
    return _cevap(ekran, sema_, uretilen.deger, [], uretilen.etiket)


def ekranlar(b: Baglam) -> dict:
    """`GET /yapay-zeka/suzgec/ekranlar`. Kullanıcının kullanabildiği ekranları ve süzgeç şemalarını listeler."""
    liste = []
    for ekran in EKRANLAR:
        try:
            sema_ = sema(b, ekran)
        except ApiHatasi:
            continue
        anahtarlar = [{"anahtar": anahtar, "ad": ad, "degerler": [{"kod": kod, "ad": deger_adi} for kod, deger_adi in degerler.items()]} for anahtar, (ad, degerler) in sema_["anahtarlar"].items()]
        liste.append({"ekran": ekran, "ad": sema_["isim"], "anahtarlar": anahtarlar, "ara_var": sema_["ara_var"]})
    return {"ekranlar": liste}
