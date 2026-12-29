"""Mükerrer kayıtlar: tarama, iki kaydı karşılaştırma ve birleştirme. Yeni kaydın denetimi `kayit_ekleme` modülündedir.

Tarama aday, kişi ve kurum tablolarını okur:
- Adayda ve kişide aynı telefon ya da aynı e-posta yeter. Telefonun yazılışı önemsizdir.
- Adayda aynı ad ve aynı kurum da yeter. Kurumda aynı ad yeter.
- Biri telefonla, öteki e-postayla bağlanan kayıtlar tek gruptadır.
- On binlerce kayıtta yalnız gereken sütunlar okunur. Gruplama bellekte yapılır.

Birleştirmeyi Frappe'nin kendi kayıt birleştirmesi yapar (`rename_doc(..., merge=True)`).
Bu işlev kaynağa bağlı bütün kayıtları hedefe taşır ve kaynağı siler. Kodla bağlı kayıtları bu modül taşır.
Hangi bilginin kalacağını kullanıcı seçer: `birlestirme_alanlari.py`.

Dönüşmüş aday kuralı: fırsata dönüşen aday kalır, öteki aday ona katılır. İkisi de dönüştüyse adaylar birleşmez.

Muhasebe ve operasyon rolü kayıt birleştiremez. Kural `yetki.yazma_izni` işlevindedir.
"""

from types import SimpleNamespace

import frappe
from frappe.model.rename_doc import rename_doc
from frappe.query_builder.functions import Count

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import birlestirme_alanlari as ba
from sales_partner_core.crm import bildirim, denetim, kurulum, sayfalama
from sales_partner_core.crm.depo import Depo, gun, sade
from sales_partner_core.crm.kayitlar import eposta_anahtari, kilitli_belge, nesne, surum_eski, ust_zincirinde_mi
from sales_partner_core.crm.ozet_sorgulari import Kapsam, okuma_izni, sahip_ifadesi
from sales_partner_core.crm.sabitler import TABLOLAR
from sales_partner_core.crm.yetki import yazma_izni

TURLER = ("aday", "kisi", "kurum")
# Bir grupta gösterilen en çok kayıt. Aynı santral numarası yüzlerce kayıtta olabilir.
GRUP_SINIRI = 10
# Daha kısa numara eşleştirilmez. Örnek: "444" ya da "0".
EN_KISA_TELEFON = 7
NEDENLER = {
    "aday": "Bu adayların telefonu, e-postası ya da adı ve kurumu aynı.",
    "kisi": "Bu kişilerin e-postası ya da telefonu aynı.",
    "kurum": "Bu kurumların adı aynı.",
}
TUR_ADLARI = {"aday": "aday", "kisi": "kişi", "kurum": "kurum"}
KAPALI_GOREVLER = ("Done", "Canceled")


# --- Tarama --------------------------------------------------------------------------


def _satirlari_oku(d: Depo, tur: str) -> list[dict]:
    """Görülebilen kayıtların taramaya yeten sütunları."""
    tablo = TABLOLAR[tur]
    okuma_izni(tablo)
    t, olcut = Kapsam(d).kayit(tablo)
    sutunlar = {
        "aday": (t.lead_name.as_("ad"), t.organization.as_("kurum"), t.mobile_no.as_("telefon"), t.phone.as_("sabit"), t.email.as_("eposta")),
        "kisi": (t.full_name.as_("ad"), t.company_name.as_("kurum"), t.mobile_no.as_("telefon"), t.phone.as_("sabit"), t.email_id.as_("eposta")),
        "kurum": (t.organization_name.as_("ad"), t.sp_sehir.as_("sehir"), t.industry.as_("sektor")),
    }[tur]
    return (
        frappe.qb.from_(t)
        .select(t.name, t.sp_kod.as_("kod"), sahip_ifadesi(tablo, t).as_("sahip"), *sutunlar)
        .where(olcut)
        .run(as_dict=True)
    )


def _anahtarlar(tur: str, k: dict) -> list[tuple[str, str]]:
    """Kaydı benzerine bağlayan değerler. Bir değeri ortak olan iki kayıt aynı gruptadır."""
    if tur == "kurum":
        return [("ad", sade(k["ad"] or k["name"]))] if k["ad"] or k["name"] else []
    sonuc = []
    if k["eposta"]:
        sonuc.append(("eposta", eposta_anahtari(k["eposta"])))
    for telefon in {sayfalama.telefon_rakamlari(k[alan]) for alan in ("telefon", "sabit") if k[alan]}:
        if len(telefon) >= EN_KISA_TELEFON:
            sonuc.append(("telefon", telefon))
    if tur == "aday" and k["ad"] and k["kurum"]:
        sonuc.append(("ad", f"{sade(k['ad'])}|{sade(k['kurum'])}"))
    return sonuc


def kod_sirasi(kod: str) -> tuple:
    """En eski kayıt önce gelir. Kodlar sırayla verilir: `ADY-0999` kodu `ADY-1000` kodundan eskidir."""
    return (len(kod), kod)


def _sira(k: dict) -> tuple:
    return kod_sirasi(k["kod"])


def grupla(tur: str, satirlar: list[dict]) -> list[list[dict]]:
    """Ortak değeri olan kayıtları gruplar. Tek kayıtlı grup atılır."""
    ust = list(range(len(satirlar)))

    def kok(no: int) -> int:
        while ust[no] != no:
            ust[no] = ust[ust[no]]
            no = ust[no]
        return no

    ilk: dict[tuple[str, str], int] = {}
    for no, satir in enumerate(satirlar):
        for anahtar in _anahtarlar(tur, satir):
            if anahtar[1]:
                onceki = ilk.setdefault(anahtar, no)
                if onceki != no:
                    ust[kok(no)] = kok(onceki)
    gruplar: dict[int, list[dict]] = {}
    for no, satir in enumerate(satirlar):
        gruplar.setdefault(kok(no), []).append(satir)
    return sorted((sorted(g, key=_sira) for g in gruplar.values() if len(g) > 1), key=lambda g: _sira(g[0]))


def _grup_yaniti(d: Depo, tur: str, grup: list[dict], kurumlar: dict[str, str]) -> dict:
    def kurum_adi(k: dict) -> str | None:
        return (kurumlar.get(k.get("kurum")) if tur == "kisi" else k.get("kurum")) or None

    def aciklama(k: dict) -> str:
        if tur == "kurum":
            return f"{k['sehir'] or 'Belirtilmedi'}, {k['sektor'] or 'Belirtilmedi'}"
        return kurum_adi(k) or "Kurumu kayıtlı değil."

    return {
        "kimlik": f"{tur}-" + "-".join(k["kod"] for k in grup[:GRUP_SINIRI]),
        "kayit_turu": tur,
        "neden": NEDENLER[tur],
        "kayit_sayisi": len(grup),
        "kayitlar": [
            {
                "kayit_turu": tur,
                "kayit_kodu": k["kod"],
                "ad": k["ad"] or k["name"],
                "aciklama": aciklama(k),
                "telefon": k.get("telefon") or k.get("sabit") or None,
                "eposta": k.get("eposta") or None,
                "kurum_adi": kurum_adi(k),
                "sorumlu_adi": d.kisi_rehberi.ad(k["sahip"]) if k["sahip"] else None,
            }
            for k in grup[:GRUP_SINIRI]
        ],
    }


def _gorunen_kurumlar(d: Depo, adlar: set[str]) -> dict[str, str]:
    """Kurumun kayıt adı -> görünen adı. Kullanıcının göremediği kurum sözlükte yoktur."""
    if not adlar:
        return {}
    t, olcut = Kapsam(d).kayit("CRM Organization")
    satirlar = frappe.qb.from_(t).select(t.name, t.organization_name).where(olcut & t.name.isin(sorted(adlar))).run()
    return {ad: gorunen or ad for ad, gorunen in satirlar}


def mukerrer_listesi(b: Baglam, tur=None, sayfa=None, sayfa_boyutu=None) -> dict:
    """Aynı aday, aynı kişi ya da aynı kurum olabilecek kayıt grupları. `turler` her türün grup sayısını taşır."""
    if tur is not None and tur not in TURLER:
        raise ApiHatasi(400, "tur-gecersiz", "Kayıt türü aday, kisi ya da kurum olmalı.")
    try:
        istek = sayfalama.sayfa_oku(sayfa, sayfa_boyutu)
    except sayfalama.SayfaGecersiz as hata:
        raise ApiHatasi(400, "sayfa-gecersiz", str(hata)) from hata
    d = Depo(b)
    bulunan = {t: grupla(t, _satirlari_oku(d, t)) for t in TURLER}
    sirali = [(t, g) for t in TURLER if tur in (None, t) for g in bulunan[t]]
    gorunen, bilgi = sayfalama.sayfala("grup", sirali, istek)
    ilkler = [k for _t, g in gorunen for k in g[:GRUP_SINIRI]]
    d.kisi_rehberi.adlari_yukle([k["sahip"] for k in ilkler if k["sahip"]])
    kurumlar = _gorunen_kurumlar(d, {k["kurum"] for t, g in gorunen if t == "kisi" for k in g[:GRUP_SINIRI] if k["kurum"]})
    yanit = {
        "gruplar": [_grup_yaniti(d, t, g, kurumlar) for t, g in gorunen],
        "turler": [{"kod": t, "sayi": len(bulunan[t])} for t in TURLER],
    }
    return {**yanit, "sayfalama": bilgi} if bilgi else yanit


# --- Karşılaştırma ---------------------------------------------------------------------


def _iki_kayit(d: Depo, tur, bir, iki) -> tuple[ba.Kayit, ba.Kayit]:
    """İstekteki iki kayıt. Kullanıcının göremediği kayıt yok sayılır."""
    if tur not in TURLER or not isinstance(bir, str) or not isinstance(iki, str) or bir == iki:
        raise ApiHatasi(400, "birlestirme-gecersiz", "Birleştirilecek iki ayrı kaydı gönderin.")
    satirlar = [d.bul(tur, kod) for kod in (bir, iki)]
    if not all(satirlar):
        raise kayit_yok()
    return tuple(ba.Kayit(s, frappe.get_doc(TABLOLAR[tur], s["_ad"])) for s in satirlar)


def _donusum_engeli(iki: tuple[ba.Kayit, ba.Kayit]) -> str | None:
    if all(ba.donustu(k) for k in iki):
        return "İki aday da fırsata dönüştü. Bu iki aday birleşmez."
    return None


def _ekipten(d: Depo, iki: tuple[ba.Kayit, ba.Kayit]) -> bool:
    return any(d.kisi_rehberi.ekip_kaydi(k.satir["_sahip"]) for k in iki)


def _silme_engeli(d: Depo, tur: str, iki: tuple[ba.Kayit, ba.Kayit]) -> str | None:
    """Frappe'nin bazı satış rolleri kendi kurumunu da silemez. Kullanıcı bunu seçim yapmadan önce okur."""
    if tur != "kurum" or _ekipten(d, iki) or all(k.belge.has_permission("delete") for k in iki):
        return None
    return "Kurum silme izniniz yok. Bu iki kurumu yönetim birleştirebilir."


def birlesme_engeli(d: Depo, tur: str, iki: tuple[ba.Kayit, ba.Kayit]) -> str | None:
    return _donusum_engeli(iki) or _silme_engeli(d, tur, iki)


def _bagli_sayilari(d: Depo, tur: str, k: ba.Kayit) -> list[dict]:
    """Kayda bağlı olan ve birleşince taşınan kayıtlar. Sayısı sıfır olan tür gelmez.

    Kişi ve fırsatın kendi sorumlusu vardır. Kullanıcının göremediği kişi ve fırsat sayıya girmez.
    """
    kapsam = Kapsam(d)
    tablo, ad = TABLOLAR[tur], k.belge.name
    frappe_bagi = {"reference_doctype": tablo, "reference_docname": ad}
    ic_bag = {"belge_turu": tablo, "belge_adi": ad}
    # Müşterinin randevusu demo ya da kurulum görevidir.
    randevu = {**frappe_bagi, "sp_durum_grubu": "tanisma", "sp_durum_gorevi": 1}
    randevu_sayisi = frappe.db.count("CRM Task", randevu)
    sayilar = {
        "not": frappe.db.count("FCRM Note", frappe_bagi),
        "gorev": frappe.db.count("CRM Task", frappe_bagi) - randevu_sayisi,
        "randevu": randevu_sayisi,
        "dosya": frappe.db.count("SP CRM Ek", ic_bag),
        "eposta": frappe.db.count("SP Eposta Gonderimi", ic_bag)
        + frappe.db.count("Communication", {"reference_doctype": tablo, "reference_name": ad, "communication_type": "Communication", "sent_or_received": "Received"}),
        "gecmis": frappe.db.count("SP CRM Hareket", ic_bag),
        "sure": frappe.db.count("SP CRM Zaman Kaydi", ic_bag),
        "firsat": _firsat_sayisi(kapsam, tur, ad),
        "kisi": _kisi_sayisi(kapsam, ad) if tur == "kurum" else 0,
    }
    # Tablo yalnız Helpdesk kuruluysa vardır. Frappe olmayan tablonun sütununu sorunca hata verir.
    if kurulum.tablo_var("HD Ticket") and frappe.db.has_column("HD Ticket", f"sp_{tur}"):
        sayilar["talep"] = frappe.db.count("HD Ticket", {f"sp_{tur}": ad})
    return [{"ad": tur_adi, "sayi": sayi} for tur_adi, sayi in sayilar.items() if sayi]


def _kisi_sayisi(kapsam: Kapsam, kurum: str) -> int:
    t, gorunen = kapsam.kayit("Contact")
    return frappe.qb.from_(t).select(Count("*")).where(gorunen & (t.company_name == kurum)).run()[0][0]


def _firsat_sayisi(kapsam: Kapsam, tur: str, ad: str) -> int:
    t, gorunen = kapsam.kayit("CRM Deal")
    if tur == "kisi":
        bag = frappe.qb.DocType("CRM Contacts")
        bagli = t.name.isin(frappe.qb.from_(bag).select(bag.parent).where((bag.parenttype == "CRM Deal") & (bag.contact == ad)))
    else:
        bagli = t["lead" if tur == "aday" else "organization"] == ad
    return frappe.qb.from_(t).select(Count("*")).where(gorunen & bagli).run()[0][0]


def _durum_isleri(tur: str, k: ba.Kayit) -> list:
    """Adayın durumunun açtığı açık işler. Müşterinin randevusu bu listede yoktur."""
    if tur != "aday":
        return []
    # Sistem işi: aday görme kuralından geçti. İşleri durum seçimi açmıştı.
    satirlar = frappe.get_all(
        "CRM Task",
        filters={"reference_doctype": "CRM Lead", "reference_docname": k.belge.name, "sp_durum_gorevi": 1, "status": ("not in", KAPALI_GOREVLER)},
        fields=["name", "title", "sp_kod", "sp_durum_grubu"],
        order_by="creation asc",
        limit=100,
    )
    return [g for g in satirlar if g.sp_durum_grubu != "tanisma"]


def karsilastir(b: Baglam, tur, bir, iki) -> dict:
    """İki kayıt yan yana: iletişim bilgileri, farklı alanlar ve taşınacak kayıtlar. Hiçbir şey yazılmaz."""
    yazma_izni(b, "birlestir")
    d = Depo(b)
    kayitlar = _iki_kayit(d, tur, bir, iki)
    donusen = [k for k in kayitlar if ba.donustu(k)]
    return {
        "kayit_turu": tur,
        "engel": birlesme_engeli(d, tur, kayitlar),
        "kalmasi_gereken": donusen[0].kod if len(donusen) == 1 else None,
        "kayitlar": [kayit_yaniti(d, tur, k) for k in kayitlar],
        "alanlar": [alan_yaniti(a, kayitlar) for a in ba.alanlar(d, tur, kayitlar)],
    }


def kayit_yaniti(d: Depo, tur: str, k: ba.Kayit) -> dict:
    """Sözleşmedeki `CrmKarsilastirilanKayit`."""
    return {
        "kayit_kodu": k.kod,
        "ad": k.satir["ad"],
        "kayit_tarihi": gun(k.belge.creation),
        "surum": k.satir["surum"],
        "baglilar": _bagli_sayilari(d, tur, k),
        "durum_isleri": [g.title for g in _durum_isleri(tur, k)],
    }


def alan_yaniti(a: ba.Alan, kayitlar: tuple[ba.Kayit, ba.Kayit]) -> dict:
    """Sözleşmedeki `CrmKarsilastirmaAlani`."""
    return {
        "kod": a.kod,
        "ad": a.ad,
        "degerler": [a.oku(k) for k in kayitlar],
        "yalniz_kalan": a.yalniz_kalan,
        "zorunlu_kod": a.zorunlu_kod,
        "onerilen_kod": a.onerilen_kod,
        "birlesen": a.birlesen.metin if a.birlesen else None,
        "aciklama": a.aciklama,
    }


# --- Birleştirme -------------------------------------------------------------------------


def kilitle(d: Depo, tur: str, satir: dict, surum) -> ba.Kayit:
    """Kaydı kilitler, yazma iznini ve sürümü denetler. Sürüm gelmezse okunan sürüm geçerlidir."""
    if surum is not None and surum != satir["surum"]:
        raise surum_eski()
    # Ağ lideri ekibindeki üyenin kaydını birleştirebilir. Gerekçe `kilitli_belge` açıklamasındadır.
    return ba.Kayit(satir, kilitli_belge(TABLOLAR[tur], satir["_ad"], satir["surum"], d.kisi_rehberi.ekip_kaydi(satir["_sahip"])))


def _isleri_iptal_et(isler: list) -> None:
    """Seçilmeyen durumun açtığı işler iptal edilir. İki kayıttan yalnız kalan durumun işi sürer."""
    for g in isler:
        belge = frappe.get_doc("CRM Task", g.name)
        belge.status = "Canceled"
        belge.sp_tamamlanma = None
        # Aday yazma izninden geçti. İşi durum seçimi açmıştı.
        belge.save(ignore_permissions=True)
        bildirim.gorev_hatirlatmasini_kapat(g.sp_kod)


def _cift_atamalari_sil(tablo: str, kaynak: str, hedef: str) -> None:
    """İki kayda da atanmış kişinin, silinen kayıttaki atama satırını siler.

    Frappe aynı satırları `rename_doc` içinde siler, ama kullanıcının silme iznini ister. Satır onu ekleyen kişinindir.
    Bu yüzden yönetim, temsilcinin eklediği iki kaydı birleştiremezdi. Süzgeç Frappe'nin süzgecidir.
    """
    atananlar = [set(frappe.parse_json(frappe.db.get_value(tablo, ad, "_assign")) or []) for ad in (kaynak, hedef)]
    ortak = sorted(atananlar[0] & atananlar[1])
    if not ortak:
        return
    # Sistem işi: iki kayıtta yazma izni birleştirmeden önce denetlendi. Kalan kayıttaki atama yerinde durur.
    for ad in frappe.get_all("ToDo", filters={"owner": ("in", ortak), "reference_type": tablo, "reference_name": kaynak}, pluck="name", limit=0):
        frappe.delete_doc("ToDo", ad, ignore_permissions=True)


def _kodla_baglilari_tasi(tur: str, kaynak: ba.Kayit, hedef: ba.Kayit) -> None:
    """Frappe yalnız bağlantı alanlarını taşır. Kodla ya da düz metinle bağlı satırları bu işlev taşır."""
    from sales_partner_core.crm import eposta

    bag = {"kayit_turu": tur, "kayit_kodu": kaynak.kod}
    # İç tablolar. İki kayıt da görme ve yazma kuralından geçti.
    frappe.db.set_value("SP CRM Bildirim", bag, "kayit_kodu", hedef.kod, update_modified=False)
    # Son bakılanlar listesinde silinen kayıt durmaz. Kullanıcı kalan kaydı açınca satır yeniden yazılır.
    frappe.db.delete("SP CRM Son Bakilan", bag)
    if tur == "aday":
        # Müşteriye giden randevu bağlantısı çalışmaya devam eder.
        frappe.db.set_value("SP CRM Randevu Baglantisi", {"aday_kodu": kaynak.kod}, "aday_kodu", hedef.kod, update_modified=False)
    tablo = eposta.TASLAK_TABLOSU
    for s in frappe.get_all(tablo, filters={"belge_turu": TABLOLAR[tur], "belge_adi": kaynak.belge.name}, fields=["name", "kullanici", "proje", "tur", "teklif"], limit=0):
        # Taslağın adı kaydın adından üretilir. Kullanıcının kalan kayıtta taslağı varsa o taslak kalır.
        kimlik = eposta._taslak_kimligi(SimpleNamespace(kullanici=s.kullanici, proje=s.proje), s.tur, TABLOLAR[tur], hedef.belge.name, s.teklif or "")
        if frappe.db.exists(tablo, kimlik["anahtar"]):
            frappe.db.delete(tablo, {"name": s.name})
        else:
            t = frappe.qb.DocType(tablo)
            anahtar = kimlik["anahtar"]
            frappe.qb.update(t).set(t.name, anahtar).set(t.anahtar, anahtar).set(t.belge_adi, hedef.belge.name).where(t.name == s.name).run()


def _kurumun_kisilerini_tasi(d: Depo, eski: str, yeni: str) -> None:
    # Kişinin kurumu bağlantı alanı değildir, düz metindir. Bu yüzden kişiler ayrıca taşınır.
    for ad in frappe.get_list("Contact", filters={"company_name": eski}, pluck="name", limit=5000):
        kisi = frappe.get_doc("Contact", ad)
        kisi.company_name = yeni
        # Ağ lideri ekibindeki üyenin kişisini de taşır. Gerekçe `kilitli_belge` açıklamasındadır.
        kisi.flags.ignore_permissions = d.kisi_rehberi.ekip_kaydi(kisi.get("sp_sahip") or kisi.owner)
        # Yazılamayan kişi birleştirmeyi durdurmaz. Onu ve görünmeyen kişileri `birlestir` sonunda topluca taşır.
        if kisi.flags.ignore_permissions or kisi.has_permission("write"):
            kisi.save()


def kurumu_adlandir(eski: str, yeni: str, izinsiz: bool) -> None:
    """Kalan kuruma silinen kurumun adını verir. Kurumun adı Frappe'de kaydın adıdır."""
    rename_doc("CRM Organization", eski, yeni, show_alert=False, ignore_permissions=izinsiz, rebuild_search=False)
    # Sistem işi: kurumun bütün kişileri taşınır. Başka sorumlunun kişisi de aynı kuruma bağlı olabilir.
    frappe.db.set_value("Contact", {"company_name": eski}, "company_name", yeni, update_modified=False)


def birlestir(b: Baglam, govde) -> dict:
    """Kaynak kaydı hedefle birleştirir. `alanlar` hangi bilginin hangi kayıttan kalacağını söyler."""
    yazma_izni(b, "birlestir")
    govde = nesne(govde)
    tur = govde.get("kayit_turu")
    d = Depo(b)
    kaynak, hedef = _iki_kayit(d, tur, govde.get("kaynak_kodu"), govde.get("hedef_kodu"))
    # İki istek aynı kayıtları ters sırada kilitlemesin diye kilit sırası kayıt adına göredir.
    kilitli = {}
    for k, surum in sorted(((kaynak, govde.get("kaynak_surum")), (hedef, govde.get("hedef_surum"))), key=lambda x: x[0].belge.name):
        kilitli[k.kod] = kilitle(d, tur, k.satir, surum)
    kaynak, hedef = kilitli[kaynak.kod], kilitli[hedef.kod]
    if engel := _donusum_engeli((kaynak, hedef)):
        raise ApiHatasi(409, "donusmus-aday", engel)
    if ba.donustu(kaynak):
        raise ApiHatasi(409, "donusmus-aday", "Fırsata dönüşen aday silinmez. Kalacak kayıt olarak onu seçin.")
    if engel := _silme_engeli(d, tur, (kaynak, hedef)):
        raise ApiHatasi(403, "silemez", engel)
    alanlar = ba.alanlar(d, tur, (kaynak, hedef))
    secim = ba.secimi_coz(alanlar, govde.get("alanlar"), hedef, kaynak)

    tablo = TABLOLAR[tur]
    if tur == "aday":
        _isleri_iptal_et(_durum_isleri(tur, kaynak if secim["durum"] is hedef else hedef))
    if tur == "kurum":
        _kurumun_kisilerini_tasi(d, kaynak.belge.name, hedef.belge.name)
    # Frappe bağlantı alanlarını ve dinamik bağlantıları hedefe çevirir, sonra kaynağı siler.
    # Notlar, görevler, dosyalar, e-postalar, fırsatlar, olaylar ve süre kayıtları böyle taşınır.
    #
    # Frappe `Contact` ve `CRM Lead` tablolarında satış kullanıcısına silme izni vermeyebilir. Birleştirme kaynağı siler.
    # Sözleşme, sorumlusu olduğu iki kaydı birleştirme hakkını ortağa verir.
    # Bu yüzden kişi ve aday birleştirmesinde Frappe'nin silme izni denetimi atlanır.
    # İki kayıt da depodan gelir, yani kullanıcı ikisini de görebilir.
    # İki kayıtta yazma izni de yukarıda denetlendi. Olağan kurum birleştirmesinde izin atlanmaz.
    #
    # Kayıtlardan biri ağ liderinin ekibindeki üyenin kaydıysa izin kurumda da atlanır.
    # Frappe CRM lidere üyenin kaydında yazma ve silme izni vermeyebilir. Sözleşme verir.
    # Kapsamı depo kurar. Gerekçe `kilitli_belge` açıklamasındadır.
    izinsiz = tablo != "CRM Organization" or _ekipten(d, (kaynak, hedef))
    _cift_atamalari_sil(tablo, kaynak.belge.name, hedef.belge.name)
    rename_doc(doctype=tablo, old=kaynak.belge.name, new=hedef.belge.name, merge=True, show_alert=False, ignore_permissions=izinsiz, rebuild_search=False)
    if tur == "kurum":
        # Sistem işi: başka sorumlunun kişisi de bu kuruma bağlı olabilir. Silinen kurumun adı hiçbir kişide kalmaz.
        frappe.db.set_value("Contact", {"company_name": kaynak.belge.name}, "company_name", hedef.belge.name, update_modified=False)
    _kodla_baglilari_tasi(tur, kaynak, hedef)
    kalan = _secimi_yaz(b, tur, kaynak, hedef, alanlar, secim, izinsiz)
    if tur == "kurum" and secim["ad"] is kaynak:
        kurumu_adlandir(hedef.belge.name, kaynak.belge.name, izinsiz)

    ad = secim["ad"].satir["ad"] if "ad" in secim else hedef.satir["ad"]
    denetim.denetim_yaz(
        b,
        "birlestirme",
        f"iki {TUR_ADLARI[tur]} kaydını “{ad}” adlı kayıtta birleştirdi. Silinen kaydın kodu {kaynak.kod}.",
        {"kod": hedef.kod, "ad": ad},
        degisiklikler=ba.farklar(d, alanlar, hedef, secim, kalan),
    )
    yeni_sahip = secim["sorumlu"].satir["_sahip"] if "sorumlu" in secim else None
    if yeni_sahip and yeni_sahip != hedef.satir["_sahip"]:
        bildirim.bildirim_ekle(b, yeni_sahip, "atama", f"{b.ad} “{ad}” adlı kaydı size atadı.", tur, hedef.kod)
    return {"kayit_turu": tur, "kayit_kodu": hedef.kod}


def _secimi_yaz(b: Baglam, tur: str, kaynak: ba.Kayit, hedef: ba.Kayit, alanlar: list, secim: dict, izinsiz: bool):
    """Seçilen bilgileri kalan kayda yazar ve kaydedilen belgeyi döner. Kaynak silindikten sonra çalışır: iki kayıtta aynı e-posta sorun olmaz."""
    belge = frappe.get_doc(TABLOLAR[tur], hedef.belge.name, for_update=True)
    # İki kayıtta yazma izni birleştirmeden önce denetlendi. Sorumlu değişince kullanıcı kaydı artık yazamayabilir.
    belge.flags.ignore_permissions = izinsiz
    for a in alanlar:
        if secim[a.kod] is not hedef:
            a.yaz(belge, secim[a.kod])
        elif a.kod == "durum":
            # Kalan kaydın grupları hiç yazılmamış olabilir. Ekrandaki durum kayda geçer.
            a.yaz(belge, hedef)
    ba.kapali_ozel_degerleri_tasi(belge, kaynak, hedef, [a.kod for a in alanlar])
    if tur == "aday":
        ba.aday_kurallarini_uygula(belge, hedef, kaynak)
    elif tur == "kisi":
        ba.kisi_satirlarini_tasi(belge, kaynak)
    elif belge.sp_ust_kurum:
        # Kurum kendisine ya da kendi altındaki kuruma bağlanamaz. Böyle bir bağ kaldırılır.
        if belge.sp_ust_kurum in (kaynak.belge.name, belge.name) or ust_zincirinde_mi(Depo(b), belge.sp_ust_kurum, belge.name):
            belge.sp_ust_kurum = None
    belge.save()
    return belge
