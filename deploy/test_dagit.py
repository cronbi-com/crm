"""Çalıştırma: `python3 -m unittest deploy/test_dagit.py`"""

import sys
import tempfile
import time
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import dagit

BURASI = Path(tempfile.gettempdir())
PY = sys.executable


class DagitTesti(unittest.TestCase):
    def test_bir_hata_otekileri_durdurmaz_ve_gizlenmez(self):
        s = dagit.hepsi([
            ("bozuk", [[PY, "-c", "print('neden'); raise SystemExit(3)"]], BURASI),
            ("saglam", [[PY, "-c", "pass"]], BURASI),
        ], 2)
        self.assertIn("neden", s[0]["hata"])
        self.assertEqual(s[1]["hata"], "")

    def test_hatadan_sonraki_komut_calismaz(self):
        with tempfile.TemporaryDirectory() as k:
            dagit.kos("zincir", [[PY, "-c", "raise SystemExit(1)"], [PY, "-c", "open('iz','w')"]], Path(k))
            self.assertFalse((Path(k) / "iz").exists())

    def test_isler_ayni_anda_calisir(self):
        bas = time.monotonic()
        dagit.hepsi([(str(i), [[PY, "-c", "import time; time.sleep(1)"]], BURASI) for i in range(3)], 3)
        self.assertLess(time.monotonic() - bas, 2.5)

    def test_eklenmemis_kanca_yayini_durdurur(self):
        with tempfile.TemporaryDirectory() as k:
            core = Path(k)
            (core / "tradehub_core").mkdir()
            kanca = core / "kanca.py"
            kanca.write_text('doc_events = {"CRM Lead": {"validate": "a.b.koru", "before_insert": ["a.kod_ver"]}}')
            (core / "tradehub_core" / "hooks.py").write_text('("CRM Lead", "before_insert", "kod_ver"),')
            self.assertEqual(dagit.eksik_kancalar(kanca, core), ["CRM Lead validate koru"])

    def test_yalniz_burada_kalan_kanca_yayini_durdurmaz(self):
        with tempfile.TemporaryDirectory() as k:
            core = Path(k)
            (core / "tradehub_core").mkdir()
            (core / "tradehub_core" / "hooks.py").write_text("")
            kanca = core / "kanca.py"
            kanca.write_text('doc_events = {"Email Queue": {"before_insert": "a.crm.eposta_kabugu.kuyruga_girerken", "validate": "a.baska"}}')
            self.assertEqual(dagit.eksik_kancalar(kanca, core), ["Email Queue validate baska"])

    def test_eklenmemis_proje_siniri_ve_sinif_yayini_durdurur(self):
        with tempfile.TemporaryDirectory() as k:
            core = Path(k)
            (core / "tradehub_core").mkdir()
            kanca = core / "kanca.py"
            kanca.write_text('doc_events = {}\npermission_query_conditions = {"Appointment": "a.kosul"}\noverride_doctype_class = {"Appointment": "a.Sinif"}')
            liste = core / "tradehub_core" / "hooks.py"
            liste.write_text("")
            self.assertEqual(dagit.eksik_kancalar(kanca, core), ["Appointment override_doctype_class", "Appointment permission_query_conditions"])
            liste.write_text('for _sp_tablo in (\n\t"Appointment",\n):\n\t_sp_kosul = 1\noverride_doctype_class["Appointment"] = "b.a.Sinif"')
            self.assertEqual(dagit.eksik_kancalar(kanca, core), [])

    def test_eklenmemis_cikis_kancasi_yayini_durdurur(self):
        with tempfile.TemporaryDirectory() as k:
            core = Path(k)
            (core / "tradehub_core").mkdir()
            kanca = core / "kanca.py"
            kanca.write_text('doc_events = {}\non_logout = ["a.crm.anlik_bildirim.oturum_kapandi"]')
            liste = core / "tradehub_core" / "hooks.py"
            liste.write_text("")
            self.assertEqual(dagit.eksik_kancalar(kanca, core), ["on_logout oturum_kapandi"])
            liste.write_text('on_logout = ["tradehub_core.satis.crm.anlik_bildirim.oturum_kapandi"]')
            self.assertEqual(dagit.eksik_kancalar(kanca, core), [])

    def test_eklenmemis_zamanlanmis_is_yayini_durdurur(self):
        with tempfile.TemporaryDirectory() as k:
            core = Path(k)
            (core / "tradehub_core").mkdir()
            kanca = core / "kanca.py"
            kanca.write_text('doc_events = {}\nscheduler_events = {"cron": {"0 9 * * *": ["a.crm.sabah_isi.sabah_isi"]}}')
            liste = core / "tradehub_core" / "hooks.py"
            satir = 'scheduler_events["cron"].setdefault("0 9 * * *", []).append(f"{_SP}.sabah_isi")'
            eksik = ["scheduler_events 0 9 * * * sabah_isi"]
            # Satır yoksa, saat başkaysa ya da satır kapalıysa yayın durur.
            for metin in ("", satir.replace("0 9", "0 6"), f"# {satir}", satir.replace("sabah_isi", "baska_is")):
                liste.write_text(metin)
                self.assertEqual(dagit.eksik_kancalar(kanca, core), eksik, metin)
            liste.write_text(f"x = 1\n{satir}\n")
            self.assertEqual(dagit.eksik_kancalar(kanca, core), [])


if __name__ == "__main__":
    unittest.main()
