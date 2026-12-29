"""Adayın durumunu değiştiren uçlar: `GET /crm/durum-gruplari` ve `POST /crm/adaylar/<kod>/durum`.

Kişi yalnız bir durum seçer. Geri kalan işi CRM yapar:
- Seçilen durum gün soruyorsa o güne görev açar. Önceki durumun açtığı görevi kapatır.
- Kaydın genel durumunu yazar. Raporlar ve Frappe CRM masası genel durumu okur.
- Demo ya da kurulum planlanınca projenin yönetimine bildirim yazar.
- Seçimi kaydın geçmişine ve denetim kaydına yazar.

"Aramayın" diyen müşterinin kaydını yalnız yönetim yeniden açar. Bu kayda tanıtım e-postası gitmez.
Grupların kuralları `durum_gruplari.py` dosyasındadır.
"""

import datetime
import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm import bildirim, durum_gruplari, kayitlar
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.denetim_degerleri import fark
from sales_partner_core.crm.depo import Depo, simdi
from sales_partner_core.crm.yetki import yazma_izni

SAAT = re.compile(r"([01]\d|2[0-3]):[0-5]\d")
# Bu grupların durumu değişince verilmiş randevu yerinde kalır.
RANDEVUDAN_ONCEKI_GRUPLAR = ("arama", "ilgi")
# Randevunun yapılmadığını ve başka güne kaldığını söyleyen durumlar.
RANDEVUYU_ERTELEYENLER = ("planlanacak", "planlandi", "ertelendi")
CEVAPLAR = ("tarih", "saat", "konu", "neden", "telefon")
EKSIK_CUMLELERI = {
    "tarih": "Günü seçin.",
    "saat": "Saati seçin.",
    "neden": "Nedeni seçin.",
}
# Yeni adayın ilk aramasını hatırlatan görevin başlığı.
ILK_ARAMA_BASLIGI = "Müşteriyi arayın."
# Planlanan demoyu ve kurulumu bu roller öğrenir. Müşteri desteği satış öncesi görüşmeden haber almaz.
HABER_ROLLERI = ("sahip", "operasyon")


def alan_hatasi(mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, "alan-gecersiz", mesaj)


def katalog(b: Baglam) -> dict:
    """Projenin durum grupları, konuları ve nedenleri. Ekran seçenekleri bu yanıttan çizer."""
    k = durum_gruplari.katalog(durum_gruplari.kol(b.proje))
    return {
        "gruplar": k["gruplar"],
        "konular": [{"kod": x["kod"], "ad": x["ad"], "cumle": x["cumle"]} for x in k["konular"]],
        "nedenler": k["nedenler"],
    }


def gun_gecerli_mi(deger: str) -> bool:
    try:
        return datetime.date.fromisoformat(deger).isoformat() == deger
    except ValueError:
        return False


def cevaplari_oku(b: Baglam, durum: dict, gelen: dict, bugun: str) -> dict:
    """Durumun sorduğu bilgileri okur ve denetler. Sorulmayan bilgi kabul edilmez."""
    sorular = {s["alan"]: s["zorunlu"] for s in durum["sorular"]}
    cevap = {ad: deger.strip() if isinstance(deger, str) else deger for ad, deger in gelen.items() if deger not in (None, "")}
    if not set(cevap) <= set(sorular):
        raise alan_hatasi("Bu durum gönderdiğiniz bilgiyi sormaz.")
    if not all(isinstance(deger, str) for deger in cevap.values()):
        raise alan_hatasi("Bilgileri metin olarak gönderin.")
    for alan, zorunlu in sorular.items():
        if zorunlu and not cevap.get(alan):
            raise alan_hatasi(EKSIK_CUMLELERI[alan])
    if cevap.get("saat") and not cevap.get("tarih"):
        raise alan_hatasi(EKSIK_CUMLELERI["tarih"])
    if cevap.get("tarih"):
        if not gun_gecerli_mi(cevap["tarih"]):
            raise alan_hatasi("Gün takvimde yok. Günü düzeltin.")
        if cevap["tarih"] < bugun:
            raise alan_hatasi("Gün bugünden önce olamaz.")
    if cevap.get("saat") and not SAAT.fullmatch(cevap["saat"]):
        raise alan_hatasi("Saati 14:30 gibi yazın.")
    if cevap.get("konu") and not durum_gruplari.konu(b.proje, cevap["konu"]):
        raise alan_hatasi("Konuyu listeden seçin.")
    if cevap.get("neden") and not durum_gruplari.neden(b.proje, cevap["neden"]):
        raise alan_hatasi("Nedeni listeden seçin.")
    if cevap.get("telefon"):
        try:
            frappe.utils.validate_phone_number_with_country_code(cevap["telefon"], "mobile_no")
        except frappe.ValidationError:
            frappe.clear_messages()
            raise alan_hatasi("Telefonu ülke koduyla yazın. Örnek: +90 555 000 00 00.") from None
    return {ad: cevap.get(ad) for ad in CEVAPLAR}


def onerilen_gunler(bugun: str) -> dict[str, str]:
    """Bu durumlar günü sormaz, günü CRM bulur. Ekran aynı günü hazır gösterir. Temsilci günü değiştirebilir."""
    return {"acmadi": durum_gruplari.sonraki_is_gunu(bugun), "gelmedi": bugun}


def ilk_arama_metni(d: Depo, a: dict) -> str:
    """İlk arama önerisinin cümlesi. Kullanıcı gün kaydettiyse o günü, kaydetmediyse önerilen iş gününü yazar."""
    acik = kayitlar.acik_gorevler(d, "aday", a["kod"])
    gunler = [g["bitis_tarihi"] for g in acik if g["baslik"] == ILK_ARAMA_BASLIGI and g["bitis_tarihi"] >= d.bugun]
    gun = gunler[0] if gunler else durum_gruplari.ilk_is_gunu(d.bugun)
    return "Adayı bugün arayın." if gun == d.bugun else f"Adayı {gun_metni(gun)} günü arayın."


def takip_onerileri(d: Depo, a: dict) -> dict:
    """Sözleşmedeki `CrmTakipOnerileri`. İlk arama günü yalnız hiç aranmamış ve açık görevi olmayan adayda önerilir."""
    ilk_arama = a["durum"] == "yeni" and a["arama"] == "aranacak" and not kayitlar.acik_gorevler(d, "aday", a["kod"])
    return {
        "ilk_arama": durum_gruplari.ilk_is_gunu(d.bugun) if ilk_arama else None,
        "durumlar": [{"durum": durum, "tarih": gun} for durum, gun in onerilen_gunler(d.bugun).items()],
    }


def gorev_bilgisi(b: Baglam, grup: str, durum: str, cevap: dict, bugun: str) -> tuple | None:
    """Durumun açtığı görev: `(başlık, gün)` ya da `(başlık, gün, saat)`. Durum görev açmıyorsa `None` döner."""
    if durum == "acmadi":
        return "Müşteriyi yeniden arayın.", onerilen_gunler(bugun)[durum]
    if durum == "gelmedi":
        return "Müşteriden yeni gün isteyin.", onerilen_gunler(bugun)[durum]
    if not cevap["tarih"]:
        return None
    if grup == "tanisma":
        baslik = "Demoyu yapın." if durum_gruplari.kol(b.proje) == "segika" else "Kurulum görüşmesini yapın."
    else:
        baslik = {
            "denemede": "Deneme bugün bitiyor. Müşteriyi arayın.",
            "karar-bekliyor": "Müşterinin kararını sorun.",
        }.get(durum, "Müşteriyi yeniden arayın.")
    return f"{baslik} Saat {cevap['saat']}." if cevap["saat"] else baslik, cevap["tarih"], cevap["saat"]


def eski_gorevleri_kapat(d: Depo, a: dict, kapandi: bool, grup: str | None = None, durum: str | None = None) -> None:
    """Önceki durumun açtığı görevleri kapatır. Kişinin kendi yazdığı göreve dokunmaz.

    - Kayıt kapandıysa iş yapılmamıştır. O zaman görev tamamlanmış sayılmaz, iptal edilir.
    - Saati gelmemiş randevu başka güne alındıysa eski görev iptal edilir. İptal edilen randevu takvimlerden de çıkar.
    - `grup` boşsa durumu eski uç ya da Frappe ekranı değiştirmiştir.
    - Randevudan önceki grubun durumu değiştiyse randevu yerinde kalır. Örneğin müşteri randevudan önce yeniden arandı.
    """
    if kapandi:
        from sales_partner_core.crm.hizli_kayit import gelecek_randevulari_iptal_et

        # Kapanan kaydın ziyareti ve saatli araması da yapılmaz.
        gelecek_randevulari_iptal_et(a["_ad"])
    randevu_suruyor = not kapandi and a["tanisma"] == "planlandi" and grup in RANDEVUDAN_ONCEKI_GRUPLAR
    # Sistem işi: aday yukarıda yazma izninden geçti. Görevleri durum seçimi açmıştı.
    for g in frappe.get_all(
        "CRM Task",
        filters={
            "reference_doctype": "CRM Lead",
            "reference_docname": a["_ad"],
            "sp_durum_gorevi": 1,
            "status": ("not in", ("Done", "Canceled")),
        },
        fields=["name", "sp_kod", "sp_durum_grubu"],
        limit=100,
    ):
        if randevu_suruyor and g.sp_durum_grubu == "tanisma":
            continue
        belge = frappe.get_doc("CRM Task", g.name)
        an = frappe.utils.get_datetime(belge.due_date) if belge.due_date else None
        saati_gelmedi = bool(an and (an.hour, an.minute) != (0, 0) and an > simdi())
        yapilmadi = kapandi or (saati_gelmedi and grup == "tanisma" and durum in RANDEVUYU_ERTELEYENLER)
        belge.status = "Canceled" if yapilmadi else "Done"
        belge.sp_tamamlanma = None if yapilmadi else d.bugun
        belge.save(ignore_permissions=True)
        bildirim.gorev_hatirlatmasini_kapat(g.sp_kod)


def _gorev_ac(
    a: dict,
    baslik: str,
    gun: str,
    saat: str | None = None,
    grup: str | None = None,
    randevu_turu: str | None = None,
    durum_gorevi: bool = True,
) -> None:
    """Adaya görev açar. `durum_gorevi` yanlışsa görevi durum seçimi açmamıştır ve sonraki durum onu kapatmaz.

    Aday kilitlenir. Aday o sırada silindiyse 404 döner ve görev açılmaz.
    """
    kayitlar.ust_kaydi_kilitle("CRM Lead", a["_ad"])
    frappe.get_doc(
        {
            "doctype": "CRM Task",
            "title": baslik,
            "due_date": f"{gun} {saat or '00:00'}:00",
            "status": "Todo",
            "reference_doctype": "CRM Lead",
            "reference_docname": a["_ad"],
            "sp_hatirlatma": 1,
            "sp_durum_gorevi": int(durum_gorevi),
            "sp_durum_grubu": grup,
            "sp_randevu_turu": randevu_turu,
        }
    ).insert(ignore_permissions=True)


def _yonetime_haber_ver(b: Baglam, a: dict, cevap: dict) -> None:
    ne = "demosu" if durum_gruplari.kol(b.proje) == "segika" else "kurulum görüşmesi"
    # Sistem işi: profil tablosu iç eşlemedir. Yalnız projenin yönetimi okunur.
    for kullanici in frappe.get_all(
        "SP Kullanici Profili", filters={"proje": b.proje, "rol": ("in", HABER_ROLLERI)}, pluck="kullanici"
    ):
        if frappe.db.get_value("User", kullanici, "enabled"):
            bildirim.bildirim_ekle(
                b,
                kullanici,
                "atama",
                f"“{a['ad']}” adlı adayın {ne} {gun_metni(cevap['tarih'])} günü saat {cevap['saat']} için planlandı.",
                "aday",
                a["kod"],
            )


def _ozet(b: Baglam, cevap: dict) -> str | None:
    """Geçmişteki olayın altına yazılan cümleler."""
    cumleler = []
    if cevap["tarih"]:
        saat = f" saat {cevap['saat']}" if cevap["saat"] else ""
        cumleler.append(f"Seçilen gün {gun_metni(cevap['tarih'])}{saat}.")
    if cevap["konu"]:
        cumleler.append(f"Müşterinin ilgisini “{durum_gruplari.konu(b.proje, cevap['konu'])['ad']}” konusu çekti.")
    if cevap["neden"]:
        cumleler.append(f"Müşterinin nedeni “{durum_gruplari.neden(b.proje, cevap['neden'])['ad']}” oldu.")
    if cevap["telefon"]:
        cumleler.append("Yeni numara yazıldı.")
    return " ".join(cumleler) or None


def durum_farklari(proje: str | None, eski: dict, yeni: dict) -> list[dict]:
    """Değişen durum gruplarının denetim satırındaki hâli. Bir seçim öteki grupları da değiştirebilir."""
    basliklar = {
        **{g: durum_gruplari.grup(proje, g)["ad"] for g in durum_gruplari.ELLE_SECILENLER},
        "konu": "İlgisini çeken konu",
        "neden": "Müşterinin nedeni",
    }
    farklar = []
    for alan, baslik in basliklar.items():
        adlar = durum_gruplari.adlar(proje, alan)
        farklar += fark(baslik, *(adlar.get(g.get(alan)) for g in (eski, yeni)))
    return farklar


def _denetle(b: Baglam, a: dict, grup: str, durum: str) -> None:
    if a["arama"] == "aramayin":
        if not b.personel:
            raise ApiHatasi(403, "aramayin", "Bu müşteri aranmak istemiyor. Kaydı yalnız yönetim yeniden açar.")
        if grup != "arama":
            raise ApiHatasi(409, "aramayin", "Bu müşteri aranmak istemiyor. Önce Arama durumunu değiştirin.")
    elif a["durum"] == "donustu" and grup != "abonelik" and (grup, durum) != ("arama", "aramayin"):
        raise ApiHatasi(409, "durum-uygun-degil", "Bu aday fırsata dönüştü. Yalnız Abonelik durumunu değiştirebilirsiniz.")


def durum_yaz(b: Baglam, kod: str, govde, musteri_randevusu: str | None = None, ek_bilgi: dict | None = None, randevu_turu: str | None = None) -> dict:
    """Adayın bir grubunda yeni durum seçer. Yanıt adayın güncel ayrıntısıdır.

    `musteri_randevusu` doluysa saati müşteri kendi bağlantısından seçmiştir: `randevu.py`. Değer, günün ve saatin
    yazısıdır. Geçmiş ve denetim kaydı o zaman işi temsilciye değil müşteriye yazar.
    `ek_bilgi` görüşmenin türünü, notunu ve takip gününü taşır: `gorusme_sonucu.py`. Hepsi aynı olaya yazılır.
    `randevu_turu` doluysa açılan görev bir randevudur: `hizli_kayit.py`.
    """
    yazma_izni(b, "kayit")
    govde = kayitlar.nesne(govde)
    d = Depo(b)
    a = kayitlar.bul_ya_da_404(d, "aday", kod)
    grup_kodu, durum_kodu = govde.get("grup"), govde.get("durum")
    grup = durum_gruplari.grup(b.proje, grup_kodu)
    if grup and grup["otomatik"]:
        raise ApiHatasi(400, "durum-gecersiz", "E-posta durumunu CRM kendisi değiştirir.")
    durum = durum_gruplari.durum(b.proje, grup_kodu, durum_kodu) if grup else None
    if not durum:
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
    cevap = cevaplari_oku(b, durum, kayitlar.nesne(govde.get("cevaplar")), d.bugun)
    _denetle(b, a, grup_kodu, durum_kodu)
    belge = kayitlar.kilitli_belge("CRM Lead", a["_ad"], govde.get("surum"), d.kisi_rehberi.ekip_kaydi(a["_sahip"]))

    yeni = durum_gruplari.degistir(
        b.proje, a, grup_kodu, durum_kodu, konu=cevap["konu"], neden=cevap["neden"], telefon=cevap["telefon"]
    )
    # E-posta durumunu CRM yazar. O an gelen yanıt burada eski değerle ezilmez.
    for ad in durum_gruplari.SAKLANANLAR:
        if ad != "eposta_durumu":
            belge.set(f"sp_{ad}", yeni[ad])
    belge.flags.sp_durum_yazilir = True
    if cevap["telefon"]:
        belge.mobile_no = cevap["telefon"]
    if grup_kodu != "arama" or durum_kodu in ("gorusuldu", "aramayin", "tekrar-aranacak"):
        # Bu durumları müşteriyle konuşan kişi seçer.
        belge.sp_son_temas = d.bugun
    genel = durum_gruplari.genel_durum(b.proje, yeni)
    if a["durum"] != "donustu" and genel != a["durum"]:
        kayitlar.genel_durumu_yaz(d, belge, genel, not_=durum["ad"])
    belge.save()

    kapandi = durum["kapatir"]
    eski_gorevleri_kapat(d, a, kapandi, grup_kodu, durum_kodu)
    gorev = None if kapandi else gorev_bilgisi(b, grup_kodu, durum_kodu, cevap, d.bugun)
    takip = (ek_bilgi or {}).get("takip_tarihi")
    if takip:
        # Temsilcinin seçtiği gün, kendiliğinden bulunan günün yerine geçer.
        gorev = (gorev[0] if gorev else "Müşteriyi yeniden arayın.", takip)
    if gorev:
        _gorev_ac(a, *gorev, grup=grup_kodu, randevu_turu=randevu_turu)
    if (grup_kodu, durum_kodu) == ("tanisma", "planlandi"):
        _yonetime_haber_ver(b, a, cevap)
    if musteri_randevusu:
        ek, ozet = f"{kayitlar.MUSTERI_EKI}{musteri_randevusu}", None
    else:
        ek, ozet = durum["ad"], _ozet(b, cevap)
    olay = {"tur": "durum", "ek": ek, "grup": grup_kodu, "sonuc": durum_kodu, "ozet": ozet}
    if ek_bilgi:
        takip_cumlesi = f"Sonraki takip günü {gun_metni(takip)}." if takip else None
        olay["tur"] = ek_bilgi.get("gorusme_turu") or "durum"
        olay["ozet"] = " ".join(c for c in (ozet, takip_cumlesi) if c) or None
        olay["not_metni"] = ek_bilgi.get("not")
    kayitlar.hareket_yaz(d, "aday", a, olay)
    ne = f"“{a['ad']}” adlı adayın {grup['ad']} durumunu “{durum['ad']}” yaptı."
    if musteri_randevusu:
        ne = f"“{a['ad']}” adlı aday kendi bağlantısından randevu aldı."
    farklar = durum_farklari(b.proje, a, yeni) + fark("Telefon", a["telefon"], cevap["telefon"] or a["telefon"])
    denetim_yaz(b, "kayit-degisikligi", ne, a, degisiklikler=farklar)
    if frappe.flags.sp_toplu_islem:
        # Toplu işlem ayrıntıyı kullanmaz. Okuma atlanır.
        return {}
    d = Depo(b)
    return kayitlar.aday_ayrintisi(d, kayitlar.bul_ya_da_404(d, "aday", kod))


def durum_alanlarini_koru(belge, method=None) -> None:
    """Durum alanlarını yalnız bu uygulama yazar. Frappe'nin kendi ucundan gelen değer kayda geçmez.

    Salt okunur alanı Frappe yalnız ekranda korur. Bu kanca olmazsa "Aramayın" engeli ham istekle kalkar.
    """
    once = belge.get_doc_before_save()
    if once is None or belge.flags.sp_durum_yazilir:
        return
    for ad in durum_gruplari.SAKLANANLAR:
        belge.set(f"sp_{ad}", once.get(f"sp_{ad}"))


# --- E-posta grubu: durumu CRM yazar -----------------------------------------------------


def eposta_durumunu_yaz(aday_adi: str, durum: str, yalniz: tuple[str, ...] | None = None) -> None:
    """Tanıtım e-postasının durumunu adaya yazar. `yalniz` verilirse yalnız bu durumlardan geçilir.

    Kaydın sürümü değişmez. Kaydı o an düzenleyen kişi "kayıt değişti" uyarısı almaz.
    """
    if yalniz is not None and frappe.db.get_value("CRM Lead", aday_adi, "sp_eposta_durumu", for_update=True) not in yalniz:
        return
    frappe.db.set_value("CRM Lead", aday_adi, "sp_eposta_durumu", durum, update_modified=False)


def tanitim_kapali_mi(tur: str, kayit: dict) -> bool:
    """Müşteri "Aramayın" dedi mi? Fırsatta fırsatın adayına bakılır."""
    if tur == "aday":
        return kayit["arama"] == "aramayin"
    aday = frappe.db.get_value("CRM Deal", kayit["_ad"], "lead")
    return bool(aday) and frappe.db.get_value("CRM Lead", aday, "sp_arama") == "aramayin"
