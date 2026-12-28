"""Hızlı kayıt: sahadaki satış temsilcisi telefondan sırayla numara, kartvizit, not ve randevu girer.

Uçlar şunlardır:
- `GET crm/hizli-kayit`: hazır not cümleleri, randevu türleri ve kişinin son seçtiği kaynak.
- `POST crm/adaylar/<kod>/randevu`: arama, ziyaret, demo ya da kurulum randevusu verir.
- `DELETE crm/notlar/<kod>`: kişinin bugün yazdığı kendi notunu geri alır.
- Aday, not ve dosya ekleyen uçlar burada tekrar koruması alır: `istek_tekrari.py`.

Hazır cümlelerin tek kaynağı `veri/hazir_notlar.json` dosyasıdır.
Üç randevu türü de saati kilitler ve ERPNext kuruluysa `Appointment` kaydı açar: `erpnext_randevu.py`.
"""

import datetime
import json
from functools import cache
from pathlib import Path

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.bicim import gun_metni
from sales_partner_core.crm import aday_durumu, bildirim, durum_gruplari, ekler, istek_tekrari, kayitlar, randevu
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.depo import Depo, simdi
from sales_partner_core.crm.yetki import yazma_izni

HAZIR_KAYNAK = "diger"
GOREV = "CRM Task"
BASLIKLAR = {"arama": "Müşteriyi arayın.", "ziyaret": "Müşteriyi ziyaret edin."}
DURUMLAR = {"arama": ("arama", "tekrar-aranacak"), "tanisma": ("tanisma", "planlandi")}


@cache
def _hazir_not_dosyasi() -> dict:
    return json.loads((Path(__file__).parent / "veri" / "hazir_notlar.json").read_text(encoding="utf-8"))


def randevu_turleri(proje: str | None) -> list[dict]:
    tanisma = ("Demo", "demo") if durum_gruplari.kol(proje) == "segika" else ("Kurulum", "kurulum görüşmesi")
    return [
        {"kod": "arama", "ad": "Arama", "is": "arama"},
        {"kod": "ziyaret", "ad": "Ziyaret", "is": "ziyaret"},
        {"kod": "tanisma", "ad": tanisma[0], "is": tanisma[1]},
    ]


def secenekler(b: Baglam) -> dict:
    d = Depo(b)
    notlar = _hazir_not_dosyasi()
    # Kişinin kendi açtığı son adayın kaynağı. Başka kayıt okunmaz.
    son = frappe.get_all(
        "CRM Lead",
        filters={"owner": b.kullanici, "sp_kod": ("is", "set")},
        fields=["source", "lead_owner"],
        order_by="creation desc",
        limit=1,
    )
    kullanicilar = {t["kod"]: d.kisi_rehberi.kullanici(t["kod"]) for t in kayitlar.temsilciler(d)}
    # Önce kişinin kendisi, sonra en son seçtiği satış temsilcisi. İkisi de yoksa ekran sorar.
    adaylar = [b.kullanici, *(s.lead_owner for s in son)]
    kaynaklar = {k.name: k.sp_kod for k in d.kaynak_kayitlari if k.sp_kod}
    return {
        "bugun": d.bugun,
        "hazir_notlar": [*notlar["ortak"], *notlar.get(durum_gruplari.kol(b.proje), []), *notlar["son"]],
        "randevu_turleri": randevu_turleri(b.proje),
        "kaynak": kaynaklar.get(son[0].source if son else None, HAZIR_KAYNAK),
        "sahip_kodu": next((kod for aranan in adaylar for kod, k in kullanicilar.items() if k == aranan), None),
    }


# --- Tekrar korumalı ekleme ----------------------------------------------------------------


def aday_ekle(b: Baglam, anahtar: str | None, govde) -> dict:
    def yap():
        sonuc = kayitlar.aday_ekle(b, govde)
        return sonuc["aday"]["kod"], sonuc

    yazma_izni(b, "kayit")
    return istek_tekrari.bir_kez(b, "aday", istek_tekrari.oku(anahtar), yap, lambda kod: kayitlar.aday_getir(b, kod))


def _gorunen_not(d: Depo, kod: str) -> dict:
    not_ = next((n for n in d.notlar if n["kod"] == kod), None)
    if not not_:
        raise kayit_yok()
    return not_


def not_ekle(b: Baglam, anahtar: str | None, govde) -> dict:
    def yap():
        sonuc = kayitlar.not_ekle(b, govde)
        return sonuc["kod"], sonuc

    def oku(kod: str) -> dict:
        d = Depo(b)
        return kayitlar.not_satiri(d, _gorunen_not(d, kod))

    yazma_izni(b, "kayit")
    return istek_tekrari.bir_kez(b, "not", istek_tekrari.oku(anahtar), yap, oku)


def ek_ekle(
    b: Baglam, anahtar: str | None, kayit_turu, kayit_kodu, dosya_adi: str | None, icerik: bytes | None, kart: dict | None = None
) -> dict:
    def yap():
        sonuc = ekler.ek_ekle(b, kayit_turu, kayit_kodu, dosya_adi, icerik, kart)
        return sonuc["kod"], sonuc

    def oku(kod: str) -> dict:
        ek = next((e for e in ekler.ek_listesi(b, kayit_turu, kayit_kodu)["ekler"] if e["kod"] == kod), None)
        if not ek:
            raise kayit_yok()
        return ek

    yazma_izni(b, "ek")
    return istek_tekrari.bir_kez(b, "ek", istek_tekrari.oku(anahtar), yap, oku)


# --- Notu geri alma ------------------------------------------------------------------------


def not_geri_al(b: Baglam, kod: str) -> None:
    """Yanlış dokunulan hazır not silinir. Yalnız kişinin bugün yazdığı kendi notu geri alınır."""
    yazma_izni(b, "kayit")
    d = Depo(b)
    not_ = _gorunen_not(d, kod)
    if not_["yazan"] != b.kullanici:
        raise ApiHatasi(403, "not-baskasinin", "Yalnız kendi yazdığınız notu geri alabilirsiniz.")
    if not_["tarih"] != frappe.utils.nowdate() and not_["tarih"] != d.bugun:
        raise ApiHatasi(409, "not-eski", "Bu not bugün yazılmadı. Yalnız bugünkü notu geri alabilirsiniz.")
    kayit = d.bul(not_["kayit_turu"], not_["kayit_kodu"])
    # Notu kişinin kendisi yazdı ve yazma izni yukarıda denetlendi. Frappe satış rolüne not silme izni vermez.
    frappe.delete_doc("FCRM Note", not_["_ad"], ignore_permissions=True)
    denetim_yaz(b, "kayit-degisikligi", f"“{kayit['ad']}” kaydındaki kendi notunu geri aldı.", kayit)


# --- Randevu -------------------------------------------------------------------------------


def randevu_ver(b: Baglam, kod: str, anahtar: str | None, govde) -> dict:
    """Adaya saatli iş açar. Aynı satış temsilcisinin iki randevusu aynı saate düşmez."""
    yazma_izni(b, "kayit")
    govde = kayitlar.nesne(govde)
    tur, tarih, saat = (str(govde.get(ad) or "").strip() for ad in ("tur", "tarih", "saat"))
    if tur not in {t["kod"] for t in randevu_turleri(b.proje)}:
        raise aday_durumu.alan_hatasi("Ne yapacağınızı seçin.")
    if not aday_durumu.gun_gecerli_mi(tarih):
        raise aday_durumu.alan_hatasi("Günü seçin.")
    if not aday_durumu.SAAT.fullmatch(saat):
        raise aday_durumu.alan_hatasi("Saati seçin.")
    anahtar = istek_tekrari.oku(anahtar)
    islem = f"randevu:{kod}"
    sonuc = {"aday_kodu": kod, "tur": tur, "tarih": tarih, "saat": saat}

    def onceki() -> dict | None:
        """Bu istek daha önce tamamlandıysa saat kendi randevusuyla doludur. O zaman yeniden denetlenmez."""
        return sonuc if istek_tekrari.onceki(b, islem, anahtar) else None

    def yap():
        _randevuyu_yaz(b, kod, tur, tarih, saat)
        return kod, sonuc

    a = kayitlar.bul_ya_da_404(Depo(b), "aday", kod)
    if onceki():
        return sonuc
    if a["arama"] == "aramayin":
        raise ApiHatasi(409, "aramayin", "Bu müşteri aranmak istemiyor. Önce Arama durumunu değiştirin.")
    return randevu.saati_koru(
        b,
        kod,
        datetime.datetime.fromisoformat(f"{tarih} {saat}"),
        lambda: istek_tekrari.bir_kez(b, islem, anahtar, yap, lambda _: sonuc),
        onceki,
    )


def _randevuyu_yaz(b: Baglam, kod: str, tur: str, tarih: str, saat: str) -> None:
    d = Depo(b)
    a = kayitlar.bul_ya_da_404(d, "aday", kod)
    # Fırsata dönüşen adayın Arama durumu değişmez. Arama o zaman ziyaret gibi yalnız iş açar.
    if tur in DURUMLAR and not (tur == "arama" and a["durum"] == "donustu"):
        grup, durum = DURUMLAR[tur]
        # Ekranda kayıt düzenlenmez, yalnız iş eklenir. Bu yüzden kilitten sonra okunan sürüm kullanılır.
        govde = {"grup": grup, "durum": durum, "cevaplar": {"tarih": tarih, "saat": saat}, "surum": a["surum"]}
        aday_durumu.durum_yaz(b, kod, govde, randevu_turu=tur)
        return
    gelecek_randevulari_iptal_et(a["_ad"], tur)
    aday_durumu._gorev_ac(a, f"{BASLIKLAR[tur]} Saat {saat}.", tarih, saat, randevu_turu=tur, durum_gorevi=False)
    kayitlar.hareket_yaz(
        d, "aday", a, {"tur": "durum", "ek": f"{kayitlar.RANDEVU_EKI}{gun_metni(tarih)} günü saat {saat} için {tur}"}
    )
    denetim_yaz(b, "kayit-degisikligi", f"“{a['ad']}” adlı aday için {tur} planladı.", a)


def gelecek_randevulari_iptal_et(aday_adi: str, tur: str | None = None) -> None:
    """Saati gelmemiş ziyaret ve aramaları iptal eder. Yeni ziyaret eskisinin yerine geçer.

    Durum seçiminin açtığı görevleri `aday_durumu.eski_gorevleri_kapat` kapatır.
    Sistem işi: çağıran, adayı yazma izninden geçirmiştir.
    """
    for g in frappe.get_all(
        GOREV,
        filters={
            "reference_doctype": "CRM Lead",
            "reference_docname": aday_adi,
            "sp_randevu_turu": tur or ("is", "set"),
            "sp_durum_gorevi": 0,
            "status": ("not in", ("Done", "Canceled")),
            "due_date": (">", simdi()),
        },
        fields=["name", "sp_kod"],
        limit=100,
    ):
        belge = frappe.get_doc(GOREV, g.name)
        belge.status = "Canceled"
        belge.save(ignore_permissions=True)
        bildirim.gorev_hatirlatmasini_kapat(g.sp_kod)
