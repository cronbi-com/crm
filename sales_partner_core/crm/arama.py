"""CRM arama ucu. Tek aramayla adaylarda, fırsatlarda, kişilerde, kurumlarda ve tekliflerde arar.

Sonuçlarda yalnız kullanıcının görebildiği kayıtlar olur. Eşleşmeyi sunucu yapar, ön yüz süzmez.
Büyük ve küçük harf Türkçe kurala göre eşlenir. Örneğin "İPEK" araması "İpek" adını bulur.
"""

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import durum_gruplari
from sales_partner_core.crm.depo import BELIRTILMEDI, Depo, tr_anahtar
from sales_partner_core.crm.kayitlar import gorunen_ad
from sales_partner_core.crm.sabitler import ASAMA_ADLARI
from sales_partner_core.crm.teklif import teklif_kodlari

EN_COK = 30
EN_UZUN_ARAMA = 80
TUR_SIRASI = {"aday": 1, "firsat": 2, "kisi": 3, "kurum": 4, "teklif": 5}


def _aciklama(*parcalar) -> str:
    return ", ".join(p for p in parcalar if p and p != BELIRTILMEDI)


def ara(b: Baglam, q: str | None) -> dict:
    q = (q or "").strip()
    if len(q) < 2:
        raise ApiHatasi(400, "arama-kisa", "En az 2 harf yazın.")
    aranan = kucuk(q[:EN_UZUN_ARAMA])
    d = Depo(b)

    def uyar(*alanlar) -> bool:
        return any(alan and aranan in kucuk(alan) for alan in alanlar)

    sonuclar = []
    for a in d.adaylar:
        if uyar(a["ad"], a["kurum_adi"], a["eposta"], a["telefon"], a["kod"]):
            sonuclar.append(
                {
                    "tur": "aday",
                    "kod": a["kod"],
                    "ad": a["ad"],
                    "aciklama": _aciklama(a["kurum_adi"], durum_gruplari.etiket(a)),
                }
            )
    for f in d.firsatlar:
        kurum = gorunen_ad(d, "kurum", f["kurum_kodu"])
        if uyar(f["ad"], f["kod"], kurum):
            sonuclar.append(
                {"tur": "firsat", "kod": f["kod"], "ad": f["ad"], "aciklama": _aciklama(kurum, ASAMA_ADLARI[f["asama"]])}
            )
    for k in d.kisiler:
        if uyar(k["ad"], k["eposta"], k["telefon"], k["kod"]):
            sonuclar.append(
                {
                    "tur": "kisi",
                    "kod": k["kod"],
                    "ad": k["ad"],
                    "aciklama": _aciklama(k["unvan"], gorunen_ad(d, "kurum", k["kurum_kodu"])),
                }
            )
    for k in d.kurumlar:
        if uyar(k["ad"], k["kod"]):
            sonuclar.append(
                {"tur": "kurum", "kod": k["kod"], "ad": k["ad"], "aciklama": _aciklama(k["sektor"], k["sehir"])}
            )
    for kod, firsat in teklif_kodlari(d):
        if uyar(kod):
            sonuclar.append({"tur": "teklif", "kod": kod, "ad": f"{kod} numaralı teklif", "aciklama": firsat["ad"]})
    sonuclar.sort(key=lambda s: (TUR_SIRASI[s["tur"]], tr_anahtar(s["ad"])))
    return {"sonuclar": sonuclar[:EN_COK], "toplam": len(sonuclar)}
