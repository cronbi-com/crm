"""Adayın bilgilerini değiştirme: `PATCH /crm/adaylar/<kod>` isteğinin `alanlar` bölümü.

Kurallar şunlardır:
- Form bütün alanlarıyla gelir. Gelmeyen isteğe bağlı alan boşalır. Kapalı özel alanın eski değeri kalır.
- Adayın telefonu ya da e-postası varsa ikisi birden silinemez.
- "Aramayın" diyen müşterinin bilgilerini yalnız yönetim değiştirir.
- Fırsata dönüşen aday düzenlenmez. Onun bilgileri artık kişide, kurumda ve fırsattadır.
- Telefon ya da e-posta değiştiyse benzer kayıt aranır. Kullanıcı onay vermezse 409 döner.
- Durum ve satış temsilcisi bu yolla değişmez. İkisinin kendi yolu vardır.
"""

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import bolge, kayitlar, ozel_alan, segment
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.denetim_degerleri import form_farklari
from sales_partner_core.crm.depo import Depo, sade
from sales_partner_core.crm.sema import ILETISIM_EKSIK, form_semasi

FORM = "aday-duzenle"
ARAMAYIN = "Bu müşteri aranmak istemiyor. Bilgilerini yalnız yönetim değiştirir."
DONUSTU = "Bu aday fırsata dönüştü. Bilgileri kişinin ve kurumun sayfasından değiştirin."
# Formdaki alan -> denetim cümlesindeki adı. Cümle değeri taşımaz. Değer satırın `degisiklikler` alanındadır.
ALAN_ADLARI = {
    "ad": "ad",
    "kurum_adi": "kurum",
    "telefon": "telefon",
    "eposta": "e-posta",
    "kaynak": "kaynak",
    "ihtiyac": "ihtiyaç",
    "unvan": "görev",
    "sehir": "şehir",
    "ilce": "ilçe",
    "is_merkezi": "iş merkezi",
}


def duzenleme(d: Depo, a: dict) -> dict:
    """Aday şu an düzenlenebilir mi? Düzenlenemiyorsa `cumle` nedeni söyler."""
    cumle = None
    if a["durum"] == "donustu":
        cumle = DONUSTU
    elif a["arama"] == "aramayin" and not d.b.personel:
        cumle = ARAMAYIN
    return {"acik": cumle is None, "cumle": cumle}


def form_degerleri(d: Depo, a: dict) -> dict:
    """Düzenleme formunun ilk değerleri. Değeri olmayan alanın anahtarı yoktur."""
    temel = {ad: a[ad] or None for ad in ALAN_ADLARI}
    return {**kayitlar.dolu_alanlar(temel), **ozel_alan.ham_degerler(d.ozel_alanlar, a["ozel"])}


def degisen_iletisim(a: dict, alanlar: dict) -> dict:
    """Değişen telefon ve e-posta. Benzer kayıt yalnız bu değerlerle aranır."""
    telefon, eposta = alanlar.get("telefon"), alanlar.get("eposta")
    return {
        **({"telefon": telefon} if sade(telefon) != sade(a["telefon"]) else {}),
        **({"eposta": eposta} if kayitlar.eposta_anahtari(eposta) != kayitlar.eposta_anahtari(a["eposta"]) else {}),
    }


def benzerler(d: Depo, a: dict, alanlar: dict) -> list[dict]:
    return kayitlar.benzer_kayitlar(d, degisen_iletisim(a, alanlar), haric=a["kod"])


def degisen_alanlar(a: dict, alanlar: dict) -> list[str]:
    return [ad for ad in ALAN_ADLARI if (alanlar.get(ad) or None) != (a[ad] or None)]


def belgeye_yaz(d: Depo, belge, alanlar: dict, degisenler: list[str], kurum: str | None) -> None:
    """Formda değişen bilgileri belgeye yazar, belgeyi kaydetmez. `kurum` adayın kurum alanına yazılacak değerdir."""
    if "ad" in degisenler:
        belge.first_name, belge.last_name = kayitlar.ad_bol(alanlar["ad"])
        # Frappe CRM tam adı bu iki alanla da kurar. Eski değer yeni adın önüne eklenmesin.
        belge.salutation = belge.middle_name = None
    if "kurum_adi" in degisenler:
        belge.organization = kurum
        if not kurum:
            belge.sp_kurum_adi = None
    if "telefon" in degisenler:
        belge.mobile_no = alanlar.get("telefon")
    if "eposta" in degisenler:
        belge.email = alanlar.get("eposta")
    if "kaynak" in degisenler:
        belge.source = d.frappe_adi(d.kaynak_kayitlari, alanlar["kaynak"])
        if not belge.source:
            raise kayitlar.eslesme_yok()
    if "ihtiyac" in degisenler:
        belge.sp_ihtiyac = alanlar.get("ihtiyac")
    if "unvan" in degisenler:
        # Geçmiş listelerin etiketini görev düzenlenirken kaybetmeyin.
        if belge.job_title and not segment.unvan_yaz(belge.job_title):
            belge.sp_segment_kaynak = " ".join(filter(None, (belge.get("sp_segment_kaynak"), belge.job_title)))
        belge.job_title = alanlar.get("unvan")
    for ad, alan in bolge.ALANLAR.items():
        if ad in degisenler:
            belge.set(alan, alanlar.get(ad))


def duzenle(b: Baglam, kod: str, govde: dict) -> dict:
    """Çağıran yazma iznini denetlemiştir: `kayitlar.aday_guncelle`."""
    d = Depo(b)
    a = kayitlar.bul_ya_da_404(d, "aday", kod)
    if govde.get("durum") is not None or govde.get("sahip_kodu") is not None:
        raise ApiHatasi(400, "alan-gecersiz", "Bilgileri, durumu ve satış temsilcisini ayrı ayrı değiştirin.")
    if a["durum"] == "donustu":
        raise ApiHatasi(409, "durum-uygun-degil", DONUSTU)
    if not duzenleme(d, a)["acik"]:
        raise ApiHatasi(403, "aramayin", ARAMAYIN)
    alanlar = kayitlar.formu_dogrula(d, FORM, govde["alanlar"])
    if alanlar.get("telefon") != a["telefon"]:
        kayitlar.telefonu_dogrula(alanlar.get("telefon"))
    if (a["telefon"] or a["eposta"]) and not (alanlar.get("telefon") or alanlar.get("eposta")):
        raise ApiHatasi(400, "alan-gecersiz", ILETISIM_EKSIK)
    belge = kayitlar.kilitli_belge("CRM Lead", a["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(a["_sahip"]))
    if govde.get("mukerrer_onayi") is not True and benzerler(d, a, alanlar):
        raise kayitlar.mukerrer_var()

    degisenler = degisen_alanlar(a, alanlar)
    ozel = ozel_alan.degerleri_birlestir(d.ozel_alanlar, alanlar, a["ozel"])
    ozel_degisti = ozel_alan.degerleri_oku(ozel) != a["ozel"]
    if not degisenler and not ozel_degisti:
        return kayitlar.aday_ayrintisi(d, a)
    kurum = kayitlar.aday_kurumu(d, alanlar.get("kurum_adi"), a["_sahip"], alanlar) if "kurum_adi" in degisenler else None
    belgeye_yaz(d, belge, alanlar, degisenler, kurum)
    belge.sp_ozel = ozel
    belge.save()
    adlar = [ALAN_ADLARI[ad] for ad in degisenler] + (["ek alanlar"] if ozel_degisti else [])
    eski = kayitlar.eski_form(FORM, a, a["ozel"])
    denetim_yaz(
        b,
        "kayit-degisikligi",
        f"“{alanlar['ad']}” adlı adayın bilgilerini değiştirdi. Değişen bilgiler: {', '.join(adlar)}.",
        {"kod": a["kod"], "ad": alanlar["ad"]},
        degisiklikler=form_farklari(form_semasi(FORM, {}, d.ozel_gruplari)["properties"], eski, alanlar),
    )
    return kayitlar.aday_getir(b, kod)
