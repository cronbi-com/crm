"""Örnek veri olmayan sitede ortak türlerini ve 70/30 ödeme takvimi taslağını kurar.

Çalıştırma: `bench --site <site> execute sales_partner_core.hakedis.kurulum.calistir --kwargs "{'proje': 'istoc'}"`

Kurallar:
- Yalnız nakit ödenen hazır türler kurulur: çözüm ortağı ve marka elçisi.
- Var olan türe ve kural sürümüne dokunulmaz. Yeniden çalıştırmak zarar vermez.
- Sürüm taslak kalır ve yürürlük tarihi boştur. Taslağı yalnız işletme sahibi yayınlar.
- Türün vergi profili boş kurulur. Vergi kararını muhasebe verir. Kurulum vergi profili uydurmaz.
- iStoc ve Segika taslağındaki kazanç oranları kabul edilen kazanç planından gelir.
  Başka projede yalnız ödeme takvimi bloğu kurulur.
"""

from __future__ import annotations

import copy

from . import kural_gecmisi, ornek, taksit
from . import kural_metni as km

TURLER = ("cozum-ortagi", "marka-elcisi")
TAKVIM = {
    "olay": "musteri_odemesi",
    "kosul": "iade_yoksa",
    "taksitler": [{"oran": 0.7, "gun": 14}, {"oran": 0.3, "gun": 60}],
    "asgari_tutar": None,
}
ACIKLAMA = "Kurulumla gelen taslak. Hakediş iki taksitte ödenir. Yayından önce oranları ve günleri denetleyin."


class _Kurulum:
    """İzdeki kişi. Kurulumu bir insan değil, kurulum komutu yapar."""

    ad = "Kurulum"
    kullanici = None


def _kazanc_bloklari(proje: str, tur: str) -> list:
    """Projenin kazanç planındaki bloklar. Plan yoksa liste boştur."""
    for k in ornek.dosya("kural-setleri"):
        if k["proje"] == proje and k["tur"] == tur and k["durum"] == "yururlukte":
            return [{"tur": b["tur"], "ayarlar": b["ayarlar"]} for b in k["bloklar"] if b["tur"] != taksit.BLOK]
    return []


def kur(depo, proje: str) -> dict:
    """Eksik türleri ve taslakları ekler. Eklenenlerin kodlarını döner."""
    eklenen: dict = {"turler": [], "taslaklar": []}
    katalog = depo.kural_bloklari()
    hazir = {t["kod"]: t for t in ornek.dosya("turler")}
    for kod in TURLER:
        ozet = {"tur": kod, "surum": 1, "durum": "taslak", "yururluk_tarihi": None, "aciklama": ACIKLAMA}
        tur = next((t for t in depo.turler(proje) if t["kod"] == kod), None)
        if tur is None:
            tur = {**copy.deepcopy(hazir[kod]), "vergi_profili": None, "gecerli_kural_seti": ozet}
            depo.tur_ekle(tur)
            eklenen["turler"].append(kod)
        if any(k["tur"] == kod for k in depo.kural_setleri(proje)):
            continue
        bloklar = [*_kazanc_bloklari(proje, kod), {"tur": taksit.BLOK, "ayarlar": copy.deepcopy(TAKVIM)}]
        kural = {
            **ozet,
            "proje": proje,
            "degisiklikler": ["İlk sürüm."],
            "bloklar": km.bloklari_kur(bloklar, katalog, tur.get("katkilar"), km.tur_adlari(depo.turler(proje))),
            "son_senaryo_no": None,
        }
        kural_gecmisi.ekle(kural, _Kurulum, depo.simdi(), "taslak_acildi", [])
        depo.kural_seti_yaz(kural)
        eklenen["taslaklar"].append(kod)
    return eklenen


def calistir(proje: str) -> dict:
    """Bench komutu. Proje kaydı yoksa durur ve hiçbir şey yazmaz."""
    import frappe

    from .frappe_depo import FrappeDepo

    if not frappe.db.exists("SP Proje", proje):
        # `bench execute` işlevin hatasını gizler. Bu yüzden ileti hata yerine ekrana yazılır.
        print(f"{proje} projesi yok. Önce proje kaydını açın. Hiçbir şey eklenmedi.")
        return {"turler": [], "taslaklar": []}
    eklenen = kur(FrappeDepo(), proje)
    frappe.db.commit()
    print(f"Eklenen türler: {', '.join(eklenen['turler']) or 'yok'}. Eklenen taslaklar: {', '.join(eklenen['taslaklar']) or 'yok'}.")
    return eklenen
