"""Birleştirilen iki kaydın alanları: hangi bilgi yan yana gösterilir, seçilen bilgi kalan kayda nasıl yazılır.

Uçlar ve sıra `mukerrer.py` dosyasındadır. Bu dosya yalnız alanları bilir.

Kurallar:
- Kullanıcı seçmezse kalan kaydın değeri kalır. O değer boşsa silinen kaydın değeri yazılır.
- "Aramayın" diyen müşterinin durumu her zaman korunur.
- Fırsata dönüşmüş adayın durumu değişmez.
- Sorumluyu yalnız sorumlu atayabilen rol seçer. Öteki rollerde kalan kaydın sorumlusu kalır.
- Ekranda yeri olmayan Frappe alanı da kaybolmaz. İki kayıtta farklıysa kullanıcıya sorulur.
"""

from collections.abc import Callable
from dataclasses import dataclass

from frappe import _

from sales_partner_core.baglam import ApiHatasi
from sales_partner_core.bicim import json_kaydi
from sales_partner_core.crm import bolge, durum_gruplari, ozel_alan, segment
from sales_partner_core.crm.denetim_degerleri import fark
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.kayitlar import denetimdeki_kurum, gorunen_ad, kisi_bilgilerini_yaz
from sales_partner_core.crm.sabitler import KAYNAK_ADLARI

# Panelin formunda olmayan ama Frappe ekranında yazılabilen alanlar. Alan yoksa atlanır.
FRAPPE_ALANLARI = {
    "phone": "Sabit telefon",
    "website": "Web sitesi",
    "job_title": "Unvan",
    "department": "Bölüm",
    "industry": "Sektör",
    "territory": "Satış bölgesi",
    "address": "Adres",
    "gender": "Cinsiyet",
    "no_of_employees": "Çalışan sayısı",
    "annual_revenue": "Yıllık gelir",
    "company_description": "Kurum açıklaması",
    "linkedin": "LinkedIn",
    "twitter": "X",
    "facebook": "Facebook",
    "lead_temperature": "Adayın ilgisi",
    "seller": "Mağaza",
    "organization_logo": "Kurum logosu",
    "image": "Fotoğraf",
}
SORULABILEN_TURLER = ("Data", "Select", "Int", "Float", "Currency", "Link", "Small Text", "Text", "Date", "Attach Image")
# E-posta durumunu CRM yazar. Birleşince en ileri durum kalır.
EPOSTA_SIRASI = ("gonderilmedi", "ulasmadi", "gonderildi", "yanit-geldi")
DURUM_ALANLARI = ("arama", "ilgi", "tanisma", "abonelik", "neden")
HUNI_SIRASI = ("aday", "gorusuldu", "ilgileniyor", "tanisma", "ucretli")
OZEL_ONEKI = "ozel-"


@dataclass(frozen=True)
class Kayit:
    """Birleştirilen iki kayıttan biri: deponun satırı ve Frappe belgesi."""

    satir: dict
    belge: object

    @property
    def kod(self) -> str:
        return self.satir["kod"]


@dataclass(frozen=True)
class Birlesen:
    """İki kaydın çelişmeyen bilgilerinin birleşimi. `kayit` yalnız bu alanın değerini taşır."""

    metin: str
    kayit: Kayit


@dataclass(frozen=True)
class Alan:
    kod: str
    ad: str
    # Ekranda yazan değer. Boş değer `None` olur.
    oku: Callable[[Kayit], str | None]
    # Seçilen kaydın değerini kalan belgeye yazar.
    yaz: Callable[[object, Kayit], None]
    # Kullanıcı bu alanı seçemez. Kalan kaydın değeri kalır.
    yalniz_kalan: bool = False
    # Bu kaydın değeri kalmak zorundadır.
    zorunlu_kod: str | None = None
    onerilen_kod: str | None = None
    # Doluysa kullanıcıya sorulmaz. Seçim gelmezse kalan belgeye bu değer yazılır.
    birlesen: Birlesen | None = None
    aciklama: str | None = None


def farklar(d: Depo, alanlar: list[Alan], hedef: Kayit, secim: dict[str, Kayit], belge) -> list[dict]:
    """Kalan kayıtta değişen alanların denetim satırındaki hâli. `belge` kalan kaydın kaydedilen belgesidir."""
    # Bağlı kurumun yeni değeri belgeden okunur: kurumu kendi altına bağlayan seçim kaydedilirken kaldırılır.
    bag = {"CRM Organization": ("ust_kurum", "Üst kurum", "sp_ust_kurum"), "Contact": ("kurum", "Kurum", "company_name")}.get(belge.doctype)
    sonuc = []
    for a in alanlar:
        secilen = secim[a.kod]
        if secilen is hedef or (bag and a.kod == bag[0]):
            continue
        # Birleşen değerin sahte kaydı yalnız o alanın Frappe değerini taşır. Okunan hâli `metin` alanındadır.
        yeni = a.birlesen.metin if a.birlesen and secilen is a.birlesen.kayit else a.oku(secilen)
        sonuc += fark(a.ad, a.oku(hedef), yeni)
    if bag:
        eski_ad = hedef.satir["_ust"] if belge.doctype == "CRM Organization" else hedef.belge.company_name
        sonuc += fark(bag[1], denetimdeki_kurum(d, eski_ad), denetimdeki_kurum(d, belge.get(bag[2])))
    return sonuc


def _metin(deger) -> str | None:
    return str(deger).strip() or None if deger else None


def _kopya(*alanlar: str) -> Callable[[object, Kayit], None]:
    def yaz(hedef, secilen: Kayit) -> None:
        for alan in alanlar:
            hedef.set(alan, secilen.belge.get(alan))

    return yaz


def alanlar(d: Depo, tur: str, iki: tuple[Kayit, Kayit]) -> list[Alan]:
    """İki kaydın karşılaştırılan alanları. İkisinde de boş olan alan listeye girmez."""
    hepsi = {"aday": _aday, "kisi": _kisi, "kurum": _kurum}[tur](d, iki)
    for ad, etiket in segment.ALANLAR.items():
        if ad == "unvan" and tur != "kurum":
            continue
        sutun = "sp_" + ad
        hepsi.append(Alan(sutun.replace("_", "-"), etiket, lambda k, a=sutun: _metin(k.belge.get(a)), _kopya(sutun)))
    if tur == "aday":
        hepsi.append(Alan("sp-segment-kaynak", "Kaynak etiketleri", lambda k: _metin(k.belge.get("sp_segment_kaynak")), _kopya("sp_segment_kaynak")))
    hepsi += [*_ozel(d, tur, iki), *_frappe(iki)]
    return [a for a in hepsi if any(a.oku(k) for k in iki)]


def _bolge(sehir, iki: tuple[Kayit, Kayit]) -> Alan:
    """Şehir, ilçe ve iş merkezi tek bilgidir. Ayrı seçilseydi bir kaydın ilçesi öteki kaydın şehrine yazılabilirdi."""

    def yeri(k: Kayit) -> dict:
        return {"sehir": sehir(k), "ilce": k.satir.get("ilce"), "is_merkezi": k.satir.get("is_merkezi")}

    def metni(yer: dict) -> str | None:
        return ", ".join(deger for deger in yer.values() if deger) or None

    birlesen = bolge.birlestir(*(yeri(k) for k in iki))
    return Alan(
        "sehir",
        "Bölge",
        lambda k: metni(yeri(k)),
        _kopya(*bolge.ALANLAR.values()),
        # Eski istemci birleşen değeri bilmez. Bir kayıt ötekinden doluysa ona o kayıt önerilir.
        onerilen_kod=next((k.kod for k in iki if yeri(k) == birlesen), None),
        birlesen=birlesen and Birlesen(metni(birlesen), Kayit({"kod": None, **birlesen}, bolge.frappe_alanlari(birlesen))),
    )


def _sorumlu(d: Depo, alan: str, iki: tuple[Kayit, Kayit]) -> Alan:
    secilir = d.b.personel
    return Alan(
        "sorumlu",
        "Sorumlu",
        lambda k: d.kisi_rehberi.ad(k.satir["_sahip"]) if k.satir["_sahip"] else None,
        lambda hedef, secilen: hedef.set(alan, secilen.satir["_sahip"]),
        yalniz_kalan=not secilir,
        aciklama=None if secilir else "Kalan kaydın sorumlusu değişmez. Sorumluyu yönetim değiştirir.",
    )


# --- Aday --------------------------------------------------------------------------


def _aday(d: Depo, iki: tuple[Kayit, Kayit]) -> list[Alan]:
    konular = durum_gruplari.adlar(d.b.proje, "konu")
    return [
        Alan("ad", "Ad", lambda k: _metin(k.satir["ad"]), _kopya("salutation", "first_name", "middle_name", "last_name", "lead_name")),
        Alan("telefon", "Telefon", lambda k: _metin(k.satir["telefon"]), _kopya("mobile_no")),
        Alan("eposta", "E-posta", lambda k: _metin(k.satir["eposta"]), _kopya("email")),
        Alan("kurum", "Kurum", lambda k: _metin(k.satir["kurum_adi"]), _kopya("organization")),
        _sorumlu(d, "lead_owner", iki),
        _aday_durumu(d, iki),
        Alan("konu", "Müşterinin ilgilendiği konu", lambda k: konular.get(k.satir["konu"]), _kopya("sp_konu")),
        Alan("kaynak", "Kaynak", lambda k: KAYNAK_ADLARI.get(k.satir["kaynak"]) if k.belge.source else None, _kopya("source")),
        Alan("ihtiyac", "İhtiyaç", lambda k: _metin(k.satir["ihtiyac"]), _kopya("sp_ihtiyac")),
        _bolge(lambda k: k.satir["sehir"], iki),
    ]


def donustu(k: Kayit) -> bool:
    return k.satir.get("durum") == "donustu"


def _aday_durumu(d: Depo, iki: tuple[Kayit, Kayit]) -> Alan:
    nedenler = durum_gruplari.adlar(d.b.proje, "neden")

    def oku(k: Kayit) -> str:
        etiket = durum_gruplari.etiket(k.satir)
        neden = nedenler.get(k.satir["neden"])
        return f"{etiket} ({neden})" if neden else etiket

    def yaz(hedef, secilen: Kayit) -> None:
        # Çözülmüş gruplar yazılır. Böylece grubu yazılmamış eski kaydın durumu da taşınır.
        for ad in DURUM_ALANLARI:
            hedef.set(f"sp_{ad}", secilen.satir[ad])
        for ad in ("status", "lost_reason", "lost_notes"):
            hedef.set(ad, secilen.belge.get(ad))

    donusen = next((k for k in iki if donustu(k)), None)
    aramayin = next((k for k in iki if k.satir["arama"] == "aramayin"), None)
    if donusen:
        zorunlu, aciklama = donusen, "Fırsata dönüşen adayın durumu değişmez."
    elif aramayin:
        zorunlu, aciklama = aramayin, "Bu müşteri aranmak istemiyor. Bu durum her zaman kalır."
    else:
        zorunlu = aciklama = None
    return Alan(
        "durum",
        "Durum",
        oku,
        yaz,
        zorunlu_kod=zorunlu.kod if zorunlu else None,
        onerilen_kod=None if zorunlu else _ileri_kod(d, iki),
        aciklama=aciklama,
    )


def _ileri_kod(d: Depo, iki: tuple[Kayit, Kayit]) -> str | None:
    """Satışta daha ileride olan açık kayıt. Biri kapalıysa ya da ikisi aynı adımdaysa öneri yoktur."""
    if any(durum_gruplari.kapatan(d.b.proje, k.satir) for k in iki):
        return None
    bir, ikinci = (HUNI_SIRASI.index(durum_gruplari.huni_adimi(d.b.proje, k.satir["durum"], k.satir)) * 2 + (k.satir["tanisma"] == "planlandi") for k in iki)
    return None if bir == ikinci else iki[0 if bir > ikinci else 1].kod


def aday_kurallarini_uygula(hedef, kalan: Kayit, silinen: Kayit) -> None:
    """Kullanıcıya sorulmayan aday kuralları: "Aramayın", e-posta durumu, son görüşme günü ve ürünler."""
    if "aramayin" in (kalan.satir["arama"], silinen.satir["arama"]):
        hedef.sp_arama = "aramayin"
    hedef.sp_eposta_durumu = max((k.satir["eposta_durumu"] for k in (kalan, silinen)), key=EPOSTA_SIRASI.index)
    gunler = [str(k.belge.sp_son_temas) for k in (kalan, silinen) if k.belge.sp_son_temas]
    hedef.sp_son_temas = max(gunler) if gunler else None
    for urun in silinen.belge.get("products") or []:
        hedef.append("products", {a: v for a, v in urun.as_dict(no_default_fields=True).items() if a not in ("name", "parent", "idx")})
    hedef.flags.sp_durum_yazilir = True


# --- Kişi ve kurum -----------------------------------------------------------------


def _kisi(d: Depo, iki: tuple[Kayit, Kayit]) -> list[Alan]:
    def unvani_tasi(hedef, secilen):
        """Kişinin yazımını ve varsa filtre anahtarını birlikte taşır."""
        hedef.designation = secilen.satir["unvan"]
        hedef.sp_unvan = secilen.belge.get("sp_unvan") or segment.unvan_yaz(hedef.designation)

    def kisi_alani(kod: str, ad: str) -> Alan:
        return Alan(kod, ad, lambda k: _metin(k.satir[kod]), lambda hedef, secilen: kisi_bilgilerini_yaz(hedef, {kod: secilen.satir[kod]}))

    return [
        Alan("ad", "Ad", lambda k: _metin(k.satir["ad"]), _kopya("salutation", "first_name", "middle_name", "last_name")),
        kisi_alani("telefon", "Telefon"),
        kisi_alani("eposta", "E-posta"),
        Alan("kurum", "Kurum", lambda k: gorunen_ad(d, "kurum", k.satir["kurum_kodu"]) or _metin(k.belge.company_name), _kopya("company_name")),
        _sorumlu(d, "sp_sahip", iki),
        Alan("unvan", "Unvan", lambda k: _metin(k.satir["unvan"]), unvani_tasi),
        _bolge(lambda k: k.satir.get("sehir"), iki),
    ]


def kisi_satirlarini_tasi(hedef, silinen: Kayit) -> None:
    """Silinen kişinin ek numaralarını ve ek adreslerini kalan kişiye ekler. Birincil satırı kullanıcı seçti."""
    for tablo, alan, isaretler in (
        ("phone_nos", "phone", ("is_primary_mobile_no", "is_primary_phone")),
        ("email_ids", "email_id", ("is_primary",)),
    ):
        var = {satir.get(alan) for satir in hedef.get(tablo)}
        for satir in silinen.belge.get(tablo):
            # Ekranda yazan numara cep telefonudur. O yoksa sabit telefondur. Yazan değer seçimle geldi.
            ekranda = satir.get(alan) in (silinen.satir["telefon"], silinen.satir["eposta"])
            if satir.get(alan) and satir.get(alan) not in var and not ekranda:
                bos_isaretler = [i for i in isaretler if satir.get(i) and not any(s.get(i) for s in hedef.get(tablo))]
                hedef.append(tablo, {alan: satir.get(alan), **dict.fromkeys(bos_isaretler, 1)})
    # E-posta istemeyen kişi birleşince de e-posta almaz.
    hedef.unsubscribed = hedef.unsubscribed or silinen.belge.unsubscribed


def _kurum(d: Depo, iki: tuple[Kayit, Kayit]) -> list[Alan]:
    return [
        # Kurumun adı Frappe'de kaydın adıdır. Ad birleştirmeden sonra değişir: `mukerrer.kurumu_adlandir`.
        Alan("ad", "Ad", lambda k: _metin(k.satir["ad"]), lambda hedef, secilen: None),
        Alan("sektor", "Sektör", lambda k: k.satir["_sektor"], _kopya("industry")),
        _bolge(lambda k: k.satir["_sehir"], iki),
        _sorumlu(d, "sp_sahip", iki),
        Alan("ust_kurum", "Üst kurum", lambda k: _ust_kurum(d, k), _kopya("sp_ust_kurum")),
    ]


def _ust_kurum(d: Depo, k: Kayit) -> str | None:
    return next((u["ad"] for u in d.kurumlar if u["_ad"] == k.satir["_ust"]), None) if k.satir["_ust"] else None


# --- Özel alanlar ve Frappe alanları -------------------------------------------------


def _ozel_oku(k: Kayit) -> dict:
    return ozel_alan.degerleri_oku(k.belge.get("sp_ozel"))


def _ozel(d: Depo, tur: str, iki: tuple[Kayit, Kayit]) -> list[Alan]:
    def alan(tanim: dict) -> Alan:
        anahtar = tanim["anahtar"]

        def oku(k: Kayit) -> str | None:
            deger = _ozel_oku(k).get(anahtar)
            return None if deger in (None, "") else ozel_alan.deger_metni(tanim, deger)

        def yaz(hedef, secilen: Kayit) -> None:
            degerler = ozel_alan.degerleri_oku(hedef.get("sp_ozel"))
            degerler.pop(anahtar, None)
            if anahtar in _ozel_oku(secilen):
                degerler[anahtar] = _ozel_oku(secilen)[anahtar]
            hedef.sp_ozel = json_kaydi(degerler) if degerler else None

        return Alan(f"{OZEL_ONEKI}{anahtar}", tanim["etiket"], oku, yaz)

    return [alan(t) for t in d.ozel_gruplari[tur]]


def kapali_ozel_degerleri_tasi(hedef, silinen: Kayit, kalan: Kayit, sorulan: list[str]) -> None:
    """Kapalı özel alan ekranda yoktur. Kalan kayıtta boşsa silinen kaydın değeri yazılır."""
    degerler = ozel_alan.degerleri_oku(hedef.get("sp_ozel"))
    for anahtar, deger in _ozel_oku(silinen).items():
        if f"{OZEL_ONEKI}{anahtar}" not in sorulan and anahtar not in _ozel_oku(kalan):
            degerler[anahtar] = deger
    hedef.sp_ozel = json_kaydi(degerler) if degerler else None


def _frappe(iki: tuple[Kayit, Kayit]) -> list[Alan]:
    """Panelin formunda olmayan alanlar ve sitenin kendi eklediği alanlar."""
    meta = iki[0].belge.meta
    if meta.name == "Contact":
        ele_alinan = {"phone"}
    else:
        ele_alinan = {"industry"} if meta.name == "CRM Organization" else set()

    def alan(df, ad: str) -> Alan:
        def oku(k: Kayit) -> str | None:
            deger = k.belge.get(df.fieldname)
            if df.fieldtype == "Attach Image":
                return str(deger).rsplit("/", 1)[-1] if deger else None
            if df.fieldtype in ("Int", "Float", "Currency"):
                return ozel_alan.sayi_yaz(deger) if deger else None
            return _metin(_(deger) if df.fieldtype == "Select" and deger else deger)

        if df.fieldname == "job_title":
            def unvan_yaz(hedef, secilen):
                hedef.job_title = secilen.belge.get("job_title")
                hedef.sp_unvan = secilen.belge.get("sp_unvan") or segment.unvan_yaz(hedef.job_title)

            return Alan("job-title", ad, lambda k: _metin(segment.gorunen_unvan(k.belge)), unvan_yaz)
        return Alan(df.fieldname.replace("_", "-"), ad, oku, _kopya(df.fieldname))

    return [
        alan(df, FRAPPE_ALANLARI.get(df.fieldname) or _(df.label))
        for df in meta.fields
        if df.fieldtype in SORULABILEN_TURLER
        and df.fieldname not in ele_alinan
        and not df.fieldname.startswith("sp_")
        and (df.fieldname in FRAPPE_ALANLARI or (df.get("is_custom_field") and not df.hidden and not df.read_only))
    ]


# --- Seçim ---------------------------------------------------------------------------


def secimi_coz(liste: list[Alan], gelen, kalan: Kayit, silinen: Kayit) -> dict[str, Kayit]:
    """Her alanda hangi kaydın değeri kalacak? `gelen` alan kodundan kayıt koduna sözlüktür. Eksik alanın kuralı bellidir."""
    if gelen is None:
        gelen = {}
    kayitlar = {kalan.kod: kalan, silinen.kod: silinen}
    if (
        not isinstance(gelen, dict)
        or set(gelen) - {a.kod for a in liste}
        or any(not isinstance(kod, str) or kod not in kayitlar for kod in gelen.values())
    ):
        raise ApiHatasi(400, "alan-gecersiz", "Kalacak bilgileri iki kayıttan seçin.")
    sonuc = {}
    for a in liste:
        zorunlu = a.zorunlu_kod or (kalan.kod if a.yalniz_kalan else None)
        if zorunlu and gelen.get(a.kod, zorunlu) != zorunlu:
            raise ApiHatasi(409, "secim-olmaz", a.aciklama)
        if a.birlesen and not zorunlu and a.kod not in gelen:
            sonuc[a.kod] = a.birlesen.kayit
            continue
        onerilen = a.onerilen_kod or (kalan if a.oku(kalan) or not a.oku(silinen) else silinen).kod
        sonuc[a.kod] = kayitlar[zorunlu or gelen.get(a.kod) or onerilen]
    return sonuc
