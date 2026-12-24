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


if __name__ == "__main__":
    unittest.main()
