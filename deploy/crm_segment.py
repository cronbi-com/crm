"""python3.12 -m deploy.crm_segment ../veri/ham ../veri/cikti"""

import argparse
import csv
import json
import os
import re
from collections import Counter
from pathlib import Path

from sales_partner_core.crm import bolge, segment


def satir(dosya, hucreler):
    """Kaynak düzenine göre satırın alanlarını ve taraf kanıtını okur."""
    ad = kurum = il = ilce = merkez = gorev = etiket = adres = ""
    tel, posta = [], []
    if hucreler[0] == "First Name":
        return
    if "contacts" in dosya:
        ad = " ".join(hucreler[:3])
        etiket = hucreler[3]
        tel = hucreler[5:12:2]
    elif dosya.startswith("istoctaki"):
        ad = kurum = hucreler[1]
        etiket = "İstoç firma listesi " + hucreler[2]
        merkez = segment.adresten_merkez(hucreler[4], None, None)
        tel = [hucreler[3]]
    elif "Outlet" in dosya:
        ad, kurum, il = hucreler[7] or hucreler[1], hucreler[3], hucreler[6]
        etiket = " ".join(filter(None, ("Alıcı", hucreler[4], hucreler[12], hucreler[13], hucreler[16])))
        adres = hucreler[2]
        tel = hucreler[14:16]
    elif "GENEL" in dosya:
        ad = kurum = hucreler[1]
        tel, posta, il, ilce = [hucreler[3]], [hucreler[4]], hucreler[6], hucreler[7]
        adres = hucreler[2]
        etiket = hucreler[5]
    elif "tedarik" in dosya:
        kurum, ad, gorev = hucreler[0], hucreler[1] or hucreler[0], hucreler[2]
        tel, posta, il = [hucreler[3]], [hucreler[4]], hucreler[7]
        etiket = hucreler[6]
    elif "customer" in dosya:
        ad, kurum, posta = " ".join(hucreler[2:4]), hucreler[5], [hucreler[4]]
        etiket = "Alıcı"
    elif len(hucreler) == 4:
        ad = kurum = hucreler[0]
        il, tel, etiket = hucreler[1], [hucreler[2]], hucreler[3]
    elif "Alıcı" in dosya:
        ad, tel, il, ilce = hucreler[0], hucreler[1:4], hucreler[4], hucreler[5]
    elif "Sayfa2" in dosya:
        tel = [hucreler[1]]
    elif "Sheet1" in dosya:
        tel = [hucreler[0], hucreler[4]]
    elif len(hucreler) >= 40:
        ad, kurum, il, ilce = hucreler[4], hucreler[15] or hucreler[22], hucreler[11], hucreler[39]
        adres = hucreler[10] or hucreler[20] or hucreler[25]
        etiket = " ".join(filter(None, hucreler[34:37]))
        tel, posta, gorev = [hucreler[9], hucreler[6], hucreler[7], hucreler[16]], [hucreler[5], hucreler[18]], hucreler[12]
    else:
        ad, posta, tel = hucreler[0], [hucreler[1]], [hucreler[2]]
        if len(hucreler) >= 14:
            il, ilce, kurum = hucreler[4], hucreler[11], hucreler[5]
            adres = hucreler[3]
            etiket = " ".join(filter(None, hucreler[6:9]))
    if dosya.startswith("istoc-buyer-"):
        etiket = "Alıcı " + etiket
    elif dosya.startswith("istoc-seller-") or "tedarik" in dosya:
        etiket = "Satıcı " + etiket
    parca = re.split(r"\s*-{1}\s+|\s+-\s*|/{2,}", ad, maxsplit=1)
    if len(parca) == 2 and all(parca):
        kurum, ad = kurum or parca[0], parca[1]
    return {
        "ad": " ".join(ad.split()),
        "kurum": kurum,
        "telefon": tel,
        "eposta": posta,
        "sehir": il,
        "ilce": ilce,
        "is_merkezi": merkez or segment.adresten_merkez(adres, il, ilce),
        "etiket": etiket.strip(),
        "gorev": gorev,
    }


def yerel(il, telefon):
    """Tek alan kodu bilinen ilde yerel numarayı tamamlar."""
    telefon = telefon.strip()
    if re.fullmatch(r"(?!444)[2-9][0-9]{6}", telefon):
        sehir = bolge.il_adi(il)
        kodlar = [k for k, v in bolge.alan_kodlari().items() if v == sehir]
        if len(kodlar) == 1:
            return kodlar[0] + telefon
    return telefon


def birlestir(satirlar):
    """Geçişli eşleşmelerde her telefon ve adres tek bir kümeye bağlanır."""
    ust = list(range(len(satirlar)))

    def kok(i):
        while i != ust[i]:
            ust[i] = ust[ust[i]]
            i = ust[i]
        return i

    dizin = {}
    for i, kayit in enumerate(satirlar):
        kayit["telefon"] = list(
            dict.fromkeys(
                "+" + n
                for deger in kayit["telefon"]
                for s in re.split(r"[,;/|*:\n]+", deger)
                if (n := segment.numara(yerel(kayit.get("sehir"), s))) not in ("", "hatali")
            )
        )
        kayit["eposta"] = list(
            dict.fromkeys(
                segment.posta_anahtari(a)
                for deger in kayit["eposta"]
                for a in re.findall(r"(?<![\w.@+-])[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}(?![\w.@+-])", deger)
                if segment.gecerli_posta(segment.posta_anahtari(a))
            )
        )
        for anahtar in kayit["telefon"] + kayit["eposta"]:
            ust[kok(i)] = kok(dizin.setdefault(anahtar, i))
    sonuc = {}
    for i, kayit in enumerate(satirlar):
        hedef = sonuc.setdefault(kok(i), {})
        for alan, deger in kayit.items():
            if alan in ("telefon", "eposta", "etiket"):
                hedef.setdefault(alan, []).extend([deger] if alan == "etiket" else deger)
            elif deger and not hedef.get(alan):
                hedef[alan] = deger
    return list(sonuc.values())


def inceleme_gerekir(x):
    """Ortak santral gibi değerler birden fazla kişiyi aynı gruba bağlayabilir."""
    return len(set(x["telefon"] + x["eposta"])) > 10


def ayir(ticaret, segika):
    """Segika anahtarlarını ticaret planından çıkarır."""
    anahtarlar = {v for x in segika for v in x["telefon"] + x["eposta"]}
    return [x for x in ticaret if anahtarlar.isdisjoint(x["telefon"] + x["eposta"])]


def yaz(path, baslik, rows):
    """Tablo uygulamalarında formül çalıştırmayan CSV yazar."""
    with path.open("w", encoding="utf-8-sig", newline="") as dosya:
        yazici = csv.writer(dosya, delimiter=";")
        yazici.writerow(baslik)
        for satir in rows:
            yazici.writerow(["'" + deger if deger.startswith(("=", "+", "-", "@", "\t", "\r")) else deger for deger in satir])


def calistir(ham, cikti):
    """Her veri grubu için tek plan ve kişisiz kapsam özeti üretir."""
    olcumler = []
    cikti.mkdir(exist_ok=True, parents=True)
    say = Counter()
    grup = {"istoc-thoptan": [], "segika": []}
    for _, _, dosya, *_ in json.loads((ham / "dosyalar.json").read_text()):
        with (ham / dosya).open(encoding="utf-8-sig", newline="") as dosya_akisi:
            csvler = csv.reader(dosya_akisi)
            if not dosya.startswith("istoctaki"):
                next(csvler)
            for hucreler in csvler:
                say["Ham satır"] += 1
                kayit = satir(dosya, [a.strip() for a in hucreler])
                if not kayit:
                    say["Başlık"] += 1
                    continue
                if re.search(
                    r"\b(test|admin|site yoneticisi|administrator|deneme)\b",
                    bolge.sade(" ".join([kayit["ad"], kayit["kurum"], *kayit["eposta"]])),
                ):
                    say["Test veya yönetici"] += 1
                    continue
                sgk = dosya.startswith("segika-") or re.search(r"\b(sgk|segika|mali musavir\w*)\b", bolge.sade(" ".join(hucreler)))
                grup["segika" if sgk else "istoc-thoptan"].append(kayit)
    sgk_tek = birlestir(grup["segika"])
    for ad, satirlar in grup.items():
        plan = []
        tek = sgk_tek if ad == "segika" else birlestir(satirlar)
        say[ad + " tekrar"] = len(satirlar) - len(tek)
        if ad == "istoc-thoptan":
            ayrilan = ayir(tek, sgk_tek)
            say["Segika ile ortak olduğu için ayrılan"] = len(tek) - len(ayrilan)
            tek = ayrilan
        for kayit in tek:
            if not kayit["telefon"] and not kayit["eposta"]:
                say["Geçerli iletişim yok"] += 1
                continue
            isim = kayit.get("ad") or kayit.get("kurum")
            if not isim:
                say["Ad yok"] += 1
                continue
            etiket = " ".join(dict.fromkeys(kayit["etiket"]))
            il = bolge.il_adi(kayit.get("sehir"))
            ilce = kayit.get("ilce")
            merkez = kayit.get("is_merkezi")
            bulunan = bolge.merkez_bul(merkez, il) if merkez else None
            if bulunan and not segment.uyumlu(bulunan, kayit.get("sehir"), ilce):
                merkez = None
            yer, hata = bolge.duzelt(il, ilce, merkez)
            if hata:
                yer = {"sehir": bolge.il_adi(kayit.get("sehir"))}
            sonuc, _ = segment.hesapla(
                dict(
                    sp_segment_kaynak=etiket,
                    job_title=kayit.get("gorev"),
                    organization=kayit.get("kurum") or isim,
                    phone=";".join(kayit["telefon"]),
                    email=";".join(kayit["eposta"]),
                    **bolge.frappe_alanlari(yer),
                )
            )
            # Plan yeni adayın kaynak yazımını taşır. Anahtarı plan_farki üretir.
            if sonuc.get("unvan"):
                sonuc["unvan"] = kayit["gorev"]
            incele = inceleme_gerekir(kayit)
            say[ad + " inceleme"] += int(incele)
            plan.append(
                [
                    "|".join(dict.fromkeys(kayit["telefon"])),
                    "|".join(dict.fromkeys(kayit["eposta"])),
                    isim[:100],
                    kayit.get("kurum", "")[:100],
                    *(sonuc.get(alan, "") for alan in (*bolge.ALANLAR, *segment.ALANLAR)),
                    "1" if incele else "0",
                ]
            )
        say[ad + " tekil"] = len(plan)
        hedef = cikti / f"{ad}-eksik-alan-plani.csv"
        yaz(hedef, segment.PLAN_BASLIK, plan)
        if sum(1 for _ in segment.plan_oku(hedef.read_bytes())) != len(plan):
            raise ValueError("Planın satır sayısı değişti.")
        olcumler.append(f"\n## {ad}\n\n| Alan | Dolu | Dolu oranı | Boş | Boş oranı |\n| --- | ---: | ---: | ---: | ---: |\n")
        for sira, alan in enumerate(segment.PLAN_BASLIK[:-1]):
            dolu = sum(bool(kayit[sira]) for kayit in plan)
            bos = len(plan) - dolu
            oran = 100 / len(plan) if plan else 0
            olcumler.append(f"| {alan} | {dolu} | %{dolu * oran:.2f} | {bos} | %{bos * oran:.2f} |\n")
    ozet = "".join(f"- {ad} {sayi}\n" for ad, sayi in sorted(say.items()))
    (cikti / "ozet.md").write_text(ozet + "".join(olcumler), encoding="utf8")
    print(dict(say))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("ham", type=Path)
    parser.add_argument("cikti", type=Path)
    os.umask(0o077)
    args = parser.parse_args()
    calistir(args.ham, args.cikti)
