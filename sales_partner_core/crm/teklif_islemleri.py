"""Kayıtlı teklifin iki işi: taslağı düzenlemek ve kabul edilen teklifi fırsata işlemek.

- Yalnız taslak düzenlenir. Gönderilen teklif değişmez, kullanıcı teklifi kopyalar. Kopyayı `teklif.teklif_ekle` yazar.
- Taslağın web bağlantısı varsa müşterinin belgesi de aynı istekte yenilenir. Müşteri eski fiyatı onaylayamaz.
- Kabul edilen teklif fırsatı kendiliğinden değiştirmez. Kullanıcı onay verince fırsatın tutarı ve aşaması birlikte yazılır.
"""

import math

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import kurus, kurussuz_tutar_metni, para_metni, sayi_metni
from sales_partner_core.crm import denetim, eposta
from sales_partner_core.crm.denetim_degerleri import fark, form_farklari
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.kayitlar import acik_mi, eslesme_yok, hareket_yaz, kilitli_belge, nesne, surum_eski
from sales_partner_core.crm.sema import form_semasi
from sales_partner_core.crm.teklif import (
    _teklif,
    dogrula,
    firsat_kapali,
    kalemleri_oku,
    teklif_alanlari,
    urunleri_kilitle,
)
from sales_partner_core.crm.teklif_baglantisi import belgeyi_yenile
from sales_partner_core.crm.yetki import yazma_izni


def _kilitli_teklif(kod: str, surum):
    """Teklifi kilitleyerek okur. Çağıran, teklifi görme kuralından geçirmiştir."""
    belge = frappe.get_doc("SP CRM Teklif", kod, for_update=True)
    if surum != str(belge.modified):
        raise surum_eski()
    return belge


def _kalem_metni(k: dict) -> str:
    """Kalemin denetim satırındaki hâli. Fiyat ürün listesindeki lira fiyatıdır."""
    parcalar = [f"{k['miktar']} adet {k['urun_adi']}", f"birim fiyatı {kurussuz_tutar_metni(k['birim_fiyat'])}"]
    if k["iskonto_orani"]:
        parcalar.append(f"iskontosu yüzde {sayi_metni(k['iskonto_orani'] * 100)}")
    if k["kapsam"]:
        parcalar.append(f"kapsamı {k['kapsam']}")
    return ", ".join(parcalar)


def _duzenleme_farklari(onceki: dict, eski_kalemler: list[dict], sonuc: dict) -> list[dict]:
    """Taslakta değişen alanlar. Kalem listesi tek değer olarak yazılır, her satırda bir kalem vardır."""
    eski = {**onceki, "kalemler": "\n".join(_kalem_metni(k) for k in eski_kalemler)}
    yeni = {**sonuc, "gecerlilik_tarihi": sonuc["gecerlilik"], "kalemler": "\n".join(_kalem_metni(k) for k in sonuc["kalemler"])}
    return form_farklari(form_semasi("teklif", {})["properties"], eski, yeni)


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
    farklar = _duzenleme_farklari(onceki, kalemleri_oku([kod]).get(kod, []), sonuc)
    urunleri_kilitle(sonuc["kalemler"])
    belge.update(teklif_alanlari(b, sonuc))
    # İç tablo. Teklifin fırsatı yukarıda `_teklif` içinde yetki denetiminden geçti.
    belge.save(ignore_permissions=True)
    belgeyi_yenile(b, Depo(b), kod)
    denetim.denetim_yaz(
        b,
        "kayit-degisikligi",
        f"{kod} numaralı teklifi düzenledi.",
        {"kod": kod, "ad": f"{kod} numaralı teklif"},
        degisiklikler=farklar,
    )
    return _teklif(Depo(b), kod)


# Para alanının taşıyabildiği en büyük tutar.
EN_BUYUK_TUTAR = 999_999_999_999


def _yazilan_tutar(govde: dict) -> float | None:
    """Satışçının yazdığı fırsat tutarı. Alan yoksa teklifin önerdiği tutar yazılır."""
    if "tutar" not in govde:
        return None
    tutar = govde["tutar"]
    sayi = isinstance(tutar, int | float) and not isinstance(tutar, bool) and math.isfinite(tutar)
    if not sayi or not 0 < kurus(tutar) <= EN_BUYUK_TUTAR:
        raise ApiHatasi(400, "tutar-gecersiz", "Tutarı rakamla yazın. Tutar 0’dan büyük olmalı.")
    return kurus(tutar)


def firsata_isle(b: Baglam, kod: str, govde) -> dict:
    """Fırsatın tutarını yazar ve fırsatı kazanır. İki değer tek yazıda değişir.

    Tutar gelmezse teklifin KDV hariç lira tutarı yazılır. Paketin fiyatı bir ay için, fırsatın tutarı bir yıl için olabilir.
    Bu yüzden satışçı kendi tutarını da gönderebilir. Hakediş fırsatın tutarından hesaplanır.

    Seçenekli teklifte yalnız seçilen paketin tutarı yazılır. Seçim yoksa fırsat değişmez.
    """
    yazma_izni(b, "firsat")
    govde = nesne(govde)
    yazilan = _yazilan_tutar(govde)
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
    tutar = oneri["yeni_tutar"] if yazilan is None else yazilan
    degisti = tutar != oneri["firsat_tutari"]
    belge.deal_value = tutar
    belge.status = asama["_ad"]
    belge.lost_reason = None
    belge.lost_notes = None
    belge.save()
    hareket_yaz(d, "firsat", f, {"tur": "durum", "ek": asama["ad"], "asama": 1})
    denetim.denetim_yaz(
        b,
        "kayit-degisikligi",
        f"“{f['ad']}” adlı fırsatı {kod} numaralı teklifle “{asama['ad']}” aşamasına taşıdı"
        + (" ve tutarını güncelledi." if degisti else ". Fırsatın tutarını değiştirmedi."),
        f,
        degisiklikler=fark("Aşama", d.asama_haritasi[f["asama"]]["ad"], asama["ad"])
        + fark("Tutar (₺)", para_metni(f["tutar"]), para_metni(tutar)),
    )
    return _teklif(Depo(b), kod)
