"""Önceki ve sıradaki adayın testleri.

Kabul cümlesi: Aday sayfasındaki geçiş, kullanıcının geldiği listenin süzgecini ve sırasını izler.
Görünmeyen aday geçişte de görünmez.
"""

import frappe

from sales_partner_core import sinama
from sales_partner_core.crm import aday_sirasi
from sales_partner_core.crm.test_aday_durumu import ADAY, DurumTesti
from sales_partner_core.crm.test_crm import ORTAK, SAHIP

SEGIKA_ORTAK = sinama.IKINCI_PROJE_KULLANICILARI["ortak"][0]


class TestKomsular(DurumTesti):
    def komsular(self, kod=ADAY, kullanici=ORTAK, beklenen=200, **sorgu):
        durum, govde = self.istek(kullanici, "GET", f"crm/adaylar/{kod}/komsular", **sorgu)
        self.assertEqual(durum, beklenen, govde)
        return govde

    def liste(self, kullanici=ORTAK, **sorgu):
        durum, govde = self.istek(kullanici, "GET", "crm/adaylar", sayfa="1", sayfa_boyutu="100", **sorgu)
        self.assertEqual(durum, 200, govde)
        return [{"kod": a["kod"], "ad": a["ad"]} for a in govde["adaylar"]]

    def listeyle_ayni(self, kullanici=ORTAK, **sorgu):
        liste = self.liste(kullanici, **sorgu)
        self.assertGreater(len(liste), 1)
        for sira, aday in enumerate(liste):
            beklenen = {
                "onceki": liste[sira - 1] if sira else None,
                "sonraki": liste[sira + 1] if sira + 1 < len(liste) else None,
                "sira": sira + 1,
                "toplam": len(liste),
            }
            self.assertEqual(self.komsular(aday["kod"], kullanici, **sorgu), beklenen)

    def test_gecis_listenin_sirasini_ve_suzgecini_izler(self):
        self.listeyle_ayni()
        self.listeyle_ayni(SAHIP)
        self.listeyle_ayni(adim="arama")
        self.listeyle_ayni(sirala="-ad")
        self.listeyle_ayni(SAHIP, ara="a", sirala="ad")

    def test_buyuk_listede_dizin_yolu_ayni_sonucu_verir(self):
        """Sınırı aşan listede sıra dizinden bulunur. Sonuç hızlı yolla aynıdır."""
        hizli = [self.komsular(a["kod"]) for a in self.liste()]
        onceki, aday_sirasi.KAYIT_SINIRI = aday_sirasi.KAYIT_SINIRI, 1
        try:
            self.assertEqual([self.komsular(a["kod"]) for a in self.liste()], hizli)
        finally:
            aday_sirasi.KAYIT_SINIRI = onceki

    def test_suzgecten_cikan_adayda_listenin_basina_gidilir(self):
        self.sec("arama", "gorusuldu")
        liste = self.liste(adim="arama")
        self.assertNotIn(ADAY, [a["kod"] for a in liste])
        self.assertEqual(self.komsular(adim="arama"), {"onceki": None, "sonraki": liste[0], "sira": None, "toplam": len(liste)})

    def test_yetkisiz_ve_hatali_istek(self):
        self.komsular(kullanici=SEGIKA_ORTAK, beklenen=404)
        self.komsular("ADY-9999", beklenen=404)
        baska = next(a for a in self.liste(SAHIP) if a not in self.liste())
        self.komsular(baska["kod"], beklenen=404)
        self.komsular(adim="yok", beklenen=400)
        self.komsular(sirala="olmayan-alan", beklenen=400)
        self.assertNotIn(baska["kod"], frappe.as_json([self.komsular(a["kod"]) for a in self.liste()]))
