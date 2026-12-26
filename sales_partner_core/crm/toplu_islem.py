"""Toplu işlem: seçilen adayların temsilcisini ve durumunu, seçilen fırsatların aşamasını tek istekle değiştirir.
Seçilen destek taleplerinin sorumlusunu da değiştirir.

Her kayıt tekil ucun işleviyle değişir: `aday_guncelle`, `durum_yaz`, `firsat_guncelle` ve `talebi_ata`.
Bu yüzden yetki, sürüm denetimi, geçmiş satırı ve denetim kaydı tekil işlemle aynıdır.
Bir kayıt değişemezse öteki kayıtlar yine değişir. Değişmeyen kaydın nedeni sonuçta yazar.

İki seçim yolu vardır:
1. `kayitlar`: kullanıcının işaretlediği kayıtlar. Bir istekte en çok `ISTEK_SINIRI` kayıt olur. İş hemen yapılır.
   Kayıt sürümüyle gelir. Kullanıcının görmediği bir değişiklik varsa o kayıt değişmez.
2. `suzgec`: listedeki filtreye uyan bütün kayıtlar. Kullanıcının gördüğü sayı `beklenen_sayi` ile gelir.
   Sayı değiştiyse iş başlamaz. `ISTEK_SINIRI` aşılırsa iş arka planda çalışır.

Arka plan işini kullanıcı başlatır. Bu zamanlanmış iş değildir. İş, başlatan kullanıcının izniyle çalışır.
İlerleme `SP CRM Toplu Islem` kaydındadır. Kaydı yalnız işi başlatan kullanıcı okur.
Yeni temsilci bütün iş için tek bildirim alır. Kayıt başına bildirim ve e-posta gitmez.
"""

import json
from collections import Counter
from contextlib import contextmanager

import frappe
from frappe.utils import cint, get_datetime, now_datetime

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok, yetki_yok
from sales_partner_core.crm import aday_durumu, destek, durum_gruplari, kayitlar, liste_sayfalari
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.sabitler import KAYIP_NEDENI_ADLARI, KAYIT_SINIRI, TABLOLAR
from sales_partner_core.crm.yetki import crm_baglami, yazma_izni

TABLO = "SP CRM Toplu Islem"
ISTEK_SINIRI = 100
# Arka plan işi bu kadar kayıttan sonra yazdıklarını kesinleştirir. Kilitler uzun süre tutulmaz.
OBEK = 20
# Bu süre boyunca ilerlemeyen iş yarıda kalmış sayılır. Örneğin sunucu yeniden başlamıştır.
SESSIZLIK_DAKIKASI = 10
ALANLAR = ["kod", "kayit_turu", "islem", "durum", "istek", "toplam", "islenen", "yapilan", "degismeyenler", "modified"]
IS_SURESI = 6 * 3600
GOSTERILEN_DEGISMEYEN = 100
ISLEMLER = {"aday": ("devret", "durum"), "firsat": ("asama",), "talep": ("devret",)}
SUZGEC_ALANLARI = ("durum", "adim", "ara", "kosul")
TALEP_SUZGECI = ("durum", "kapsam", "oncelik", "ara", "kosul")
SIRADA, SURUYOR, BITTI, YARIM = "sirada", "suruyor", "bitti", "yarim"
KAYIT_ADLARI = {"aday": "aday", "firsat": "fırsat", "talep": "destek talebi"}
BELGE_ADI = {"aday": ("lead_name",), "firsat": ("sp_ad", "organization", "lead_name")}


def _gecersiz(mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, "alan-gecersiz", mesaj)


# --- İstek ---------------------------------------------------------------------------


def _devret(b: Baglam, degerler: dict) -> tuple[dict, str]:
    if not b.personel:
        raise yetki_yok()
    d = Depo(b)
    kod = degerler.get("sahip_kodu")
    yeni = d.kisi_rehberi.kullanici(kod) if isinstance(kod, str) else None
    if not yeni or not d.kisi_rehberi.gorebilir(yeni):
        raise ApiHatasi(400, "sorumlu-gecersiz", "Sorumlu listedeki kişilerden biri olmalı.")
    return {"sahip_kodu": kod}, d.kisi_rehberi.ad(yeni)


def _talep_devret(b: Baglam, degerler: dict) -> tuple[dict, str]:
    """İzin ve seçilebilen kişiler tekil atamadaki kuraldır: `destek.talep_guncelle`."""
    destek.kurulu_olmali()
    if b.rol not in destek.ATAYAN_ROLLER:
        raise yetki_yok()
    kod = degerler.get("sahip_kodu")
    ad = next((s["ad"] for s in destek.Talepler(Depo(b), []).sorumlular() if s["kod"] == kod), None)
    if ad is None:
        raise ApiHatasi(400, "sorumlu-gecersiz", "Sorumlu listedeki kişilerden biri olmalı.")
    return {"sahip_kodu": kod}, ad


def _durum(b: Baglam, degerler: dict) -> tuple[dict, str]:
    grup = durum_gruplari.grup(b.proje, degerler.get("grup"))
    durum = durum_gruplari.durum(b.proje, degerler.get("grup"), degerler.get("durum")) if grup and not grup["otomatik"] else None
    if not durum:
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
    if degerler["durum"] == "planlandi":
        # Aynı güne ve saate herkese randevu yazılırdı.
        raise ApiHatasi(400, "toplu-olmaz", "Randevuyu her müşteriye ayrı verin. Bu durum topluca seçilmez.")
    cevaplar = kayitlar.nesne(degerler.get("cevaplar"))
    if cevaplar.get("telefon"):
        raise ApiHatasi(400, "toplu-olmaz", "Telefon numarasını her müşteriye ayrı yazın.")
    aday_durumu.cevaplari_oku(b, durum, cevaplar, Depo(b).bugun)
    return {"grup": grup["kod"], "durum": durum["kod"], "cevaplar": cevaplar}, f"{grup['ad']}: {durum['ad']}"


def _asama(b: Baglam, degerler: dict) -> tuple[dict, str]:
    kod, neden = degerler.get("asama"), degerler.get("kayip_nedeni")
    asama = Depo(b).asama_haritasi.get(kod) if isinstance(kod, str) else None
    if not asama:
        raise ApiHatasi(400, "asama-gecersiz", "Aşama listedeki aşamalardan biri olmalı.")
    if kod == "kaybedildi" and (not isinstance(neden, str) or neden not in KAYIP_NEDENI_ADLARI):
        raise ApiHatasi(400, "kayip-nedeni-gerekli", "Kayıp nedenini seçin.")
    return {"asama": kod, **({"kayip_nedeni": neden} if kod == "kaybedildi" else {})}, asama["ad"]


HAZIRLAYANLAR = {"devret": _devret, "durum": _durum, "asama": _asama, ("talep", "devret"): _talep_devret}
ISLEVLER = {
    "devret": lambda b, kod, istek: kayitlar.aday_guncelle(b, kod, istek),
    "durum": lambda b, kod, istek: aday_durumu.durum_yaz(b, kod, istek),
    "asama": lambda b, kod, istek: kayitlar.firsat_guncelle(b, kod, istek),
    ("talep", "devret"): lambda b, kod, istek: destek.talebi_ata(b, kod, istek["sahip_kodu"], istek["surum"]),
}


def _turun(tablo: dict, tur: str, islem: str):
    """İşin bu kayıt türüne özel işlevi. Özel işlev yoksa ortak işlev geçerlidir."""
    return tablo.get((tur, islem)) or tablo[islem]


def _yazma_isi(tur) -> str:
    return "destek" if tur == "talep" else "kayit"


def _isaretlenenler(govde: dict) -> list[dict]:
    satirlar = govde["kayitlar"]
    if not isinstance(satirlar, list) or not satirlar:
        raise _gecersiz("En az bir kayıt seçin.")
    if len(satirlar) > ISTEK_SINIRI:
        raise ApiHatasi(400, "secim-cok", f"Bir istekte en çok {ISTEK_SINIRI} kayıt seçebilirsiniz.")
    secim = {}
    for satir in satirlar:
        satir = kayitlar.nesne(satir)
        if not isinstance(satir.get("kod"), str) or not isinstance(satir.get("surum"), str):
            raise _gecersiz("Her kaydın kodunu ve sürümünü gönderin.")
        secim[satir["kod"]] = {"kod": satir["kod"], "surum": satir["surum"]}
    return list(secim.values())


def _suzulenler(b: Baglam, tur: str, govde: dict) -> list[dict]:
    suzgec = kayitlar.nesne(govde["suzgec"])
    alanlar = TALEP_SUZGECI if tur == "talep" else SUZGEC_ALANLARI
    if set(suzgec) - set(alanlar) or not all(d is None or isinstance(d, str) for d in suzgec.values()):
        raise _gecersiz("Listenin süzgecini düzeltin.")
    kodlar = liste_sayfalari.secilen_kodlar(b, tur, **{ad: suzgec.get(ad) or None for ad in alanlar})
    if len(kodlar) != govde.get("beklenen_sayi"):
        raise ApiHatasi(409, "secim-degisti", "Listedeki kayıt sayısı değişti. Listeye bakın ve yeniden seçin.")
    if not kodlar:
        raise _gecersiz("En az bir kayıt seçin.")
    if len(kodlar) >= KAYIT_SINIRI:
        raise ApiHatasi(400, "secim-cok", "Bu kadar kayıt tek işlemde değişmez. Listeyi filtreyle daraltın.")
    return [{"kod": kod} for kod in kodlar]


def baslat(b: Baglam, govde) -> dict:
    """`POST /crm/toplu-islemler`. Az kayıt hemen değişir. Çok kayıt arka planda değişir."""
    govde = kayitlar.nesne(govde)
    tur, islem = govde.get("kayit_turu"), govde.get("islem")
    yazma_izni(b, _yazma_isi(tur))
    if tur not in ISLEMLER or islem not in ISLEMLER[tur]:
        raise ApiHatasi(400, "islem-gecersiz", "Bu kayıtlarda bu işlem yapılamaz.")
    if ("kayitlar" in govde) == ("suzgec" in govde):
        raise _gecersiz("Kayıtları ya da listenin süzgecini gönderin.")
    degerler, hedef = _turun(HAZIRLAYANLAR, tur, islem)(b, kayitlar.nesne(govde.get("degerler")))
    secim = _isaretlenenler(govde) if "kayitlar" in govde else _suzulenler(b, tur, govde)
    # Satır kilitlenir: aynı kullanıcı iki sekmeden aynı anda iki iş başlatamaz.
    frappe.db.get_value("User", b.kullanici, "name", for_update=True)
    # Veritabanı bir istekte hep ilk okumadaki görüntüyü verir. Kilitli okuma öteki sekmenin yeni yazdığı işi de görür.
    onceki = frappe.db.get_values(TABLO, {"kullanici": b.kullanici}, ALANLAR, as_dict=True, for_update=True)
    if any(is_gorunumu(s)["durum"] in (SIRADA, SURUYOR) for s in onceki):
        raise ApiHatasi(409, "is-suruyor", "Önceki toplu işlem sürüyor. Bitince yeniden deneyin.")
    # Biten eski işlerin sonucu artık gerekmez. Ne yapıldığı denetim kaydında durur.
    if onceki:
        frappe.db.delete(TABLO, {"name": ("in", [s.kod for s in onceki])})
    belge = frappe.get_doc(
        {
            "doctype": TABLO,
            "kod": frappe.generate_hash(length=20),
            "kullanici": b.kullanici,
            "proje": b.proje or "",
            "kayit_turu": tur,
            "islem": islem,
            "durum": SIRADA,
            "istek": json.dumps({"degerler": degerler, "hedef": hedef, "secim": secim}, ensure_ascii=False),
            "toplam": len(secim),
            "degismeyenler": "[]",
        }
        # İç tablo. Kullanıcıların Frappe izni yoktur. Satırı yalnız bu modül yazar.
    ).insert(ignore_permissions=True)
    if len(secim) <= ISTEK_SINIRI:
        _yurut(b, belge.kod, kesinlestir=False)
    else:
        frappe.enqueue(
            "sales_partner_core.crm.toplu_islem.calistir",
            queue="long",
            timeout=IS_SURESI,
            kod=belge.kod,
            enqueue_after_commit=True,
            job_id=_kuyruk_kimligi(belge.kod),
            deduplicate=True,
        )
    return ayrinti(b, belge.kod)


# --- İş ------------------------------------------------------------------------------


@contextmanager
def tek_bildirim():
    """Bu blokta kayıt başına bildirim yazılmaz. Frappe'nin atama bildirimi ve onun e-postası da gitmez.

    Bin aday devredilince yeni temsilciye bin e-posta gitmemelidir. Frappe bu bildirimi kapatan bir ayar vermez.
    Bu yüzden atama modülündeki işlev bir kez sarılır. Sarılan işlev bayrağa bakar. Bayrak yalnız bu isteğindir.
    """
    from frappe.desk.form import assign_to

    asil = getattr(assign_to, "enqueue_create_notification", None)
    if asil and not getattr(asil, "sp_toplu", False):

        def bildir(*girdiler, **ek):
            return None if frappe.flags.sp_toplu_islem else asil(*girdiler, **ek)

        bildir.sp_toplu = True
        assign_to.enqueue_create_notification = bildir
    frappe.flags.sp_toplu_islem = True
    try:
        yield
    finally:
        frappe.flags.sp_toplu_islem = False


def _kesinlestir() -> None:
    frappe.db.commit()


def _bir_kayit(b: Baglam, tur: str, islem: str, satir: dict, degerler: dict, temsilci: str | None) -> str | None:
    """Bir kaydı değiştirir. Kayıt değişmezse nedeni döner ve yalnız o kaydın yazıları geri alınır."""
    from sales_partner_core.crm.yollar import frappe_hatasini_cevir

    frappe.db.savepoint("sp_toplu")
    try:
        # Filtreyle seçilen kaydın sürümünü kullanıcı görmemiştir. Kayıt o anki hâliyle değişir.
        surum = satir.get("surum") or str(frappe.db.get_value(destek.TALEP if tur == "talep" else TABLOLAR[tur], {"sp_kod": satir["kod"]}, "modified"))
        if temsilci and frappe.db.exists("CRM Lead", {"sp_kod": satir["kod"], "lead_owner": temsilci}):
            return "Aday zaten bu temsilcide."
        _turun(ISLEVLER, tur, islem)(b, satir["kod"], {**degerler, "surum": surum})
        return None
    except ApiHatasi as hata:
        neden = "Kayıt bulunamadı ya da bu kaydı göremiyorsunuz." if hata.durum == 404 else hata.mesaj
    except (frappe.PermissionError, frappe.ValidationError) as hata:
        neden = frappe_hatasini_cevir(hata).mesaj
    frappe.db.rollback(save_point="sp_toplu")
    return neden


def _temsilci(b: Baglam, tur: str, kod: str) -> str | None:
    """Kodun kullanıcısı. Talepte kod atanabilen kişilerin listesinden çözülür."""
    d = Depo(b)
    if tur == "talep":
        return next((k for k in destek.Talepler(d, []).atanabilenler if d.kisi_rehberi.kimlik(k) == kod), None)
    return d.kisi_rehberi.kullanici(kod)


def _yurut(b: Baglam, kod: str, kesinlestir: bool) -> None:
    satir = frappe.db.get_value(TABLO, kod, ["kayit_turu", "islem", "istek", "toplam"], as_dict=True)
    istek = json.loads(satir.istek)
    temsilci = _temsilci(b, satir.kayit_turu, istek["degerler"]["sahip_kodu"]) if satir.islem == "devret" else None
    degismeyenler, degisen = [], []
    with tek_bildirim():
        for sira, secilen in enumerate(istek["secim"], 1):
            neden = _bir_kayit(b, satir.kayit_turu, satir.islem, secilen, istek["degerler"], temsilci)
            if neden:
                degismeyenler.append([secilen["kod"], neden])
            else:
                degisen.append(secilen["kod"])
            if kesinlestir and sira % OBEK == 0:
                _ilerlet(kod, SURUYOR, sira, len(degisen), degismeyenler)
                _kesinlestir()
    _sonucu_bildir(b, satir, istek, degisen, temsilci)
    _ilerlet(kod, BITTI, satir.toplam, len(degisen), degismeyenler)
    if kesinlestir:
        _kesinlestir()


def _ilerlet(kod: str, durum: str, islenen: int, yapilan: int, degismeyenler: list) -> None:
    frappe.db.set_value(
        TABLO,
        kod,
        {"durum": durum, "islenen": islenen, "yapilan": yapilan, "degismeyenler": json.dumps(degismeyenler, ensure_ascii=False)},
    )


def _sonucu_bildir(b: Baglam, satir, istek: dict, degisen: list[str], temsilci: str | None) -> None:
    """Denetim kaydına bir özet satırı, yeni temsilciye tek bildirim yazar."""
    if not degisen:
        return
    from sales_partner_core.crm import bildirim

    ad, sayi = KAYIT_ADLARI[satir.kayit_turu], len(degisen)
    ne = {
        "devret": f"{sayi} {'destek talebini' if satir.kayit_turu == 'talep' else 'adayı'} topluca {istek['hedef']} adlı sorumluya atadı.",
        "durum": f"{sayi} adayın durumunu topluca “{istek['hedef']}” yaptı.",
        "asama": f"{sayi} {ad}ı topluca “{istek['hedef']}” aşamasına taşıdı.",
    }[satir.islem]
    denetim_yaz(b, "kayit-degisikligi", ne)
    if temsilci:
        bildirim.bildirim_ekle(b, temsilci, "talep" if satir.kayit_turu == "talep" else "atama", f"{b.ad} size {sayi} {ad} atadı.", satir.kayit_turu, degisen[0])


def calistir(kod: str) -> None:
    """Arka plan işi. İşi başlatan kullanıcının adıyla çalışır. Yetki her kayıtta yeniden denetlenir."""
    satir = frappe.db.get_value(TABLO, kod, ["durum", "kullanici", "proje", "kayit_turu"], as_dict=True, for_update=True)
    if not satir or satir.durum != SIRADA:
        return
    frappe.db.set_value(TABLO, kod, "durum", SURUYOR)
    _kesinlestir()
    if frappe.session.user != satir.kullanici:
        frappe.set_user(satir.kullanici)
    try:
        b = crm_baglami()
        if (b.proje or "") != satir.proje:
            # Kullanıcının projesi iş beklerken değişti. Eski projenin kayıtlarına dokunulmaz.
            raise yetki_yok()
        yazma_izni(b, _yazma_isi(satir.kayit_turu))
        _yurut(b, kod, kesinlestir=True)
    except Exception:
        # Bilerek geniş yakalama: iş açık bir durumla kalır. Kesinleşen kayıtlar değişmiş kalır, son öbek geri alınır.
        frappe.db.rollback()
        frappe.log_error(title=f"CRM toplu işlemi yarıda kaldı: {kod}", message=frappe.get_traceback(with_context=False))
        frappe.db.set_value(TABLO, kod, "durum", YARIM)
        _kesinlestir()


# --- Okuma ---------------------------------------------------------------------------


def _satirlar(b: Baglam, **suzgec) -> list:
    """Kullanıcının bu projede başlattığı işler. Başka kullanıcının işi hiç okunmaz."""
    return frappe.get_all(
        TABLO,
        filters={"kullanici": b.kullanici, "proje": b.proje or "", **suzgec},
        fields=ALANLAR,
        order_by="creation desc",
        limit=20,
    )


def _kuyruk_kimligi(kod: str) -> str:
    return f"sp-crm-toplu::{kod}"


def _kuyrukta(kod: str) -> bool:
    """İş hâlâ kuyrukta mı? Kuyruk sorulamazsa iş var sayılır. Böylece bekleyen iş "yarım" görünmez."""
    try:
        from frappe.utils.background_jobs import is_job_enqueued

        return bool(is_job_enqueued(_kuyruk_kimligi(kod)))
    except Exception:  # noqa: BLE001 - kuyruk sorulamadı: güvenli taraf işin var olduğunu saymaktır
        return True


def is_gorunumu(s) -> dict:
    durum = s.durum
    sessiz = (now_datetime() - get_datetime(s.modified)).total_seconds() > SESSIZLIK_DAKIKASI * 60
    # Kuyruk doluysa iş uzun süre bekleyebilir. Bekleyen iş sonra çalışır, bu yüzden "yarım" değildir.
    if sessiz and (durum == SURUYOR or (durum == SIRADA and not _kuyrukta(s.kod))):
        durum = YARIM
    degismeyenler = json.loads(s.degismeyenler or "[]")
    return {
        "kod": s.kod,
        "kayit_turu": s.kayit_turu,
        "islem": s.islem,
        "hedef": json.loads(s.istek)["hedef"],
        "durum": durum,
        "toplam": cint(s.toplam),
        "islenen": cint(s.islenen),
        "yapilan": cint(s.yapilan),
        "degismeyen": len(degismeyenler),
        "nedenler": [{"neden": neden, "sayi": sayi} for neden, sayi in Counter(n for _, n in degismeyenler).most_common()],
        "degismeyenler": [{"kod": kod, "neden": neden} for kod, neden in degismeyenler[:GOSTERILEN_DEGISMEYEN]],
    }


def _adlarla(b: Baglam, gorunum: dict) -> dict:
    """Değişmeyen kayıtların adını ekler. Ad o anda okunur. Kullanıcının göremediği kaydın adı boş kalır."""
    tur = gorunum["kayit_turu"]
    kodlar = [k["kod"] for k in gorunum["degismeyenler"]]
    if tur == "talep":
        adlar = destek.gorunen_konular(b, kodlar)
        for k in gorunum["degismeyenler"]:
            k["ad"] = adlar.get(k["kod"])
        return gorunum
    alanlar = BELGE_ADI[tur]
    okunan = frappe.get_list(TABLOLAR[tur], filters={"sp_kod": ("in", kodlar)}, fields=["sp_kod", *alanlar], limit=len(kodlar)) if kodlar else []
    adlar = {x.sp_kod: next((x.get(a) for a in alanlar if x.get(a)), None) for x in okunan}
    for k in gorunum["degismeyenler"]:
        k["ad"] = adlar.get(k["kod"])
    return gorunum


def ayrinti(b: Baglam, kod: str) -> dict:
    """`GET /crm/toplu-islemler/<kod>`. Ekran iş sürerken bu ucu yeniden okur."""
    satirlar = _satirlar(b, kod=kod)
    if not satirlar:
        raise kayit_yok()
    return _adlarla(b, is_gorunumu(satirlar[0]))


def liste(b: Baglam) -> dict:
    """`GET /crm/toplu-islemler`. Sonucu daha kapatılmamış işler. Kullanıcı sayfadan ayrılsa da sonucu görür."""
    return {"islemler": [_adlarla(b, is_gorunumu(s)) for s in _satirlar(b, goruldu=0)]}


def kapat(b: Baglam, kod: str) -> dict:
    """`POST /crm/toplu-islemler/<kod>/kapat`. Biten işin sonucunu ekrandan kaldırır."""
    satirlar = _satirlar(b, kod=kod)
    if not satirlar:
        raise kayit_yok()
    if is_gorunumu(satirlar[0])["durum"] in (SIRADA, SURUYOR):
        raise ApiHatasi(409, "is-suruyor", "İşlem sürüyor. Bitince sonucu kapatabilirsiniz.")
    frappe.db.set_value(TABLO, kod, "goruldu", 1, update_modified=False)
    return liste(b)
