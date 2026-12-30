"""Benzer kayıt uyarısından birleştirme. Kullanıcı yazdığı formu var olan kayda işler.

İki durum vardır:
- Yeni kayıt formu: yazılan bilgiler var olan kayda geçer. İkinci kayıt hiç açılmaz.
- Aday düzenleme formu (`aday_kodu` gelir): önce form adaya yazılır, sonra iki aday tek kayda iner.
  İkisi aynı veritabanı işlemindedir. Biri hata verirse ötekisi de geri alınır.

Hangi alanın karşılaştırıldığını ve nasıl yazıldığını `birlestirme_alanlari.py` bilir. İki kaydı `mukerrer.birlestir`
birleştirir. Bu modül yalnız formu bu kuralların anladığı kayda çevirir.

Kurallar:
- Dolu alan sessizce değişmez. Değerler farklıysa alan `cakisanlar` listesindedir ve kullanıcı seçer.
  Seçim gelmezse sunucu birleştirmez. Öneri yalnız ekranda baştan seçili gelir.
- Aynı bilginin başka yazılışı çakışma değildir. Örnek: "0555 700 10 20" ile "+90 555 700 10 20".
- Yeni aday var olan kişiye, yeni kişi var olan adaya işlenebilir. O kayıtta yeri olmayan bilgi nota yazılır.
- Kayıtlı bir aday kişiyle birleşmez. İkisi ayrı türde kayıttır.
- Form, "aramayın" diyen ya da fırsata dönüşen adaya işlenmez: `aday_duzenle.duzenleme`. İki kayıtlı aday
  birleşirken `mukerrer.birlestir` kuralı geçerlidir: "aramayın" durumu kalan adayda korunur.
- Karşılaştırma hiçbir şey yazmaz.
"""

from dataclasses import replace

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import aday_duzenle, bolge, devir, durum_gruplari, kayitlar, mukerrer, ozel_alan
from sales_partner_core.crm import birlestirme_alanlari as ba
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import Depo, sade
from sales_partner_core.crm.sabitler import NOT_EN_UZUN, TABLOLAR
from sales_partner_core.crm.sema import form_semasi
from sales_partner_core.crm.telefon import numara_anahtari
from sales_partner_core.crm.yetki import yazma_izni

# Henüz kaydedilmemiş formun kodu. Seçimde kayıt kodunun yerine geçer.
FORM_KODU = "form"
# Form -> formun işlenebildiği kayıt türleri.
HEDEFLER = {"aday": ("aday", "kisi"), "kisi": ("kisi", "aday"), "kurum": ("kurum",)}
# Kaydın türü -> karşılaştırma alanının kodu -> formdaki adı. Özel alanlar ayrıca eklenir.
FORM_ALANLARI = {
    "aday": {
        "ad": "ad", "telefon": "telefon", "eposta": "eposta", "kurum": "kurum_adi", "sorumlu": "sahip_kodu",
        "kaynak": "kaynak", "ihtiyac": "ihtiyac", "sehir": "sehir", "job-title": "unvan",
    },
    "kisi": {"ad": "ad", "telefon": "telefon", "eposta": "eposta", "kurum": "kurum_kodu", "sehir": "sehir", "sorumlu": "sahip_kodu", "unvan": "unvan"},
    "kurum": {"ad": "ad", "sektor": "sektor", "sehir": "sehir", "sorumlu": "sahip_kodu"},
}
TUR_BELIRTME = {"aday": "adaya", "kisi": "kişiye", "kurum": "kuruma"}
FORM_BASLIKLARI = {"aday": "Yeni aday formuna yazılan bilgiler:", "kisi": "Yeni kişi formuna yazılan bilgiler:"}
# Yazılışı önemsiz alanlar: harf büyüklüğü, noktalama ve şirket eki fark sayılmaz.
YAZILISI_ONEMSIZ = {"ad", "kurum", "sehir", "sektor", "unvan", "job-title"}
AYRI_TUR = "Aday ile kişi ayrı türde kayıttır. Bu ikisi tek kayda inmez."


def _gecersiz() -> ApiHatasi:
    return ApiHatasi(400, "birlestirme-gecersiz", "Birleştirilecek formu ve kaydı gönderin.")


# --- Formdan kayıt -------------------------------------------------------------------------


def _hedefin_alanlari(d: Depo, form: str, tur: str, alanlar: dict) -> tuple[dict, list[dict]]:
    """Formun değerlerini hedef türün alanlarına çevirir. O türde yeri olmayan dolu alanlar ayrıca döner."""
    if form == tur:
        return alanlar, []
    sonuc = {ad: alanlar.get(ad) for ad in ("ad", "telefon", "eposta", "unvan", "sahip_kodu")}
    if tur == "aday":
        sonuc["kurum_adi"] = kayitlar.gorunen_ad(d, "kurum", alanlar.get("kurum_kodu"))
    else:
        kurum = sade(alanlar.get("kurum_adi"))
        sonuc["kurum_kodu"] = next((k["kod"] for k in d.kurumlar if kurum and sade(k["ad"]) == kurum), None)
    yazilan = {ad for ad, deger in sonuc.items() if deger}
    if yazilan & {"kurum_adi", "kurum_kodu"}:
        yazilan |= {"kurum_adi", "kurum_kodu"}
    sema = form_semasi(form, kayitlar.secenekler(d), d.ozel_gruplari)["properties"]
    ozel = {t["anahtar"]: t for t in d.ozel_gruplari[form]}

    def metin(ad: str, deger) -> str:
        if ad in ozel:
            return ozel_alan.deger_metni(ozel[ad], deger)
        return sema[ad].get("x-etiketler", {}).get(deger, str(deger))

    kalanlar = sorted((ad for ad in sema if ad not in yazilan and alanlar.get(ad) not in (None, "")), key=lambda ad: sema[ad]["x-sira"])
    if tur == "kisi":
        sonuc.update({ad: alanlar.get(ad) for ad in bolge.ALANLAR})
    return sonuc, [{"ad": sema[ad]["title"], "deger": metin(ad, alanlar[ad])} for ad in kalanlar]


def _formdan_kayit(d: Depo, tur: str, alanlar: dict) -> ba.Kayit:
    """Formu, kaydedilmemiş bir kayda çevirir. Veritabanına hiçbir şey yazmaz."""
    belge = frappe.new_doc(TABLOLAR[tur])
    belge.sp_ozel = ozel_alan.degerleri_sec(d.ozel_gruplari[tur], alanlar)
    ilk_ad, soyad = kayitlar.ad_bol(alanlar["ad"])
    satir = {"kod": FORM_KODU, "ad": alanlar["ad"], "_sahip": kayitlar.secilen_temsilci(d, alanlar)}
    if tur == "aday":
        gruplar = durum_gruplari.satir(d.b.proje, "yeni", dict.fromkeys(durum_gruplari.SAKLANANLAR))
        kaynak = d.frappe_adi(d.kaynak_kayitlari, alanlar["kaynak"]) if alanlar.get("kaynak") else None
        if alanlar.get("kaynak") and not kaynak:
            raise kayitlar.eslesme_yok()
        satir |= {"durum": "yeni", **gruplar, **{ad: alanlar.get(ad) or None for ad in ("telefon", "eposta", "kurum_adi", "kaynak", "ihtiyac", *bolge.ALANLAR)}}
        belge.update(
            {
                "first_name": ilk_ad, "last_name": soyad, "lead_name": alanlar["ad"], "job_title": alanlar.get("unvan"),
                "organization": alanlar.get("kurum_adi"), "mobile_no": alanlar.get("telefon"), "email": alanlar.get("eposta"),
                "source": kaynak,
                "sp_ihtiyac": alanlar.get("ihtiyac"), **bolge.frappe_alanlari(alanlar),
            }
        )
    elif tur == "kisi":
        satir |= {ad: alanlar.get(ad) or None for ad in ("telefon", "eposta", "unvan", "kurum_kodu", *bolge.ALANLAR)}
        belge.update(bolge.frappe_alanlari(alanlar))
        kurum = d.bul("kurum", satir["kurum_kodu"]) if satir["kurum_kodu"] else None
        belge.update({"first_name": ilk_ad, "last_name": soyad, "company_name": kurum["_ad"] if kurum else None})
    else:
        satir |= {"_sektor": alanlar.get("sektor"), "_sehir": alanlar.get("sehir"), "_ust": None}
        satir |= {ad: alanlar.get(ad) or None for ad in ("ilce", "is_merkezi")}
        belge.update({"industry": alanlar.get("sektor"), **bolge.frappe_alanlari(alanlar)})
    return ba.Kayit(satir, belge)


def _duzenlenen_kayit(d: Depo, a: dict, alanlar: dict) -> tuple[ba.Kayit, set[str]]:
    """Düzenlenen adayın formdaki hâli ve formda değişen alanların kodları. Kayıt değişmez."""
    belge = frappe.get_doc(TABLOLAR["aday"], a["_ad"])
    degisenler = aday_duzenle.degisen_alanlar(a, alanlar)
    aday_duzenle.belgeye_yaz(d, belge, alanlar, degisenler, alanlar.get("kurum_adi"))
    belge.sp_ozel = ozel_alan.degerleri_birlestir(d.ozel_alanlar, alanlar, a["ozel"])
    yeni = ozel_alan.degerleri_oku(belge.sp_ozel)
    ozel = {f"{ba.OZEL_ONEKI}{t['anahtar']}" for t in d.ozel_alanlar if yeni.get(t["anahtar"]) != a["ozel"].get(t["anahtar"])}
    kodlar = {kod for kod, ad in FORM_ALANLARI["aday"].items() if ad in degisenler}
    if set(degisenler) & set(bolge.ALANLAR):
        # Şehir, ilçe ve iş merkezi tek seçimdir: `birlestirme_alanlari._bolge`.
        kodlar.add("sehir")
    return ba.Kayit({**a, **{ad: alanlar.get(ad) or None for ad in degisenler}}, belge), kodlar | ozel


# --- Karşılaştırma -------------------------------------------------------------------------


def _anahtar(kod: str, deger: str) -> str:
    if kod == "telefon":
        return numara_anahtari(deger)
    if kod == "eposta":
        return kayitlar.eposta_anahtari(deger)
    return sade(deger) if kod in YAZILISI_ONEMSIZ else " ".join(deger.split())


def _ayni(kod: str, bir: str, iki: str) -> bool:
    """İki değer aynı bilgi mi? Telefonun ve adın yazılışı önemsizdir. Öteki alanlarda yalnız boşluk önemsizdir."""
    return bir == iki or bool(_anahtar(kod, bir)) and _anahtar(kod, bir) == _anahtar(kod, iki)


def _uzun_ad(a: ba.Alan, iki: tuple[ba.Kayit, ba.Kayit]) -> str | None:
    """Kısa adın bütün kelimeleri uzun addaysa uzun adın kaydı. Örnek: "Derya Tan" ile "Derya Nur Tan"."""
    bir, ikinci = ({sade(kelime) for kelime in (a.oku(k) or "").split()} for k in iki)
    if not bir or not ikinci or bir == ikinci or not (bir < ikinci or ikinci < bir):
        return None
    return iki[1 if bir < ikinci else 0].kod


class _Hazirlik:
    """İstekteki form ile benzer kaydın karşılaştırması. Yetkiyi, formu ve engelleri denetler."""

    def __init__(self, b: Baglam, govde):
        for is_ in ("kayit", "birlestir"):
            yazma_izni(b, is_)
        self.govde = govde = kayitlar.nesne(govde)
        self.form, self.tur, self.kod = (govde.get(ad) for ad in ("form", "kayit_turu", "kayit_kodu"))
        self.aday_kodu = govde.get("aday_kodu")
        if not isinstance(self.form, str) or self.tur not in HEDEFLER.get(self.form, ()) or not isinstance(self.kod, str):
            raise _gecersiz()
        if self.aday_kodu is not None and (self.form != "aday" or self.aday_kodu == self.kod):
            raise _gecersiz()
        self.d = d = Depo(b)
        # Görülemeyen kayıt yok sayılır. Form bundan sonra okunur.
        satir = kayitlar.bul_ya_da_404(d, self.tur, self.kod)
        self.hedef = ba.Kayit(satir, frappe.get_doc(TABLOLAR[self.tur], satir["_ad"]))
        self.degisenler: set[str] = set()
        # Kullanıcı formda sildiği ilçeyi benzer kayıtta da görür. O bilgi sorulmadan geri gelmez.
        self.bolge_sorulur = False
        self.yeri_olmayanlar: list[dict] = []
        if self.aday_kodu is None:
            self._yeni_kaydi_hazirla()
        else:
            self._duzenlemeyi_hazirla()

    def _formu_oku(self, form: str) -> dict:
        return kayitlar.formu_dogrula(self.d, form, self.govde.get("alanlar"))

    def _yeni_kaydi_hazirla(self) -> None:
        d, tur = self.d, self.tur
        alanlar = self._formu_oku(self.form)
        alanlar, self.yeri_olmayanlar = _hedefin_alanlari(d, self.form, tur, alanlar)
        if not _ayni("telefon", alanlar.get("telefon") or "", self.hedef.satir.get("telefon") or ""):
            kayitlar.telefonu_dogrula(alanlar.get("telefon"))
        self.gelen = _formdan_kayit(d, tur, alanlar)
        iki = (self.hedef, self.gelen)
        formda = {*FORM_ALANLARI[tur], *(f"{ba.OZEL_ONEKI}{t['anahtar']}" for t in d.ozel_gruplari[tur])}
        self.alanlar = self._oner([a for a in ba.alanlar(d, tur, iki) if a.kod in formda], iki)
        self.engel = aday_duzenle.duzenleme(d, self.hedef.satir)["cumle"] if tur == "aday" else None

    def _duzenlemeyi_hazirla(self) -> None:
        d = self.d
        a = kayitlar.bul_ya_da_404(d, "aday", self.aday_kodu)
        if self.tur != "aday":
            self.gelen, self.alanlar, self.engel = ba.Kayit(a, frappe.get_doc(TABLOLAR["aday"], a["_ad"])), [], AYRI_TUR
            return
        if self.govde.get("aday_surumu") != a["surum"]:
            # Form eski değerleri taşır. Karşılaştırma başkasının değişikliğini kullanıcınınki gibi gösterirdi.
            raise kayitlar.surum_eski()
        self.gelen, self.degisenler = _duzenlenen_kayit(d, a, self._formu_oku(aday_duzenle.FORM))
        iki = (self.hedef, self.gelen)
        self.engel = aday_duzenle.duzenleme(d, a)["cumle"] or mukerrer.birlesme_engeli(d, "aday", iki)
        self.bolge_sorulur = any(
            a[ad] and not self.gelen.satir[ad] and bolge.sade(a[ad]) == bolge.sade(self.hedef.satir[ad]) for ad in bolge.ALANLAR
        )
        alanlar = [replace(x, birlesen=None) if x.kod == "sehir" and self.bolge_sorulur else x for x in ba.alanlar(d, "aday", iki)]
        self.alanlar = self._oner(alanlar, iki)

    def _oner(self, alanlar: list[ba.Alan], iki: tuple[ba.Kayit, ba.Kayit]) -> list[ba.Alan]:
        """Kullanıcının az önce yazdığı değeri ve daha uzun adı önerir. Var olan öneri değişmez."""

        def onerilen(a: ba.Alan) -> str | None:
            # Kullanıcı bölgeyi formda değiştirdiyse sildiği ilçe geri önerilmez.
            bolge_degisti = a.kod == "sehir" and a.kod in self.degisenler
            if a.zorunlu_kod or a.yalniz_kalan or (a.onerilen_kod and not bolge_degisti):
                return a.onerilen_kod
            if a.kod in self.degisenler:
                sildi = a.kod == "sehir" and self.bolge_sorulur
                return self.gelen.kod if a.oku(self.gelen) or sildi else None
            return _uzun_ad(a, iki) if a.kod == "ad" and self.tur != "kurum" else None

        return [replace(a, onerilen_kod=onerilen(a)) for a in alanlar]

    def cakisanlar(self) -> list[str]:
        """İki kayıtta da dolu ve farklı olan alanlar. Kullanıcının seçemediği alan bu listede yoktur."""
        sonuc = []
        for a in self.alanlar:
            bir, iki = a.oku(self.hedef), a.oku(self.gelen)
            if a.kod == "sehir" and self.bolge_sorulur:
                sonuc.append(a.kod)
            elif bir and iki and not a.birlesen and not a.yalniz_kalan and not a.zorunlu_kod and not _ayni(a.kod, bir, iki):
                sonuc.append(a.kod)
        return sonuc


def karsilastir(b: Baglam, govde) -> dict:
    """Benzer kayıt ile form yan yana. İlk kayıt var olan kayıttır. Hiçbir şey yazılmaz."""
    h = _Hazirlik(b, govde)
    iki = (h.hedef, h.gelen)
    yeni = h.aday_kodu is None
    ayri = h.engel == AYRI_TUR
    donusen = [k for k in iki if ba.donustu(k)] if h.tur == "aday" else []
    if yeni:
        kalmasi_gereken = onerilen = h.hedef.kod
        gelen = {"kayit_kodu": FORM_KODU, "ad": h.gelen.satir["ad"], "kayit_tarihi": None, "surum": "", "baglilar": [], "durum_isleri": []}
    else:
        kalmasi_gereken = donusen[0].kod if len(donusen) == 1 else None
        onerilen = kalmasi_gereken or min((k.kod for k in iki), key=mukerrer.kod_sirasi)
        gelen = mukerrer.kayit_yaniti(h.d, "aday", h.gelen)
    return {
        "kayit_turu": h.tur,
        "engel": h.engel,
        "kalmasi_gereken": kalmasi_gereken,
        "onerilen_kalan": h.hedef.kod if ayri else onerilen,
        "kayitlar": [mukerrer.kayit_yaniti(h.d, h.tur, h.hedef), gelen],
        "alanlar": [mukerrer.alan_yaniti(a, iki) for a in h.alanlar],
        "cakisanlar": h.cakisanlar(),
        "yeri_olmayanlar": h.yeri_olmayanlar,
    }


# --- Birleştirme ---------------------------------------------------------------------------


def birlestir(b: Baglam, govde) -> dict:
    """Formu var olan kayda işler. `secimler` hangi bilginin nereden kalacağını söyler."""
    h = _Hazirlik(b, govde)
    if h.engel:
        raise ApiHatasi(409, "birlesmez", h.engel)
    surum = h.govde.get("kayit_surumu")
    if not isinstance(surum, str) or not surum:
        # Sürüm çift tıklamayı da durdurur: ilk istek kaydın sürümünü değiştirir.
        raise ApiHatasi(400, "surum-eksik", "Kaydın sürümünü gönderin. Sayfayı yenileyin.")
    if set(h.cakisanlar()) - set(kayitlar.nesne(h.govde.get("secimler") or {})):
        raise ApiHatasi(409, "secim-eksik", "İki kayıtta farklı bilgiler var. Hangisinin kalacağını seçin.")
    return _yeni_kaydi_isle(b, h, surum) if h.aday_kodu is None else _duzenlemeyi_birlestir(b, h, surum)


def _duzenlemeyi_birlestir(b: Baglam, h: _Hazirlik, surum: str) -> dict:
    kalan = h.govde.get("kalan_kodu") or min((h.hedef.kod, h.aday_kodu), key=mukerrer.kod_sirasi)
    if kalan not in (h.hedef.kod, h.aday_kodu):
        raise _gecersiz()
    silinen = h.aday_kodu if kalan == h.hedef.kod else h.hedef.kod
    kayit = {h.hedef.kod: h.hedef, h.aday_kodu: h.gelen}
    # Seçim yazmadan önce çözülür. Böylece formda yazılan değerin önerisi de geçerli olur.
    secim = ba.secimi_coz(h.alanlar, h.govde.get("secimler"), kayit[kalan], kayit[silinen])
    # `mukerrer.birlestir` ile aynı kilit sırası. Karşılıklı iki istek birbirini kilitlemez, eski sürüm de burada durur.
    surumler = {h.hedef.kod: surum, h.aday_kodu: h.govde.get("aday_surumu")}
    for k in sorted(kayit.values(), key=lambda k: k.belge.name):
        mukerrer.kilitle(h.d, "aday", k.satir, surumler[k.kod])
    alanlar = h.govde["alanlar"]
    aday_duzenle.duzenle(b, h.aday_kodu, {"alanlar": alanlar, "surum": h.govde.get("aday_surumu"), "mukerrer_onayi": True})
    kaynak_hedef = {"kaynak": silinen, "hedef": kalan}
    return mukerrer.birlestir(
        b,
        {
            "kayit_turu": "aday",
            **{f"{ad}_kodu": kod for ad, kod in kaynak_hedef.items()},
            **{f"{ad}_surum": surum for ad, kod in kaynak_hedef.items() if kod == h.hedef.kod},
            # Birleşen değerin kaydı yoktur. `mukerrer.birlestir` onu yeniden hesaplar.
            "alanlar": {kod: k.kod for kod, k in secim.items() if k.kod},
        },
    )


def _yeni_kaydi_isle(b: Baglam, h: _Hazirlik, surum: str) -> dict:
    d, tur, gelen = h.d, h.tur, h.gelen
    secim = ba.secimi_coz(h.alanlar, h.govde.get("secimler"), h.hedef, gelen)
    hedef = mukerrer.kilitle(d, tur, h.hedef.satir, surum)
    secilenler = h.govde.get("secimler") or {}

    def gecer(a: ba.Alan) -> bool:
        """Aynı bilginin başka yazılışı kayıttaki değeri değiştirmez. Kullanıcı o yazılışı seçtiyse değiştirir."""
        if a.birlesen and secim[a.kod] is a.birlesen.kayit:
            return a.birlesen.metin != a.oku(hedef)
        eski, yeni = a.oku(hedef), a.oku(gelen)
        return secim[a.kod] is gelen and bool(yeni) and (a.kod in secilenler or not (eski and _ayni(a.kod, eski, yeni)))

    gecenler = {a.kod: a.ad for a in h.alanlar if gecer(a)}
    if "telefon" in gecenler:
        kayitlar.telefonu_dogrula(gelen.satir["telefon"])
    sahip = (gelen if "sorumlu" in gecenler else hedef).satir["_sahip"]
    if tur == "aday" and "kurum" in gecenler:
        yer = (secim["sehir"] if "sehir" in gecenler else hedef).satir
        gelen.belge.organization = kayitlar.aday_kurumu(d, gelen.satir["kurum_adi"], sahip, yer)
    if tur == "kurum" and "sektor" in gecenler:
        kayitlar.sektoru_ac(gelen.belge.industry)
    izinsiz = tur != "kurum" or d.kisi_rehberi.ekip_kaydi(hedef.satir["_sahip"])
    # Yazma iznini `kilitle` denetledi. Sorumlu burada değişmez, aşağıda olağan devir kuralıyla değişir.
    yazilan = {a.kod: secim[a.kod] if a.kod in gecenler and a.kod != "sorumlu" else hedef for a in h.alanlar}
    kalan = mukerrer._secimi_yaz(b, tur, gelen, hedef, h.alanlar, yazilan, izinsiz)
    if tur == "kurum" and "ad" in gecenler:
        yeni_ad = kayitlar.tekil_kurum_adi(gelen.satir["ad"], hedef.belge.name, d.kisi_rehberi.kod(sahip))
        if yeni_ad:
            mukerrer.kurumu_adlandir(hedef.belge.name, yeni_ad, izinsiz)
    ad = yazilan["ad"].satir["ad"]
    bilgiler = ", ".join(gecenler.values())
    denetim_yaz(
        b,
        "birlestirme",
        f"yeni kayıt açmadan formu “{ad}” adlı {TUR_BELIRTME[tur]} işledi. "
        + (f"Yazılan bilgiler: {bilgiler}." if bilgiler else "Kayıttaki bilgiler değişmedi."),
        {"kod": hedef.kod, "ad": ad},
        degisiklikler=ba.farklar(d, h.alanlar, hedef, yazilan, kalan),
    )
    _nota_yaz(b, h)
    if sahip != hedef.satir["_sahip"]:
        _devret(b, tur, hedef.kod, h.govde["alanlar"]["sahip_kodu"])
    return {"kayit_turu": tur, "kayit_kodu": hedef.kod}


def _devret(b: Baglam, tur: str, kod: str, sahip_kodu: str) -> None:
    """Sorumluyu olağan devir işlemi değiştirir. Bağlı kişiler, takvim, geçmiş ve bildirim böylece eksik kalmaz."""
    govde = {"sahip_kodu": sahip_kodu, "surum": kayitlar.bul_ya_da_404(Depo(b), tur, kod)["surum"]}
    if tur == "aday":
        kayitlar.aday_guncelle(b, kod, govde)
    else:
        devir.devret(b, tur, kod, govde)


def _nota_yaz(b: Baglam, h: _Hazirlik) -> None:
    """Hedef kayıtta yeri olmayan bilgi kaybolmaz. Not en çok 1000 karakterdir, uzun metin birden çok nota bölünür."""
    if not h.yeri_olmayanlar:
        return
    metin = "\n".join([FORM_BASLIKLARI[h.form], *(f"{y['ad']}: {y['deger']}" for y in h.yeri_olmayanlar)])
    for bas in range(0, len(metin), NOT_EN_UZUN):
        kayitlar.not_ekle(b, {"kayit_turu": h.tur, "kayit_kodu": h.hedef.kod, "metin": metin[bas : bas + NOT_EN_UZUN]})
