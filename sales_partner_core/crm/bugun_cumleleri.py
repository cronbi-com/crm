"""Bugün ve Dashboard sayfalarının cümleleri, dönem tanımları ve sayı tanımları.

Bütün cümleleri ve bütün sayıları backend yazar. Frontend hesap yapmaz.
Cümleler sözleşme notundaki cümlelerdir. Kaynak: frontend deposundaki `src/baglanti/api/mock/bugun.ts`
ve `src/baglanti/api/mock/dashboard.ts` dosyaları.

Bu dosya saftır: Frappe ve veritabanı istemez. Gün ve an dışarıdan verilir.
Günler `2026-11-18` biçimindedir. Süreler saniye ya da dakikadır.
"""

import datetime

from sales_partner_core.bicim import ay_ekle, ay_metni, ayin_son_gunu, gun_metni, tutar_metni

DAKIKA = 60
SAAT = 60 * DAKIKA
GUN = 24 * SAAT

# --- Bugün: bölümler -----------------------------------------------------------------

BOLUM_KIMLIKLERI = ("once", "isler", "bekleyenler", "yeniler", "para")
# İş taşıyan bölümler. Boş gün bu dört bölüme göre belirlenir. "Bugün para" sayıma girmez.
IS_BOLUMLERI = ("once", "isler", "bekleyenler", "yeniler")
BOLUMLER = {
    "sahip": ("once", "isler", "bekleyenler", "yeniler", "para"),
    "muhasebe": ("once", "bekleyenler", "para"),
    "operasyon": ("once", "isler", "bekleyenler", "yeniler"),
    # Müşteri desteğinin günü taleple başlar. Yanıt bekleyen talep, günün görevlerinden önce gelir.
    "destek": ("once", "bekleyenler", "isler"),
    "ag-lideri": ("once", "isler", "bekleyenler", "yeniler", "para"),
    "ortak": ("once", "isler", "bekleyenler", "yeniler", "para"),
}
BOLUM_BASLIKLARI = {
    "once": "Önce bunlar",
    "isler": "Bugünün işleri",
    "bekleyenler": "Yanıt bekleyenler",
    "yeniler": "Yeni gelenler",
    "para": "Bugün para",
}
# Rolden beklenen şey. "Yanıt bekleyenler" bölümünün cümlesi buna göre kurulur.
BEKLENEN = {
    "sahip": "yanıtınızı ya da onayınızı",
    "muhasebe": "onayınızı ya da ödemenizi",
    "operasyon": "yanıtınızı",
    "destek": "yanıtınızı",
    "ag-lideri": "yanıtınızı",
    "ortak": "yanıtınızı",
}
# Bu roller projenin bütün işlerini görür. Müşteri desteği yalnız kendi işini gördüğü için listede yoktur.
YONETIM_EKIBI = ("sahip", "muhasebe", "operasyon")
# Bir bölümün en çok satırı. Fazlası süzülmüş listede durur.
SATIR_SINIRI = 7
# Dashboard sayfasında bekleyen kararlardan en çok kaçı döner.
KARAR_SINIRI = 5

BOS_GUN_BASLIGI = "Bugün bekleyen işiniz yok."
BOS_GUN_CUMLESI = "Geciken iş, bugünün işi ve yanıt bekleyen iş yok."
ANA_EYLEM_METINLERI = {
    "once": "En çok geciken işi açın",
    "isler": "Sıradaki işi açın",
    "bekleyenler": "Bekleyen ilk işi açın",
}

# --- Gün ve süre -----------------------------------------------------------------------


def _tarih(gun: str) -> datetime.date:
    return datetime.date.fromisoformat(gun)


def gun_ekle(gun: str, n: int) -> str:
    return (_tarih(gun) + datetime.timedelta(days=n)).isoformat()


def gun_farki(once: str, sonra: str) -> int:
    """İki gün arasındaki gün sayısı."""
    return (_tarih(sonra) - _tarih(once)).days


def onceki_is_gunu(gun: str) -> str:
    """Günü geriye sayar. Hafta sonu atlanır. Örnek: pazartesinin önceki iş günü cumadır."""
    t = _tarih(gun)
    while True:
        t -= datetime.timedelta(days=1)
        if t.weekday() < 5:
            return t.isoformat()


def sure_metni(saniye: float) -> str:
    """Süreyi yalın yazar: 60 dakikadan az ise "45 dakika", 24 saatten az ise "3 saat", fazlası "2 gün"."""
    saniye = max(0, int(saniye))
    if saniye >= GUN:
        return f"{saniye // GUN} gün"
    if saniye >= SAAT:
        return f"{saniye // SAAT} saat"
    return f"{max(1, saniye // DAKIKA)} dakika"


def ayrintili_sure(dakika: float) -> str:
    """Dakikayı saat ve dakika olarak yazar: "45 dakika", "2 saat", "2 saat 27 dakika"."""
    dakika = round(dakika)
    saat, kalan = divmod(dakika, 60)
    if saat == 0:
        return f"{kalan} dakika"
    return f"{saat} saat" if kalan == 0 else f"{saat} saat {kalan} dakika"


def gun_sozu(gun: str, bugun: str) -> str:
    """Geçmiş günü yalın söyler: "Bugün", "Dün" ya da günün tam yazımı."""
    fark = gun_farki(gun, bugun)
    if fark == 0:
        return "Bugün"
    if fark == 1:
        return "Dün"
    return f"{gun_metni(gun)} günü"


def buyuk_harfle(metin: str) -> str:
    """İlk harfi Türkçe kurala göre büyütür: `i` harfi `İ`, `ı` harfi `I` olur."""
    if not metin:
        return metin
    ilk = {"i": "İ", "ı": "I"}.get(metin[0], metin[0].upper())
    return ilk + metin[1:]


# --- Bugün: bölüm ve gün cümleleri -------------------------------------------------------


def bolum_cumlesi(kimlik: str, rol: str, adet: int, bugun: str) -> str:
    """Bölümün cümlesi. Boş bölümde yokluğu söyler."""
    yonetim = rol in YONETIM_EKIBI
    if kimlik == "once":
        return f"Geciken {adet} iş var." if adet > 0 else "Geciken iş yok."
    if kimlik == "isler":
        if yonetim:
            return f"Bugün {adet} iş var." if adet > 0 else "Bugün için planlı iş yok."
        return f"Bugün {adet} işiniz var." if adet > 0 else "Bugün için planlı işiniz yok."
    if kimlik == "bekleyenler":
        ne = BEKLENEN[rol]
        return f"{adet} iş {ne} bekliyor." if adet > 0 else f"{buyuk_harfle(ne)} bekleyen iş yok."
    if kimlik == "yeniler":
        sinir = onceki_is_gunu(bugun)
        ne = "Dünden" if gun_farki(sinir, bugun) == 1 else f"{gun_metni(sinir)} gününden"
        return f"{ne} beri {adet} yeni kayıt geldi." if adet > 0 else f"{ne} beri yeni kayıt gelmedi."
    if not yonetim:
        return "Kazancınız ve beklenen ödemeniz."
    return "Yapılacak ödemeler." if rol == "muhasebe" else "Bu ayın tahsilatı ve ortaklara ödenecek tutar."


def gunun_ozeti(rol: str, gorusme: int, diger: int, geciken: int, bekleyen: int) -> str:
    """Günün özet cümlesi. Sayısı sıfır olan parça cümleye yazılmaz.

    Görüşme kullanıcının kendi saatli takvim işidir. Öteki işler görev ve destek talebidir.
    Yönetim ekibi projenin işlerini görür. Bu yüzden cümle "ekibinizin" der.
    """
    ek = [p for p in (f"geciken {geciken} iş" if geciken > 0 else "", f"sizi bekleyen {bekleyen} iş" if bekleyen > 0 else "") if p]
    ikinci = f"{buyuk_harfle(' ve '.join(ek))} var." if ek else ""
    if "isler" not in BOLUMLER[rol]:
        return ikinci
    isler = f"ekibinizin {diger} işi" if rol in YONETIM_EKIBI else f"{diger} işiniz"
    bugunku = [p for p in (f"{gorusme} görüşmeniz" if gorusme > 0 else "", isler if diger > 0 else "") if p]
    ilk = f"Bugün {' ve '.join(bugunku)} var." if bugunku else "Bugün için planlı işiniz yok."
    return f"{ilk} {ikinci}" if ikinci else ilk


def fazlasi_cumlesi(toplam: int, sinir: int, ne: str) -> str | None:
    """Dönen satırdan fazla kayıt varsa bunu söyler. `ne` değeri "iş" ya da "karar" olur."""
    if toplam <= sinir:
        return None
    return f"{toplam} {'işin' if ne == 'iş' else 'kararın'} ilk {sinir} tanesi görünüyor."


def siradaki_cumle(gun: str, tur: str, ad: str) -> str:
    """Boş günde sıradaki işi adıyla söyler. `tur` değeri "gorev" ya da "firsat" olur."""
    ne = f"“{ad}” görevinin günü." if tur == "gorev" else f"“{ad}” fırsatının kapanış günü."
    return f"Sıradaki iş {gun_metni(gun)} günü. {ne}"


# --- Bugün: satır cümleleri --------------------------------------------------------------


def sorumlu_cumlesi(ad: str) -> str:
    return f"Sorumlusu {ad}."


def gorev_durumu(gecikme_gunu: int) -> str:
    return f"{gecikme_gunu} gün gecikti." if gecikme_gunu > 0 else "Günü bugün."


def talep_suresi_doldu(gecikme_saniyesi: float) -> str:
    return f"Çözüm süresi {sure_metni(gecikme_saniyesi)} önce doldu."


TALEP_BUGUN_DOLUYOR = "Çözüm süresi bu saatte doluyor."
# Takvim kaydı işin nasıl yapılacağını söylemez. Bu yüzden cümle yalnız kaydın yerini söyler.
TAKVIM_KAYDI_CUMLESI = "Takviminizde bu saatte kayıtlı."
BELGE_BEKLENIYOR = "Ödeme için belgeniz bekleniyor."


def talep_yanit_bekliyor(acilis_saniyesi: float) -> str:
    return f"Yanıt bekliyor. Talep {sure_metni(acilis_saniyesi)} önce açıldı."


def firsat_gecikti(gecikme_gunu: int) -> str:
    return f"Beklenen kapanış günü {gecikme_gunu} gün önceydi."


def karar_durumu(tur: str, son_tarih: str | None, gecikti: bool, bugun: str) -> str:
    """Kararın durumu: gecikmeyi, son günü ya da beklemeyi söyler."""
    if gecikti and son_tarih:
        return f"Son gün {gun_farki(son_tarih, bugun)} gün önceydi."
    if son_tarih:
        return f"Son gün {gun_metni(son_tarih)}."
    return "Kapanış bekliyor." if tur == "ay_kapanisi" else "Onayınızı bekliyor."


def odeme_gunu_cumlesi(odeme_tarihi: str, bugun: str) -> str:
    if odeme_tarihi < bugun:
        return f"Ödeme günü {gun_farki(odeme_tarihi, bugun)} gün önceydi."
    return f"Ödeme günü {gun_metni(odeme_tarihi)}."


def odeme_bildirimi_cumlesi(tutar: float, odeme_tarihi: str) -> str:
    return f"{tutar_metni(tutar)} ödeme {gun_metni(odeme_tarihi)} günü yapıldı."


def yeni_kayit_cumlesi(gun: str, bugun: str, ne: str) -> str:
    """Yeni kaydın cümlesi. `ne` değeri "geldi", "açıldı" ya da "size atandı" olur."""
    return f"{gun_sozu(gun, bugun)} {ne}."


def bekleyen_odeme_cumlesi(tutar: float, odeme_tarihi: str) -> str:
    return f"{tutar_metni(tutar)} ödeme {gun_metni(odeme_tarihi)} günü bekleniyor."


def yapilacak_odeme_cumlesi(adet: int, toplam: float, odeme_tarihi: str) -> str:
    return f"{adet} ortağa toplam {tutar_metni(toplam)} ödenecek. Ödeme günü {gun_metni(odeme_tarihi)}."


def tahsilat_cumlesi(donem_adi: str, tutar: float) -> str:
    return f"{donem_adi} müşterilerden {tutar_metni(tutar)} tahsil edildi."


def odenecek_cumlesi(ay: str, tutar: float) -> str:
    return f"{ay_metni(ay)} için ortaklara {tutar_metni(tutar)} ödenecek."


def kazanc_cumlesi(ozet: dict) -> tuple[str, float | None]:
    """Ortağın bu ayki kazancının cümlesi ve tutarı. `ozet`, `GET /ozet` ucundaki ortak özetidir.

    Nakit ortak hakediş, kadrolu uzman prim, mevcut müşteri ücretsiz ay kazanır. Mevcut müşteri tutar görmez.
    """
    if ozet["odeme_bicimi"] == "ucretsiz_kullanim":
        ay = (ozet.get("ucretsiz_kullanim") or {}).get("bu_ay_ucretsiz_ay") or 0
        return (f"Bu ay {ay} ücretsiz ay kazandınız." if ay > 0 else "Bu ay ücretsiz ay kazanmadınız."), None
    tutar = ozet["bu_ay_hakedis"]
    if ozet["odeme_bicimi"] == "bordro":
        return f"Bu ay {tutar_metni(tutar)} prim kazandınız.", tutar
    return f"Bu ay {tutar_metni(tutar)} kazandınız.", tutar


def kazanc_degeri(ozet: dict) -> str:
    """Kazancın biçimlenmiş değeri. Mevcut müşteride değer ücretsiz ay sayısıdır."""
    if ozet["odeme_bicimi"] == "ucretsiz_kullanim":
        return f"{(ozet.get('ucretsiz_kullanim') or {}).get('bu_ay_ucretsiz_ay') or 0} ücretsiz ay"
    return tutar_metni(ozet["bu_ay_hakedis"])


# --- Dashboard: dönem ----------------------------------------------------------------------

DONEMLER = [
    {"kod": "bu-hafta", "ad": "Bu hafta"},
    {"kod": "bu-ay", "ad": "Bu ay"},
    {"kod": "bu-ceyrek", "ad": "Bu çeyrek"},
]
VARSAYILAN_DONEM = "bu-ay"
DONEM_GECERSIZ = "Dönem bu-hafta, bu-ay ya da bu-ceyrek olmalı."
_BIRIMLER = {"bu-hafta": "haftanın", "bu-ay": "ayın", "bu-ceyrek": "çeyreğin"}


def donem_bilgisi(kod: str | None, bugun: str) -> dict | None:
    """Dönemin ve önceki dönemin gün aralıkları. Bilinmeyen dönemde `None` döner.

    Dönem bugünde biter. Önceki dönem bir önceki haftanın, ayın ya da çeyreğin aynı gün sayısıdır.
    Önceki dönem kendi sınırını aşmaz. Örnek: 31 çeken ayın 31. günü 30 çeken ayda yoktur.
    """
    kod = VARSAYILAN_DONEM if kod is None else kod
    ad = next((d["ad"] for d in DONEMLER if d["kod"] == kod), None)
    if ad is None:
        return None
    bu_ay = bugun[:7]
    if kod == "bu-hafta":
        bas = gun_ekle(bugun, -_tarih(bugun).weekday())
        onceki_bas = gun_ekle(bas, -7)
    elif kod == "bu-ay":
        bas = f"{bu_ay}-01"
        onceki_bas = f"{ay_ekle(bu_ay, -1)}-01"
    else:
        ceyrek_ayi = ay_ekle(bu_ay, -((int(bu_ay[5:7]) - 1) % 3))
        bas = f"{ceyrek_ayi}-01"
        onceki_bas = f"{ay_ekle(ceyrek_ayi, -3)}-01"
    gun_sayisi = gun_farki(bas, bugun) + 1
    return {
        "kod": kod,
        "ad": ad,
        "bas": bas,
        "bit": bugun,
        "onceki_bas": onceki_bas,
        "onceki_bit": min(gun_ekle(onceki_bas, gun_sayisi - 1), gun_ekle(bas, -1)),
        "onceki_ad": f"Geçen {_BIRIMLER[kod]} ilk {gun_sayisi} günü",
    }


def aralik_cumlesi(d: dict) -> str:
    return f"{gun_metni(d['bas'])} ile {gun_metni(d['bit'])} arası."


def karsilastirma_cumlesi(d: dict) -> str:
    return f"Rakamlar şu dönemle karşılaştırılır: {d['onceki_ad']}."


def _gun_ve_ay(gun: str) -> str:
    """`2026-11-16` gününden günü ve ayı yazar: "16 Kasım"."""
    return " ".join(gun_metni(gun).split(" ")[:2])


def zaman_parcalari(d: dict) -> list[dict]:
    """Dönemi grafiğin parçalarına böler: haftada gün, ayda yedi gün, çeyrekte ay. Her parça `{ad, bas, bit}` olur."""
    bas, bit = d["bas"], d["bit"]
    if d["kod"] == "bu-hafta":
        gunler = [gun_ekle(bas, i) for i in range(gun_farki(bas, bit) + 1)]
        return [{"ad": _gun_ve_ay(g), "bas": g, "bit": g} for g in gunler]
    parcalar = []
    if d["kod"] == "bu-ay":
        ilk = bas
        while ilk <= bit:
            son = min(gun_ekle(ilk, 6), bit)
            ay_adi = _gun_ve_ay(ilk).split(" ")[1]
            parcalar.append({"ad": f"{int(ilk[8:10])}–{int(son[8:10])} {ay_adi}", "bas": ilk, "bit": son})
            ilk = gun_ekle(ilk, 7)
        return parcalar
    ay = bas[:7]
    while ay <= bit[:7]:
        parcalar.append({"ad": ay_metni(ay), "bas": f"{ay}-01", "bit": min(ayin_son_gunu(ay), bit)})
        ay = ay_ekle(ay, 1)
    return parcalar


# --- Dashboard: rakam cümleleri --------------------------------------------------------------

VERI_YOK = "Veri yok"


def yuzde(pay: int, payda: int) -> int | None:
    """Oran, yüzde olarak. Tam sayıya yuvarlanır. Payda sıfırsa `None` döner."""
    if payda <= 0:
        return None
    return int(pay * 100 / payda + 0.5)


def donem_cumlesi(donem_adi: str, aday: int, kazanilan: int) -> str:
    """Dönemin özet cümlesi. Sıfır sayı yazılmaz, yokluk söylenir."""
    ilk = f"{aday} yeni aday geldi" if aday > 0 else "yeni aday gelmedi"
    ikinci = f"{kazanilan} fırsat kazanıldı" if kazanilan > 0 else "fırsat kazanılmadı"
    return f"{donem_adi} {ilk} ve {ikinci}."


def yeni_aday_cumlesi(donem_adi: str, adet: int) -> str:
    return f"{donem_adi} {adet} yeni aday geldi." if adet > 0 else f"{donem_adi} yeni aday gelmedi."


def donusum_cumlesi(donem_adi: str, kapanan: int, kazanilan: int) -> str:
    if kapanan <= 0:
        return f"{donem_adi} kapanan fırsat yok."
    return f"{donem_adi} kapanan {kapanan} fırsatın {kazanilan} tanesi kazanıldı."


def acik_hat_cumlesi(adet: int, tutar: float) -> str:
    return f"{adet} açık fırsatın toplam değeri {tutar_metni(tutar)}." if adet > 0 else "Açık fırsat yok."


def kazanilan_cumlesi(donem_adi: str, adet: int) -> str:
    return f"{donem_adi} {adet} fırsat kazanıldı." if adet > 0 else f"{donem_adi} kazanılan fırsat yok."


def teklif_cumlesi(donem_adi: str, adet: int, kabul: int) -> str:
    if adet <= 0:
        return f"{donem_adi} gönderilen teklif yok."
    ikinci = f"{kabul} teklif kabul edildi." if kabul > 0 else "Kabul edilen teklif yok."
    return f"{donem_adi} {adet} teklif gönderildi. {ikinci}"


def acik_talep_cumlesi(acik: int, suresinde: int) -> str:
    if acik <= 0:
        return "Açık destek talebi yok."
    return f"{acik} açık talebin {suresinde} tanesi süresinde. Süreye uyum %{yuzde(suresinde, acik)}."


def ilk_yanit_cumlesi(donem_adi: str, dakika: float | None) -> str:
    if dakika is None:
        return f"{donem_adi} yanıtlanan destek talebi yok."
    return f"{donem_adi} açılan taleplere ortalama {ayrintili_sure(dakika)} içinde ilk yanıt verildi."


def bekleyen_talep_cumlesi(adet: int) -> str:
    return f"{adet} ödeme talebi ödenmeyi bekliyor." if adet > 0 else "Ödenmeyi bekleyen talep yok."


def degisim(simdi: float | None, once: float | None, birim: str, iyi_yon: str, cumle: str) -> dict:
    """Rakamın önceki döneme göre değişimi. `birim`: adet, puan, sure ya da tutar. `iyi_yon` iş için iyi olan yöndür.

    Örnek: ilk yanıt süresinin azalması iyidir. Cümle önceki dönemin değerini söyler.
    """
    if simdi is None or once is None:
        return {"yon": "yok", "ton": "notr", "metin": "Karşılaştırma yok", "cumle": cumle}
    fark = simdi - once
    if fark == 0:
        return {"yon": "ayni", "ton": "notr", "metin": "Değişmedi", "cumle": cumle}
    yon = "artti" if fark > 0 else "azaldi"
    mutlak = abs(fark)
    if birim == "adet":
        metin = f"{mutlak} {'fazla' if fark > 0 else 'az'}"
    elif birim == "puan":
        metin = f"{mutlak} puan {'arttı' if fark > 0 else 'azaldı'}"
    elif birim == "sure":
        metin = f"{ayrintili_sure(mutlak)} {'uzadı' if fark > 0 else 'kısaldı'}"
    elif once == 0:
        metin = "Önceki dönemde yoktu"
    else:
        metin = f"%{int(mutlak / once * 100 + 0.5)} {'arttı' if fark > 0 else 'azaldı'}"
    return {"yon": yon, "ton": "iyi" if yon == iyi_yon else "kotu", "metin": metin, "cumle": cumle}


def _once(onceki_ad: str) -> str:
    """"Geçen ayın ilk 18 günü" adını "Geçen ayın ilk 18 gününde" yapar."""
    return f"{onceki_ad}nde"


def onceki_aday_cumlesi(onceki_ad: str, adet: int) -> str:
    return f"{_once(onceki_ad)} {adet} aday gelmişti." if adet > 0 else f"{_once(onceki_ad)} aday gelmemişti."


def onceki_oran_cumlesi(onceki_ad: str, oran: int | None) -> str:
    return f"{_once(onceki_ad)} kapanan fırsat yoktu." if oran is None else f"{_once(onceki_ad)} oran %{oran} idi."


def onceki_kazanilan_cumlesi(onceki_ad: str, adet: int, tutar: float) -> str:
    if adet <= 0:
        return f"{_once(onceki_ad)} kazanılan fırsat yoktu."
    return f"{_once(onceki_ad)} {tutar_metni(tutar)} satış kazanılmıştı."


def onceki_teklif_cumlesi(onceki_ad: str, adet: int) -> str:
    if adet <= 0:
        return f"{_once(onceki_ad)} teklif gönderilmemişti."
    return f"{_once(onceki_ad)} {adet} teklif gönderilmişti."


def onceki_yanit_cumlesi(onceki_ad: str, dakika: float | None) -> str:
    if dakika is None:
        return f"{_once(onceki_ad)} yanıtlanan talep yoktu."
    return f"{_once(onceki_ad)} ortalama {ayrintili_sure(dakika)} idi."


def onceki_tahsilat_cumlesi(onceki_ad: str, tutar: float) -> str:
    return f"{_once(onceki_ad)} {tutar_metni(tutar)} tahsil edilmişti."


# --- Dashboard: grafik cümleleri ---------------------------------------------------------------

GRAFIK_KIMLIKLERI = ("huni", "zaman", "temsilciler", "talepler", "kayip-nedenleri")
GRAFIK_BASLIKLARI = {
    "huni": "Satış hunisi",
    "zaman": "Adaylar ve kazanılan fırsatlar",
    "temsilciler": "Temsilciye göre satış",
    "talepler": "Duruma göre destek talepleri",
    "kayip-nedenleri": "Kayıp nedenleri",
}
ACIK_FIRSAT_YOK = "Açık fırsat yok."
TEMSILCI_YOK = "Fırsatı olan temsilci yok."
ACILAN_TALEP_YOK = "Bu dönemde açılan destek talebi yok."
KAYBEDILEN_YOK = "Bu dönemde kaybedilen fırsat yok."
NEDEN_YAZILMADI = "Neden yazılmadı"


def huni_ozeti(adet: int, tutar: float, en_cok_asama: str) -> str:
    return f"{adet} açık fırsatın toplam değeri {tutar_metni(tutar)}. En çok fırsat {en_cok_asama} aşamasında."


def temsilci_ozeti(donem_adi: str, ad: str, tutar: float) -> str:
    return f"{donem_adi} en çok satışı {ad} yaptı. Tutar {tutar_metni(tutar)}."


def talep_ozeti(donem_adi: str, acilan: int, suren: int) -> str:
    return f"{donem_adi} {acilan} destek talebi açıldı. {suren} talep hâlâ sürüyor."


def kendi_talep_cumlesi(adet: int, sorumlusuz: int) -> str:
    """Müşteri desteğinin kendi talepleri. Sorumlusu olmayan talep ayrı cümledir."""
    ilk = f"Üzerinizde {adet} açık talep var." if adet > 0 else "Üzerinizde açık talep yok."
    return f"{ilk} Sorumlusu olmayan {sorumlusuz} talep var." if sorumlusuz > 0 else ilk


def kendi_gorev_cumlesi(geciken: int, bugunku: int) -> str:
    if geciken + bugunku == 0:
        return "Bugün yapılacak göreviniz yok."
    return " ".join(p for p in (f"{geciken} görev gecikti." if geciken else "", f"{bugunku} görev bugün." if bugunku else "") if p)


def kayip_ozeti(donem_adi: str, adet: int, neden: str) -> str:
    return f"{donem_adi} {adet} fırsat kaybedildi. En sık neden “{neden}”."


def dagilim_ozeti(tur_adi: str) -> str:
    return f"Ödenecek tutarın en büyük payı {tur_adi} türünde."


# --- Dashboard: hakediş bölümü ---------------------------------------------------------------

_KAPANIS = {
    "acik": ("Açık", "ayı açık. Ay bitince kapanışı başlatın."),
    "on_kapanis": ("Ön kapanış", "ayı ön kapanışta. Farkları inceleyin."),
    "onayli": ("Onaylı", "ayı onaylandı. Ödeme taleplerini açın."),
    "odeme_talebi_acildi": ("Ödeme talebi açıldı", "ayı kapandı. Ödeme talepleri açıldı."),
}


def kapanis_durumu(durum: str, ay: str) -> tuple[str, str]:
    """Ay kapanışının durum adı ve cümlesi."""
    ad, cumle = _KAPANIS[durum]
    return ad, f"{ay_metni(ay)} {cumle}"


def kararlar_cumlesi(adet: int) -> str:
    return f"Onayınızı bekleyen {adet} karar var." if adet > 0 else "Onayınızı bekleyen karar yok."


def ortak_hakedis_cumlesi(ozet: dict) -> str:
    """Ortağın hakediş bölümünün cümlesi. Mevcut müşteri ödeme günü yerine toplam ücretsiz ayını görür."""
    cumle = kazanc_cumlesi(ozet)[0]
    if ozet["odeme_bicimi"] == "ucretsiz_kullanim":
        toplam = (ozet.get("ucretsiz_kullanim") or {}).get("toplam_ucretsiz_ay") or 0
        return f"{cumle} Toplam {toplam} ücretsiz ayınız var."
    return f"{cumle} Ödeme günü {gun_metni(ozet['odeme_tarihi'])}."


def musteri_odemesi_cumlesi(tutar: float) -> str:
    return f"Müşterileriniz bu ay {tutar_metni(tutar)} ödedi."
