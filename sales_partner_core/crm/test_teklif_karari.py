"""Teklif kararının geçmişi ve gerekçeli düzeltmesi.

Kabul cümlesi: Yönetim yanlış kararı gerekçe yazarak düzeltir. Eski karar geçmişte ve denetim kaydında kalır.
Müşterinin kendi onayı ve kapanan fırsatın teklifi düzeltilmez.
"""

import frappe

from sales_partner_core.crm.test_crm import LIDER, MUHASEBE, ORTAK, SAHIP
from sales_partner_core.crm.test_teklif_degisikligi import TeklifIslemiTesti
from sales_partner_core.crm.test_teklif_onayi import OnayTesti


class KararTesti(TeklifIslemiTesti):
    def duzelt(self, kod: str = "TKL-0001", kullanici: str = SAHIP, **govde):
        self.kullanici = kullanici
        t = self.teklif(kod)
        govde = {"durum": "gonderildi", "gerekce": "Yanlış düğmeye basıldı.", "surum": t["surum"], **govde}
        return self.istek("POST", f"crm/teklifler/{kod}/karar-duzelt", govde)


class TestKararDuzeltme(KararTesti):
    def test_karar_gecmise_yazilir_yonetim_gerekceyle_duzeltir(self):
        self.assertIsNone(self.teklif("TKL-0001")["karar_duzeltme"])
        t = self.kabul_et()
        # Ortak kararı yazar ama geri alamaz. Ekran kime gideceğini söyler.
        self.assertEqual(
            t["karar_duzeltme"],
            {"acik": False, "cumle": "Bu kararı yalnız yönetim düzeltir. Karar yanlışsa yöneticinize haber verin.", "secenekler": []},
        )
        self.assertEqual([k["cumle"] for k in t["karar_gecmisi"]], ["TKL-0001 numaralı teklifi “Kabul edildi” yaptınız."])
        durum, t, _ = self.duzelt()
        self.assertEqual(durum, 200, t)
        self.assertEqual([t["durum"], t["karar_duzeltme"], t["sonraki_durumlar"]], ["gonderildi", None, ["kabul", "red"]])
        self.assertEqual(
            [(k["cumle"], k["gerekce"]) for k in t["karar_gecmisi"]],
            [
                ("TKL-0001 numaralı teklifin kararını düzelttiniz. Yeni durum “Gönderildi”.", "Yanlış düğmeye basıldı."),
                ("Seda Özdemir TKL-0001 numaralı teklifi “Kabul edildi” yaptı.", None),
            ],
        )
        denetim = frappe.get_all("SP CRM Denetim", filters={"kayit_kodu": "TKL-0001"}, pluck="cumle", order_by="creation desc, name desc", limit=1)[0]
        self.assertIn("kararını “Kabul edildi” iken “Gönderildi” yaptı. Gerekçe: Yanlış düğmeye basıldı.", denetim)
        # Fırsatın geçmişi de aynı cümleyi ve gerekçeyi yazar. Sorumlu bildirim alır.
        self.kullanici = ORTAK
        hareket = self.istek("GET", "crm/firsatlar/FRS-0001")[1]["hareketler"][0]
        self.assertEqual([hareket["tur"], hareket["ozet"]], ["teklif", "Yanlış düğmeye basıldı."])
        self.assertIn("Yeni durum “Gönderildi”.", hareket["cumle"])
        bildirimler = frappe.get_all("SP CRM Bildirim", filters={"alici": ORTAK, "tur": "teklif"}, pluck="cumle")
        self.assertIn("TKL-0001 numaralı teklifin kararı düzeltildi. Yeni durum “Gönderildi”.", bildirimler)

    def test_muhasebe_de_duzeltir_ret_kabule_doner(self):
        t = self.teklif("TKL-0001")
        self.assertEqual(self.istek("PATCH", "crm/teklifler/TKL-0001", {"durum": "red", "surum": t["surum"]})[0], 200)
        durum, t, _ = self.duzelt(kullanici=MUHASEBE, durum="kabul")
        self.assertEqual([durum, t["durum"]], [200, "kabul"])
        self.assertEqual([s["durum"] for s in t["karar_duzeltme"]["secenekler"]], ["gonderildi", "red"])

    def test_yetkisiz_gorunmeyen_ve_hatali_istek_reddedilir(self):
        self.assertEqual(self.hata(self.duzelt())[:2], [409, "karar-yok"])
        self.kullanici = ORTAK
        self.kabul_et()
        self.assertEqual(self.hata(self.duzelt(kullanici=ORTAK))[:2], [403, "yetki-yok"])
        self.kullanici = LIDER
        self.assertEqual(self.istek("POST", "crm/teklifler/TKL-0001/karar-duzelt", {})[0], 403)
        self.kullanici = SAHIP
        self.assertEqual(self.istek("POST", "crm/teklifler/TKL-9999/karar-duzelt", {"gerekce": "Yanlış karar"})[0], 404)
        self.assertEqual(self.hata(self.duzelt(gerekce="  a "))[:2], [400, "gerekce-gerekli"])
        self.assertEqual(self.hata(self.duzelt(gerekce=None))[:2], [400, "gerekce-gerekli"])
        self.assertEqual(self.hata(self.duzelt(gerekce="a" * 501))[:2], [400, "gerekce-uzun"])
        self.assertEqual(self.hata(self.duzelt(durum="kabul"))[:2], [400, "durum-gecersiz"])
        self.assertEqual(self.hata(self.duzelt(durum=["red"]))[:2], [400, "durum-gecersiz"])
        self.assertEqual(self.hata(self.duzelt(surum="eski"))[0], 409)
        self.assertEqual(self.teklif("TKL-0001")["durum"], "kabul")

    def test_firsata_islenen_teklif_once_firsat_acilinca_duzelir(self):
        self.assertEqual(self.isle(self.kabul_et())[0], 200)
        durum, yanit, _ = self.duzelt()
        self.assertEqual([durum, yanit["kod"]], [409, "karar-duzeltilemez"])
        self.assertIn("Önce fırsatı açık bir aşamaya taşıyın.", yanit["mesaj"])
        firsat = self.istek("GET", "crm/firsatlar/FRS-0001")[1]["firsat"]
        durum, yanit, _ = self.istek("PATCH", "crm/firsatlar/FRS-0001", {"asama": "teklif", "surum": firsat["surum"]})
        self.assertEqual(durum, 200, yanit)
        self.assertEqual(self.duzelt()[0], 200)
        # Fırsatın tutarı kendiliğinden değişmez.
        self.assertEqual(self.istek("GET", "crm/firsatlar/FRS-0001")[1]["firsat"]["tutar"], firsat["tutar"])


class TestPaketliKarar(KararTesti):
    def test_kabule_donen_karar_paket_ister_geri_donen_karar_secimi_siler(self):
        kod = self.durum_yaz(self.secenekli_teklif(), "red")["kod"]
        self.assertEqual(self.hata(self.duzelt(kod, durum="kabul"))[:2], [400, "paket-secin"])
        durum, t, _ = self.duzelt(kod, durum="kabul", paket=3)
        self.assertEqual([durum, t["durum"], t["secilen_paket"]], [200, "kabul", 3])
        durum, t, _ = self.duzelt(kod, durum="gonderildi")
        self.assertEqual([durum, t["durum"], t["secilen_paket"], t["firsat_onerisi"]], [200, "gonderildi", None, None])


class TestMusteriOnayi(OnayTesti):
    def test_musterinin_kendi_onayi_duzeltilmez(self):
        self.assertEqual(self.onayla()[0], 200)
        self.kullanici = SAHIP
        t = self.teklif("TKL-0001")
        self.assertFalse(t["karar_duzeltme"]["acik"])
        self.assertIn("kendisi onayladı", t["karar_duzeltme"]["cumle"])
        govde = {"durum": "red", "gerekce": "Müşteri vazgeçti.", "surum": t["surum"]}
        self.assertEqual(self.hata(self.istek("POST", "crm/teklifler/TKL-0001/karar-duzelt", govde))[:2], [409, "karar-duzeltilemez"])
        self.assertEqual(self.durumu(), "kabul")
