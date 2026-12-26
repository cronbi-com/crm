"""Önceki ve sıradaki fırsatın testleri.

Kabul cümlesi: Fırsat sayfasındaki geçiş, kullanıcının geldiği listenin ya da pano sütununun süzgecini
ve sırasını izler. Görünmeyen fırsat geçişte de görünmez.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm.sabitler import ASAMALAR
from sales_partner_core.crm.test_aday_durumu import DurumTesti
from sales_partner_core.crm.test_crm import ORTAK, SAHIP

SEGIKA_ORTAK = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]
SIRA = {a["kod"]: a["sira"] for a in ASAMALAR}


class TestFirsatKomsulari(DurumTesti):
    def komsular(self, kod, kullanici=ORTAK, beklenen=200, **sorgu):
        durum, govde = self.istek(kullanici, "GET", f"crm/firsatlar/{kod}/komsular", **sorgu)
        self.assertEqual(durum, beklenen, govde)
        return govde

    def liste(self, kullanici=ORTAK, asama=None, **sorgu):
        """Ekrandaki sıra. Kullanıcı sıralama seçmediyse ekran fırsatları aşama sırasıyla dizer."""
        durum, govde = self.istek(kullanici, "GET", "crm/firsatlar", **sorgu)
        self.assertEqual(durum, 200, govde)
        satirlar = govde["firsatlar"] if sorgu.get("sirala") else sorted(govde["firsatlar"], key=lambda f: SIRA[f["asama"]])
        return [{"kod": f["kod"], "ad": f["ad"]} for f in satirlar if asama in (None, f["asama"])]

    def listeyle_ayni(self, kullanici=ORTAK, **sorgu):
        liste = self.liste(kullanici, **sorgu)
        self.assertGreater(len(liste), 1, sorgu)
        for sira, firsat in enumerate(liste):
            beklenen = {
                "onceki": liste[sira - 1] if sira else None,
                "sonraki": liste[sira + 1] if sira + 1 < len(liste) else None,
                "sira": sira + 1,
                "toplam": len(liste),
            }
            self.assertEqual(self.komsular(firsat["kod"], kullanici, **sorgu), beklenen)

    def test_gecis_listenin_sirasini_ve_suzgecini_izler(self):
        self.listeyle_ayni()
        self.listeyle_ayni(SAHIP)
        self.listeyle_ayni(sirala="-tutar")
        self.listeyle_ayni(SAHIP, ara="a", sirala="ad")

    def test_panoda_gecis_ayni_asamada_kalir(self):
        durum, pano = self.istek(SAHIP, "GET", "crm/firsatlar")
        asama = max(pano["asamalar"], key=lambda a: a["firsat_sayisi"])["kod"]
        self.listeyle_ayni(SAHIP, asama=asama)
        self.listeyle_ayni(SAHIP, asama=asama, sirala="-tutar")
        # Fırsat başka aşamaya geçtiyse sıradaki fırsat sütunun ilk kartıdır.
        disarida = next(f["kod"] for f in pano["firsatlar"] if f["asama"] != asama)
        sutun = self.liste(SAHIP, asama=asama)
        self.assertEqual(
            self.komsular(disarida, SAHIP, asama=asama), {"onceki": None, "sonraki": sutun[0], "sira": None, "toplam": len(sutun)}
        )

    def test_yetkisiz_ve_hatali_istek(self):
        benim = self.liste()
        self.komsular(benim[0]["kod"], SEGIKA_ORTAK, beklenen=404)
        self.komsular("FRS-9999", beklenen=404)
        baska = next(f for f in self.liste(SAHIP) if f not in benim)
        self.komsular(baska["kod"], beklenen=404)
        self.komsular(benim[0]["kod"], asama="yok", beklenen=400)
        self.komsular(benim[0]["kod"], sirala="olmayan-alan", beklenen=400)
        self.assertNotIn(baska["kod"], frappe.as_json([self.komsular(f["kod"]) for f in benim]))
