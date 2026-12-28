#!/usr/bin/env python3
"""`girdi.json` dosyasındaki kayıtları modele sorar, yanıtı denetler ve `sonuc.json` dosyasını yazar.

Model komutu `--` işaretinden sonra yazılır. `{istem}` yazan yere soru gelir.
`{istem}` yoksa soru komuta standart girdiden verilir. Komut yalnız yanıtı basmalıdır.
Örnek: `python3 deploy/bolge_ayikla.py <klasör> -- agy -p {istem} --mode plan --sandbox`

Her parçanın yanıtı `parcalar/` klasöründe saklanır. Betik yeniden çalışınca yalnız eksik parçaları sorar.
Metinde dayanağı olmayan değer `sonuc.json` içinde `belirsiz` listesine geçer ve kayda yazılmaz.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from sales_partner_core.crm import bolge_ayiklama  # noqa: E402

SURE = 300


def json_bul(metin: str):
    """Yanıttaki JSON listesini okur. Model listeyi kod bloğuna almış olabilir."""
    bulunan = re.search(r"\[.*\]", metin, re.DOTALL)
    if not bulunan:
        raise bolge_ayiklama.CiktiGecersiz("Yanıtta JSON listesi yok.")
    try:
        return json.loads(bulunan.group())
    except ValueError as hata:
        raise bolge_ayiklama.CiktiGecersiz("Yanıttaki JSON okunamadı.") from hata


def parcayi_sor(parca: list[dict], komut: list[str], klasor: Path, deneme: int) -> list[dict]:
    istem = bolge_ayiklama.istem_yaz(parca)
    yol = klasor / f"{hashlib.sha256(istem.encode()).hexdigest()[:16]}.json"
    if yol.exists():
        return bolge_ayiklama.denetle(parca, json.loads(yol.read_text(encoding="utf-8")))
    son = ""
    girdi = None if any("{istem}" in x for x in komut) else istem
    for _ in range(deneme):
        try:
            s = subprocess.run([x.replace("{istem}", istem) for x in komut], capture_output=True, text=True, timeout=SURE, input=girdi or "")
            if s.returncode:
                son = f"Model komutu {s.returncode} koduyla bitti."
                continue
            cikti = json_bul(s.stdout)
            sonuc = bolge_ayiklama.denetle(parca, cikti)
        except subprocess.TimeoutExpired:
            son = "Model zamanında yanıt vermedi."
        except bolge_ayiklama.CiktiGecersiz as hata:
            son = str(hata)
        else:
            yol.write_text(json.dumps(cikti, ensure_ascii=False), encoding="utf-8")
            return sonuc
    raise SystemExit(f"{parca[0]['no']}. kayıtla başlayan parça okunamadı. {son} Betiği yeniden çalıştırın.")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("klasor", type=Path)
    p.add_argument("--parca", type=int, default=40, help="Bir soruda kaç kayıt olsun?")
    p.add_argument("--ayni-anda", type=int, default=3)
    p.add_argument("--deneme", type=int, default=2)
    p.add_argument("komut", nargs="+", help="Model komutu.")
    a = p.parse_args()
    os.umask(0o077)
    girdiler = json.loads((a.klasor / "girdi.json").read_text(encoding="utf-8"))
    parcalar = [girdiler[i : i + a.parca] for i in range(0, len(girdiler), a.parca)]
    klasor = a.klasor / "parcalar"
    klasor.mkdir(exist_ok=True)
    with ThreadPoolExecutor(a.ayni_anda) as havuz:
        sonuc = [s for x in havuz.map(lambda parca: parcayi_sor(parca, a.komut, klasor, a.deneme), parcalar) for s in x]
    cikti = {"girdi_ozeti": bolge_ayiklama.girdi_ozeti(girdiler), "sonuclar": sonuc}
    (a.klasor / "sonuc.json").write_text(json.dumps(cikti, ensure_ascii=False, indent=1), encoding="utf-8")
    ozet = {"kayit": len(sonuc), "belirsiz": sum(bool(s["belirsiz"]) for s in sonuc)}
    for alan in ("sehir", "ilce", "is_merkezi"):
        ozet[alan] = sum(alan in s["degerler"] for s in sonuc)
    print(json.dumps(ozet, ensure_ascii=False))


if __name__ == "__main__":
    main()
