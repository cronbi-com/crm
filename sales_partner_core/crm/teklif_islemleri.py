"""Kayıtlı teklifin iki işi: taslağı düzenlemek ve kabul edilen teklifi fırsata işlemek.

- Yalnız taslak düzenlenir. Gönderilen teklif değişmez, kullanıcı teklifi kopyalar. Kopyayı `teklif.teklif_ekle` yazar.
- Taslağın web bağlantısı varsa müşterinin belgesi de aynı istekte yenilenir. Müşteri eski fiyatı onaylayamaz.
- Kabul edilen teklif fırsatı kendiliğinden değiştirmez. Kullanıcı onay verince fırsatın tutarı ve aşaması birlikte yazılır.
"""

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import denetim, eposta
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.kayitlar import acik_mi, eslesme_yok, hareket_yaz, kilitli_belge, nesne, surum_eski
from sales_partner_core.crm.teklif import (
    _teklif,
    dogrula,
    firsat_kapali,
    teklif_alanlari,
)
from sales_partner_core.crm.teklif_baglantisi import belgeyi_yenile
from sales_partner_core.crm.yetki import yazma_izni


def _kilitli_teklif(kod: str, surum):
    """Teklifi kilitleyerek okur. Çağıran, teklifi görme kuralından geçirmiştir."""
    belge = frappe.get_doc("SP CRM Teklif", kod, for_update=True)
    if surum != str(belge.modified):
        raise surum_eski()
    return belge


def teklif_duzenle(b: Baglam, kod: str, govde) -> dict:
    yazma_izni(b, "teklif-ekle")
    govde = nesne(govde)
    d = Depo(b)
    onceki = _teklif(d, kod)
    if onceki["durum"] == "taslak" and not onceki["firsat_acik"]:
        raise firsat_kapali()
    belge = _kilitli_teklif(kod, govde.get("surum"))
    if belge.durum != "taslak":
        raise ApiHatasi(
            409, "teklif-taslak-degil", "Yalnız taslak teklif düzenlenir. Bu teklifi kopyalayın ve kopyayı değiştirin."
        )
    if belge.sunum == "secenek" and "sunum" not in nesne(govde.get("alanlar")):
        # Eski bir ekran bu alanı bilmez. Alan boş sayılsaydı paketler toplanır ve müşteri yanlış tutar görürdü.
        raise ApiHatasi(400, "sunum-gerekli", "Bu teklifte paketler var. Sayfayı yenileyin ve teklifi yeniden kaydedin.")
    # Sıradaki e-posta eski belgeyi taşır. Teklif, sonuç gelmeden değişmez.
    eposta.gonderim_surerken_durdur(belge.firsat, kod)
    sonuc = dogrula(b.proje, govde.get("alanlar"))
    belge.update(teklif_alanlari(b, sonuc))
    # İç tablo. Teklifin fırsatı yukarıda `_teklif` içinde yetki denetiminden geçti.
    belge.save(ignore_permissions=True)
    belgeyi_yenile(b, Depo(b), kod)
    denetim.denetim_yaz(
        b, "kayit-degisikligi", f"{kod} numaralı teklifi düzenledi.", {"kod": kod, "ad": f"{kod} numaralı teklif"}
    )
    return _teklif(Depo(b), kod)


def firsata_isle(b: Baglam, kod: str, govde) -> dict:
    """Fırsatın tutarını teklifin KDV hariç lira tutarı yapar ve fırsatı kazanır. İki değer tek yazıda değişir.

    Seçenekli teklifte yalnız seçilen paketin tutarı yazılır. Seçim yoksa fırsat değişmez.
    """
    yazma_izni(b, "firsat")
    govde = nesne(govde)
    d = Depo(b)
    teklif = _teklif(d, kod)
    kilitli = _kilitli_teklif(kod, govde.get("surum"))
    if teklif["surum"] != str(kilitli.modified):
        # Teklif, okuma ile kilit arasında değişti. Eski tutar fırsata yazılmaz.
        raise surum_eski()
    if kilitli.durum != "kabul":
        raise ApiHatasi(409, "teklif-kabul-degil", "Müşteri bu teklifi henüz kabul etmedi.")
    if teklif["sunum"] == "secenek" and not teklif["secilen_paket"]:
        raise ApiHatasi(409, "paket-secilmedi", "Bu teklifte seçilen paket yok. Önce müşterinin seçtiği paketi yazın.")
    f = d.bul("firsat", teklif["firsat_kodu"])
    oneri = teklif["firsat_onerisi"]
    if not oneri or not acik_mi(d, f):
        raise ApiHatasi(409, "firsat-kapali", "Bu fırsat zaten kapandı.")
    asama = d.asama_haritasi["kazanildi"]
    if not asama["_ad"]:
        raise eslesme_yok()
    belge = kilitli_belge("CRM Deal", f["_ad"], govde.get("firsat_surumu"), d.kisi_rehberi.ekip_kaydi(f["_sahip"]))
    belge.deal_value = oneri["yeni_tutar"]
    belge.status = asama["_ad"]
    belge.lost_reason = None
    belge.lost_notes = None
    belge.save()
    hareket_yaz(d, "firsat", f, {"tur": "durum", "ek": asama["ad"], "asama": 1})
    denetim.denetim_yaz(
        b,
        "kayit-degisikligi",
        f"“{f['ad']}” adlı fırsatı {kod} numaralı teklifle “{asama['ad']}” aşamasına taşıdı ve tutarını güncelledi.",
        f,
    )
    return _teklif(Depo(b), kod)
