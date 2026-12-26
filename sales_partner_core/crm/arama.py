"""CRM arama ucu ve son bakılan kayıtlar.

`ara`: tek aramayla adaylarda, fırsatlarda, kişilerde, kurumlarda ve tekliflerde arar.
Sonuçlarda yalnız kullanıcının görebildiği kayıtlar olur. Eşleşmeyi sunucu yapar, ön yüz süzmez.
Aranan alanlar ve eşleme kuralı listelerin arama kutusuyla aynıdır: `sayfalama.satir_uyar`.
Böylece listede bulunan kayıt burada da bulunur. Telefon boşluktan ve ülke kodundan etkilenmez.
Aynı adı taşıyan kayıtların açıklamasında sorumlusu da yazar.

Arama iki adımda çalışır. Önce dizinler okunur ve süzülür. Sonra yalnız istenen sayfanın kayıtları okunur.

`son_bakilanlar`: kullanıcının açtığı son kayıtlar. Liste kullanıcının ve projenindir.
Satır yalnız kaydın türünü ve kodunu taşır. Ad ve açıklama her okumada kayıttan gelir.
Silinen kayıt ve kullanıcının artık göremediği kayıt bu yüzden listede görünmez.
"""

import hashlib
from collections import Counter

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import durum_gruplari, liste_sayfalari, sayfalama
from sales_partner_core.crm.depo import BELIRTILMEDI, Depo, tr_anahtar
from sales_partner_core.crm.kayitlar import gorunen_ad, nesne
from sales_partner_core.crm.ozet_sorgulari import Sorgular, okuma_izni
from sales_partner_core.crm.sabitler import ASAMA_ADLARI, KAYIT_SINIRI, TABLOLAR

SAYFA_BOYUTU = 30
EN_KISA_ARAMA = 2
# Sonuçların tür sırası ve ekrandaki sekmelerin sırası.
TURLER = ("aday", "firsat", "kisi", "kurum", "teklif")
# Tam eşleşen telefon en az bu kadar rakam taşır. Kısa metin telefonun bir parçasıdır.
TAM_TELEFON = 7
TEKLIF = "SP CRM Teklif"

SON_BAKILAN = "SP CRM Son Bakilan"
SON_BAKILAN_SAYISI = 10
# Görünmeyen kayıtlar listeyi boşaltmasın diye gösterilenden fazlası saklanır.
SAKLANAN_SAYISI = 30


def _aciklama(*parcalar) -> str:
    return ", ".join(p for p in parcalar if p and p != BELIRTILMEDI)


def _tam_mi(aranan: str, satir: dict) -> bool:
    """Yazılan metin kaydın adı, kodu, e-postası ya da telefonu mu? Bu kayıtlar listenin başına gelir."""
    if any(kucuk(satir.get(alan) or "") == aranan for alan in ("ad", "eposta")):
        return True
    if aranan.replace("ı", "i") == str(satir["kod"]).lower():
        return True
    rakamlar = sayfalama.telefon_rakamlari(aranan)
    return len(rakamlar) >= TAM_TELEFON and sayfalama.telefon_uyar(aranan, satir.get("telefon")) and rakamlar == sayfalama.telefon_rakamlari(satir["telefon"])


def _sira(aranan: str):
    """Tam eşleşme önce gelir. Sonra tür sırası, adı aranan metinle başlayanlar ve ad sırası gelir."""

    def anahtar(k: dict):
        return (
            not _tam_mi(aranan, k),
            TURLER.index(k["tur"]),
            not kucuk(k["ad"]).startswith(aranan),
            tr_anahtar(k["ad"]),
            k["kod"],
        )

    return anahtar


def _teklif_dizini(s: Sorgular) -> list[dict]:
    """Görünen fırsatların teklifleri. Teklif yalnız koduyla aranır."""
    f, olcut = s.kapsam.kayit("CRM Deal")
    t = frappe.qb.DocType(TEKLIF)
    sorgu = frappe.qb.from_(t).join(f).on(t.firsat == f.name).select(t.name, t.firsat).where(olcut)
    return [
        {"kod": x.name, "ad": f"{x.name} numaralı teklif", "_firsat": x.firsat}
        for x in sorgu.orderby(t.name).limit(KAYIT_SINIRI).run(as_dict=True)
    ]


def _bul(d: Depo, s: Sorgular, aranan: str) -> list[dict]:
    """Aranan metne uyan kayıtların dizin satırları."""
    dizinler = {
        "aday": lambda: liste_sayfalari.aday_dizini(d, s, is_gunu=False),
        "firsat": lambda: liste_sayfalari.firsat_dizini(d, s),
        "kisi": lambda: liste_sayfalari.kisi_dizini(s),
        "kurum": lambda: liste_sayfalari.kurum_dizini(s),
    }
    bulunan = [
        {**satir, "tur": tur} for tur, oku in dizinler.items() for satir in liste_sayfalari.dizinde_ara(s, tur, oku(), aranan)
    ]
    # Teklifin adı kodundan kurulur. Koduyla aranır, "teklif" sözcüğüyle aranmaz.
    return bulunan + [{**t, "tur": "teklif"} for t in _teklif_dizini(s) if sayfalama.kod_uyar(aranan, t["kod"])]


def _ayni_adlar(kayitlar: list[dict]) -> set[str]:
    """Birden çok kaydın taşıdığı adlar. Kullanıcı bu kayıtları kurumundan ve sorumlusundan ayırır."""
    sayilar = Counter(kucuk(k["ad"]) for k in kayitlar)
    return {ad for ad, sayi in sayilar.items() if sayi > 1}


def _sonuc(d: Depo, tur: str, k: dict, ayni_adlar: set[str]) -> dict:
    """Arama sonucunun satırı. Kayıt, depodan okunan tam kayıttır."""
    if tur == "aday":
        aciklama = _aciklama(k["kurum_adi"], durum_gruplari.etiket(k))
    elif tur == "firsat":
        aciklama = _aciklama(gorunen_ad(d, "kurum", k["kurum_kodu"]), ASAMA_ADLARI[k["asama"]])
    elif tur == "kisi":
        aciklama = _aciklama(k["unvan"], gorunen_ad(d, "kurum", k["kurum_kodu"]))
    else:
        aciklama = _aciklama(k["sektor"], k["sehir"])
    if kucuk(k["ad"]) in ayni_adlar and k["_sahip"]:
        aciklama = _aciklama(aciklama, f"sorumlusu {d.kisi_rehberi.ad(k['_sahip'])}")
    return {"tur": tur, "kod": k["kod"], "ad": k["ad"], "aciklama": aciklama}


def _satirlar(d: liste_sayfalari.SayfaDeposu, secilen: list[dict], ayni_adlar: set[str] | None = None) -> list[dict]:
    """Seçilen dizin satırlarının sonuç satırları. Yalnız bu kayıtlar ve kurumları okunur.

    `ayni_adlar` bütün sonuçlarda yinelenen adlardır. Verilmezse seçilen satırlardan bulunur.
    """
    adlar: dict[str, set] = {tablo: set() for tablo in TABLOLAR.values()}
    for k in secilen:
        if k["tur"] == "teklif":
            adlar["CRM Deal"].add(k["_firsat"])
        else:
            adlar[TABLOLAR[k["tur"]]].add(k["_ad"])
    if adlar["CRM Deal"]:
        adlar["CRM Organization"] |= set(frappe.get_all("CRM Deal", filters={"name": ("in", sorted(adlar["CRM Deal"]))}, pluck="organization"))
    if adlar["Contact"]:
        adlar["CRM Organization"] |= set(frappe.get_all("Contact", filters={"name": ("in", sorted(adlar["Contact"]))}, pluck="company_name"))
    d.sec(adlar)
    firsatlar = {f["_ad"]: f for f in d.firsatlar} if adlar["CRM Deal"] else {}
    kayitlar = {(k["tur"], k["kod"]): d.bul(k["tur"], k["kod"]) for k in secilen if k["tur"] != "teklif"}
    if ayni_adlar is None:
        ayni_adlar = _ayni_adlar([k for k in kayitlar.values() if k])
    sonuc = []
    for k in secilen:
        if k["tur"] == "teklif":
            firsat = firsatlar.get(k["_firsat"])
            if firsat:
                sonuc.append({"tur": "teklif", "kod": k["kod"], "ad": k["ad"], "aciklama": firsat["ad"]})
            continue
        kayit = kayitlar[k["tur"], k["kod"]]
        if kayit:
            sonuc.append(_sonuc(d, k["tur"], kayit, ayni_adlar))
    return sonuc


def ara(b: Baglam, q: str | None, tur: str | None = None, sayfa=None) -> dict:
    """`GET /crm/ara`. `tur` yalnız o türü verir. `sayfa` 30 kayıtlık sayfadır.

    `turler` her türde kaç kayıt bulunduğunu söyler. Sayılar `tur` seçimine bağlı değildir.
    `toplam` seçilen türde bulunan kayıt sayısıdır.
    """
    aranan = sayfalama.arama_oku(q)
    if len(aranan) < EN_KISA_ARAMA:
        raise ApiHatasi(400, "arama-kisa", "En az 2 harf yazın.")
    if tur is not None and tur not in TURLER:
        raise ApiHatasi(400, "tur-gecersiz", "Kayıt türü bulunamadı.")
    try:
        istek = (sayfalama.sayfa_oku(sayfa, None) or (1, 0))[0], SAYFA_BOYUTU
    except sayfalama.SayfaGecersiz as hata:
        raise ApiHatasi(400, "sayfa-gecersiz", str(hata)) from hata
    okuma_izni(*TABLOLAR.values())
    d = liste_sayfalari.SayfaDeposu(b)
    bulunan = _bul(d, Sorgular(d, d.bugun), aranan)
    secilenler = sorted((k for k in bulunan if tur in (None, k["tur"])), key=_sira(aranan))
    return {
        "sonuclar": _satirlar(d, sayfalama.dilim(secilenler, istek), _ayni_adlar(bulunan)),
        "toplam": len(secilenler),
        "turler": [{"tur": t, "sayi": sum(k["tur"] == t for k in bulunan)} for t in TURLER],
    }


# --- Son bakılan kayıtlar -----------------------------------------------------------------


def _bakilan_kayitlar(b: Baglam, satirlar: list) -> list[dict]:
    """Saklanan tür ve kodlardan görünen kayıtlar, verilen sırayla."""
    if not satirlar:
        return []
    d = liste_sayfalari.SayfaDeposu(b)
    kodlar: dict[str, list] = {tur: [x.kayit_kodu for x in satirlar if x.kayit_turu == tur] for tur in TURLER}
    dizin: dict[tuple, dict] = {}
    for tur, tablo in TABLOLAR.items():
        if tur in kodlar and kodlar[tur]:
            for x in frappe.get_all(tablo, filters={"sp_kod": ("in", kodlar[tur])}, fields=["name", "sp_kod"]):
                dizin[(tur, x.sp_kod)] = {"tur": tur, "kod": x.sp_kod, "_ad": x.name}
    if kodlar["teklif"]:
        for x in frappe.get_all(TEKLIF, filters={"name": ("in", kodlar["teklif"])}, fields=["name", "firsat"]):
            dizin[("teklif", x.name)] = {"tur": "teklif", "kod": x.name, "ad": f"{x.name} numaralı teklif", "_firsat": x.firsat}
    # Görme kuralını depo uygular: göremediği kayıt depoda bulunmaz ve satırı atlanır.
    return _satirlar(d, [dizin[x.kayit_turu, x.kayit_kodu] for x in satirlar if (x.kayit_turu, x.kayit_kodu) in dizin])


def _bakilan_satirlari(b: Baglam) -> list:
    return frappe.get_all(
        SON_BAKILAN,
        filters={"kullanici": b.kullanici, "proje": b.proje or ""},
        fields=["name", "kayit_turu", "kayit_kodu"],
        order_by="bakilma desc, name asc",
        limit=SAKLANAN_SAYISI * 2,
    )


def son_bakilanlar(b: Baglam) -> dict:
    """`GET /crm/son-bakilanlar`. En son açılan kayıt en üsttedir."""
    okuma_izni(*TABLOLAR.values())
    return {"kayitlar": _bakilan_kayitlar(b, _bakilan_satirlari(b))[:SON_BAKILAN_SAYISI]}


def son_bakilan_yaz(b: Baglam, govde) -> dict:
    """`POST /crm/son-bakilanlar`. Kayıt sayfası açılınca ekran çağırır.

    Göremediği kaydı yazmak isteyen kullanıcı 404 alır. Böylece uç, kaydın var olup olmadığını söylemez.
    Yazma yetkisi istenmez: satır kaydı değiştirmez, yalnız kullanıcının kendi listesidir.
    """
    govde = nesne(govde)
    tur, kod = govde.get("kayit_turu"), govde.get("kayit_kodu")
    if tur not in TURLER or not isinstance(kod, str) or not kod:
        raise ApiHatasi(400, "alan-gecersiz", "Kaydın türünü ve kodunu gönderin.")
    okuma_izni(*TABLOLAR.values())
    satir = frappe._dict(kayit_turu=tur, kayit_kodu=kod)
    if not _bakilan_kayitlar(b, [satir]):
        raise kayit_yok()
    proje = b.proje or ""
    anahtar = hashlib.sha256("\n".join((b.kullanici, proje, tur, kod)).encode()).hexdigest()
    simdi = frappe.utils.now_datetime()
    if frappe.db.exists(SON_BAKILAN, anahtar):
        frappe.db.set_value(SON_BAKILAN, anahtar, "bakilma", simdi)
    else:
        frappe.db.savepoint("son_bakilan")
        try:
            # İç tablo. Kullanıcıların Frappe izni yoktur. Kayıt depoda yetki denetiminden geçti.
            frappe.get_doc(
                {"doctype": SON_BAKILAN, "anahtar": anahtar, "kullanici": b.kullanici, "proje": proje, **satir, "bakilma": simdi}
            ).insert(ignore_permissions=True)
        except frappe.DuplicateEntryError:
            # Aynı kaydı başka sekme aynı anda açtı.
            frappe.db.rollback(save_point="son_bakilan")
            frappe.clear_last_message()
        eskiler = [x.name for x in _bakilan_satirlari(b)[SAKLANAN_SAYISI:]]
        if eskiler:
            frappe.db.delete(SON_BAKILAN, {"name": ("in", eskiler)})
    return son_bakilanlar(b)
