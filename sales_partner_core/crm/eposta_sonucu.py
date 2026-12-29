"""Gönderilen e-postanın sonucu: ekrandaki cümleler, yan etkiler ve yeniden gönderme.

Gönderimin dört durumu vardır. Ekran, geçmiş ve teklif aynı durumu gösterir.
- `kuyrukta`: E-posta sırada bekliyor. Hiçbir yer "gönderdiniz" demez.
- `gonderildi`: E-postayı e-posta hizmeti aldı. Müşteriye ulaştığı bilinmez.
- `teslim`: Mailgun'ın imzalı bildirimi geldi. Yalnız bu bildirim "ulaştı" dedirtir.
- `hata`: E-posta gitmedi ya da ulaşmadı. Nedeni ve sonraki adım yazar.

Adayın e-posta durumu, teklifin "Gönderildi" durumu ve geçmişteki e-posta olayı e-posta gerçekten gidince yazılır.
Sonuç kayıt, gönderim ya da bildirimler okunurken Frappe kuyruğundan alınır. Sabah işi de bekleyen sonuçları okur.
E-posta gitmediyse sorumluya bildirim yazılır: `otomatik_kurallar.eposta_gitmedi`.

Yeniden gönderme aynı gönderim kaydını kullanır, yeni kayıt açmaz. Kayıt kilitlenir ve yalnız `hata` durumunda işlenir.
Bu yüzden iki kez basılan düğme ikinci e-posta üretmez. Gitmiş olabilecek e-posta yeniden gönderilmez.
"""

import hashlib
import json
import re

import frappe
from frappe.utils.password import get_decrypted_password

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import denetim
from sales_partner_core.crm.depo import Depo, zaman_metni
from sales_partner_core.crm.sabitler import OKUMA_SINIRI
from sales_partner_core.crm.yetki import projesinde, yazma_izni

TABLO = "SP Eposta Gonderimi"
HAREKET = "SP CRM Hareket"
GIDEN = ("gonderildi", "teslim")
EK = "gonderim:"
# Gönderimin durumu -> geçmişteki olayın türü. Raporlar yalnız `eposta` türünü sayar. Gitmeyen e-posta sayılmaz.
OLAY_TURLERI = {"kuyrukta": "eposta-sirada", "gonderildi": "eposta", "teslim": "eposta", "hata": "eposta-gitmedi"}
DURUM_ADLARI = {"kuyrukta": "Gönderim sırasında", "gonderildi": "Gönderildi", "teslim": "Teslim edildi", "hata": "Gönderilemedi"}
CUMLELER = {
    "kuyrukta": "E-posta gönderim sırasında bekliyor.",
    "gonderildi": "E-postayı gönderdik.",
    "teslim": "E-posta müşteriye ulaştı.",
    "hata": "E-posta gönderilemedi.",
}
SONRAKI_ADIMLAR = {
    "kuyrukta": "Bu sayfadan çıkabilirsiniz. Sonuç, kaydın geçmişinde de yazar.",
    "gonderildi": "E-postanın müşteriye ulaşıp ulaşmadığını bilmiyoruz. Yanıt gelmezse müşteriyi arayın.",
    "teslim": None,
}
TESLIM_BEKLENIR = "E-posta müşteriye ulaşınca burada “Teslim edildi” yazar."
# Nedenin kodu -> ilk cümle, neden, sonraki adım ve yeniden gönderilebilir mi.
NEDENLER = {
    "kuyruk": (
        CUMLELER["hata"], "E-posta sunucusu e-postayı kabul etmedi.",
        "Biraz sonra yeniden gönderin. Yine gitmezse yöneticinize haber verin.", True,
    ),
    "ayar": (
        CUMLELER["hata"], "E-posta ayarları eksik.",
        "Yöneticinize haber verin. Yöneticiniz ayarları tamamlayınca yeniden gönderin.", True,
    ),
    "baglanti": (CUMLELER["hata"], "E-posta hizmetine bağlanamadık.", "Biraz sonra yeniden gönderin.", True),
    "ret": (
        CUMLELER["hata"], "E-posta hizmeti e-postayı kabul etmedi.",
        "Yöneticinize haber verin. Yöneticiniz sorunu çözünce yeniden gönderin.", True,
    ),
    "adres": (
        "E-posta müşteriye ulaşmadı.", "Müşterinin e-posta sunucusu e-postayı geri çevirdi.",
        "Müşterinin e-posta adresini denetleyin. Sonra yeniden gönderin.", True,
    ),
    "belirsiz": (
        "E-postanın gidip gitmediğini bilmiyoruz.", "E-posta hizmetinden yanıt gelmedi.",
        "Müşteriye e-postanın gelip gelmediğini sorun. Gelmediyse yeni bir e-posta hazırlayın.", False,
    ),
    "ek": (
        CUMLELER["hata"], "Ekteki dosya silinmiş.",
        "Dosyayı yeniden yükleyin. Sonra yeni bir e-posta hazırlayın.", False,
    ),
    "silindi": (CUMLELER["hata"], "Kayıt silinince bekleyen e-posta durdu.", "E-posta hâlâ gerekliyse yeniden gönderin.", True),
    "istemiyor": (CUMLELER["hata"], "Müşteri e-posta almak istemiyor.", "Müşteriyi telefonla arayın.", False),
}  # fmt: skip
# Destek yanıtında sonraki adım farklıdır: kullanıcı yeni e-posta hazırlamaz, talebe yeni yanıt yazar.
DESTEK_ADIMLARI = {
    "kuyrukta": "Bu sayfadan çıkabilirsiniz. Sonuç, bu yanıtın altında da yazar.",
    "adres": "Müşteriyi arayın ve e-posta adresini doğrulayın. Adres doğruysa yeniden gönderin.",
    "belirsiz": "Müşteriye yanıtın gelip gelmediğini sorun. Gelmediyse yeni bir yanıt yazın.",
    "ek": "Dosyayı yeniden yükleyin. Sonra yeni bir yanıt yazın.",
}
TALEP_KAPALI = "Önce talebi yeniden açın. Sonra yanıtı yeniden gönderin."


# --- Yanıt -------------------------------------------------------------------------

# E-postanın düz metnindeki teklif sayfası adresi.
TEKLIF_BAGLANTISI = re.compile(r"[/=]teklif/[A-Za-z0-9_-]{22,}")


def hata_cumlesi(neden: str) -> str:
    return " ".join(NEDENLER[neden][:2])


def _teslim_bildirimi_var(proje: str | None, bilinen: dict) -> bool:
    """Projenin Mailgun imza anahtarı var mı? Anahtar yoksa teslim bildirimi hiç gelmez."""
    if proje not in bilinen:
        bilinen[proje] = bool(
            proje
            and frappe.db.exists("SP Eposta Ayarlari", proje)
            and get_decrypted_password("SP Eposta Ayarlari", proje, "webhook_anahtari", raise_exception=False)
        )
    return bilinen[proje]


def yanit(kayit, bilinen: dict | None = None, talep_kapali: bool = False) -> dict:
    """Sözleşmedeki `CrmEpostaGonderimi`. Durumun anlamını backend yazar, ekran yalnız gösterir.

    `talep_kapali` yalnız destek yanıtı içindir. Kapalı talebin yanıtı yeniden gönderilmez.
    """
    durum = kayit.durum
    cumle, neden, adim, gonderilebilir = CUMLELER[durum], None, SONRAKI_ADIMLAR.get(durum), False
    if durum == "hata":
        # Nedeni yazılmamış eski kayıt Frappe kuyruğundan gelmiştir.
        cumle, neden, adim, gonderilebilir = NEDENLER.get(kayit.neden) or NEDENLER["kuyruk"]
    if kayit.tur == "destek":
        adim = DESTEK_ADIMLARI.get(kayit.neden if durum == "hata" else durum, adim)
        if talep_kapali and gonderilebilir:
            adim, gonderilebilir = TALEP_KAPALI, False
    bekliyor = durum == "kuyrukta"
    if durum == "gonderildi" and _teslim_bildirimi_var(kayit.proje, {} if bilinen is None else bilinen):
        bekliyor, adim = True, TESLIM_BEKLENIR
    return {
        "kod": kayit.name,
        "durum": durum,
        "durum_adi": DURUM_ADLARI[durum],
        "cumle": cumle,
        "neden": neden,
        "sonraki_adim": adim,
        "yeniden_gonderilebilir": gonderilebilir,
        # Doğruysa sonuç değişebilir. Ekran sonucu bir süre kendisi yeniler.
        "bekliyor": bekliyor,
        "alici_adresi": kayit.alici_adresi or "",
        "zaman": zaman_metni(kayit.zaman),
    }


YANIT_ALANLARI = ["name", "durum", "neden", "tur", "alici_adresi", "zaman", "proje", "teklif"]


def tekliflerin_gonderimleri(firsatlar: list[str], teklifler: list[str]) -> dict[str, dict]:
    """Her teklifin son e-postasının sonucu. Çağıran, teklifleri görme kuralından geçirmiştir."""
    # İç tablo. `belge_adi` dizinlidir. Süzgeç yalnız görülen fırsatları taşır.
    satirlar = frappe.get_all(
        TABLO,
        filters={"belge_adi": ("in", firsatlar), "belge_turu": "CRM Deal", "tur": "teklif", "teklif": ("in", teklifler)},
        fields=YANIT_ALANLARI,
        order_by="creation asc, name asc",
        limit=OKUMA_SINIRI,
    )
    bilinen: dict = {}
    son = {s.teklif: s for s in satirlar}
    return {kod: yanit(s, bilinen) for kod, s in son.items()}


def talebin_gonderimleri(talep_adi: str, talep_kapali: bool) -> dict[str, dict]:
    """Talepteki her yanıtın e-postası: yanıtın kaydı -> gönderimin sonucu. Çağıran, talebi görme kuralından geçirmiştir."""
    # İç tablo. `belge_adi` dizinlidir. Süzgeç yalnız görülen talebi taşır.
    satirlar = frappe.get_all(
        TABLO,
        filters={"belge_adi": talep_adi, "belge_turu": "HD Ticket", "tur": "destek"},
        fields=[*YANIT_ALANLARI, "iletisim_kaydi"],
        order_by="creation asc, name asc",
        limit=OKUMA_SINIRI,
    )
    bilinen: dict = {}
    return {s.iletisim_kaydi: yanit(s, bilinen, talep_kapali) for s in satirlar if s.iletisim_kaydi}


# --- Geçmiş ------------------------------------------------------------------------


def olay(kayit) -> dict:
    """Gönderimin geçmişteki olayı. Olayın türü gönderimin durumuna göre değişir."""
    return {"tur": OLAY_TURLERI[kayit.durum], "ozet": kayit.konu, "ek": f"{EK}{kayit.name}"}


def olayin_gonderimi(d: Depo, h: dict) -> dict | None:
    """Geçmişteki e-posta olayının gönderimi. Bütün gönderimler tek sorguyla okunur."""
    if not h["ek"].startswith(EK):
        return None
    if "_gonderimler" not in d.__dict__:
        kodlar = [x["ek"].removeprefix(EK) for x in d.hareketler if x["ek"].startswith(EK)]
        # İç tablo. Kodlar yalnız görülebilen kayıtların olaylarından gelir.
        satirlar = frappe.get_all(TABLO, filters={"name": ("in", kodlar)}, fields=YANIT_ALANLARI, limit=OKUMA_SINIRI)
        bilinen: dict = {}
        d.__dict__["_gonderimler"] = {s.name: yanit(s, bilinen) for s in satirlar}
    return d.__dict__["_gonderimler"].get(h["ek"].removeprefix(EK))


def olay_cumlesi(d: Depo, h: dict, siz: bool, ad: str) -> str:
    """Geçmişteki cümle gönderimin gerçek durumunu yazar."""
    if h["tur"] == "eposta-sirada":
        return "E-postanız gönderim sırasında bekliyor." if siz else f"{ad} e-posta hazırladı. E-posta gönderim sırasında bekliyor."
    gonderim = olayin_gonderimi(d, h)
    if h["tur"] == "eposta-gitmedi":
        sonuc = gonderim["cumle"] if gonderim else CUMLELER["hata"]
        return f"E-posta göndermek istediniz. {sonuc}" if siz else f"{ad} e-posta göndermek istedi. {sonuc}"
    cumle = "E-posta gönderdiniz." if siz else f"{ad} e-posta gönderdi."
    return f"{cumle} {CUMLELER['teslim']}" if gonderim and gonderim["durum"] == "teslim" else cumle


# --- Yan etkiler -------------------------------------------------------------------


def _son_tanitim_mi(kayit) -> bool:
    son = frappe.get_all(
        TABLO,
        filters={"tur": "tanitim", "belge_turu": kayit.belge_turu, "belge_adi": kayit.belge_adi},
        order_by="creation desc, name desc",
        pluck="name",
        limit=1,
    )
    return son == [kayit.name]


def yan_etkiler(kayit, onceki: str) -> None:
    """Gönderimin yeni durumunu adaya, teklife, geçmişe ve Frappe'nin e-posta kaydına yazar."""
    from sales_partner_core.crm import aday_durumu, otomatik_kurallar

    giden = kayit.durum in GIDEN
    # Eski gönderimin geç gelen sonucu yeni gönderimin durumunu bozmaz.
    if kayit.tur == "tanitim" and kayit.belge_turu == "CRM Lead" and _son_tanitim_mi(kayit):
        if giden and onceki not in GIDEN:
            aday_durumu.eposta_durumunu_yaz(kayit.belge_adi, "gonderildi")
        elif kayit.durum == "hata":
            # Hiç yazılmamış durum boştur. Yanıt veren müşterinin durumu değişmez.
            aday_durumu.eposta_durumunu_yaz(kayit.belge_adi, "ulasmadi", yalniz=(None, "", "gonderilmedi", "gonderildi"))
    if giden and kayit.tur == "teklif" and kayit.teklif:
        teklif = frappe.get_doc("SP CRM Teklif", kayit.teklif, for_update=True)
        # Müşteri bağlantıdan teklifi bu arada onaylamış olabilir. Yalnız taslak değişir.
        if teklif.durum == "taslak":
            teklif.durum = "gonderildi"
            # İç tablo. Teklifin fırsatı gönderim açılırken yetki denetiminden geçti.
            teklif.save(ignore_permissions=True)
    hareket = frappe.qb.DocType(HAREKET)
    (
        frappe.qb.update(hareket)
        .set(hareket.tur, OLAY_TURLERI[kayit.durum])
        .where((hareket.belge_adi == kayit.belge_adi) & (hareket.ek == f"{EK}{kayit.name}"))
    ).run()
    if kayit.iletisim_kaydi:
        # Frappe CRM'in zaman akışı da aynı sonucu gösterir.
        teslim = {"kuyrukta": "Sending", "gonderildi": "Sent", "teslim": "Sent", "hata": "Error"}[kayit.durum]
        frappe.db.set_value("Communication", kayit.iletisim_kaydi, "delivery_status", teslim, update_modified=False)
    if kayit.durum == "hata" and onceki != "hata" and kayit.tur != "bildirim":
        otomatik_kurallar.eposta_gitmedi(kayit)


def teklif_izi(teklif: dict | None) -> str | None:
    """Teklifin müşteriye yazılan değerlerinin özeti. Teklif değişirse eski belge yeniden gönderilmez."""
    if not teklif:
        return None
    degerler = [teklif[ad] for ad in ("para_birimi", "gecerlilik_tarihi", "genel_toplam", "kalemler")]
    # Tek toplamlı teklifin izi değişmez. Eskiden yazılan gönderimlerin izi geçerli kalır.
    ozel = [teklif[ad] for ad in ("sunum", "kapak_yazisi", "kosullar")]
    if ozel != ["toplam", None, None]:
        degerler += ozel
    return hashlib.sha256(json.dumps(degerler, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()


# --- Uçlar -------------------------------------------------------------------------


def _bul(b: Baglam, kod: str) -> tuple[Depo, dict, str]:
    """Görülebilen kaydın gönderimi. Kayıt görülemiyorsa ya da gönderim başka projeninse 404 verir.

    Destek yanıtında kayıt taleptir. Talebin görme kuralı `destek.Talepler` içindedir.
    """
    from sales_partner_core.crm.eposta import TURLER

    s = frappe.db.get_value(TABLO, kod, ["belge_turu", "belge_adi", "proje", "tur"], as_dict=True)
    if s and s.tur == "destek" and projesinde(s.proje, b.proje):
        return _talebi_bul(b, s.belge_adi)
    tur = {"CRM Lead": "aday", "CRM Deal": "firsat"}.get(s.belge_turu) if s else None
    if not tur or s.tur not in TURLER or not projesinde(s.proje, b.proje):
        raise kayit_yok()
    kayit_kodu = frappe.db.get_value(s.belge_turu, s.belge_adi, "sp_kod")
    d = Depo(b)
    kayit = d.bul(tur, kayit_kodu) if kayit_kodu else None
    if not kayit:
        raise kayit_yok()
    return d, kayit, tur


def _talebi_bul(b: Baglam, belge_adi: str) -> tuple[Depo, dict, str]:
    from sales_partner_core.crm import destek

    d = Depo(b)
    satirlar = destek.Talepler(d, [belge_adi]).satirlar if destek.kurulu() else []
    if not satirlar:
        raise kayit_yok()
    return d, satirlar[0], "talep"


def _kapali_mi(tur: str, kayit: dict) -> bool:
    return tur == "talep" and kayit["durum"] == "kapali"


def gonderim_getir(b: Baglam, kod: str) -> dict:
    """Gönderimin son durumu. Bekleyen sonucu Frappe kuyruğundan alır."""
    from sales_partner_core.crm import eposta

    _, kayit, tur = _bul(b, kod)
    if eposta.bekleyenleri_isle(tur, kayit["_ad"]):
        # Frappe `GET` isteğinin yazdıklarını bu bayrak olmadan geri alır.
        frappe.local.flags.commit = True
    return yanit(frappe.get_doc(TABLO, kod), talep_kapali=_kapali_mi(tur, kayit))


def yeniden_gonder(b: Baglam, kod: str) -> dict:
    """Gitmeyen e-postayı aynı metinle yeniden sıraya koyar. Yanıt gönderimin yeni durumudur."""
    from sales_partner_core.crm import aday_durumu, destek_ekleri, eposta, eposta_ekleri
    from sales_partner_core.crm.teklif import fiyatlari_dogrula, teklif_bul
    from sales_partner_core.crm.teklif_baglantisi import belgeyi_esitle, kilitli_baglanti, teklifi_kilitle

    # Destek yanıtını, talebe yanıt yazabilen rol yeniden gönderir.
    yazma_izni(b, "destek" if frappe.db.get_value(TABLO, kod, "tur") == "destek" else "eposta")
    d, hedef, tur = _bul(b, kod)
    # İkinci istek bu satırda bekler. Sonra durumu "kuyrukta" görür ve hiçbir şey yapmaz.
    kayit = frappe.get_doc(TABLO, kod, for_update=True)
    if kayit.tur == "teklif":
        yazma_izni(b, "teklif-ekle")
    if kayit.durum != "hata":
        return yanit(kayit, talep_kapali=_kapali_mi(tur, hedef))
    if _kapali_mi(tur, hedef):
        raise ApiHatasi(409, "talep-kapali", f"Bu talep kapalı. {TALEP_KAPALI}")
    if not yanit(kayit)["yeniden_gonderilebilir"]:
        raise ApiHatasi(409, "yeniden-gonderilemez", f"Bu e-posta yeniden gönderilmez. {yanit(kayit)['sonraki_adim']}")
    if tur != "talep" and kayit.tur != "teklif" and aday_durumu.tanitim_kapali_mi(tur, hedef):
        raise ApiHatasi(409, "aramayin", "Bu müşteri aranmak istemiyor. E-posta gönderilmez.")
    teklif = teklif_bul(d, kayit.teklif) if kayit.tur == "teklif" else None
    if teklif:
        teklifi_kilitle(teklif)
        teklif["baglanti"] = kilitli_baglanti(teklif, b.proje)
    # İzi olmayan eski gönderimin belgesi bu teklifin belgesi olmayabilir. O belge canlı bağlantıya yazılmaz.
    if kayit.tur == "teklif" and (not teklif or kayit.teklif_izi != teklif_izi(teklif)):
        raise ApiHatasi(409, "teklif-degisti", "Teklif değişti. Yeni bir e-posta hazırlayın.")
    if teklif and TEKLIF_BAGLANTISI.search(kayit.duz_metin or ""):
        # E-postadaki bağlantı iptal edildiyse müşteri teklifi açamaz.
        if not teklif["baglanti"] or teklif["baglanti"]["belirtec"] not in kayit.duz_metin:
            raise ApiHatasi(409, "teklif-degisti", "E-postadaki teklif bağlantısı artık çalışmıyor. Yeni bir e-posta hazırlayın.")
    if teklif:
        fiyatlari_dogrula(teklif)
    ayar = eposta.ayar_belgesi(b.proje)
    api_yolu = ayar.gonderim_yolu == "mailgun-api"
    hesap = None if api_yolu else eposta.eposta_hesabi(ayar.eposta_hesabi, b.proje)
    if not eposta.hazir_mi(ayar) or not (api_yolu or hesap):
        raise eposta.hazir_degil()
    adres = hedef["musteri_eposta"] if tur == "talep" else eposta.alici_bul(d, tur, hedef["kod"])[1]["adres"]
    if not adres:
        raise eposta.adres_yok()
    ayni_adres = (kayit.alici_adresi or "").lower() == adres.lower()
    _kopyalari_ayikla(kayit, adres)
    eski_kuyruk, onceki_neden = kayit.kuyruk_kaydi, kayit.neden
    kayit.update(
        {
            "durum": "kuyrukta", "cumle": CUMLELER["kuyrukta"], "neden": None, "hata": None,
            "deneme": (kayit.deneme or 1) + 1, "gonderim_yolu": ayar.gonderim_yolu, "alici_adresi": adres,
            "saglayici_kimligi": None, "kuyruk_kaydi": None, "mesaj_kimligi": None,
            "zaman": frappe.utils.now_datetime().replace(microsecond=0),
        }
    )  # fmt: skip
    if api_yolu:
        kayit.save(ignore_permissions=True)
        eposta.mailgun_isini_ac(kayit.name)
    elif ayni_adres and onceki_neden != "adres" and _kuyrugu_uyandir(eski_kuyruk):
        # Frappe aynı kuyruk satırını yeniden dener. Daha önce giden CC ve BCC adreslerini atlar.
        kayit.kuyruk_kaydi = eski_kuyruk
        kayit.mesaj_kimligi = frappe.db.get_value("Email Queue", eski_kuyruk, "message_id")
        kayit.save(ignore_permissions=True)
    else:
        dosyalar = destek_ekleri.yanitin_dosyalari(kayit.iletisim_kaydi) if tur == "talep" else None
        eposta._frappe_kuyruguna_al(kayit, _hazir(kayit), hesap, kayit.iletisim_kaydi, dosyalar=dosyalar)
        if kayit.durum == "hata":
            raise ApiHatasi(409, "eposta-gonderilmedi", eposta_ekleri.ISTEMIYOR)
    if teklif:
        belgeyi_esitle(teklif, kayit.belge_html)
    yan_etkiler(kayit, "hata")
    if tur == "talep":
        if kayit.mesaj_kimligi:
            # Müşterinin yanıtı bu kimlikle aynı talebe bağlanır. Yeni kuyruk satırının kimliği yenidir.
            frappe.db.set_value("Communication", kayit.iletisim_kaydi, "message_id", kayit.mesaj_kimligi, update_modified=False)
        ne = f"“{hedef['konu']}” adlı destek talebine yazdığı yanıtı yeniden gönderim sırasına aldı."
        denetim.denetim_yaz(b, "eposta", ne, {"kod": hedef["kod"], "ad": hedef["konu"]})
        return yanit(kayit)
    denetim.denetim_yaz(b, "eposta", f"“{hedef['ad']}” kaydına giden e-postayı yeniden gönderim sırasına aldı.", hedef)
    return yanit(kayit)


def _kopyalari_ayikla(kayit, alici: str) -> None:
    """Önceki denemede e-postayı alan CC ve BCC adresleri çıkar. Onlara ikinci e-posta gitmez."""
    alanlar = {ad: [a for a in (kayit.get(ad) or "").split(", ") if a] for ad in ("cc", "bcc")}
    gitmis = {alici.lower()}
    if kayit.neden == "adres":
        # E-posta hizmete ulaşmıştı. Yalnız müşterinin adresi geri çevirdi.
        gitmis |= {a.lower() for liste in alanlar.values() for a in liste}
    elif kayit.kuyruk_kaydi:
        satirlar = frappe.get_all(
            "Email Queue Recipient", filters={"parent": kayit.kuyruk_kaydi, "status": "Sent"}, pluck="recipient", limit=OKUMA_SINIRI
        )
        gitmis |= {a.lower() for a in satirlar}
    for ad, liste in alanlar.items():
        kayit.set(ad, ", ".join(a for a in liste if a.lower() not in gitmis))


def _kuyrugu_uyandir(kuyruk: str | None) -> bool:
    if not kuyruk or frappe.db.get_value("Email Queue", kuyruk, "status", for_update=True) != "Error":
        return False
    frappe.db.set_value("Email Queue", kuyruk, {"status": "Not Sent", "retry": 0, "error": None})
    return True


def _hazir(kayit) -> dict:
    """Kayıtlı gönderimin kuyruğa verilen hâli. Metin ve belge ilk gönderimin aynısıdır."""
    return {
        "teklif": kayit.teklif,
        "cc": [a for a in (kayit.cc or "").split(", ") if a],
        "bcc": [a for a in (kayit.bcc or "").split(", ") if a],
        "onizleme": {
            **{ad: kayit.get(ad) for ad in ("alici_adresi", "gonderen", "konu", "html", "duz_metin", "belge_html", "yanit_adresi")},
            "ekler": [{"ad": f"Teklif-{kayit.teklif}.pdf"}] if kayit.teklif else [],
        },
    }
