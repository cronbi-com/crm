"""E-posta şablonu. Teklif belgesi `teklif_belgesi.py` dosyasındadır. Saf işlevler: aynı girdi aynı çıktıyı verir.

E-posta gövdesi `cronbi-com/segikaraca` deposundaki `src/lib/eposta-sablonu.ts` dosyasından uyarlandı
(MIT lisansı). Ön yüzün örnek API'sindeki `crmEpostaSablonu.ts` dosyasıyla aynı çıktıyı verir.
Kurallar aynıdır: tek tablo, satır içi stil, en az 16 piksel yazı. `<style>`, `<script>` ve `class` yoktur.
Kullanıcının yazdığı her metin HTML'e kaçışlanarak girer.

Hazır metinler `veri/eposta.json` dosyasındadır.
"""

import json
import os
import re
from functools import lru_cache

KLASOR = os.path.join(os.path.dirname(__file__), "veri")

RENK = {
    "zemin": "#f5f7f5",
    "yuzey": "#ffffff",
    "kart": "#eef3f1",
    "nane": "#d7f2e1",
    "murekkep": "#0f2326",
    "soluk": "#4a5a5c",
    "yesil": "#126a36",
    "bag": "#0b6f6c",
    "cizgi": "#d9e2df",
}
YAZI = "font-family:Roboto,Arial,Helvetica,sans-serif"
ANA_DUGME = "Ücretsiz deneyin"
GOVDE = f"font-size:16px;line-height:26px;color:{RENK['murekkep']}"
YAN_BOSLUK = f"border-left:24px solid {RENK['yuzey']};border-right:24px solid {RENK['yuzey']}"


@lru_cache(maxsize=1)
def veri() -> dict:
    """Hazır metinler: kitleler, kartlar, ürün tanıtımları ve iletişim bilgisi."""
    with open(os.path.join(KLASOR, "eposta.json"), encoding="utf-8") as dosya:
        return json.load(dosya)


def t(metin) -> str:
    return re.sub(r"\s+", " ", metin or "").strip()


def paragraflar(metin: str) -> list[str]:
    return [p for p in (t(parca) for parca in re.split(r"\n+", metin or "")) if p]


def kacis(metin) -> str:
    return (
        str(metin)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def selam(ad: str) -> str:
    return f"Sayın {t(ad)}," if t(ad) else "Sayın Yetkili,"


def alici_satirlari(alici: dict) -> list[str]:
    ek = ", ".join(x for x in (t(alici.get("unvan")), t(alici.get("firma"))) if x)
    return [x for x in (t(alici.get("ad")), ek) if x] if ek else []


def firma_cumlesi(firma: str) -> str:
    return f"Bu notu {t(firma)} için hazırladık." if t(firma) else "Bu notu sizin için hazırladık."


def imza(gonderen: dict, kurum: str = "Segika") -> list[str]:
    ad = t(gonderen.get("ad"))
    satirlar = [ad, t(gonderen.get("unvan"))] if ad else []
    return [x for x in (*satirlar, t(gonderen.get("telefon")), t(kurum)) if x]


def secilen_kartlar(g: dict) -> list[dict]:
    kartlar = [k for kod in g["kartlar"] for k in veri()["kartlar"] if k["kod"] == kod]
    return kartlar[: veri()["en_cok_kart"]]


def secilen_urunler(g: dict) -> list[dict]:
    return [u for kod in g["urunler"] for u in veri()["urunler"] if u["kod"] == kod]


def satir(ic: str, stil: str, ek: str = "") -> str:
    return f'<tr><td{ek} style="{YAZI};{stil}">{ic}</td></tr>'


def bag(adres: str, yazi: str) -> str:
    return f'<a href="{kacis(adres)}" style="color:{RENK["bag"]};text-decoration:underline">{yazi}</a>'


def kutu(satirlar: list[tuple[str, str]], renk: str, bolum: str, alt: int) -> str:
    """Renkli kutu: art arda gelen satırlar. Son satır alttaki beyaz boşluğu taşır."""
    parcalar = []
    for sira, (ic, stil) in enumerate(satirlar):
        alt_bosluk = f";border-bottom:{alt}px solid {RENK['yuzey']}" if sira == len(satirlar) - 1 else ""
        bolum_eki = f' data-bolum="{bolum}"' if sira == 0 else ""
        parcalar.append(
            satir(ic, f"{stil};background-color:{renk};{YAN_BOSLUK}{alt_bosluk}", f' bgcolor="{renk}"{bolum_eki}')
        )
    return "".join(parcalar)


def teklif_html(g: dict) -> str:
    teklif = g.get("teklif")
    if not teklif:
        return ""
    satirlar = [
        (
            "Teklifin özeti",
            f"font-size:16px;line-height:24px;font-weight:bold;color:{RENK['yesil']};padding:16px 20px 4px",
        ),
        *((kacis(s), f"{GOVDE};padding:0 20px 4px") for s in teklif["satirlar"]),
        (
            kacis(teklif["toplam"]),
            f"font-size:18px;line-height:26px;font-weight:bold;color:{RENK['murekkep']};"
            f"padding:4px 20px {'4px' if teklif.get('gecerlilik') else '16px'}",
        ),
    ]
    if teklif.get("gecerlilik"):
        satirlar.append(
            (kacis(teklif["gecerlilik"]), f"{GOVDE};padding:0 20px {'4px' if teklif.get('baglanti') else '16px'}")
        )
    if teklif.get("baglanti"):
        # Teklifin web bağlantısı. Bağlantı yoksa satır yazılmaz.
        satirlar.append((bag(teklif["baglanti"], "Teklifi tarayıcınızda açın"), f"{GOVDE};padding:4px 20px 16px"))
    return kutu(satirlar, RENK["nane"], "teklif", 16)


def kart_html(g: dict) -> str:
    parcalar = []
    for k in secilen_kartlar(g):
        satirlar = [
            (
                kacis(k["baslik"]),
                f"font-size:18px;line-height:26px;font-weight:bold;color:{RENK['murekkep']};padding:16px 20px 4px",
            ),
            (
                kacis(k["metin"]),
                f"font-size:16px;line-height:25px;color:{RENK['murekkep']};"
                f"padding:0 20px {'8px' if k.get('sayi_cumlesi') else '16px'}",
            ),
        ]
        if k.get("sayi_cumlesi"):
            satirlar.append(
                (
                    kacis(k["sayi_cumlesi"]),
                    f"font-size:16px;line-height:25px;font-weight:bold;color:{RENK['yesil']};padding:0 20px 16px",
                )
            )
        parcalar.append(kutu(satirlar, RENK["kart"], "kart", 12))
    return "".join(parcalar)


def urun_html(g: dict) -> str:
    secilen = secilen_urunler(g)
    if not secilen:
        return ""
    baslik = satir(
        "Segika ile yapabilecekleriniz",
        f"font-size:18px;line-height:26px;font-weight:bold;color:{RENK['murekkep']};padding:16px 24px 8px",
    )
    return baslik + "".join(
        satir(
            bag(u["adres"], "<strong>" + kacis(u["ad"]) + "</strong>") + "<br>" + kacis(u["ozet"]),
            f"{GOVDE};padding:0 24px 12px",
            ' data-bolum="urun"',
        )
        for u in secilen
    )


def dugme_html() -> str:
    return satir(
        f'<a href="{veri()["kayit_adresi"]}" style="display:inline-block;{YAZI};background-color:{RENK["yesil"]};'
        "color:#ffffff;border-radius:5px;padding:13px 26px;font-size:16px;line-height:22px;font-weight:bold;"
        f'text-decoration:none">{ANA_DUGME}</a>',
        "font-size:16px;line-height:22px;padding:12px 24px 20px",
    )


def alt_html(g: dict) -> str:
    v = veri()
    iletisim = v["iletisim"]
    kucuk = f"font-size:16px;line-height:25px;color:{RENK['soluk']}"
    sayi_var = any(k.get("sayi_cumlesi") for k in secilen_kartlar(g))
    site_yazi = v["site_adresi"].replace("https://", "")
    adres = ", ".join(iletisim["adres"])
    eposta_bagi = f"mailto:{iletisim['eposta']}"
    return (
        satir(
            bag(f"{v['site_adresi']}/", site_yazi) + "".join(f" &nbsp; {bag(s['adres'], s['ad'])}" for s in v["sosyal"]),
            f"{kucuk};padding:20px 24px 8px;border-top:1px solid {RENK['cizgi']}",
        )
        + satir(
            f"Segika, {kacis(adres)}<br>{bag(iletisim['telefon_baglantisi'], iletisim['telefon'])}"
            f" &nbsp; {bag(eposta_bagi, iletisim['eposta'])}",
            f"{kucuk};padding:0 24px 8px",
        )
        + (satir(kacis(v["olcek_kaynagi"]), f"{kucuk};padding:0 24px 8px") if sayi_var else "")
        + satir(
            f"Bu e-postaları almak istemiyorsanız {bag(eposta_bagi, 'bize yazın')}.",
            f"{kucuk};padding:0 24px 24px",
        )
    )


def eposta_tablosu(g: dict) -> str:
    """E-postanın gövdesi: tek tablo. Frappe e-postayı gönderirken bu tabloyu kendi kabına koyar."""
    v = veri()
    ust = alici_satirlari(g["alici"])
    girisler = [
        *([v["talep_tesekkuru"]] if g.get("talep") else []),
        *paragraflar(g["giris"]),
        *([] if g.get("teklif") else [firma_cumlesi(g["alici"].get("firma"))]),
    ]
    ic = (
        satir(
            f'<a href="{v["site_adresi"]}/" style="text-decoration:none"><img src="{v["logo_adresi"]}" width="150" '
            f'height="45" alt="Segika" style="display:block;border:0;width:150px;height:auto;{YAZI};font-size:22px;'
            f'font-weight:bold;color:{RENK["murekkep"]}"></a>',
            f"padding:24px 24px 16px;border-bottom:1px solid {RENK['cizgi']}",
        )
        + (
            satir(
                "<br>".join(kacis(s) for s in ust),
                f"font-size:16px;line-height:25px;color:{RENK['soluk']};padding:20px 24px 0",
            )
            if ust
            else ""
        )
        + satir(kacis(selam(g["alici"].get("ad"))), f"{GOVDE};font-weight:bold;padding:20px 24px 8px")
        + "".join(satir(kacis(p), f"{GOVDE};padding:0 24px 12px") for p in girisler)
        + teklif_html(g)
        + kart_html(g)
        + urun_html(g)
        + ("" if g.get("teklif") else dugme_html())
        + "".join(satir(kacis(p), f"{GOVDE};padding:0 24px 12px") for p in paragraflar(g["kapanis"]))
        + satir("<br>".join(kacis(s) for s in imza(g["gonderen"])), f"{GOVDE};padding:4px 24px 24px")
        + alt_html(g)
    )
    return (
        f'<table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" '
        f'bgcolor="{RENK["yuzey"]}" style="width:100%;max-width:600px;margin:0 auto;border-collapse:separate;'
        f'border-spacing:0;background-color:{RENK["yuzey"]}">{ic}</table>'
    )


def eposta_html(g: dict) -> str:
    """E-postanın tam HTML belgesi."""
    return (
        '<!doctype html>\n<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" '
        f'content="width=device-width, initial-scale=1"><title>{kacis(t(g["konu"]))}</title></head>'
        f'<body style="margin:0;padding:0;background-color:{RENK["zemin"]}">{eposta_tablosu(g)}</body></html>'
    )


def eposta_metni(g: dict) -> str:
    """E-postanın düz metin sürümü."""
    v = veri()
    iletisim = v["iletisim"]
    teklif = g.get("teklif")
    urunler = [f"{u['ad']}\n{u['ozet']}\n{u['adres']}" for u in secilen_urunler(g)]
    if teklif:
        ozet = "\n".join(
            x
            for x in (
                "Teklifin özeti",
                *teklif["satirlar"],
                teklif["toplam"],
                teklif.get("gecerlilik") or "",
                f"Teklifi tarayıcınızda açın: {teklif['baglanti']}" if teklif.get("baglanti") else "",
            )
            if x
        )
    else:
        ozet = firma_cumlesi(g["alici"].get("firma"))
    bloklar = [
        "\n".join(alici_satirlari(g["alici"])),
        selam(g["alici"].get("ad")),
        v["talep_tesekkuru"] if g.get("talep") else "",
        *paragraflar(g["giris"]),
        ozet,
        *("\n".join(x for x in (k["baslik"], k["metin"], k.get("sayi_cumlesi")) if x) for k in secilen_kartlar(g)),
        *(["Segika ile yapabilecekleriniz", *urunler] if urunler else []),
        "" if teklif else f"{ANA_DUGME}\n{v['kayit_adresi']}",
        *paragraflar(g["kapanis"]),
        "\n".join(imza(g["gonderen"])),
        "\n".join(
            ["--", f"{v['site_adresi']}/", f"Segika, {', '.join(iletisim['adres'])}", iletisim["telefon"], iletisim["eposta"]]
        ),
        f"Bu e-postaları almak istemiyorsanız bize yazın: {iletisim['eposta']}",
    ]
    return "\n\n".join(b for b in bloklar if b) + "\n"

