"""Eski aday ve kurum kayıtlarının boş bölge alanlarını doldurur: il, ilçe ve iş merkezi.

İş üç adımdır. Her adım bir klasördeki dosyaları okur ya da yazar:
1. `cikar`: alanı boş kayıtları `girdi.json` dosyasına yazar. Kayıtta sıra numarası, kurum adı, adres ve şehir vardır.
   Sıra numarasının hangi kayda ait olduğu `anahtar.json` dosyasındadır. Bu dosya sunucudan çıkmaz.
2. `deploy/bolge_ayikla.py`: girdiyi modele sorar, yanıtı denetler ve `sonuc.json` dosyasını yazar.
3. `uygula`: önce yalnız sayar. `yaz=1` verilince boş alanları doldurur.

Komutlar şunlardır:
  bench --site <site> execute sales_partner_core.crm.bolge_doldurma.cikar --kwargs '{"klasor": "...", "proje": "..."}'
  bench --site <site> execute sales_partner_core.crm.bolge_doldurma.uygula --kwargs '{"klasor": "...", "proje": "..."}'
  bench --site <site> execute sales_partner_core.crm.bolge_doldurma.geri_al --kwargs '{"dosya": "...", "proje": "..."}'

Araç dolu alanı değiştirmez. Yazmadan önce eski ve yeni değeri geri alma dosyasına yazar.
Aynı sitede başka proje varsa yalnız istenen projenin kayıtları işlenir. Çıktı kayıt adı yazmaz, yalnız sayı yazar.
Dosyalar gerçek müşteri bilgisi taşır. Klasör depoda olmamalı ve iş bitince silinmelidir.
"""

import json
import os

import frappe
from frappe.utils import now_datetime

from sales_partner_core.crm import bolge, bolge_ayiklama, ozel_alan, proje_izni

# Tablo -> kurum adının alanı.
TABLOLAR = {"CRM Lead": "organization", "CRM Organization": "organization_name"}
ADRES_ALANLARI = ("address_line1", "address_line2", "county", "city", "state")
BOLGE_ALANLARI = tuple(bolge.ALANLAR.values())


def _dosya_yaz(yol: str, veri) -> None:
    """Dosyayı yalnız sahibinin okuyacağı izinle yazar."""
    tanitici = os.open(yol, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    os.fchmod(tanitici, 0o600)
    with os.fdopen(tanitici, "w", encoding="utf-8") as dosya:
        json.dump(veri, dosya, ensure_ascii=False, indent=1)


def _dosya_oku(yol: str):
    with open(yol, encoding="utf-8") as dosya:
        return json.load(dosya)


def _proje_denetle(proje: str) -> None:
    if not proje or not frappe.db.exists("SP Proje", proje):
        frappe.throw("Bu proje sitede yok. Projenin kodunu yazın.", frappe.ValidationError)


def _projenin_kayitlari(tablo: str, proje: str) -> set[str]:
    # Sistem işi: yalnız projenin kayıt adları okunur. Koşul, listelerin kullandığı proje kuralıdır.
    return {ad for (ad,) in frappe.db.sql(f"select `name` from `tab{tablo}` where {proje_izni._kosul(tablo, proje)}")}


def _adresler(tablo: str) -> dict[str, str]:
    """Kayda bağlı adres kartlarının metni. Kartın telefonu ve e-postası okunmaz."""
    metin = {
        a.name: ", ".join(str(a[alan]) for alan in ADRES_ALANLARI if a[alan])
        for a in frappe.get_all("Address", fields=["name", *ADRES_ALANLARI], limit_page_length=0)
    }
    baglar = frappe.get_all(
        "Dynamic Link",
        filters={"parenttype": "Address", "link_doctype": tablo},
        fields=["parent", "link_name"],
        limit_page_length=0,
    )
    ciftler = [(b.link_name, b.parent) for b in baglar]
    if frappe.get_meta(tablo).has_field("address"):
        kayitlar = frappe.get_all(tablo, filters={"address": ("is", "set")}, fields=["name", "address"], limit_page_length=0)
        ciftler += [(k.name, k.address) for k in kayitlar]
    sonuc: dict[str, list[str]] = {}
    for kayit, adres in sorted(set(ciftler)):
        if metin.get(adres):
            sonuc.setdefault(kayit, []).append(metin[adres])
    return {kayit: ", ".join(parcalar) for kayit, parcalar in sonuc.items()}


def _ozel_adres(ham) -> list[str]:
    """Şirketin kendi adres alanı. Web ve e-posta adresi bu alandan sayılmaz."""
    return [
        deger
        for anahtar, deger in ozel_alan.degerleri_oku(ham).items()
        if isinstance(deger, str) and "adres" in anahtar and not any(x in anahtar for x in ("posta", "web", "site", "mail"))
    ]


def cikar(klasor: str, proje: str, metin_alani: str | None = None) -> dict:
    """Bölgesi eksik kayıtları modele gidecek biçimde yazar. Veritabanını değiştirmez.

    `metin_alani` adayın başvuru formu metnini tutan alandır. Metinden yalnız firma ve adres satırları okunur.
    """
    _proje_denetle(proje)
    if metin_alani and not frappe.get_meta("CRM Lead").has_field(metin_alani):
        frappe.throw("Aday kaydında bu metin alanı yok.", frappe.ValidationError)
    girdiler, kayitlar = [], []
    toplam = metinsiz = 0
    for tablo, ad_alani in TABLOLAR.items():
        projede = _projenin_kayitlari(tablo, proje)
        adresler = _adresler(tablo)
        form_alani = metin_alani if tablo == "CRM Lead" else None
        ek_alanlar = [a for a in ("territory", form_alani) if a and frappe.get_meta(tablo).has_field(a)]
        alanlar = list(dict.fromkeys(["name", ad_alani, "sp_ozel", *BOLGE_ALANLARI, *ek_alanlar]))
        for s in frappe.get_all(tablo, fields=alanlar, order_by="name", limit_page_length=0):
            if s.name not in projede:
                continue
            toplam += 1
            if all(s[alan] for alan in BOLGE_ALANLARI):
                continue
            form = bolge_ayiklama.form_metni(s.get(form_alani)) if form_alani else {"kurum_adi": "", "adres": ""}
            adres = ", ".join([*filter(None, [adresler.get(s.name), form["adres"]]), *_ozel_adres(s.sp_ozel)])
            girdi = {
                "no": len(girdiler) + 1,
                "kurum_adi": bolge_ayiklama.kisisel_sil(s[ad_alani] or form["kurum_adi"]),
                "adres": bolge_ayiklama.kisisel_sil(adres),
                "sehir": bolge_ayiklama.kisisel_sil(s.sp_sehir or bolge.il_adi(s.get("territory"))),
            }
            if not (girdi["kurum_adi"] or girdi["adres"] or girdi["sehir"]):
                metinsiz += 1
                continue
            girdiler.append(girdi)
            kayitlar.append({"no": girdi["no"], "tablo": tablo, "ad": s.name})
    os.makedirs(klasor, mode=0o700, exist_ok=True)
    _dosya_yaz(os.path.join(klasor, "girdi.json"), girdiler)
    _dosya_yaz(os.path.join(klasor, "anahtar.json"), {"site": frappe.local.site, "proje": proje, "girdi_ozeti": bolge_ayiklama.girdi_ozeti(girdiler), "kayitlar": kayitlar})
    return {"toplam": toplam, "cikan": len(girdiler), "adresi_olan": sum(bool(g["adres"]) for g in girdiler), "metni_olmayan": metinsiz}


def _simdiki(tablo: str, ad: str, kilitle: bool = False) -> dict | None:
    degerler = frappe.db.get_value(tablo, ad, BOLGE_ALANLARI, as_dict=True, for_update=kilitle)
    return {kisa: degerler[alan] or None for kisa, alan in bolge.ALANLAR.items()} if degerler else None


def uygula(klasor: str, proje: str, yaz: int = 0) -> dict:
    """Denetlenmiş sonucu kayıtlara yazar. `yaz` verilmezse yalnız sayar."""
    _proje_denetle(proje)
    anahtar = _dosya_oku(os.path.join(klasor, "anahtar.json"))
    if (anahtar["site"], anahtar["proje"]) != (frappe.local.site, proje):
        frappe.throw("Bu dosya başka bir site ya da proje için hazırlandı.", frappe.ValidationError)
    cikti = _dosya_oku(os.path.join(klasor, "sonuc.json"))
    if cikti["girdi_ozeti"] != anahtar["girdi_ozeti"]:
        frappe.throw("Sonuç dosyası bu dışa aktarmanın değil. Kayıtları modele yeniden sorun.", frappe.ValidationError)
    sonuc = {s["no"]: s for s in cikti["sonuclar"]}
    projede = {tablo: _projenin_kayitlari(tablo, proje) for tablo in TABLOLAR}
    sayilar = dict.fromkeys(("bakilan", "degisecek", "sehir", "ilce", "is_merkezi", "belirsiz", "celisen", "bulunamayan"), 0)
    degisenler = []
    for k in anahtar["kayitlar"]:
        tablo, ad = k["tablo"], k["ad"]
        simdiki = _simdiki(tablo, ad) if ad in projede.get(tablo, ()) else None
        if simdiki is None or k["no"] not in sonuc:
            sayilar["bulunamayan"] += 1
            continue
        sayilar["bakilan"] += 1
        sayilar["belirsiz"] += bool(sonuc[k["no"]]["belirsiz"])
        yeni, neden = bolge_ayiklama.planla(simdiki, sonuc[k["no"]]["degerler"])
        if yaz and yeni:
            # Yalnız değişecek kayıt kilitlenir. Kayıt o arada değişmiş olabilir, bu yüzden yeniden hesaplanır.
            simdiki = _simdiki(tablo, ad, kilitle=True) or {}
            yeni, neden = bolge_ayiklama.planla(simdiki, sonuc[k["no"]]["degerler"]) if simdiki else ({}, None)
        sayilar["celisen"] += bool(neden)
        if yeni:
            sayilar["degisecek"] += 1
            for alan in yeni:
                sayilar[alan] += 1
            degisenler.append({"tablo": tablo, "ad": ad, "eski": {a: simdiki[a] for a in yeni}, "yeni": yeni})
    return _bitir(klasor, proje, degisenler, sayilar, yaz)


def _bitir(klasor: str, proje: str, degisenler: list[dict], sayilar: dict, yaz: int) -> dict:
    """`yaz` verildiyse önce geri alma dosyasını, sonra kayıtları yazar."""
    sayilar["yazildi"] = bool(yaz)
    if yaz and degisenler:
        # Yazma yarıda kalırsa eski değerler geri alma dosyasında olur.
        os.makedirs(klasor, mode=0o700, exist_ok=True)
        yol = os.path.join(klasor, f"geri-al-{now_datetime():%Y%m%d-%H%M%S-%f}.json")
        _dosya_yaz(yol, {"site": frappe.local.site, "proje": proje, "degisenler": degisenler})
        for d in degisenler:
            _kayda_yaz(d["tablo"], d["ad"], d["yeni"])
        sayilar["geri_alma_dosyasi"] = yol
    return sayilar


def alan_kodundan(klasor: str, proje: str, yaz: int = 0) -> dict:
    """Bölgesi tamamen boş adayın şehrini sabit telefonunun alan kodundan bulur. `yaz` verilmezse yalnız sayar.

    Bu bir tahmindir, bu yüzden ayrı komuttur. Adresten dolduran komutlar bu işlevi çağırmaz.
    Telefon ekrana ve dosyaya yazılmaz. İlçe ve iş merkezi bulunmaz.
    """
    _proje_denetle(proje)
    tablo = "CRM Lead"
    projede = _projenin_kayitlari(tablo, proje)
    sayilar = dict.fromkeys(("bakilan", "sabit_hatli", "degisecek", "uyusan", "uyusmayan", "iki_ilden"), 0)
    degisenler = []
    for s in frappe.get_all(tablo, fields=["name", "phone", "mobile_no", *BOLGE_ALANLARI], order_by="name", limit_page_length=0):
        if s.name not in projede:
            continue
        sayilar["bakilan"] += 1
        iller = {il for il in (bolge.telefon_ili(s.phone), bolge.telefon_ili(s.mobile_no)) if il}
        if not iller:
            continue
        sayilar["sabit_hatli"] += 1
        if s.sp_sehir:
            sayilar["uyusan" if bolge.sehir_yaz(s.sp_sehir) in iller else "uyusmayan"] += 1
            continue
        if len(iller) > 1:
            sayilar["iki_ilden"] += 1
            continue
        simdiki = _simdiki(tablo, s.name, kilitle=bool(yaz))
        if not simdiki or any(simdiki.values()):
            continue
        sayilar["degisecek"] += 1
        degisenler.append({"tablo": tablo, "ad": s.name, "eski": {"sehir": None}, "yeni": {"sehir": iller.pop()}})
    return _bitir(klasor, proje, degisenler, sayilar, yaz)


def _kayda_yaz(tablo: str, ad: str, degerler: dict) -> None:
    # `modified` değişir. Böylece kaydı o sırada düzenleyen kişi eski değerle üstüne yazamaz.
    frappe.db.set_value(tablo, ad, {bolge.ALANLAR[a]: d for a, d in degerler.items()})


def geri_al(dosya: str, proje: str, yaz: int = 0) -> dict:
    """Aracın yazdığı değerleri geri alır. Sonradan elle değişen alana dokunmaz. `yaz` verilmezse yalnız sayar."""
    _proje_denetle(proje)
    kayit = _dosya_oku(dosya)
    if (kayit["site"], kayit["proje"]) != (frappe.local.site, proje):
        frappe.throw("Bu dosya başka bir site ya da proje için hazırlandı.", frappe.ValidationError)
    sayilar = {"bakilan": len(kayit["degisenler"]), "degisecek": 0, "bulunamayan": 0, "yazildi": bool(yaz)}
    projede = {tablo: _projenin_kayitlari(tablo, proje) for tablo in TABLOLAR}
    for d in kayit["degisenler"]:
        # Kayıt sonradan başka projeye geçmiş olabilir. O kayda dokunulmaz.
        if d["ad"] not in projede.get(d["tablo"], ()):
            sayilar["bulunamayan"] += 1
            continue
        simdiki = _simdiki(d["tablo"], d["ad"], kilitle=bool(yaz)) or {}
        geri = {alan: eski for alan, eski in d["eski"].items() if simdiki.get(alan) == d["yeni"][alan]}
        if geri:
            sayilar["degisecek"] += 1
            if yaz:
                _kayda_yaz(d["tablo"], d["ad"], geri)
    return sayilar
