"""E-posta şablonu. Teklif belgesi `teklif_belgesi.py` dosyasındadır. Saf işlevler: aynı girdi aynı çıktıyı verir.

E-posta gövdesi `cronbi-com/segikaraca` deposundaki `src/lib/eposta-sablonu.ts` dosyasından uyarlandı
(MIT lisansı). Ön yüzün örnek API'sindeki `crmEpostaSablonu.ts` dosyasıyla aynı çıktıyı verir.
Kurallar aynıdır: tek tablo, satır içi stil, en az 16 piksel yazı. `<style>`, `<script>` ve `class` yoktur.
Kullanıcının yazdığı her metin HTML'e kaçışlanarak girer.

Hazır metinler projeye aittir. Segika'nın metni `veri/eposta.json`, iStoc'un metni `veri/istoc/eposta.json` dosyasındadır.
Hangi projenin metninin kullanılacağını girdideki `proje` alanı söyler.
"""

import json
import os
import re
from functools import lru_cache

KLASOR = os.path.join(os.path.dirname(__file__), "veri")
# Metin dosyaları `veri` klasörünün kökünde duran proje. Öteki projelerin dosyaları kendi adlarındaki klasördedir.
KOK_PROJE = "segika"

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
LOGO_OLCUSU = (150, 45)
GOVDE = f"font-size:16px;line-height:26px;color:{RENK['murekkep']}"
YAN_BOSLUK = f"border-left:24px solid {RENK['yuzey']};border-right:24px solid {RENK['yuzey']}"


def proje_dosyasi(proje: str, ad: str) -> str:
    return os.path.join(KLASOR, ad) if proje == KOK_PROJE else os.path.join(KLASOR, proje, ad)


@lru_cache(maxsize=None)
def veri(proje: str = KOK_PROJE) -> dict:
    """Projenin hazır metinleri: kitleler, kartlar, ürün tanıtımları ve iletişim bilgisi."""
    with open(proje_dosyasi(proje, "eposta.json"), encoding="utf-8") as dosya:
        return json.load(dosya)


def girdinin_verisi(g: dict) -> dict:
    return veri(g.get("proje") or KOK_PROJE)


def marka(proje: str = KOK_PROJE) -> str:
    return veri(proje).get("marka", "Segika")


def renkler(g: dict) -> dict:
    """Projenin renkleri. Projenin dosyasında olmayan renk ortak renktir."""
    return {**RENK, **girdinin_verisi(g).get("renk", {})}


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


def imza(gonderen: dict, kurum: str) -> list[str]:
    ad = t(gonderen.get("ad"))
    satirlar = [ad, t(gonderen.get("unvan"))] if ad else []
    return [x for x in (*satirlar, t(gonderen.get("telefon")), t(kurum)) if x]


def secilen_kartlar(g: dict) -> list[dict]:
    v = girdinin_verisi(g)
    kartlar = [k for kod in g["kartlar"] for k in v["kartlar"] if k["kod"] == kod]
    return kartlar[: v["en_cok_kart"]]


def secilen_urunler(g: dict) -> list[dict]:
    return [u for kod in g["urunler"] for u in girdinin_verisi(g)["urunler"] if u["kod"] == kod]


def satir(ic: str, stil: str, ek: str = "") -> str:
    return f'<tr><td{ek} style="{YAZI};{stil}">{ic}</td></tr>'


def bag(adres: str, yazi: str, renk: str) -> str:
    return f'<a href="{kacis(adres)}" style="color:{renk};text-decoration:underline">{yazi}</a>'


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
    r = renkler(g)
    satirlar = [
        ("Teklifin özeti", f"font-size:16px;line-height:24px;font-weight:bold;color:{r['yesil']};padding:16px 20px 4px"),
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
        satirlar.append((bag(teklif["baglanti"], "Teklifi tarayıcınızda açın", r["bag"]), f"{GOVDE};padding:4px 20px 16px"))
    return kutu(satirlar, r["nane"], "teklif", 16)


def kart_html(g: dict) -> str:
    parcalar, r = [], renkler(g)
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
            satirlar.append((kacis(k["sayi_cumlesi"]), f"font-size:16px;line-height:25px;font-weight:bold;color:{r['yesil']};padding:0 20px 16px"))
        parcalar.append(kutu(satirlar, r["kart"], "kart", 12))
    return "".join(parcalar)


def urun_basligi(g: dict) -> str:
    return girdinin_verisi(g).get("urun_basligi", "Segika ile yapabilecekleriniz")


def urun_html(g: dict) -> str:
    secilen = secilen_urunler(g)
    if not secilen:
        return ""
    r = renkler(g)
    baslik = satir(kacis(urun_basligi(g)), f"font-size:18px;line-height:26px;font-weight:bold;color:{RENK['murekkep']};padding:16px 24px 8px")
    return baslik + "".join(
        satir(
            bag(u["adres"], "<strong>" + kacis(u["ad"]) + "</strong>", r["bag"]) + "<br>" + kacis(u["ozet"]),
            f"{GOVDE};padding:0 24px 12px",
            ' data-bolum="urun"',
        )
        for u in secilen
    )


def dugme(g: dict) -> tuple[str, str]:
    """Düğmenin yazısı ve adresi. Kitlenin kendi düğmesi varsa o kullanılır."""
    v = girdinin_verisi(g)
    kitle = next((k for k in v["kitleler"] if k["kod"] == g.get("kitle")), {})
    return kitle.get("ana_dugme") or v.get("ana_dugme", ANA_DUGME), kitle.get("dugme_adresi") or v["kayit_adresi"]


def dugme_html(g: dict) -> str:
    r = renkler(g)
    yazi, adres = dugme(g)
    return satir(
        f'<a href="{adres}" style="display:inline-block;{YAZI};background-color:{r["yesil"]};'
        "color:#ffffff;border-radius:5px;padding:13px 26px;font-size:16px;line-height:22px;font-weight:bold;"
        f'text-decoration:none">{kacis(yazi)}</a>',
        "font-size:16px;line-height:22px;padding:12px 24px 20px",
    )


def kunye(v: dict) -> str:
    """Alt satırdaki kurum adı ve adresi."""
    return ", ".join([v["iletisim"].get("unvan") or v.get("marka", "Segika"), *v["iletisim"]["adres"]])


def alt_html(g: dict) -> str:
    v, r = girdinin_verisi(g), renkler(g)
    iletisim = v["iletisim"]
    kucuk = f"font-size:16px;line-height:25px;color:{RENK['soluk']}"
    sayi_var = any(k.get("sayi_cumlesi") for k in secilen_kartlar(g))
    site_yazi = v["site_adresi"].replace("https://", "")
    telefon = f"{bag(iletisim['telefon_baglantisi'], iletisim['telefon'], r['bag'])} &nbsp; " if iletisim.get("telefon") else ""
    eposta_bagi = f"mailto:{iletisim['eposta']}"
    return (
        satir(
            bag(f"{v['site_adresi']}/", site_yazi, r["bag"]) + "".join(f" &nbsp; {bag(s['adres'], s['ad'], r['bag'])}" for s in v["sosyal"]),
            f"{kucuk};padding:20px 24px 8px;border-top:1px solid {RENK['cizgi']}",
        )
        + satir(f"{kacis(kunye(v))}<br>{telefon}{bag(eposta_bagi, iletisim['eposta'], r['bag'])}", f"{kucuk};padding:0 24px 8px")
        + (satir(kacis(v.get("olcek_kaynagi", "")), f"{kucuk};padding:0 24px 8px") if sayi_var else "")
        + satir(f"Bu e-postaları almak istemiyorsanız {bag(eposta_bagi, 'bize yazın', r['bag'])}.", f"{kucuk};padding:0 24px 24px")
    )


def eposta_tablosu(g: dict) -> str:
    """E-postanın gövdesi: tek tablo. Frappe e-postayı gönderirken bu tabloyu kendi kabına koyar."""
    v = girdinin_verisi(g)
    kurum = v.get("marka", "Segika")
    en, boy = v.get("logo_olcusu", LOGO_OLCUSU)
    ust = alici_satirlari(g["alici"])
    girisler = [
        *([v["talep_tesekkuru"]] if g.get("talep") else []),
        *paragraflar(g["giris"]),
        *([] if g.get("teklif") else [firma_cumlesi(g["alici"].get("firma"))]),
    ]
    ic = (
        satir(
            f'<a href="{v["site_adresi"]}/" style="text-decoration:none"><img src="{v["logo_adresi"]}" width="{en}" '
            f'height="{boy}" alt="{kacis(kurum)}" style="display:block;border:0;width:{en}px;height:auto;{YAZI};font-size:22px;'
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
        + ("" if g.get("teklif") else dugme_html(g))
        + "".join(satir(kacis(p), f"{GOVDE};padding:0 24px 12px") for p in paragraflar(g["kapanis"]))
        + satir("<br>".join(kacis(s) for s in imza(g["gonderen"], kurum)), f"{GOVDE};padding:4px 24px 24px")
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
    v = girdinin_verisi(g)
    kurum = v.get("marka", "Segika")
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
        *([urun_basligi(g), *urunler] if urunler else []),
        "" if teklif else "\n".join(dugme(g)),
        *paragraflar(g["kapanis"]),
        "\n".join(imza(g["gonderen"], kurum)),
        "\n".join(x for x in ("--", f"{v['site_adresi']}/", kunye(v), iletisim.get("telefon"), iletisim["eposta"]) if x),
        f"Bu e-postaları almak istemiyorsanız bize yazın: {iletisim['eposta']}",
    ]
    return "\n\n".join(b for b in bloklar if b) + "\n"

