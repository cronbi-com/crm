#!/usr/bin/env python3
"""CRM'in yeni sürümünü tradehub_core ve admin-panel kopyalarına tek komutla hazırlar.

Aktarma, modül derlemesi ve denetimler aynı anda çalışır. Betik commit atmaz ve göndermez.

Çalıştırma: `python3 deploy/dagit.py --core <tradehub_core klasörü> --panel <admin-panel klasörü>`
"""

from __future__ import annotations

import argparse
import os
import re
import runpy
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
ON = KOK / "frontend"
DENETIMLER = ("ceviri", "metin", "kontrast", "odak", "hareket", "katalog")


def kos(ad: str, komutlar: list[list[str]], klasor: Path, ortam: dict | None = None) -> dict:
    """Komutları sırayla çalıştırır. İlk hatada durur ve hatanın son satırlarını saklar."""
    bas = time.monotonic()
    for komut in komutlar:
        s = subprocess.run(
            komut, cwd=klasor, env={**os.environ, **(ortam or {})}, text=True,
            stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
        )
        if s.returncode:
            return {"ad": ad, "sure": time.monotonic() - bas, "hata": s.stdout[-3000:] or "çıktı yok"}
    return {"ad": ad, "sure": time.monotonic() - bas, "hata": ""}


# Bu kancalar bilerek tradehub_core'a eklenmez. O sitelerin sistem e-postaları kendi markasını taşır.
YALNIZ_BURADA = {("Email Queue", "before_insert", "kuyruga_girerken")}


def eksik_kancalar(kanca_dosyasi: Path, core: Path) -> list[str]:
    """CRM'in kayıt kancalarından tradehub_core'a eklenmemiş olanlar.

    tradehub_core kendi kanca listesini kullanır. Aktarma betiği yeni kancayı o listeye eklemez.
    """
    kancalar_ = runpy.run_path(str(kanca_dosyasi))
    olaylar = kancalar_["doc_events"]
    liste = (core / "tradehub_core" / "hooks.py").read_text(encoding="utf-8")
    eksik = set()
    for tablo, kancalar in olaylar.items():
        for olay, yollar in kancalar.items():
            for yol in [yollar] if isinstance(yollar, str) else yollar:
                ad = yol.rsplit(".", 1)[-1]
                if (tablo, olay, ad) not in YALNIZ_BURADA and f'("{tablo}", "{olay}", "{ad}")' not in liste:
                    eksik.add(f"{tablo} {olay} {ad}")
    # Proje sınırı ve ERPNext sınıfı da o dosyada elle yazılır. Eksik tablo öteki projenin kaydını açar.
    sinirli = re.search(r"for _sp_tablo in \(([^()]*)\):\s*_sp_kosul", liste)
    for tablo in kancalar_.get("permission_query_conditions", {}):
        if f'"{tablo}"' not in (sinirli[1] if sinirli else ""):
            eksik.add(f"{tablo} permission_query_conditions")
    for tablo, sinif in kancalar_.get("override_doctype_class", {}).items():
        if f'override_doctype_class["{tablo}"]' not in liste or sinif not in liste:
            eksik.add(f"{tablo} override_doctype_class")
    for uc in kancalar_.get("override_whitelisted_methods", {}):
        if f'override_whitelisted_methods["{uc}"]' not in liste:
            eksik.add(f"{uc} override_whitelisted_methods")
    for yol in kancalar_.get("on_logout", []):
        # İşlev doğrudan ya da modülün açık olup olmadığına bakan `kanca.py` üzerinden bağlanır.
        ad = yol.rsplit(".", 1)[-1]
        if yol.split(".", 1)[1] not in liste and f'on_logout", []), f"{{_SP}}.{ad}"]' not in liste:
            eksik.add(f"on_logout {yol.rsplit('.', 1)[-1]}")
    # Zamanlanmış iş eklenmezse otomatik kurallar o sitede hiç çalışmaz ve kimse hata görmez.
    for cron, yollar in kancalar_.get("scheduler_events", {}).get("cron", {}).items():
        for yol in yollar:
            ad = yol.rsplit(".", 1)[-1]
            satir = rf'scheduler_events\["cron"\]\.setdefault\("{re.escape(cron)}", \[\]\)\.append\(f?"[^"]*\.{re.escape(ad)}"\)'
            if not re.search(rf"^{satir}", liste, re.M):
                eksik.add(f"scheduler_events {cron} {ad}")
    return sorted(eksik)


def hepsi(isler: list[tuple], ayni_anda: int) -> list[dict]:
    """İşleri çalıştırır. Bir iş hata verse de ötekiler biter, böylece bütün hatalar bir kerede görünür."""
    with ThreadPoolExecutor(ayni_anda) as havuz:
        return [g.result() for g in [havuz.submit(kos, *i) for i in isler]]


def temiz_mi(klasor: Path) -> bool:
    s = subprocess.run(["git", "status", "--porcelain", "--untracked-files=no"], cwd=klasor,
                       capture_output=True, text=True, check=True)
    return not s.stdout.strip()


def ruff_komutu(core: Path) -> list[str]:
    """tradehub_core deposunun sabitlediği ruff sürümünü kullanır. Başka sürüm başka biçim yazar."""
    surum = re.search(r'RUFF_VERSION = "([\d.]+)"', (core / ".github/scripts/quality_gate.py").read_text())[1]
    return ["uvx", "-q", f"ruff@{surum}"]


def main() -> int:
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument("--core", type=Path, required=True)
    a.add_argument("--panel", type=Path, required=True)
    a.add_argument("--sirali", action="store_true", help="işleri tek tek çalıştırır, yalnız ölçüm içindir")
    s = a.parse_args()
    core, panel = s.core.resolve(), s.panel.resolve() / "frontend"

    for klasor in (KOK, core, panel):
        if not temiz_mi(klasor):
            print(f"Bu klasörde kaydedilmemiş değişiklik var: {klasor.name}. Önce commit atın.")
            return 1
    if not (panel.parent.parent / "tradehubfront").is_dir():
        print("Panel testleri tradehubfront deposunu da okur. O depoyu admin-panel klasörünün yanına indirin.")
        return 1
    if not (panel / "node_modules").is_dir():
        print("Panel paketleri kurulu değil. Önce panelin frontend klasöründe `npm ci` çalıştırın.")
        return 1
    if not shutil.which("uvx"):
        print("uvx bulunamadı. Önce uv aracını kurun.")
        return 1

    eksik = eksik_kancalar(KOK / "sales_partner_core" / "hooks.py", core)
    # Zamanlanmış işi yalnız ürün sahibi açar. Aktarma sürer ama eksik iş her seferinde yazılır.
    for satir in [e for e in eksik if e.startswith("scheduler_events ")]:
        eksik.remove(satir)
        print(f"DİKKAT: {satir} işi o sitelerde kurulu değil. Bu iş çalışmaz. Kurmak için ürün sahibinin onayı gerekir.")
    if eksik:
        print("Şu kancalar tradehub_core içindeki hooks.py ve kanca.py dosyalarında yok:", *eksik, sep="\n- ")
        return 1
    ruff = ruff_komutu(core)
    # Aktarma betiği `ruff` adlı komutu arar. Sabit sürüm uvx ortamının içinden verilir.
    ruffla = ["uvx", "-q", "--from", ruff[-1].replace("@", "=="), "--with", ruff[-1].replace("@", "==")]
    modul = {"CRM_MODUL_KAYNAK": str(ON / "dist-modul")}
    isler = [
        ("tradehub_core aktarma", [
            [*ruffla, "python", "scripts/crm_modulu_aktar.py", "--kaynak", str(KOK)],
            [*ruff, "check", "tradehub_core/sales_partner_core"],
            [*ruff, "format", "--check", "tradehub_core/sales_partner_core"],
        ], core),
        ("panel modülü ve panel testleri", [
            ["npm", "run", "-s", "build:modul", "--prefix", str(ON)],
            ["npm", "run", "-s", "sync:crm-modul"],
            ["npm", "test", "-s"],
            ["npm", "run", "-s", "build"],
        ], panel, modul),
        ("CRM frontend testleri", [["npm", "test", "-s"]], ON),
        ("CRM tip denetimi", [["npm", "run", "-s", "typecheck"]], ON),
        ("CRM kod denetimi", [["npm", "run", "-s", "lint"], ["npm", "run", "-s", "format:check"]], ON),
        ("CRM arayüz denetimleri", [["npm", "run", "-s", f"denetim:{d}"] for d in DENETIMLER], ON),
    ]
    bas = time.monotonic()
    sonuclar = hepsi(isler, 1 if s.sirali else len(isler))
    for r in sonuclar:
        print(f"{'HATA ' if r['hata'] else 'TAMAM'} {r['sure']:5.0f} sn  {r['ad']}")
    print(f"Toplam süre: {time.monotonic() - bas:.0f} sn")
    for r in sonuclar:
        if r["hata"]:
            print(f"\n--- {r['ad']}\n{r['hata']}")
    return 1 if any(r["hata"] for r in sonuclar) else 0


if __name__ == "__main__":
    sys.exit(main())
