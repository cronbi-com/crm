"""Talep olaylarının sohbet sitesine bildirilmesi. Hiçbir test sohbet sitesine gerçek istek atmaz.

Kabul cümlesi: Talepte olan iş bir kez ve doğru projenin adıyla bildirilir. Sohbet sitesi kapalıysa
talep yine yazılır ve bildirim kaybolmaz.
"""

import json
import unittest
from unittest.mock import patch

try:
    import frappe
except ImportError as hata:
    raise unittest.SkipTest("Bu testler Frappe ister. Bench ile çalıştırın.") from hata

import requests

from sales_partner_core.crm import destek, proje_izni
from sales_partner_core.crm.test_crm import OPERASYON, ORTAK
from sales_partner_core.crm.test_destek import DestekTesti, talep_adi
from sales_partner_core.sohbet import gonderici, imza

SIR = "yalniz-test-icin-imza-anahtari"
PANEL = "https://panel.ornek.test"
KOD = "TLP-0001"


class SahteYanit:
    def __init__(self, durum=200, kod="posted"):
        self.status_code = durum
        self.kod = kod

    def json(self):
        return {"message": {"ok": self.status_code == 200, "code": self.kod}}


class SohbetOlayiTesti(DestekTesti):
    def setUp(self):
        super().setUp()
        self.kuyruk_yamasi = patch.object(gonderici, "kuyruga_al")
        self.kuyruga_al = self.kuyruk_yamasi.start()
        self.addCleanup(self.kuyruk_yamasi.stop)
        # Gönderici her sonucu kesinleştirir. Testte kesinleşen yazı geri alınamazdı.
        kesinlestir = patch.object(frappe.db, "commit")
        kesinlestir.start()
        self.addCleanup(kesinlestir.stop)
        onceki_adres = frappe.conf.get("sp_on_yuz_adresi")
        frappe.conf.sp_on_yuz_adresi = PANEL
        self.addCleanup(lambda: frappe.conf.update({"sp_on_yuz_adresi": onceki_adres}))
        self.ayarla()

    def ayarla(self, **degisen):
        oturum = frappe.session.user
        frappe.set_user("Administrator")
        frappe.get_doc("SP Sohbet Ayarlari").update(
            {
                "sohbet_adresi": "https://chat.ornek.test",
                "sohbet_ic_adresi": "",
                "sohbet_kaynagi": "crm-deneme",
                "sohbet_panel_adresi": PANEL,
                "sohbet_imza_anahtari": SIR,
                **degisen,
            }
        ).save(ignore_permissions=True)
        frappe.set_user(oturum)

    def olaylar(self) -> list[dict]:
        satirlar = frappe.get_all("SP Sohbet Olayi", fields=["*"], order_by="name asc")
        return [{**s, "govde": json.loads(s.govde)} for s in satirlar]

    def turler(self) -> list[str]:
        return [s["tur"] for s in self.olaylar()]

    def gonder(self, *yanitlar):
        with patch.object(gonderici.requests, "post", side_effect=list(yanitlar)) as istek:
            gonderici.gonder()
        return istek

    def mesaj(self, yon="Received", metin="Faturam hâlâ yanlış.", **degisen):
        with destek.sistem_kimligi():
            return frappe.get_doc(
                {
                    "doctype": "Communication",
                    "communication_type": "Communication",
                    "communication_medium": "Email",
                    "sent_or_received": yon,
                    "subject": "Fatura",
                    "content": f"<p>{metin}</p>",
                    "sender": "musteri@ornek.test",
                    "sender_full_name": "Örnek Müşteri",
                    "reference_doctype": "HD Ticket",
                    "reference_name": talep_adi(KOD),
                    **degisen,
                }
            ).insert()


class TestOlaylarinYazilmasi(SohbetOlayiTesti):
    def test_durum_degisikligi_bir_olay_yazar(self):
        self.degistir(KOD, durum="cozuldu")
        [s] = self.olaylar()
        talep = s["govde"]["ticket"]
        self.assertEqual([s["tur"], s["durum"], s["deneme"]], ["ticket.status_changed", "Bekliyor", 0])
        self.assertEqual([talep["code"], talep["status"]], [KOD, "Çözüldü"])
        self.assertEqual(talep["url"], f"{PANEL}/crm/destek/{KOD}")
        self.assertEqual(s["govde"]["project"], self.b.proje)
        self.assertEqual(s["govde"]["event_id"], s["olay_kimligi"])
        self.assertRegex(s["govde"]["occurred_at"], r"T\d\d:\d\d:\d\d[+-]\d\d:\d\d$")
        self.kuyruga_al.assert_called()

    def test_oncelik_degisikligi_bildirilmez(self):
        self.degistir(KOD, oncelik="acil")
        self.assertEqual(self.olaylar(), [])

    def test_musteri_mesaji_bildirilir_durum_ayrica_bildirilmez(self):
        self.mesaj()
        [s] = self.olaylar()
        self.assertEqual(s["tur"], "ticket.customer_message")
        self.assertEqual([s["govde"]["text"], s["govde"]["actor"]["name"]], ["Faturam hâlâ yanlış.", "Örnek Müşteri"])

    def test_temsilcinin_yaniti_bildirilir(self):
        self.mesaj("Sent", "Faturanızı düzelttik.", user=ORTAK)
        [s] = self.olaylar()
        self.assertEqual(s["tur"], "ticket.agent_reply")
        self.assertEqual(s["govde"]["actor"]["name"], frappe.db.get_value("User", ORTAK, "full_name"))

    def test_ic_not_sohbete_gitmez(self):
        destek.talep_yanitla(self.b, KOD, {"tur": "ic-not", "metin": "Yalnız ekip okusun."})
        self.assertEqual(self.olaylar(), [])

    def test_atama_bildirilir(self):
        with destek.sistem_kimligi():
            destek.sorumlu_yaz(talep_adi(KOD), OPERASYON, ORTAK, "Destek talebi")
        [s] = self.olaylar()
        self.assertEqual(s["tur"], "ticket.assigned")
        self.assertEqual(s["govde"]["assignee"]["name"], frappe.db.get_value("User", OPERASYON, "full_name"))

    def yeni_talep(self, **degisen):
        with destek.sistem_kimligi():
            return frappe.get_doc(
                {
                    "doctype": "HD Ticket",
                    "subject": "Kargo gelmedi",
                    "description": "<p>Kargo nerede?</p>",
                    "raised_by": "musteri@ornek.test",
                    "sp_proje": self.b.proje,
                    **degisen,
                }
            ).insert()

    def test_hemen_gelen_ikinci_mesaj_da_bildirilir(self):
        talep = self.yeni_talep()
        self.mesaj(metin="Bir de fatura &amp; adres<br>yanlış.", reference_name=str(talep.name))
        self.assertEqual(self.turler(), ["ticket.created", "ticket.customer_message"])
        self.assertEqual(self.olaylar()[1]["govde"]["text"], "Bir de fatura & adres\nyanlış.")

    def test_talep_silinince_bildirimleri_de_silinir(self):
        talep = self.yeni_talep()
        gonderici.talep_silindi(talep)
        self.assertEqual(self.olaylar(), [])

    def test_kilitlenme_hatasi_yutulmaz(self):
        with patch.object(gonderici, "_yaz", side_effect=frappe.QueryDeadlockError("kilit")):
            with self.assertRaises(frappe.QueryDeadlockError):
                self.yeni_talep()

    def test_yeni_talep_bir_kez_bildirilir(self):
        self.yeni_talep()
        [s] = self.olaylar()
        self.assertEqual(s["tur"], "ticket.created")
        self.assertEqual(s["govde"]["ticket"]["subject"], "Kargo gelmedi")
        self.assertNotIn("text", s["govde"])

    def test_sohbet_ayari_yoksa_olay_yazilmaz(self):
        self.ayarla(sohbet_kaynagi="")
        self.degistir(KOD, durum="cozuldu")
        self.assertEqual(self.olaylar(), [])

    def test_projesi_belli_olmayan_talep_bildirilmez(self):
        with patch.object(gonderici, "_projesi", return_value=None):
            self.degistir(KOD, durum="cozuldu")
        self.assertEqual(self.olaylar(), [])

    def test_olay_yazilamazsa_talep_yine_degisir(self):
        with patch.object(gonderici.olay, "olay_govdesi", side_effect=RuntimeError("bozuk")):
            self.degistir(KOD, durum="cozuldu")
        self.assertEqual(self.talep(KOD)["durum"], "cozuldu")
        self.assertEqual(self.olaylar(), [])


class TestTalebinProjesi(SohbetOlayiTesti):
    """Çok projeli sitede bildirim yalnız projesi kesin olan talep için yazılır."""

    def setUp(self):
        super().setUp()
        frappe.set_user("Administrator")
        self.ikinci = "ikinci-proje"
        if not frappe.db.exists("SP Proje", self.ikinci):
            frappe.get_doc({"doctype": "SP Proje", "kod": self.ikinci, "ad": "İkinci Proje"}).insert()
        frappe.conf.sp_varsayilan_proje, onceki = self.b.proje, frappe.conf.get("sp_varsayilan_proje")
        self.addCleanup(lambda: frappe.conf.update({"sp_varsayilan_proje": onceki}))
        proje_izni.proje_eklendi()

    def talep_(self, **alanlar):
        return frappe._dict({"doctype": "HD Ticket", "raised_by": "kimse@ornek.test", **alanlar})

    def test_izi_olmayan_talep_varsayilan_projeye_gitmez(self):
        self.assertIsNone(gonderici._projesi(self.talep_()))

    def test_yazili_proje_ve_sorumlu_projeyi_verir(self):
        self.assertEqual(gonderici._projesi(self.talep_(sp_proje=self.ikinci)), self.ikinci)
        self.assertEqual(gonderici._projesi(self.talep_(_assign=json.dumps([ORTAK]))), self.b.proje)
        self.assertEqual(gonderici._projesi(self.talep_(), atanan=ORTAK), self.b.proje)

    def test_musterinin_adresi_tek_projedeyse_projeyi_verir(self):
        aday = frappe.get_all("CRM Lead", {"lead_owner": ORTAK, "email": ("is", "set")}, ["name", "email"], limit=1)[0]
        self.assertEqual(gonderici._projesi(self.talep_(raised_by=aday.email.upper())), self.b.proje)
        self.assertEqual(gonderici._projesi(self.talep_(sp_aday=aday.name)), self.b.proje)


class TestGonderim(SohbetOlayiTesti):
    def setUp(self):
        super().setUp()
        self.degistir(KOD, durum="beklemede")

    def test_giden_olay_imzalidir_ve_listeden_silinir(self):
        [s] = self.olaylar()
        istek = self.gonder(SahteYanit())
        basliklar, govde = istek.call_args.kwargs["headers"], istek.call_args.kwargs["data"]
        self.assertEqual(istek.call_args.args[0], "https://chat.ornek.test" + gonderici.OLAY_YOLU)
        beklenen = imza.imzala(SIR, "crm-deneme", basliklar[imza.BASLIK_ZAMAN], s["olay_kimligi"], govde)
        self.assertEqual(basliklar[imza.BASLIK_IMZA], beklenen)
        self.assertEqual(self.olaylar(), [])
        self.assertFalse(frappe.db.exists("Deleted Document", {"deleted_doctype": "SP Sohbet Olayi"}))

    def test_sohbet_sitesi_kapaliysa_olay_bekler_ve_sira_durur(self):
        self.degistir("TLP-0003", durum="beklemede")
        istek = self.gonder(requests.ConnectionError("gizli adres"))
        self.assertEqual(istek.call_count, 1)
        ilk, ikinci = self.olaylar()
        self.assertEqual([ilk["durum"], ilk["deneme"], ikinci["deneme"]], ["Bekliyor", 1, 0])
        self.assertNotIn("gizli adres", ilk["son_hata"])
        # Site açılınca bekleyen iki olay da sırayla gider.
        self.assertEqual(self.gonder(SahteYanit(), SahteYanit()).call_count, 2)
        self.assertEqual(self.olaylar(), [])

    def test_bir_talebin_hatasi_oteki_talepleri_durdurmaz(self):
        self.degistir(KOD, durum="cozuldu")
        self.degistir("TLP-0003", durum="beklemede")
        istek = self.gonder(SahteYanit(409, "retry"), SahteYanit())
        self.assertEqual(istek.call_count, 2)
        # İlk talebin iki olayı sırasını korur.
        self.assertEqual([(s["talep_kodu"], s["deneme"]) for s in self.olaylar()], [(KOD, 1), (KOD, 0)])

    def test_kalici_hatada_olay_durur_ve_neden_yazilir(self):
        self.gonder(SahteYanit(422, "no-route"))
        [s] = self.olaylar()
        self.assertEqual(s["durum"], "Durdu")
        self.assertIn("kanalı tanımlı değil", s["son_hata"])
        self.assertEqual(self.gonder().call_count, 0)

    def test_yonetici_duran_olayi_yeniden_gonderir(self):
        self.gonder(SahteYanit(422, "bad-link"))
        frappe.conf.sp_on_yuz_adresi = "https://yeni.ornek.test/panel"
        frappe.set_user("Administrator")
        belge = frappe.get_doc("SP Sohbet Olayi", self.olaylar()[0]["name"])
        self.kuyruga_al.reset_mock()
        belge.durum = "Bekliyor"
        belge.save()
        self.kuyruga_al.assert_called_once()
        govde = json.loads(self.gonder(SahteYanit()).call_args.kwargs["data"])
        self.assertEqual(govde["ticket"]["url"], f"https://yeni.ornek.test/panel/crm/destek/{KOD}")

    def test_ayar_kaydedilince_bekleyenler_gonderilir(self):
        self.kuyruga_al.reset_mock()
        self.ayarla()
        self.kuyruga_al.assert_called_once()

    def test_bekleyen_yoksa_arka_plan_isi_acilmaz(self):
        self.gonder(SahteYanit())
        self.kuyruga_al.reset_mock()
        gonderici.bekleyen_varsa_gonder()
        self.kuyruga_al.assert_not_called()

    def test_baska_gonderici_calisiyorsa_is_geri_doner(self):
        kilit = frappe.cache.lock(frappe.cache.make_key(gonderici.KILIT), timeout=30)
        self.assertTrue(kilit.acquire(blocking=False))
        self.addCleanup(kilit.release)
        self.assertEqual(self.gonder().call_count, 0)

    def test_suresi_dolan_is_kalani_yeni_ise_birakir(self):
        self.kuyruga_al.reset_mock()
        with patch.object(gonderici, "GONDERME_SURESI", 0):
            self.assertEqual(self.gonder().call_count, 0)
        self.kuyruga_al.assert_called_once()

    def test_duran_eski_bildirim_silinir(self):
        self.gonder(SahteYanit(422, "no-route"))
        [s] = self.olaylar()
        self.gonder()
        self.assertEqual(len(self.olaylar()), 1)
        frappe.db.set_value("SP Sohbet Olayi", s["name"], "creation", "2026-01-01", update_modified=False)
        self.gonder()
        self.assertEqual(self.olaylar(), [])

    def test_elle_silinen_bildirimin_metni_saklanmaz(self):
        frappe.set_user("Administrator")
        frappe.delete_doc("SP Sohbet Olayi", self.olaylar()[0]["name"])
        silinen = frappe.get_last_doc("Deleted Document", {"deleted_doctype": "SP Sohbet Olayi"})
        self.assertEqual(json.loads(silinen.data)["govde"], "")

    def test_yalniz_sistem_yoneticisi_listeyi_acar(self):
        self.ol(ORTAK)
        self.assertFalse(frappe.has_permission("SP Sohbet Olayi", "read"))
