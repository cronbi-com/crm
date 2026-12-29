"""Alan asistanı: kullanıcının görebildiği bir kayıt ve değiştirebildiği bir alan için değer önerir.

Asistan yalnız önerir. Kayda hiçbir şey yazmaz. Öneriyi kullanıcı görür ve isterse formun kendi kaydetme ucuyla kaydeder.
Formun şeması uygulamanın şemasıdır: `crm/sema.py`. Şirketin özel alanları da o şemadadır.
Modelin önerisi alanın türüyle, seçenekleriyle, uzunluğuyla ve aralığıyla denetlenir. Kurala uymayan öneri atılır.
Telefon ve e-posta gibi kişisel alanlar için öneri yapılmaz: model bu bilgiyi bilemez.

Anahtar yoksa ya da model yanıt veremezse öneriyi kurallar verir. Kuralların bildiği durum azdır:
alanda tek seçenek varsa o seçenek, kaydın sorumlusu boşsa oturumdaki kullanıcı önerilir.
"""

from __future__ import annotations

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import kayitlar
from sales_partner_core.yapay_zeka import crm_veri, ozellik
from sales_partner_core.yapay_zeka.cekirdek import alan as kurallar
from sales_partner_core.yapay_zeka.cekirdek import istem
from sales_partner_core.yapay_zeka.cekirdek.dogrulama import kisisel_maskele

ornek_kayitlar = crm_veri.ornek_kayitlar

ONERI_YOK = "Bu alan için öneri yok."
MODEL_ONERI_YOK = "Yapay zekâ bu alan için öneri bulamadı."
FORM_ONERI_YOK = "Bu form için öneri yok."
TEK_SECENEK = "Bu alanda tek seçenek var."
SORUMLU_SIZ = "Kaydın sorumlusu boş. Kaydı siz açtınız."
DEGER_HARF = 500

GOREV_TEK = (
    "Aşağıdaki kayıt için tek bir alana değer önerin. Alanın tanımı `alan` bloğundadır. Kaydın bilgileri `kayit` bloğundadır. "
    "Öneriyi yalnız kayıttaki bilgiye dayandırın. Kayıtta dayanak yoksa `oneri_var` değerini false yapın. Tahmin yürütmeyin. "
    "Seçenekli alanda yalnız seçeneklerin kodunu yazın. Tarihi YYYY-AA-GG biçiminde yazın. "
    "`neden` alanına tek cümle yazın. Cümle, öneriyi kayıttaki hangi bilgiden çıkardığınızı söylesin."
)
GOREV_FORM = (
    "Aşağıdaki kayıt için formun boş alanlarına değer önerin. Alanların tanımı `alanlar` bloğundadır. Kaydın bilgileri `kayit` bloğundadır. "
    "Her alan için ayrı karar verin. Öneriyi yalnız kayıttaki bilgiye dayandırın. Dayanak yoksa o alanda `oneri_var` değerini false yapın. "
    "Seçenekli alanda yalnız seçeneklerin kodunu yazın. Tarihi YYYY-AA-GG biçiminde yazın. "
    "Her önerinin `neden` alanına tek cümle yazın. Cümle, öneriyi kayıttaki hangi bilgiden çıkardığınızı söylesin."
)


def govde_gecersiz() -> ApiHatasi:
    return ApiHatasi(400, "govde-gecersiz", "Kayıt türünü, kaydın kodunu ve alanı gönderin.")


def alan_gecersiz() -> ApiHatasi:
    return ApiHatasi(400, "alan-gecersiz", kurallar.ENGEL_CUMLELERI[kurallar.ENGEL_YOK])


def _sema(b: Baglam, tur: str, kayitli: bool) -> dict:
    form = crm_veri.DUZENLEME_FORMU[tur] if kayitli else crm_veri.YENI_KAYIT_FORMU.get(tur)
    if not form:
        raise ApiHatasi(400, "kayit-gerekli", "Bu kayıt türünde öneri için kaydın kodu gerekir.")
    sema = kayitlar.sema_getir(b, form)["sema"]
    if form == "firsat-duzenle":
        # Kayıtlı fırsatın kurumu ve kişisi önerilmez. Böylece müşteri listesi sağlayıcıya gitmez.
        sema["properties"] = {ad: tanim for ad, tanim in sema["properties"].items() if ad not in ("kurum_kodu", "kisi_kodu")}
    return sema


def _yazilanlar(sema: dict, degerler) -> dict:
    """Kullanıcının formda yazdığı ama henüz kaydetmediği değerler. Şemada olmayan ve kişisel olan alan atılır."""
    if not isinstance(degerler, dict):
        return {}
    temiz = {}
    for ad, tanim in sema["properties"].items():
        deger = degerler.get(ad)
        if deger in (None, "") or kurallar.engel(ad, tanim) is not None:
            continue
        if isinstance(deger, str):
            deger = kisisel_maskele(deger.strip())[:DEGER_HARF]
        elif not isinstance(deger, (int, float, bool)):
            continue
        temiz[ad] = deger
    return temiz


class _Baglam:
    """Önerinin bağlamı: şema, kaydın sade görünümü ve alanların bugünkü değerleri."""

    def __init__(self, b: Baglam, govde: dict):
        tur = govde.get("kayit_turu")
        if not isinstance(tur, str) or tur not in crm_veri.KAYIT_TURLERI:
            raise crm_veri.tur_gecersiz()
        kod = govde.get("kayit_kodu")
        if kod is not None and (not isinstance(kod, str) or not kod.strip()):
            raise govde_gecersiz()
        self.tur = tur
        # Önce rol denetlenir: kaydı değiştiremeyen kullanıcıya öneri yapılmaz.
        crm_veri.yazabilir_olmali(b, tur)
        self.kayit = crm_veri.oku(b, tur, kod) if kod else None
        self.sema = _sema(b, tur, kayitli=self.kayit is not None)
        self.zorunlu = set(self.sema.get("required") or [])
        self.yazilan = _yazilanlar(self.sema, govde.get("degerler"))
        self.mevcut = {**(self.kayit.ham_degerler if self.kayit else {}), **self.yazilan}

    @property
    def kod(self):
        return self.kayit.kod if self.kayit else None

    def veri(self) -> dict:
        veri = dict(self.kayit.gorunum) if self.kayit else {}
        if self.yazilan:
            veri["formda_yazilan"] = self.yazilan
        return veri

    def kaynaklar(self) -> list:
        return [crm_veri.kaynak(self.kayit)] if self.kayit else []

    def mevcut_deger(self, ad: str):
        deger = self.mevcut.get(ad)
        return None if deger in ("", []) else deger


def onerilebilir(b: Baglam, tur: str, kod: str | None) -> dict:
    """Kaydın önerilebilen alanları. Testler ve keşif için."""
    return kurallar.onerilebilir_alanlar(_sema(b, tur, kayitli=bool(kod)))


def _kural_onerisi(b: Baglam, ad: str, tanim: dict, mevcut) -> dict | None:
    """Kuralların bildiği öneriler. Hiçbiri uymuyorsa `None` döner."""
    if mevcut is not None:
        return None
    secenekler = tanim.get("enum") if isinstance(tanim.get("enum"), list) else None
    if secenekler and len(secenekler) == 1:
        return {"deger": secenekler[0], "neden": TEK_SECENEK}
    if ad == "sahip_kodu" and secenekler and b.ortak_kodu in secenekler:
        return {"deger": b.ortak_kodu, "neden": SORUMLU_SIZ}
    return None


def _oneri_govdesi(tanim: dict, oneri: dict | None) -> dict | None:
    return {"deger": oneri["deger"], "gorunen": kurallar.gorunen_deger(tanim, oneri["deger"]), "neden": oneri["neden"]} if oneri else None


def alan_onerisi(b: Baglam, govde) -> dict:
    """`POST /yapay-zeka/alan-onerisi`. Tek alan için öneri döner. Kayda yazmaz."""
    if not isinstance(govde, dict) or not isinstance(govde.get("alan"), str) or not (govde.get("kayit_kodu") or isinstance(govde.get("degerler"), dict)):
        raise govde_gecersiz()
    bag = _Baglam(b, govde)
    ad = govde["alan"]
    tanim = bag.sema["properties"].get(ad)
    engel = kurallar.engel(ad, tanim)
    if engel == kurallar.ENGEL_YOK:
        raise alan_gecersiz()
    mevcut = bag.mevcut_deger(ad)
    cevap = {
        "kayit_turu": bag.tur,
        "kayit_kodu": bag.kod,
        "alan": ad,
        "baslik": str(tanim.get("title") or ad),
        "mevcut": mevcut,
        "oneri": None,
        "mesaj": None,
        "kaynaklar": bag.kaynaklar(),
    }
    if engel:
        return {**cevap, "mesaj": kurallar.ENGEL_CUMLELERI[engel], **ozellik.kuralli()}
    veri = istem.veri_blogu("alan", kurallar.alan_tanitimi(ad, tanim, ad in bag.zorunlu)) + "\n\n" + istem.veri_blogu("kayit", bag.veri())
    uretilen = ozellik.uret(
        b,
        "alan-onerisi",
        GOREV_TEK,
        veri,
        lambda yapi: kurallar.oneriyi_coz(tanim, yapi, mevcut),
        yapi=kurallar.alan_cikti_semasi(tanim),
    )
    if uretilen.model:
        oneri = _oneri_govdesi(tanim, uretilen.deger)
        return {**cevap, "oneri": oneri, "mesaj": None if oneri else MODEL_ONERI_YOK, **uretilen.etiket}
    oneri = _oneri_govdesi(tanim, _kural_onerisi(b, ad, tanim, mevcut))
    return {**cevap, "oneri": oneri, "mesaj": None if oneri else ONERI_YOK, **uretilen.etiket}


def form_onerisi(b: Baglam, govde) -> dict:
    """`POST /yapay-zeka/form-onerisi`. Birkaç alan için tek model çağrısıyla öneri döner. Kayda yazmaz.

    `alanlar` verilmezse formun boş ve önerilebilir alanları seçilir. En çok 12 alan istenir.
    """
    if not isinstance(govde, dict) or not (govde.get("kayit_kodu") or isinstance(govde.get("degerler"), dict)):
        raise govde_gecersiz()
    bag = _Baglam(b, govde)
    istenen = govde.get("alanlar")
    if istenen is not None and (not isinstance(istenen, list) or not all(isinstance(a, str) for a in istenen)):
        raise govde_gecersiz()
    ozellikler = bag.sema["properties"]
    atilan = []
    if istenen is None:
        secilen = [ad for ad, tanim in ozellikler.items() if kurallar.engel(ad, tanim) is None and bag.mevcut_deger(ad) is None]
    else:
        secilen = []
        for ad in dict.fromkeys(istenen):
            engel = kurallar.engel(ad, ozellikler.get(ad))
            if engel:
                atilan.append({"alan": ad, "kod": engel})
            else:
                secilen.append(ad)
    secilen = secilen[: kurallar.ALAN_EN_COK]
    alanlar = {ad: ozellikler[ad] for ad in secilen}
    mevcutlar = {ad: bag.mevcut_deger(ad) for ad in secilen if bag.mevcut_deger(ad) is not None}
    cevap = {"kayit_turu": bag.tur, "kayit_kodu": bag.kod, "oneriler": [], "atilanlar": atilan, "mesaj": None, "kaynaklar": bag.kaynaklar()}

    def satir(oneri: dict) -> dict:
        tanim = alanlar[oneri["alan"]]
        return {
            "alan": oneri["alan"],
            "baslik": str(tanim.get("title") or oneri["alan"]),
            "mevcut": mevcutlar.get(oneri["alan"]),
            "deger": oneri["deger"],
            "gorunen": kurallar.gorunen_deger(tanim, oneri["deger"]),
            "neden": oneri["neden"],
        }

    if not alanlar:
        return {**cevap, "mesaj": FORM_ONERI_YOK, **ozellik.kuralli()}
    tanitim = [kurallar.alan_tanitimi(ad, tanim, ad in bag.zorunlu) for ad, tanim in alanlar.items()]
    veri = istem.veri_blogu("alanlar", tanitim) + "\n\n" + istem.veri_blogu("kayit", bag.veri())
    uretilen = ozellik.uret(
        b,
        "form-onerisi",
        GOREV_FORM,
        veri,
        lambda yapi: list(kurallar.form_onerilerini_coz(alanlar, yapi, mevcutlar)),
        yapi=kurallar.form_cikti_semasi(alanlar),
    )
    if uretilen.model:
        gecerli, model_atilan = uretilen.deger
        oneriler = [satir(o) for o in gecerli]
        return {**cevap, "oneriler": oneriler, "atilanlar": [*atilan, *model_atilan], "mesaj": None if oneriler else FORM_ONERI_YOK, **uretilen.etiket}
    oneriler = []
    for ad, tanim in alanlar.items():
        oneri = _kural_onerisi(b, ad, tanim, mevcutlar.get(ad))
        if oneri:
            oneriler.append(satir({"alan": ad, **oneri}))
    return {**cevap, "oneriler": oneriler, "mesaj": None if oneriler else FORM_ONERI_YOK, **uretilen.etiket}
