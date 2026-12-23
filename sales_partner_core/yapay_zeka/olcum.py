"""Belirteç tasarrufu ölçümü. Frappe ve ağ gerekmez.

Çalıştırma (depo kökünden): `python3.12 -m sales_partner_core.yapay_zeka.olcum`

Sayılar gerçek sağlayıcıdan gelmez. Sahte bir sağlayıcı gelen isteği sayar ve Anthropic'in belgelenen önbellek kuralını taklit eder:
- Belirteç tahmini: 2,5 harf bir belirteçtir.
- İstek `cache_control` taşıyorsa ve sabit ön ek en az 512 belirteçse ön ek önbelleğe girer.
- İlk istekte ön ek 1,25 katı fiyatla yazılır. Sonraki isteklerde 0,1 katı fiyatla okunur.
"Ücretlenen girdi" bu çarpanlarla hesaplanan eşdeğer belirteç sayısıdır. Para tutarı hesaplanmaz.
"""

from __future__ import annotations

import json
import threading

from .cekirdek import belge, havuz, istem, saglayicilar
from .cekirdek.depo import BellekDeposu
from .cekirdek.sinama import yanit
from .cekirdek.turler import Arac, CagriBaglami

HARF_BASI = 2.5
ONBELLEK_EN_AZ = 512
YAZMA_CARPANI, OKUMA_CARPANI = 1.25, 0.1
BAGLAM = CagriBaglami(proje="ornek", kullanici=None, ozellik="olcum")


def _belirtec(metin: str) -> int:
    return int(len(metin) / HARF_BASI) + 1


class SayanSaglayici:
    """Anthropic biçiminde cevap verir. Girdi, çıktı ve önbellek belirteçlerini sayar."""

    def __init__(self, cikti_uretimi: int = 300):
        self.kilit = threading.Lock()
        self.onbellek: set = set()
        self.cikti_uretimi = cikti_uretimi
        self.girdi = self.cikti = self.okuma = self.yazma = self.cagri = 0

    def gonder(self, adres, secret_basliklar, govde, sure_siniri):
        on_ek = json.dumps([govde.get("tools"), govde.get("system")], ensure_ascii=False)
        degisen = json.dumps(govde.get("messages"), ensure_ascii=False)
        on_ek_belirteci, degisen_belirteci = _belirtec(on_ek), _belirtec(degisen)
        okuma = yazma = 0
        with self.kilit:
            if govde.get("cache_control") and on_ek_belirteci >= ONBELLEK_EN_AZ:
                if on_ek in self.onbellek:
                    okuma = on_ek_belirteci
                else:
                    yazma = on_ek_belirteci
                    self.onbellek.add(on_ek)
            cikti = min(self.cikti_uretimi, govde["max_tokens"])
            self.cagri += 1
            self.girdi += on_ek_belirteci + degisen_belirteci
            self.cikti += cikti
            self.okuma += okuma
            self.yazma += yazma
        kullanim = {"input_tokens": on_ek_belirteci + degisen_belirteci - okuma - yazma, "output_tokens": cikti, "cache_read_input_tokens": okuma, "cache_creation_input_tokens": yazma}
        return yanit(200, {"content": [{"type": "text", "text": "Özet [s. 1] " * (cikti // 6)}], "stop_reason": "end_turn", "usage": kullanim})

    @property
    def ucretlenen_girdi(self) -> int:
        """Önbellek çarpanları uygulanmış girdi eşdeğeri."""
        return round(self.girdi - self.okuma - self.yazma + self.okuma * OKUMA_CARPANI + self.yazma * YAZMA_CARPANI)

    def ozet(self) -> dict:
        return {"cagri": self.cagri, "girdi": self.girdi, "cikti": self.cikti, "onbellek_okuma": self.okuma, "ucretlenen_girdi": self.ucretlenen_girdi}


def _depo() -> BellekDeposu:
    depo = BellekDeposu()
    depo.saglayici_ekle(saglayicilar.varsayilan_ayar("anthropic"))
    depo.anahtar_ekle("anthropic", "Ölçüm anahtarı", "sk-olcum-ORNEK-0000-anahtar")
    return depo


def asistan_senaryosu(onbellek: bool) -> dict:
    """Senaryo 1: asistana art arda 20 soru. Sistem metni ve araç tanımları her istekte aynıdır."""
    saglayici, depo = SayanSaglayici(), _depo()
    araclar = tuple(Arac(f"arac_{i}", "Kaydı okur ve özetini döner. " * 12, {"type": "object", "properties": {"kod": {"type": "string"}}, "required": ["kod"], "additionalProperties": False}) for i in range(8))
    for no in range(20):
        istek = istem.istek_kur(gorev=f"Soru {no}: bu ayın hakedişini açıklayın.", sistem_eki="Siz bir satış ortaklığı programının asistanısınız. " * 30, araclar=araclar, secenekler={"en_cok_belirtec": 600, "onbellek": onbellek})
        havuz.calistir(depo, istek, "dengeli", BAGLAM, tasiyici=saglayici)
    return saglayici.ozet()


class _Kaynak:
    ozet = "olcum-belgesi"

    def sayfa_sayisi(self) -> int:
        return 300

    def sayfa(self, no: int) -> belge.Sayfa:
        return belge.Sayfa(no, metin=(f"Sayfa {no}: ödeme koşulu ve teslim süresi. " * 60)[:2500])


def belge_senaryosu(parca_cikti: int = 700, yeniden: bool = False, sakla: bool = True) -> dict:
    """Senaryo 2: 300 sayfalık belge. İş yarıda durur ve sürdürülür.

    `sakla` kapalıysa biten parçalar saklanmaz: sürdürülen iş her parçayı yeniden öder.
    """
    saglayici, depo = SayanSaglayici(cikti_uretimi=2000), _depo()
    ayar = belge.BelgeAyari(parca_belirtec=12000, parca_cikti=parca_cikti)
    kaynak = _Kaynak()
    plan = belge.planla(kaynak, ayar)
    is_deposu = belge.BellekIsDeposu()
    if yeniden:
        # İş yarısında duraklar, sonra sürdürülür.
        yari = len(plan.parcalar) // 2
        belge.yurut(kaynak, plan, "Ödeme koşullarını özetleyin.", depo, is_deposu, BAGLAM, tasiyici=saglayici, ayar=ayar, kontrol=lambda: belge.KONTROL_DURAKLAT if saglayici.cagri >= yari else belge.KONTROL_SURDUR)
        if not sakla:
            is_deposu = belge.BellekIsDeposu()
    belge.yurut(kaynak, plan, "Ödeme koşullarını özetleyin.", depo, is_deposu, BAGLAM, tasiyici=saglayici, ayar=ayar)
    return {**saglayici.ozet(), "parca": len(plan.parcalar)}


def tablo() -> str:
    satirlar = [
        ("1. Asistan, 20 soru: önbellek kapalı", asistan_senaryosu(False)),
        ("1. Asistan, 20 soru: önbellek açık", asistan_senaryosu(True)),
        ("2. Belge, 300 sayfa: parça çıktısı sınırsız (2000)", belge_senaryosu(parca_cikti=2000)),
        ("2. Belge, 300 sayfa: parça çıktısı 700 ile sınırlı", belge_senaryosu()),
        ("2. Belge, duraklayıp sürdü: sonuçlar saklanmıyor", belge_senaryosu(yeniden=True, sakla=False)),
        ("2. Belge, duraklayıp sürdü: sonuçlar saklanıyor", belge_senaryosu(yeniden=True)),
    ]
    cikti = ["| Senaryo | İstek | Girdi belirteci | Önbellekten okunan | Ücretlenen girdi | Çıktı belirteci |", "|---|---|---|---|---|---|"]
    for ad, s in satirlar:
        cikti.append(f"| {ad} | {s['cagri']} | {s['girdi']} | {s['onbellek_okuma']} | {s['ucretlenen_girdi']} | {s['cikti']} |")
    return "\n".join(cikti)


if __name__ == "__main__":
    print(tablo())
