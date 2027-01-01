"""Eski hakediş kayıtlarını bu uygulamaya aktarır.

`tradehub_core` uygulamasının eski hakediş tablosu `Field Commission` tablosudur. Satış ekipleri `Sales Team` tablosundadır.
Proje sahibinin kuralı: iki sistem çakışırsa bu uygulamanın hakediş modülü geçerlidir. Eski veri kaybolmaz.

Çalıştırma:

    bench --site <site> execute sales_partner_core.hakedis.aktar.calistir
    bench --site <site> execute sales_partner_core.hakedis.aktar.calistir --kwargs "{'deneme': False}"

İlk komut deneme çalışmasıdır. Deneme hiçbir şey yazmaz, yalnız rapor verir. İkinci komut kayıtları yazar.
İş yeniden çalışınca aynı kaydı ikinci kez aktarmaz. Eski tabloya hiçbir şey yazmaz ve oradan hiçbir şey silmez.

Eşleme:
- Eski kaydın `agent` kullanıcısı bu uygulamada ortaktır (`SP HK Ortak`). Ortak yoksa açılır.
- Etkin satış ekibinin lideri, üyelerin üst ortağı olur.
- Eski kaydın fırsatı müşteridir (`SP HK Musteri`). Müşteri yoksa açılır.
- Eski kayıt hakediş defterine düzeltme satırı olarak yazılır (`SP HK Hakedis Satiri`).
  Satırın kimliği `HS-FC-<eski kaydın adı>` olur. `kaynak_turu` ve `kaynak_adi` alanları eski kaydı gösterir.
- Eski sistemde ödenen kayıt için ikinci bir eksi satır yazılır. Böylece tutar yeniden ödenmez.
- Kayıt aktarımdan sonra eski sistemde ödenirse ya da reddedilirse sonraki çalışma eksi satırı tamamlar.
- Onay bekleyen ve onaylanan kayıt bu ayın satırı olur. Ay kapanışında incelenir ve ödenir.

Aktarılamayan kayıt raporda nedeniyle yazar. Nedenler `NEDENLER` sözlüğündedir.
"""

from __future__ import annotations

import json

import frappe
from frappe.utils import getdate

from . import odeme_plani, olaylar, sayi
from .frappe_depo import MUSTERI, ORTAK, SATIR, TUR, FrappeDepo
from .gorunum import Gorunum
from .kancalar import _ortak_kodu, _tablo_var, musteri_kaydi, satis_ekibi_var

ESKI_TABLO = "Field Commission"
GERI_ALMA_NOKTASI = "sp_hk_aktarim"
PARA_BIRIMI = "TRY"
VARSAYILAN_TUR = "cozum-ortagi"
REDDEDILDI = "Reddedildi"
ODENDI = "Ödendi"
# Aktarılamayan kaydın nedeni. Raporda bu cümleler yazar.
NEDENLER = {
    "reddedildi": "Kayıt eski sistemde reddedildi. Reddedilen kayıt hakediş doğurmaz.",
    "kullanici-yok": "Kaydın satış temsilcisi kullanıcı olarak kayıtlı değil.",
    "tutar-yok": "Kaydın hakediş tutarı sıfır ya da boş.",
    "para-birimi": "Kaydın para birimi Türk lirası değil. Kur kararı proje sahibindedir.",
    "firsat-yok": "Kaydın fırsatı yok. Bu uygulamada her hakediş satırı bir müşteriye bağlıdır.",
    "firsat-silinmis": "Kaydın fırsatı silinmiş. Müşteri kurulamadı.",
    "cift-kayit": "Bu satışı bu uygulama zaten izliyor. Eski kanca aynı satış için ikinci kayıt açmış.",
    "proje-farkli": "Ortak başka bir projede kayıtlı. Müşteri kurulamadı.",
}


def calistir(proje: str | None = None, tur: str = VARSAYILAN_TUR, deneme: bool = True) -> dict:
    """Eski hakediş kayıtlarını aktarır ve raporu döner.

    `proje` yeni açılacak ortakların projesidir. Verilmezse sitenin varsayılan projesi kullanılır.
    `tur` yeni açılacak ortakların türüdür. `deneme` doğruysa hiçbir şey yazılmaz.
    İşlev işlemi kendisi kesinleştirmez. `bench execute` komutu iş bitince kesinleştirir.
    """
    if not _tablo_var(ESKI_TABLO):
        return {"deneme": bool(deneme), "calisti": False, "neden": "Field Commission tablosu bu sitede yok."}
    proje = proje or _varsayilan_proje()
    if not proje or not frappe.db.exists("SP Proje", proje):
        frappe.throw("Yeni ortakların projesini verin. Örnek: --kwargs \"{'proje': 'segika'}\"")
    if not frappe.db.exists(TUR, tur):
        frappe.throw(f"Ortak türü yok: {tur}")
    frappe.db.savepoint(GERI_ALMA_NOKTASI)
    rapor = _aktar(proje, tur)
    rapor["deneme"] = bool(deneme)
    if deneme:
        # Deneme gerçek çalışmayla aynı yolu izler. Sonunda bütün yazılar geri alınır.
        frappe.db.rollback(save_point=GERI_ALMA_NOKTASI)
    print(frappe.as_json(rapor))
    return rapor


def _varsayilan_proje() -> str | None:
    from sales_partner_core.crm.yetki import varsayilan_proje

    return varsayilan_proje()


def _gun(deger) -> str | None:
    return str(getdate(deger)) if deger else None


def _aktar(proje: str, tur: str) -> dict:
    depo = FrappeDepo()
    # Sistem işi: aktarımı yönetici komut satırından çalıştırır. Bütün eski kayıtlar okunur.
    kayitlar = frappe.get_all(
        ESKI_TABLO,
        fields=[
            "name", "agent", "deal", "kind", "status", "currency", "commission_type", "base_amount",
            "commission_rate", "commission_amount", "approved_at", "paid_at", "creation",
        ],
        order_by="creation asc, name asc",
    )
    rapor = {
        "calisti": True,
        "proje": proje,
        "eski_kayit_sayisi": len(kayitlar),
        "acilan_ortaklar": [],
        "baglanan_uyeler": 0,
        "ag_uyarilari": [],
        "acilan_musteriler": [],
        "aktarilan_satirlar": [],
        "odenmis_satirlar": [],
        "geri_alinan_satirlar": [],
        "onceden_aktarilanlar": [],
        "aktarilamayanlar": [],
        "aktarilan_tutar": 0.0,
    }
    ortaklar = _Ortaklar(depo, proje, tur, rapor)
    _agi_kur(depo, ortaklar, rapor)
    for k in kayitlar:
        _kaydi_aktar(depo, ortaklar, k, rapor)
    rapor["aktarilan_tutar"] = sayi.yuvarla(rapor["aktarilan_tutar"])
    return rapor


class _Ortaklar:
    """Kullanıcıdan ortağa eşleme. Ortağı olmayan kullanıcıya ortak açar."""

    def __init__(self, depo: FrappeDepo, proje: str, tur: str, rapor: dict):
        self.depo, self.proje, self.tur, self.rapor = depo, proje, tur, rapor
        self._kodlar: dict[str, str | None] = {}

    def kod(self, kullanici: str | None) -> str | None:
        """Kullanıcının ortak kodu. Kullanıcı kayıtlı değilse `None` döner."""
        if not kullanici:
            return None
        if kullanici not in self._kodlar:
            self._kodlar[kullanici] = _ortak_kodu(kullanici) or self._ac(kullanici)
        return self._kodlar[kullanici]

    def _ac(self, kullanici: str) -> str | None:
        hesap = frappe.db.get_value("User", kullanici, ["name", "full_name", "email", "enabled", "creation"], as_dict=True)
        if not hesap:
            return None
        # Kullanıcının profili varsa ortak o projede açılır. Komuttaki proje yalnız profili olmayan kullanıcı içindir.
        proje = frappe.db.get_value("SP Kullanici Profili", {"kullanici": kullanici}, "proje") or self.proje
        tur = next(t for t in self.depo.turler(proje) if t["kod"] == self.tur)
        kod = self._sonraki_kod(proje)
        self.depo.ortak_yaz(
            {
                "kod": kod,
                "ad": hesap.full_name or hesap.name,
                "eposta": hesap.email or hesap.name,
                "tur": tur["kod"],
                "tur_adi": tur["ad"],
                "proje": proje,
                "durum": "etkin" if hesap.enabled else "pasif",
                "baslangic_tarihi": _gun(hesap.creation),
                "ust_ortak_kodu": None,
                "alanlar": {},
                "vergi_profili_kodu": tur.get("vergi_profili"),
                "k1_ilk_12_ay": False,
            }
        )
        # `ortak_yaz` kullanıcıyı e-posta adresinden bağlar. Kullanıcının adı adresinden farklı olabilir.
        frappe.db.set_value(ORTAK, kod, "kullanici", hesap.name, update_modified=False)
        self.rapor["acilan_ortaklar"].append({"kod": kod, "kullanici": hesap.name})
        return kod

    def _sonraki_kod(self, proje: str) -> str:
        """Yeni ortağın kodu. Örnek: `segika-saha-01`. Sayım var olan en büyük numaradan sürer."""
        onek = f"{proje}-saha-"
        numaralar = [
            int(ad[len(onek) :])
            for ad in frappe.get_all(ORTAK, filters={"name": ("like", f"{onek}%")}, pluck="name")
            if ad[len(onek) :].isdigit()
        ]
        return f"{onek}{max(numaralar, default=0) + 1:02d}"


def _agi_kur(depo: FrappeDepo, ortaklar: _Ortaklar, rapor: dict) -> None:
    """Etkin satış ekiplerinden ağı kurar. Lider, üyelerin üst ortağı olur. Üye ilk ekibine bağlanır."""
    if not satis_ekibi_var():
        return
    baglananlar: set[str] = set()
    for ekip in frappe.get_all("Sales Team", filters={"is_active": 1}, fields=["name", "leader"], order_by="creation asc, name asc"):
        lider = ortaklar.kod(ekip.leader)
        if not lider:
            rapor["ag_uyarilari"].append({"ekip": ekip.name, "neden": "Ekibin lideri kullanıcı olarak kayıtlı değil."})
            continue
        lider_projesi = frappe.db.get_value(ORTAK, lider, "proje")
        uyeler = []
        for kullanici in frappe.get_all(
            "Sales Team Member", filters={"parent": ekip.name, "parenttype": "Sales Team"}, pluck="agent", order_by="idx asc"
        ):
            uye = ortaklar.kod(kullanici)
            if not uye or uye == lider:
                continue
            if uye in baglananlar:
                rapor["ag_uyarilari"].append({"ekip": ekip.name, "neden": f"{uye} başka bir etkin ekibe de üye. İlk ekibi geçerlidir."})
                continue
            if frappe.db.get_value(ORTAK, uye, "proje") != lider_projesi:
                rapor["ag_uyarilari"].append({"ekip": ekip.name, "neden": f"{uye} liderden başka bir projede. Ağa bağlanmadı."})
                continue
            baglananlar.add(uye)
            uyeler.append(uye)
        rapor["baglanan_uyeler"] += olaylar.agi_esitle(depo, lider_projesi, [{"lider": lider, "uyeler": uyeler}])


def _satir_kimligi(kayit_adi: str) -> str:
    return f"HS-FC-{kayit_adi}"


def _kaydi_aktar(depo: FrappeDepo, ortaklar: _Ortaklar, k, rapor: dict) -> None:
    def atla(neden: str) -> None:
        rapor["aktarilamayanlar"].append({"kayit": k.name, "neden_kodu": neden, "neden": NEDENLER[neden]})

    kimlik = _satir_kimligi(k.name)
    if frappe.db.exists(SATIR, kimlik):
        rapor["onceden_aktarilanlar"].append(k.name)
        # Kayıt ilk aktarımdan sonra eski sistemde ödenmiş ya da reddedilmiş olabilir. Eksik eksi satır şimdi yazılır.
        return _durumu_tamamla(depo, k, kimlik, rapor)
    if k.status == REDDEDILDI:
        return atla("reddedildi")
    tutar = sayi.yuvarla(float(k.commission_amount or 0))
    if tutar <= 0:
        return atla("tutar-yok")
    if k.currency and k.currency != PARA_BIRIMI:
        return atla("para-birimi")
    if not k.deal:
        return atla("firsat-yok")
    ortak = ortaklar.kod(k.agent)
    if not ortak:
        return atla("kullanici-yok")
    if not frappe.db.exists("CRM Deal", k.deal):
        return atla("firsat-silinmis")
    firsat = frappe.get_doc("CRM Deal", k.deal)
    musteri_kodu = firsat.get("sp_kod") or firsat.name
    musteri = frappe.db.get_value(MUSTERI, musteri_kodu, ["name", "proje", "kaynak_turu"], as_dict=True)
    ortak_projesi = frappe.db.get_value(ORTAK, ortak, "proje")
    if musteri and musteri.kaynak_turu != ESKI_TABLO:
        # Müşteriyi bu aktarım yazmadı. Müşteriyi bu uygulamanın fırsat kancası yazdı.
        # Satışın hakedişi ödemelerden doğar. Eski kayıt aynı satışın ikinci hakedişidir. Satıra çevrilmez.
        # Karar kayıtların zamanına bakmaz. İki kanca aynı istekte hangi sırayla çalışırsa çalışsın sonuç aynıdır.
        return atla("cift-kayit")
    if musteri and musteri.proje != ortak_projesi:
        return atla("proje-farkli")
    if not musteri:
        # Müşteriyi fırsatın sahibi kapatmıştır. Sahibi ortak değilse eski kaydın temsilcisi yazılır.
        kapatan = ortaklar.kod(firsat.get("deal_owner")) or ortak
        if frappe.db.get_value(ORTAK, kapatan, "proje") != ortak_projesi:
            kapatan = ortak
        olaylar.satis_isle(depo, musteri_kaydi(firsat, kapatan))
        # Müşteriyi bu aktarımın açtığı kayda yazılır. Sonraki çalışma müşteriyi çift kayıt saymaz.
        frappe.db.set_value(MUSTERI, musteri_kodu, "kaynak_turu", ESKI_TABLO, update_modified=False)
        rapor["acilan_musteriler"].append(musteri_kodu)
    g = Gorunum(depo, ortak_projesi)
    odendi = k.status == ODENDI
    # Ödenen kayıt ödendiği ayın geçmişidir. Bekleyen kayıt bu ayın satırıdır ve ay kapanışında ödenir.
    gun = (_gun(k.paid_at) or _gun(k.approved_at) or _gun(k.creation)) if odendi else g.bugun
    if not olaylar.ay_acik_mi(g, gun[:7]):
        # Kapanan aya satır yazılmaz. Geç gelen kayıt bu aya yazılır.
        gun = g.bugun
    satir = _satir(k, kimlik, ortak, musteri_kodu, gun, tutar)
    depo.hakedis_satiri_ekle(satir, ESKI_TABLO, k.name)
    rapor["aktarilan_satirlar"].append({"kayit": k.name, "satir": kimlik, "ortak": ortak, "ay": gun[:7], "tutar": tutar})
    rapor["aktarilan_tutar"] += tutar
    if odendi:
        depo.hakedis_satiri_ekle(_eksi_satir(k, satir, "OD"), ESKI_TABLO, k.name)
        rapor["odenmis_satirlar"].append(k.name)


def _durumu_tamamla(depo: FrappeDepo, k, kimlik: str, rapor: dict) -> None:
    """Daha önce aktarılan kaydın eksi satırını tamamlar.

    Kayıt sonradan ödendiyse ödeme satırı (`-OD`), sonradan reddedildiyse geri alma satırı (`-RD`) yazılır.
    Eksi satır asıl satırla aynı aya yazılır. O ay kapandıysa bu aya yazılır.
    """
    ek = {ODENDI: "OD", REDDEDILDI: "RD"}.get(k.status)
    if not ek or frappe.db.exists(SATIR, f"{kimlik}-OD") or frappe.db.exists(SATIR, f"{kimlik}-RD"):
        return
    satir = json.loads(frappe.db.get_value(SATIR, kimlik, "veri"))
    proje = frappe.db.get_value(SATIR, kimlik, "proje")
    depo.kilitle(proje)
    g = Gorunum(depo, proje)
    if not olaylar.ay_acik_mi(g, satir["ay"]):
        satir = {**satir, "ay": g.bugun[:7], "tarih": g.bugun}
    depo.hakedis_satiri_ekle(_eksi_satir(k, satir, ek), ESKI_TABLO, k.name)
    # Asıl satırın talebi açıldıysa eksi tutar bekleyen talepten hemen düşülür. Aynı tutar iki kez önerilmez.
    odeme_plani.esitle(depo, Gorunum(depo, proje), {satir["ortak_kodu"]}, eski_talepler=True)
    rapor["odenmis_satirlar" if ek == "OD" else "geri_alinan_satirlar"].append(k.name)


def _satir(k, kimlik: str, ortak: str, musteri_kodu: str, gun: str, tutar: float) -> dict:
    """Eski kaydın hakediş satırı. Satır düzeltme satırıdır. Motor bu satırı yeniden hesaplamaz."""
    oran = float(k.commission_rate or 0) / 100 if k.commission_type != "Sabit Ücret" else 0
    return {
        "id": kimlik,
        "ortak_kodu": ortak,
        "ay": gun[:7],
        "tarih": gun,
        "musteri_kodu": musteri_kodu,
        "odeme_kimligi": k.name,
        "katki": "kapatir",
        "donem": "ilk_12_ay",
        "kota_seviyesi": None,
        "kisi_aylik_ciro": 0,
        "odeme_tutari": sayi.yuvarla(float(k.base_amount or 0)),
        "oran": oran,
        "hakedis": tutar,
        "kural_surumu": None,
        "satir_turu": "duzeltme",
        "ilgili_id": None,
        "iz": [
            {
                "blok": "olay",
                "girdi": {"kaynak": ESKI_TABLO, "kayit": k.name, "tur": k.kind, "durum": k.status},
                "sonuc": {"tutar": tutar},
                "aciklama": f"Bu hakediş eski hakediş kaydından aktarıldı. Eski kaydın numarası {k.name}.",
            },
            {
                "blok": "sonuc",
                "girdi": {"hakedis": tutar},
                "sonuc": {"hakedis": tutar},
                "aciklama": f"Eski kayıttaki hakediş {sayi.tutar_metni(tutar)} tutarındadır. Tutar değişmeden aktarıldı.",
            },
        ],
    }


def _eksi_satir(k, satir: dict, ek: str) -> dict:
    """Aktarılan satırı sıfırlayan eksi satır. Tutar bu uygulamada ödenmez.

    `ek` değeri `OD` ise kayıt eski sistemde ödenmiştir. `RD` ise kayıt aktarımdan sonra eski sistemde reddedilmiştir.
    """
    tutar = satir["hakedis"]
    if ek == "OD":
        olay = f"{k.name} numaralı hakediş eski sistemde ödendi."
        sonuc = f"{sayi.tutar_metni(tutar)} daha önce ödendi. Bu tutar yeniden ödenmez."
    else:
        olay = f"{k.name} numaralı hakediş eski sistemde reddedildi."
        sonuc = f"{sayi.tutar_metni(tutar)} tutarındaki hakediş geri alındı. Bu tutar ödenmez."
    return {
        **satir,
        "id": f"{satir['id']}-{ek}",
        "odeme_kimligi": f"{k.name}-{'ODENDI' if ek == 'OD' else 'REDDEDILDI'}",
        "odeme_tutari": 0,
        "hakedis": -tutar,
        "ilgili_id": satir["id"],
        "iz": [
            {
                "blok": "olay",
                "girdi": {"kaynak": ESKI_TABLO, "kayit": k.name, "durum": k.status, "odeme_gunu": _gun(k.paid_at)},
                "sonuc": {"tutar": -tutar},
                "aciklama": olay,
            },
            {"blok": "sonuc", "girdi": {"hakedis": tutar}, "sonuc": {"hakedis": -tutar}, "aciklama": sonuc},
        ],
    }
