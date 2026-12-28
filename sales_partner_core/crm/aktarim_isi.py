"""Büyük dosyayı arka planda içe aktarma.

500 satırdan büyük dosya istek içinde eklenmez. Akış şöyledir:

1. `baslat`: kullanıcı dosyayı yollar. Satırlar iş kaydına sıkıştırılarak yazılır, iş kuyruğa girer (`frappe.enqueue`).
2. `calistir`: arka plan işi satırları `PARCA` satırlık parçalarla ekler. Parçanın kayıtları ve ilerleme sayısı
   aynı işlemde kesinleşir. Bu yüzden yarıda kalan iş kaldığı satırdan sürer ve çift kayıt açmaz.
3. İş biter ya da durur. Duran işi kullanıcı `devam` ile sürdürür. İş kendiliğinden uyanmaz, zamanlanmış iş yoktur.
4. Kullanıcı bitmemiş işi `birak` ile bırakır. Dosyanın satırları o anda silinir. Eklenen kayıtlar kalır.

İş, başlatan kullanıcının adıyla ve onun projesinde çalışır. İşi yalnız başlatan kullanıcı görür.
İş bitince dosyanın satırları silinir. Biten işte yalnız sayılar ve eklenmeyen ilk satırların nedeni kalır.
"""

import base64
import hashlib
import json
import zlib

import frappe
from frappe.utils import add_to_date, cint, now_datetime

from sales_partner_core.bicim import json_kaydi
from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import aktarim, bildirim
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.kayitlar import nesne
from sales_partner_core.crm.yetki import crm_baglami, yazma_izni

TABLO = "SP CRM Ice Aktarim"
EN_COK_IS_SATIRI = 50000
# Dosyadaki bütün hücrelerin toplam harfi. Sınır iş kaydının boyutunu korur.
EN_COK_HARF = 10_000_000
# Bir işlemde eklenen satır. Yeni kaydın kodu sayaç satırını kilitler. Küçük parça öteki kullanıcıları bekletmez.
PARCA = 25
SORUN_SINIRI = 200
LISTE_SINIRI = 5
SURE_SINIRI = 4 * 3600
# Çalışan iş her parçada saatini yazar. Bu kadar dakika yazmayan iş durmuş sayılır.
SESSIZLIK_DAKIKASI = 10
SUREN = ("bekliyor", "suruyor")
# Bu işlerin satırları silinmiştir. İş yeniden başlamaz.
KAPANAN = ("bitti", "birakildi")
ALANLAR = [
    "name", "proje", "kullanici", "liste", "dosya_adi", "durum", "toplam", "islenen", "eklenen", "mukerrer", "hatali", "deneme",
    "sorunlar", "cumle", "son_adim", "creation",
]
DURDU_CUMLESI = "Aktarım yarıda kaldı. Devam ederseniz aktarım kaldığı satırdan sürer. Eklenen kayıtlar yeniden eklenmez."


def _paketle(satirlar: list) -> str:
    return base64.b64encode(zlib.compress(json.dumps(satirlar, ensure_ascii=False, separators=(",", ":")).encode())).decode()


def _ac(veri: str) -> list:
    return json.loads(zlib.decompress(base64.b64decode(veri)))


def _kuyruk_kimligi(kod: str, deneme: int) -> str:
    # Her deneme ayrı kimlik alır. İşçisi ölen denemenin kuyruktaki izi yeni denemeyi engellemez.
    return f"sp-crm-ice-aktarim::{kod}::{deneme}"


def _isci_var(satir) -> bool:
    """İş kuyrukta ya da çalışıyor mu? Kuyruk sorulamazsa iş var sayılır. Böylece aynı iş iki kez başlamaz."""
    if satir.durum == "suruyor" and satir.son_adim and satir.son_adim < add_to_date(now_datetime(), minutes=-SESSIZLIK_DAKIKASI):
        return False
    try:
        from frappe.utils.background_jobs import is_job_enqueued

        return bool(is_job_enqueued(_kuyruk_kimligi(satir.name, cint(satir.deneme))))
    except Exception:  # noqa: BLE001 - kuyruk sorulamadı: güvenli taraf işin var olduğunu saymaktır
        return True


def _al(b: Baglam, kod, kilitle: bool = False):
    """İşi yalnız başlatan kullanıcı, işin projesinde görür. Başkasının işi yok sayılır."""
    suzgec = {"name": kod if isinstance(kod, str) else "", "kullanici": b.kullanici, "proje": b.proje}
    # İç tablo: kullanıcıların tabloda izni yoktur. Süzgeç çağıranın kendisi ve projesidir.
    satir = frappe.db.get_value(TABLO, suzgec, ALANLAR, as_dict=True, for_update=kilitle)
    if not satir:
        raise ApiHatasi(404, "aktarim-yok", "Bu aktarım bulunamadı.")
    return satir


def _gorunum(satir, yeni: bool = False) -> dict:
    """İşin yanıttaki hâli. `yeni` iş az önce sıraya girdi, kuyruğa henüz bakılmaz."""
    kural = aktarim.LISTE_KURALLARI[satir.liste]
    durum = satir.durum
    if not yeni and durum in SUREN and not _isci_var(satir):
        # İşçi beklenmeden durdu. Örneğin sunucu yeniden başladı.
        durum = "durdu"
    toplam, islenen = cint(satir.toplam), cint(satir.islenen)
    if durum == "durdu":
        cumle = satir.cumle or DURDU_CUMLESI
    elif durum == "bitti":
        cumle = f"{cint(satir.eklenen)} {kural['adi']} eklediniz. {toplam - cint(satir.eklenen)} satır eklenmedi."
    elif durum == "birakildi":
        eklenen = f"Eklediğiniz {cint(satir.eklenen)} {kural['ad']} duruyor." if cint(satir.eklenen) else "Hiç kayıt eklenmedi."
        cumle = f"Aktarımı bıraktınız. {eklenen} Dosyanın satırları silindi."
    elif durum == "suruyor":
        cumle = f"{toplam} satırın {islenen} satırı bitti. Bu sayfadan çıkabilirsiniz."
    else:
        cumle = "Aktarım sırada bekliyor. Bu sayfadan çıkabilirsiniz."
    return {
        "kod": satir.name,
        "liste": satir.liste,
        "dosya_adi": satir.dosya_adi or "",
        "durum": durum,
        "toplam": toplam,
        "islenen": islenen,
        "yuzde": islenen * 100 // toplam if toplam else 0,
        "eklenen_sayisi": cint(satir.eklenen),
        "mukerrer_sayisi": cint(satir.mukerrer),
        "hatali_sayisi": cint(satir.hatali),
        "sorunlar": json.loads(satir.sorunlar or "[]"),
        "baslangic": str(satir.creation.date()),
        "cumle": cumle,
    }


def baslat(b: Baglam, govde) -> dict:
    """Dosyayı iş kaydına yazar ve işi kuyruğa koyar. Aynı dosyanın yarım kalmış işi varsa o iş döner."""
    yazma_izni(b, "ice-aktar")
    govde = nesne(govde)
    d = Depo(b)
    liste, kural, baglam = aktarim.istek_baglami(d, govde)
    tablo = aktarim.tabloyu_oku(govde)
    sutunlar = aktarim.sutun_alanlari(d, liste, tablo[0] if tablo else [], govde.get("esleme"))
    veri = tablo[1:]
    if not veri:
        raise aktarim.dosya_hatasi(f"Dosyada {kural['ad']} satırı yok.")
    if len(veri) > EN_COK_IS_SATIRI:
        raise aktarim.dosya_hatasi(f"Dosya en çok {EN_COK_IS_SATIRI} satır olabilir. Dosyayı bölün.")
    # Yalnız eşlenen sütunlar saklanır. Atlanan sütunun verisi sunucuda kalmaz.
    secilen = [i for i, alan in enumerate(sutunlar) if alan]
    satirlar = [[s[i] if i < len(s) else "" for i in secilen] for s in veri]
    if sum(len(h) for s in satirlar for h in s) > EN_COK_HARF:
        raise aktarim.dosya_hatasi("Dosya çok büyük. Dosyayı bölün.")
    istek = {"liste": liste, "kaynak": baglam["kaynak"], "sahip_kodu": baglam["temsilci"], "sutunlar": [sutunlar[i] for i in secilen]}
    paket = _paketle(satirlar)
    izi = json.dumps([b.kullanici, b.proje, istek, satirlar], ensure_ascii=False, sort_keys=True)
    anahtar = hashlib.sha256(izi.encode()).hexdigest()

    # Aynı kullanıcının iki isteği sırayla işlenir. Kilitli okuma öteki isteğin yeni açtığı işi de görür.
    frappe.db.get_value("User", b.kullanici, "name", for_update=True)
    onceki = frappe.db.get_value(TABLO, {"tekil_anahtar": anahtar}, "name", for_update=True)
    if onceki:
        return _gorunum(_al(b, onceki))
    # İki aktarım aynı anda çalışırsa birbirinin eklediği kaydı görmez. Bu yüzden ikinci dosya bekler.
    suzgec = {"kullanici": b.kullanici, "proje": b.proje, "durum": ("in", SUREN)}
    for suren in frappe.db.get_values(TABLO, suzgec, ALANLAR, as_dict=True, for_update=True):
        if _isci_var(suren):
            raise ApiHatasi(409, "aktarim-suruyor", "Önceki aktarım sürüyor. Bitince yeni dosyayı aktarın.")
    dosya_adi = govde.get("dosya_adi")
    frappe.db.savepoint("sp_ice_aktarim")
    try:
        belge = frappe.get_doc(
            {
                "doctype": TABLO,
                "proje": b.proje,
                "kullanici": b.kullanici,
                "liste": liste,
                "dosya_adi": dosya_adi[:140] if isinstance(dosya_adi, str) else None,
                "durum": "bekliyor",
                "tekil_anahtar": anahtar,
                "toplam": len(satirlar),
                "deneme": 1,
                "istek": json_kaydi(istek),
                "veri": paket,
            }
            # İç tablo: kullanıcıların tabloda izni yoktur. Yazma izni yukarıda denetlendi.
        ).insert(ignore_permissions=True)
    except (frappe.UniqueValidationError, frappe.DuplicateEntryError):
        # Düğmeye iki kez basıldı ve öteki istek işi önce açtı. O iş döner.
        frappe.db.rollback(save_point="sp_ice_aktarim")
        frappe.clear_messages()
        return _gorunum(_al(b, frappe.db.get_value(TABLO, {"tekil_anahtar": anahtar}, "name")), yeni=True)
    denetim_yaz(b, "ice-aktarma", f"{len(satirlar)} satırlık {kural['ad']} dosyasının aktarımını başlattı.")
    _siraya_koy(belge.name, 1)
    return _gorunum(_al(b, belge.name), yeni=True)


def _siraya_koy(kod: str, deneme: int) -> None:
    # Kullanıcının başlattığı tek seferlik iştir. Zamanlanmış iş değildir.
    frappe.enqueue(
        "sales_partner_core.crm.aktarim_isi.calistir",
        queue="long",
        timeout=SURE_SINIRI,
        enqueue_after_commit=True,
        job_id=_kuyruk_kimligi(kod, deneme),
        deduplicate=True,
        kod=kod,
        deneme=deneme,
    )


def isler(b: Baglam, liste) -> dict:
    """Kullanıcının bu listedeki son aktarımları. Yeni aktarım önce gelir."""
    yazma_izni(b, "ice-aktar")
    liste, _ = aktarim.listeyi_oku({"liste": liste or "aday"})
    satirlar = frappe.get_all(
        TABLO,
        filters={"kullanici": b.kullanici, "proje": b.proje, "liste": liste},
        fields=ALANLAR,
        order_by="creation desc, name desc",
        limit=LISTE_SINIRI,
    )
    return {"isler": [_gorunum(s) for s in satirlar]}


def is_durumu(b: Baglam, kod: str) -> dict:
    yazma_izni(b, "ice-aktar")
    return _gorunum(_al(b, kod))


def devam(b: Baglam, kod: str) -> dict:
    """Duran işi kaldığı satırdan sürdürür. Çalışan, biten ve bırakılan iş yeniden başlamaz."""
    yazma_izni(b, "ice-aktar")
    satir = _al(b, kod, kilitle=True)
    if satir.durum in KAPANAN or (satir.durum in SUREN and _isci_var(satir)):
        return _gorunum(satir)
    deneme = cint(satir.deneme) + 1
    frappe.db.set_value(TABLO, kod, {"durum": "bekliyor", "deneme": deneme, "cumle": None, "son_adim": None})
    _siraya_koy(kod, deneme)
    return _gorunum(_al(b, kod), yeni=True)


def birak(b: Baglam, kod: str) -> dict:
    """Bitmemiş işi bırakır ve dosyanın satırlarını hemen siler. Eklenen kayıtlara dokunmaz.

    İş o anda çalışıyorsa işçi sıradaki parçayı eklemeden durur.
    """
    yazma_izni(b, "ice-aktar")
    satir = _al(b, kod, kilitle=True)
    if satir.durum == "birakildi":
        return _gorunum(satir)
    if satir.durum == "bitti":
        raise ApiHatasi(409, "aktarim-bitti", "Bu aktarım zaten bitti. Dosyanın satırları silindi.")
    # Eklenmeyen satırların listesi dosyadaki adları taşır. Bu yüzden o liste de silinir.
    frappe.db.set_value(TABLO, kod, {"durum": "birakildi", "veri": None, "tekil_anahtar": None, "sorunlar": None, "cumle": None})
    kural = aktarim.LISTE_KURALLARI[satir.liste]
    denetim_yaz(b, "ice-aktarma", f"{kural['ad']} dosyasının aktarımını bıraktı. Aktarım {cint(satir.eklenen)} {kural['ad']} eklemişti.")
    return _gorunum(_al(b, kod))


# --- Arka plan işi -----------------------------------------------------------------


def calistir(kod: str, deneme: int) -> None:
    """Arka plan işi. Satırları parça parça ekler. İşi başlatan kullanıcının adıyla ve izniyle çalışır."""
    kilit = f"sp_ice_aktarim_{kod}"
    if not frappe.db.sql("select get_lock(%s, 0)", (kilit,))[0][0]:
        # Eski deneme hâlâ çalışıyor. İki işçi aynı satırları eklemez.
        return
    try:
        satir = frappe.db.get_value(TABLO, kod, ["kullanici", "proje", "durum", "deneme"], as_dict=True, for_update=True)
        if not satir or satir.durum not in SUREN or cint(satir.deneme) != cint(deneme):
            frappe.db.commit()
            return
        frappe.db.set_value(TABLO, kod, {"durum": "suruyor", "son_adim": now_datetime()})
        frappe.db.commit()
        if frappe.session.user != satir.kullanici:
            frappe.set_user(satir.kullanici)
        _yurut(kod, satir.proje, cint(deneme))
    except ApiHatasi as hata:
        # Örneğin kullanıcının yazma izni kaldırıldı ya da satış temsilcisi ayrıldı. Neden ekranda yazar.
        frappe.db.rollback()
        _durdur(kod, hata.mesaj)
    except Exception:  # noqa: BLE001 - arka plan işi: hata kayda yazılır ve iş sürdürülebilir kalır
        frappe.db.rollback()
        # Hata kaydına satırların içeriği yazılmaz. Müşteri bilgisi yalnız iş kaydında durur.
        frappe.log_error(title=f"İçe aktarma yarıda kaldı: {kod}", message=frappe.get_traceback(with_context=False))
        _durdur(kod, None)
    finally:
        frappe.db.sql("select release_lock(%s)", (kilit,))


def _durdur(kod: str, neden: str | None) -> None:
    # Kullanıcının bıraktığı iş durmuş sayılmaz. Satırları silinmiştir ve iş sürdürülemez.
    frappe.db.set_value(TABLO, {"name": kod, "durum": ("in", SUREN)}, {"durum": "durdu", "cumle": f"{neden} {DURDU_CUMLESI}" if neden else DURDU_CUMLESI})
    frappe.db.commit()


def _is_benim(kod: str, deneme: int) -> bool:
    """İş hâlâ bu denemenin mi? Satır kilitlenir. Kullanıcı işi bu sırada bırakamaz."""
    satir = frappe.db.get_value(TABLO, kod, ["durum", "deneme"], as_dict=True, for_update=True)
    return bool(satir) and satir.durum == "suruyor" and cint(satir.deneme) == deneme


def _yurut(kod: str, proje: str, deneme: int) -> None:
    b = crm_baglami()
    if b.proje != proje:
        raise ApiHatasi(403, "proje-degisti", "Projeniz değişti. Bu aktarım eski projenizde kaldı.")
    yazma_izni(b, "ice-aktar")
    kayit = frappe.db.get_value(TABLO, kod, ["istek", "veri", "islenen", "eklenen", "mukerrer", "hatali", "sorunlar"], as_dict=True)
    if not kayit.veri:
        # Kullanıcı işi, işçi satırları okumadan bıraktı.
        return
    istek, satirlar = json.loads(kayit.istek), _ac(kayit.veri)
    d = Depo(b)
    liste, kural, baglam = aktarim.istek_baglami(d, istek)
    denetci = aktarim.SatirDenetcisi(d, liste, {**baglam, "toplu": True}, istek["sutunlar"])
    sayilar = {alan: cint(kayit[alan]) for alan in ("eklenen", "mukerrer", "hatali")}
    sorunlar = json.loads(kayit.sorunlar or "[]")
    son_kayit = None
    for bas in range(cint(kayit.islenen), len(satirlar), PARCA):
        parca = satirlar[bas : bas + PARCA]
        eski_sorun = len(sorunlar)
        for sira, hucreler in enumerate(parca, start=bas + 1):
            sonuc = _satiri_ekle(d, kural, denetci, sira, hucreler)
            sayilar[sonuc["sayac"]] += 1
            son_kayit = sonuc["kod"] or son_kayit
            if sonuc["sayac"] != "eklenen" and len(sorunlar) < SORUN_SINIRI:
                sorunlar.append({alan: sonuc[alan] for alan in ("sira", "ozet", "durum", "cumle")})
        if not _is_benim(kod, deneme):
            # Kullanıcı işi bıraktı. Bu parça eklenmez.
            frappe.db.rollback()
            return
        degisen = {**sayilar, "islenen": bas + len(parca), "son_adim": now_datetime()}
        if len(sorunlar) > eski_sorun:
            degisen["sorunlar"] = json_kaydi(sorunlar)
        # Kayıtlar ve ilerleme sayısı aynı işlemde kesinleşir.
        frappe.db.set_value(TABLO, kod, degisen)
        frappe.db.commit()
        frappe.clear_messages()
    if not _is_benim(kod, deneme):
        frappe.db.rollback()
        return
    # Satırlar silinir. Tekil anahtar boşalır, kullanıcı aynı dosyayı yeniden yollayabilir.
    frappe.db.set_value(TABLO, kod, {"durum": "bitti", "veri": None, "tekil_anahtar": None, "cumle": None})
    denetim_yaz(b, "ice-aktarma", f"dosyadan {sayilar['eklenen']} {kural['ad']} ekledi.")
    if son_kayit:
        # Satış temsilcisine tek bildirim gider. Bildirim son eklenen kaydı açar.
        cumle = f"{b.ad} sizin adınıza {sayilar['eklenen']} {kural['ad']} kaydetti."
        bildirim.bildirim_ekle(b, baglam["sahip"], "atama", cumle, liste, son_kayit)
    frappe.db.commit()


def _satiri_ekle(d: Depo, kural: dict, denetci: aktarim.SatirDenetcisi, sira: int, hucreler: list[str]) -> dict:
    """Bir satırı denetler ve ekler. Kaydı Frappe reddederse yalnız bu satır geri alınır."""
    satir = {**denetci.satir(sira, hucreler), "kod": None}
    if satir["durum"] != "yeni":
        return {**satir, "sayac": satir["durum"]}
    frappe.db.savepoint("sp_ice_aktarim_satiri")
    try:
        satir["kod"] = kural["ekle"](d, satir["_alanlar"], denetci.baglam)
    except (frappe.ValidationError, frappe.PermissionError, frappe.DuplicateEntryError, ApiHatasi) as hata:
        frappe.db.rollback(save_point="sp_ice_aktarim_satiri")
        frappe.clear_messages()
        # Eklenmeyen satırın anahtarları silinir. Dosyadaki doğru satır sonra gelirse eklenir.
        denetci.gorulen.difference_update(satir["_iz"])
        cumle = hata.mesaj if isinstance(hata, ApiHatasi) else "Bu satır eklenemedi. Bilgileri kontrol edin."
        return {**satir, "sayac": "hatali", "durum": "hatali", "cumle": cumle}
    if not satir["kod"]:
        return {**satir, "sayac": "mukerrer", "durum": "mukerrer", "cumle": "Benzer bir kayıt zaten var."}
    return {**satir, "sayac": "eklenen"}
