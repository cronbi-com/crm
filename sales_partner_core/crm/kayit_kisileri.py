"""Aday, fırsat ve kurum kaydındaki kişiler. Bir firmadan birden çok kişinin kartı gelebilir.

Üç kart üç aday açmaz. Bir firma için tek aday açılır:
- Ana kişi adayın kendisidir. Not ve randevu o kişi için yazılır.
- Öteki kişiler `Contact` kaydıdır. Adaya Frappe'nin `links` tablosuyla bağlanır.
- Fırsatta kişiler Frappe CRM'in `contacts` tablosundadır. Kurumda kişinin `company_name` alanı kurumu gösterir.

Uçlar şunlardır:
- `POST crm/kayit-kisileri`: kayda kişi ekler. İstenirse o kişinin kartını da kişiye bağlar.
- `POST crm/adaylar/<kod>/ana-kisi`: ana kişiyle öteki kişinin yerini değiştirir. Not ve randevu adayda kalır.

Kurallar:
- Eklenen kişinin sorumlusu, kaydın sorumlusudur.
- Aynı sorumluda aynı kişi varsa ikinci kişi açılmaz, var olan kişi bağlanır.
- Ortak firma numarası iki kişiyi aynı kişi yapmaz: ad da aynı olmalıdır. Cep numarası tek başına yeter.
- Kişi listesini kaydı gören herkes görür. Kişinin kendi sayfasını yalnız o kişiyi görebilen açar.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import (
    ekler,
    istek_tekrari,
    kayitlar,
    segment,
    segment_sutunlari,
)
from sales_partner_core.crm.arama_numarasi import arama_telefonu, aranmaz
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.denetim_degerleri import form_farklari
from sales_partner_core.crm.depo import Depo, sade
from sales_partner_core.crm.sabitler import TABLOLAR
from sales_partner_core.crm.sema import form_semasi, semayla_dogrula
from sales_partner_core.crm.telefon import numara_anahtari
from sales_partner_core.crm.yetki import yazma_izni

ADAY, FIRSAT, KISI, KURUM = (TABLOLAR[tur] for tur in ("aday", "firsat", "kisi", "kurum"))
ALANLAR = ("ad", "unvan", "telefon", "eposta")
CEP_BASI = "+905"
ILETISIM_EKSIK = "Not ve randevu yazılacak kişinin telefonunu ya da e-postasını yazın."
BASKA_KURUMDA = "Bu kişi başka bir kurumda kayıtlı. Kişinin sayfasını açıp kurumunu değiştirin."


# --- Okuma -----------------------------------------------------------------------------------


def bagli_adlar(tur: str, ad: str) -> list[str]:
    """Kayda bağlı `Contact` adları. Aday için ana kişi bu listede yoktur.

    Sistem işi: kayıt, çağıran uçta görme kuralından geçti.
    """
    if tur == "aday":
        kosul = {"parenttype": KISI, "link_doctype": ADAY, "link_name": ad}
        adlar = frappe.get_all("Dynamic Link", filters=kosul, pluck="parent", order_by="creation asc, parent asc", limit=0)
    elif tur == "firsat":
        kosul = {"parenttype": FIRSAT, "parent": ad}
        adlar = frappe.get_all("CRM Contacts", filters=kosul, pluck="contact", order_by="is_primary desc, idx asc", limit=0)
    else:
        adlar = frappe.get_all(KISI, filters={"company_name": ad}, pluck="name", order_by="creation asc", limit=0)
    return list(dict.fromkeys(a for a in adlar if a))


def _oku(adlar: list[str]) -> list:
    if not adlar:
        return []
    alanlar = ["name", "sp_kod", "full_name", "designation", "mobile_no", "phone", "email_id", "sp_sahip", "owner"]
    alanlar.extend(segment_sutunlari.mevcut(KISI, ("sp_unvan",)))
    satirlar = {s.name: s for s in frappe.get_all(KISI, filters={"name": ("in", adlar)}, fields=alanlar, limit=0)}
    return [satirlar[a] for a in adlar if a in satirlar]


def kisi_kodu(d: Depo, s) -> str | None:
    """Kişinin sayfasının kodu. Kullanıcı kişiyi göremiyorsa boştur."""
    return s.sp_kod if s.sp_kod and d.kisi_rehberi.gorebilir(s.sp_sahip or s.owner) else None


def _satir(d: Depo, s, ana: bool, kapali: bool, firsat: str | None = None) -> dict:
    telefon = s.mobile_no or s.phone or None
    aranir = telefon and not kapali and not aranmaz(d, telefon, firsat, s.name)
    return {
        "kod": kisi_kodu(d, s),
        "ad": s.full_name or s.name,
        "unvan": segment.gorunen_unvan(s),
        "telefon": telefon,
        "eposta": s.email_id or None,
        "arama_telefonu": telefon if aranir else None,
        "ana": ana,
    }


def kisiler(d: Depo, tur: str, kayit: dict) -> list[dict]:
    """Aday ya da fırsat sayfasındaki kişiler. Ana kişi en üsttedir."""
    baglilar = _oku(bagli_adlar(tur, kayit["_ad"]))
    if tur == "firsat":
        return [_satir(d, s, i == 0, False, kayit["_ad"]) for i, s in enumerate(baglilar)]
    ana = {
        "kod": None,
        **{alan: kayit[alan] or None for alan in ALANLAR},
        "ad": kayit["ad"],
        "arama_telefonu": arama_telefonu(d, "aday", kayit),
        "ana": True,
    }
    return [ana, *(_satir(d, s, False, kayit["arama"] == "aramayin") for s in baglilar)]


# --- Kişi bulma ve açma ------------------------------------------------------------------------


def _ayni_kisi(bir: dict, iki: dict) -> bool:
    numara = numara_anahtari(bir["telefon"])
    ayni_numara = bool(numara) and numara == numara_anahtari(iki["telefon"])
    if ayni_numara and numara.startswith(CEP_BASI):
        return True
    eposta = kayitlar.eposta_anahtari(bir["eposta"])
    ayni_eposta = bool(eposta) and eposta == kayitlar.eposta_anahtari(iki["eposta"])
    return (ayni_numara or ayni_eposta) and sade(bir["ad"]) == sade(iki["ad"])


def _alanlari_dogrula(d: Depo, gelen) -> dict:
    # Şirketin kişi için istediği ek alanlar kartta yoktur. Kişi sayfasındaki form onları sorar.
    alanlar, mesaj = semayla_dogrula(form_semasi("kisi-duzenle", kayitlar.secenekler(d), {}), kayitlar.nesne(gelen))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    kayitlar.telefonu_dogrula(alanlar.get("telefon"))
    return {alan: alanlar.get(alan) or None for alan in ALANLAR}


def _bul_ya_da_ac(d: Depo, alanlar: dict, sahip: str, kurum: str | None) -> tuple[str, bool]:
    """Sorumlunun kişisini bulur ya da açar. `(Contact adı, yeni mi)` döner."""
    var = next((k for k in d.kisiler if k["_sahip"] == sahip and _ayni_kisi(alanlar, k)), None)
    if var:
        return var["_ad"], False
    ilk_ad, soyad = kayitlar.ad_bol(alanlar["ad"])
    belge = frappe.new_doc(KISI)
    belge.update({"first_name": ilk_ad, "last_name": soyad, "designation": alanlar["unvan"], "company_name": kurum, "sp_sahip": sahip})
    if alanlar["eposta"]:
        belge.append("email_ids", {"email_id": alanlar["eposta"], "is_primary": 1})
    if alanlar["telefon"]:
        belge.append("phone_nos", {"phone": alanlar["telefon"], "is_primary_mobile_no": 1})
    # Kaydı yazma izni denetlendi. Ağ lideri, ekibindeki üyenin kaydına da kişi ekler.
    belge.insert(ignore_permissions=True)
    kayitlar.hareket_yaz(d, "kisi", {"_ad": belge.name}, {"tur": "kayit"})
    return belge.name, True


def _bagla(tur: str, kayit: dict, kisi: str) -> bool:
    """Kişiyi kayda bağlar. Kişi zaten bağlıysa bir şey yapmaz."""
    if kisi in bagli_adlar(tur, kayit["_ad"]):
        return False
    if tur == "firsat":
        firsat = frappe.get_doc(FIRSAT, kayit["_ad"])
        firsat.append("contacts", {"contact": kisi, "is_primary": 0 if firsat.contacts else 1})
        firsat.save(ignore_permissions=True)
        kurum = kayit["_kurum"]
    else:
        kurum = kayit["_ad"] if tur == "kurum" else None
    belge = frappe.get_doc(KISI, kisi)
    if tur == "kurum" and belge.company_name:
        # Kişinin tek kurumu vardır. Kişi sessizce taşınmaz, kullanıcı kurumu kişinin sayfasında değiştirir.
        raise ApiHatasi(409, "kisi-baska-kurumda", BASKA_KURUMDA)
    if tur == "aday":
        belge.append("links", {"link_doctype": ADAY, "link_name": kayit["_ad"]})
    if kurum and not belge.company_name:
        belge.company_name = kurum
    # Sistem işi: kaydı ve kişiyi kullanıcı görebilir, yazma izni denetlendi.
    belge.save(ignore_permissions=True)
    return True


def _coz(kayit: dict, kisi: str) -> None:
    belge = frappe.get_doc(KISI, kisi)
    belge.set("links", [s for s in belge.links if (s.link_doctype, s.link_name) != (ADAY, kayit["_ad"])])
    belge.save(ignore_permissions=True)


def firsata_tasi(aday: dict, firsat, kurum: str | None) -> None:
    """Dönüşen adayın öteki kişilerini fırsata ekler. Ana kişi fırsatın birincil kişisi kalır."""
    varlar = {s.contact for s in firsat.contacts}
    yeniler = [k for k in bagli_adlar("aday", aday["_ad"]) if k not in varlar]
    for kisi in yeniler:
        firsat.append("contacts", {"contact": kisi, "is_primary": 0})
        if kurum and not frappe.db.get_value(KISI, kisi, "company_name"):
            belge = frappe.get_doc(KISI, kisi)
            belge.company_name = kurum
            belge.save(ignore_permissions=True)
    if yeniler:
        # Adayı dönüştürme izni denetlendi. Fırsatı Frappe CRM az önce bu adaydan açtı.
        firsat.save(ignore_permissions=True)


def sorumluyu_degistir(aday: dict, yeni: str) -> None:
    """Aday başka satış temsilcisine geçince kişileri de geçer. Başka kayda da bağlı kişi yerinde kalır."""
    for kisi in bagli_adlar("aday", aday["_ad"]):
        belge = frappe.get_doc(KISI, kisi)
        baska = any((s.link_doctype, s.link_name) != (ADAY, aday["_ad"]) for s in belge.links)
        if belge.get("sp_sahip") == aday["_sahip"] and not baska and not frappe.db.exists("CRM Contacts", {"contact": kisi}):
            belge.sp_sahip = yeni
            # Sistem işi: adayı atama izni denetlendi.
            belge.save(ignore_permissions=True)


# --- Uçlar -----------------------------------------------------------------------------------


def _sonuc(b: Baglam, tur: str, kod: str, kisi: str, yeni: bool) -> dict:
    """`kisi` alanı `Contact` adıdır. Ana kişi için boştur."""
    d = Depo(b)
    kayit = kayitlar.bul_ya_da_404(d, tur, kod)
    if not kisi:
        return {"kisi": kisiler(d, "aday", kayit)[0], "yeni": False}
    satirlar = _oku([kisi])
    if not satirlar:
        raise kayit_yok()
    ana = tur == "firsat" and bagli_adlar(tur, kayit["_ad"])[:1] == [kisi]
    return {"kisi": _satir(d, satirlar[0], ana, tur == "aday" and kayit["arama"] == "aramayin"), "yeni": yeni}


def kisi_ekle(b: Baglam, anahtar: str | None, govde) -> dict:
    """Kayda kişi ekler. `kart_kimligi` verilirse o kart kişinin kartı olur."""
    govde = kayitlar.nesne(govde)
    tur, kod = govde.get("kayit_turu"), govde.get("kayit_kodu")
    # Müşteri desteği fırsatı yalnız okur. Fırsata kişi eklemek fırsatı değiştirmektir.
    yazma_izni(b, "firsat" if tur == "firsat" else "kayit")
    kart = govde.get("kart_kimligi")
    if tur not in ("aday", "firsat", "kurum") or not (kart is None or isinstance(kart, str)):
        raise ApiHatasi(400, "alan-gecersiz", "Kişinin ekleneceği kaydı gönderin.")
    anahtar = istek_tekrari.oku(anahtar)

    def yap():
        d = Depo(b)
        kayit = kayitlar.bul_ya_da_404(d, tur, kod)
        alanlar = _alanlari_dogrula(d, govde.get("alanlar"))
        ana = tur == "aday" and _ayni_kisi(alanlar, kayit)
        kisi, yeni = ("", False) if ana else _bul_ya_da_ac(d, alanlar, kayit["_sahip"], kayit["_ad"] if tur == "kurum" else None)
        bagli = bool(kisi) and _bagla(tur, kayit, kisi)
        if kart:
            ekler.kartin_kisisini_yaz(tur, kayit, kart, kisi)
        if bagli or yeni:
            denetim_yaz(b, "kayit-ekleme", f"“{kayit['ad']}” kaydına “{alanlar['ad']}” adlı kişiyi ekledi.", kayit)
        return kisi or "ana", _sonuc(b, tur, kod, kisi, yeni)

    kayitlar.bul_ya_da_404(Depo(b), tur, kod)
    return istek_tekrari.bir_kez(
        b, f"kisi:{tur}:{kod}", anahtar, yap, lambda k: _sonuc(b, tur, kod, "" if k == "ana" else k, False)
    )


def ana_kisi_yap(b: Baglam, kod: str, anahtar: str | None, govde) -> dict:
    """Seçilen kişiyi adayın ana kişisi yapar. Eski ana kişi adayın öteki kişisi olur. Kartlar kişilerle gider.

    Kişi koduyla ya da kartının kimliğiyle seçilir. Telefon kaydı internetsiz açtığında kişinin kodunu bilmez.
    """
    yazma_izni(b, "kayit")
    govde = kayitlar.nesne(govde)

    def yap():
        d = Depo(b)
        a = kayitlar.bul_ya_da_404(d, "aday", kod)
        if a["durum"] == "donustu":
            raise ApiHatasi(409, "durum-uygun-degil", "Fırsata dönüşen adayın kişisi değişmez.")
        kisi = _secilen(d, a, govde)
        if not kisi:
            return kod, {"kisiler": kisiler(d, "aday", a)}
        yeni = _satir(d, kisi, True, False)
        ek = {alan: kayitlar.metin(govde.get(alan)) for alan in ("telefon", "eposta")}
        yeni.update({alan: deger for alan, deger in ek.items() if deger and not yeni[alan]})
        if not (yeni["telefon"] or yeni["eposta"]):
            raise ApiHatasi(400, "iletisim-eksik", ILETISIM_EKSIK)
        if any(ek.values()):
            _alanlari_dogrula(d, yeni)
        belge = kayitlar.kilitli_belge(ADAY, a["_ad"], govde.get("surum") or a["surum"], d.kisi_rehberi.ekip_kaydi(a["_sahip"]))
        belge.first_name, belge.last_name = kayitlar.ad_bol(yeni["ad"])
        belge.salutation = belge.middle_name = None
        belge.job_title, belge.mobile_no, belge.email = yeni["unvan"], yeni["telefon"], yeni["eposta"]
        belge.save()
        # Kişinin kaydı silinmez: başka bir kayda da bağlı olabilir. Yalnız bu adayla bağı kalkar.
        _coz(a, kisi.name)
        eski, _ = _bul_ya_da_ac(d, {alan: a[alan] or None for alan in ALANLAR}, a["_sahip"], None)
        _bagla("aday", a, eski)
        ekler.ana_karti_degistir(a, eski, kisi.name)
        form = form_semasi("aday-duzenle", {})["properties"]
        denetim_yaz(
            b,
            "kayit-degisikligi",
            f"“{a['ad']}” yerine “{yeni['ad']}” adlı kişiyi ana kişi yaptı.",
            {**a, "ad": yeni["ad"]},
            degisiklikler=form_farklari({alan: form[alan] for alan in ALANLAR}, a, yeni),
        )
        return kod, oku(kod)

    def oku(_) -> dict:
        d = Depo(b)
        return {"kisiler": kisiler(d, "aday", kayitlar.bul_ya_da_404(d, "aday", kod))}

    kayitlar.bul_ya_da_404(Depo(b), "aday", kod)
    return istek_tekrari.bir_kez(b, f"ana-kisi:{kod}", istek_tekrari.oku(anahtar), yap, oku)


def _secilen(d: Depo, a: dict, govde: dict):
    """Seçilen kişinin satırı. Kart zaten ana kişinin kartıysa `None` döner."""
    kart, secilen = govde.get("kart_kimligi"), govde.get("kisi_kodu")
    kisi = None
    if isinstance(kart, str) and kart:
        sahip = ekler.kartin_kisisi(a, kart)
        if sahip == "":
            return None
        kisi = next((s for s in _oku(bagli_adlar("aday", a["_ad"])) if s.name == sahip), None)
    elif isinstance(secilen, str) and secilen:
        kisi = next((s for s in _oku(bagli_adlar("aday", a["_ad"])) if s.sp_kod == secilen), None)
    if not kisi:
        raise ApiHatasi(400, "kisi-gecersiz", "Bu kayıttaki kişilerden birini seçin.")
    return kisi
