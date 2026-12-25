"""E-posta şablonu. Teklif belgesi `teklif_belgesi.py` dosyasındadır. Saf işlevler: aynı girdi aynı çıktıyı verir.

E-posta gövdesi `cronbi-com/segika-web` deposundaki `src/lib/eposta-sablonu.ts` dosyasından uyarlandı
(MIT lisansı). Ön yüzün örnek API'sindeki `crmEpostaSablonu.ts` dosyasıyla aynı çıktıyı verir.
Kurallar aynıdır: tek tablo, satır içi stil, en az 16 piksel yazı. `<style>`, `<script>` ve `class` yoktur.
Kullanıcının yazdığı her metin HTML'e kaçışlanarak girer.

Hazır metinler projeye aittir. Segika'nın metni `veri/eposta.json`, iStoc'un metni `veri/istoc/eposta.json` dosyasındadır.
Hangi projenin metninin kullanılacağını girdideki `proje` alanı söyler.

Projenin tasarımı da aynı dosyadadır: `renk` renkleri, `tasarim` yazı tipini, sloganı, üst çizgiyi, düğmenin köşesini
ve bölümlerin sırasını değiştirir. Dosyada olmayan değer Segika'nın değeridir.
iStoc'un tasarımı Thoptan ve iStoc için onaylanan e-posta hazırlama sayfasından alındı.
"""

import datetime
import json
import os
import re
from functools import lru_cache
from urllib.parse import urlsplit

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
AYLAR = ("Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık")
GUNLER = ("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")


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
    """Projenin renkleri ve yazı tipi. Projenin dosyasında olmayan değer ortak değerdir."""
    v = girdinin_verisi(g)
    return {**RENK, "yazi": v.get("tasarim", {}).get("yazi_tipi", YAZI), **v.get("renk", {})}


def tasarim(g: dict) -> dict:
    """Projenin tasarım farkları. Projenin dosyasında yoksa boştur ve ortak tasarım kullanılır."""
    return girdinin_verisi(g).get("tasarim", {})


def govde(r: dict) -> str:
    return f"font-size:16px;line-height:26px;color:{r['murekkep']}"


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


def selam(ad: str, bos: str = "Sayın Yetkili,") -> str:
    return f"Sayın {t(ad)}," if t(ad) else bos


def guvenli_baglanti(adres) -> str:
    """Yalnız https bağlantısı kabul edilir. Öteki değer boş döner."""
    adres = t(adres)
    try:
        parca = urlsplit(adres)
    except ValueError:
        return ""
    return adres if parca.scheme == "https" and parca.hostname and " " not in adres else ""


def randevu_metni(tarih, saat="") -> str:
    """Örnek: "23 Aralık 2026 Çarşamba günü, saat 14:30". Gün takvimde yoksa boş döner."""
    try:
        gun = datetime.date.fromisoformat(t(tarih))
    except ValueError:
        return ""
    metin = f"{gun.day} {AYLAR[gun.month - 1]} {gun.year} {GUNLER[gun.weekday()]} günü"
    return f"{metin}, saat {t(saat)}" if t(saat) else metin


def selamlama(g: dict) -> str:
    return selam(g["alici"].get("ad"), tasarim(g).get("bos_selam", "Sayın Yetkili,"))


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


def satir(r: dict, ic: str, stil: str, ek: str = "") -> str:
    return f'<tr><td{ek} style="{r["yazi"]};{stil}">{ic}</td></tr>'


def bag(adres: str, yazi: str, renk: str) -> str:
    return f'<a href="{kacis(adres)}" style="color:{renk};text-decoration:underline">{yazi}</a>'


def kutu(r: dict, satirlar: list[tuple[str, str]], renk: str, bolum: str, alt: int) -> str:
    """Renkli kutu: art arda gelen satırlar. Son satır alttaki beyaz boşluğu taşır."""
    yan_bosluk = f"border-left:24px solid {r['yuzey']};border-right:24px solid {r['yuzey']}"
    parcalar = []
    for sira, (ic, stil) in enumerate(satirlar):
        alt_bosluk = f";border-bottom:{alt}px solid {r['yuzey']}" if sira == len(satirlar) - 1 else ""
        bolum_eki = f' data-bolum="{bolum}"' if sira == 0 else ""
        parcalar.append(
            satir(r, ic, f"{stil};background-color:{renk};{yan_bosluk}{alt_bosluk}", f' bgcolor="{renk}"{bolum_eki}')
        )
    return "".join(parcalar)


def teklif_html(g: dict) -> str:
    teklif = g.get("teklif")
    if not teklif:
        return ""
    r = renkler(g)
    satirlar = [
        ("Teklifin özeti", f"font-size:16px;line-height:24px;font-weight:bold;color:{r['yesil']};padding:16px 20px 4px"),
        *((kacis(s), f"{govde(r)};padding:0 20px 4px") for s in teklif["satirlar"]),
        (
            kacis(teklif["toplam"]),
            f"font-size:18px;line-height:26px;font-weight:bold;color:{r['murekkep']};"
            f"padding:4px 20px {'4px' if teklif.get('gecerlilik') else '16px'}",
        ),
    ]
    if teklif.get("gecerlilik"):
        satirlar.append(
            (kacis(teklif["gecerlilik"]), f"{govde(r)};padding:0 20px {'4px' if teklif.get('baglanti') else '16px'}")
        )
    if teklif.get("baglanti"):
        # Teklifin web bağlantısı. Bağlantı yoksa satır yazılmaz.
        satirlar.append((bag(teklif["baglanti"], "Teklifi tarayıcınızda açın", r["bag"]), f"{govde(r)};padding:4px 20px 16px"))
    return kutu(r, satirlar, r["nane"], "teklif", 16)


def randevu_satirlari(g: dict) -> list[str]:
    """Görüşmenin zamanı, türü ve bağlantısı. Gün yoksa liste boştur."""
    randevu = g.get("randevu") or {}
    zaman = randevu_metni(randevu.get("tarih"), randevu.get("saat"))
    return [zaman, t(randevu.get("tur")), guvenli_baglanti(randevu.get("baglanti"))] if zaman else []


def randevu_html(g: dict) -> str:
    if not randevu_satirlari(g):
        return ""
    r = renkler(g)
    zaman, tur, baglanti = randevu_satirlari(g)
    satirlar = [
        ("Görüşme zamanı", f"font-size:16px;line-height:24px;font-weight:bold;color:{r['yesil']};padding:16px 20px 4px"),
        (kacis(zaman), f"font-size:18px;line-height:26px;font-weight:bold;color:{r['murekkep']};padding:0 20px"),
    ]
    if tur:
        satirlar.append((kacis(tur), f"{govde(r)};padding:4px 20px 0"))
    if baglanti:
        satirlar.append((bag(baglanti, "Görüşme bağlantısını açın", r["bag"]), f"{govde(r)};padding:4px 20px 0"))
    ic, stil = satirlar[-1]
    satirlar[-1] = (ic, f"{stil};padding-bottom:16px")
    bosluk = satir(r, "&nbsp;", "font-size:16px;line-height:8px;padding:0")
    return bosluk + kutu(r, satirlar, r["nane"], "randevu", 16)


def kart_html(g: dict) -> str:
    parcalar, r = [], renkler(g)
    for k in secilen_kartlar(g):
        satirlar = [
            (
                kacis(k["baslik"]),
                f"font-size:18px;line-height:26px;font-weight:bold;color:{r['murekkep']};padding:16px 20px 4px",
            ),
            (
                kacis(k["metin"]),
                f"font-size:16px;line-height:25px;color:{r['murekkep']};"
                f"padding:0 20px {'8px' if k.get('sayi_cumlesi') else '16px'}",
            ),
        ]
        if k.get("sayi_cumlesi"):
            satirlar.append((kacis(k["sayi_cumlesi"]), f"font-size:16px;line-height:25px;font-weight:bold;color:{r['yesil']};padding:0 20px 16px"))
        parcalar.append(kutu(r, satirlar, r["kart"], "kart", 12))
    return "".join(parcalar)


def urun_basligi(g: dict) -> str:
    return girdinin_verisi(g).get("urun_basligi", "Segika ile yapabilecekleriniz")


def urun_html(g: dict) -> str:
    secilen = secilen_urunler(g)
    if not secilen:
        return ""
    r = renkler(g)
    baslik = satir(r, kacis(urun_basligi(g)), f"font-size:18px;line-height:26px;font-weight:bold;color:{r['murekkep']};padding:16px 24px 8px")
    return baslik + "".join(
        satir(
            r,
            bag(u["adres"], "<strong>" + kacis(u["ad"]) + "</strong>", r["bag"]) + "<br>" + kacis(u["ozet"]),
            f"{govde(r)};padding:0 24px 12px",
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
    r, bicim = renkler(g), tasarim(g)
    yazi, adres = dugme(g)
    kose = bicim.get("dugme_kosesi", 5)
    ikinci = bicim.get("ikinci_baglanti")
    ana = satir(
        r,
        f'<a href="{adres}" style="display:inline-block;{r["yazi"]};background-color:{r["yesil"]};'
        f"color:#ffffff;{f'border-radius:{kose}px;' if kose else ''}padding:13px 26px;font-size:16px;line-height:22px;font-weight:bold;"
        f'text-decoration:none">{kacis(yazi)}</a>',
        f"font-size:16px;line-height:22px;padding:12px 24px {'12px' if ikinci else '20px'}",
    )
    if not ikinci:
        return ana
    return ana + satir(
        r, bag(ikinci["adres"], kacis(ikinci["ad"]), r["bag"]), f"{govde(r)};font-weight:bold;padding:0 24px 20px"
    )


def baslik_bilgisi(g: dict) -> dict:
    """E-postanın üstündeki logo ve imzadaki marka. Teklif e-postası teklif belgesinin markasını taşır."""
    v, bicim = girdinin_verisi(g), tasarim(g)
    ortak = {
        "marka": v.get("marka", "Segika"),
        "logo_adresi": v["logo_adresi"],
        "logo_olcusu": v.get("logo_olcusu", LOGO_OLCUSU),
        "site_adresi": v["site_adresi"],
    }
    return ortak if g.get("teklif") else {**ortak, **bicim.get("tanitim_basligi", {})}


def imza_satirlari(g: dict) -> list[str]:
    satirlar = imza(g["gonderen"], baslik_bilgisi(g)["marka"])
    eposta = t(g["gonderen"].get("eposta"))
    if tasarim(g).get("imzada_eposta") and eposta:
        # Adres kurum adından önce yazılır.
        satirlar.insert(len(satirlar) - 1, eposta)
    return satirlar


def imza_html(g: dict) -> str:
    r, eposta = renkler(g), t(g["gonderen"].get("eposta"))
    return "<br>".join(bag(f"mailto:{s}", kacis(s), r["bag"]) if s == eposta else kacis(s) for s in imza_satirlari(g))


def slogan_html(g: dict) -> str:
    """Logonun altındaki slogan ve kalın çizgi. Sloganı olmayan projede ve teklif e-postasında satır yoktur."""
    slogan, r = tasarim(g).get("slogan"), renkler(g)
    if not slogan or g.get("teklif"):
        return ""
    return satir(
        r,
        f'<a href="{kacis(slogan["adres"])}" style="color:{r["bag"]};text-decoration:none">{kacis(slogan["metin"])}</a>',
        f"font-size:16px;line-height:24px;font-weight:bold;color:{r['bag']};padding:0 24px 16px;"
        f"border-bottom:{tasarim(g)['ust_cizgi']}",
        ' data-bolum="slogan"',
    )


def kapanis_ve_dugme(g: dict) -> str:
    """Kapanış metni ve düğme. Sırayı projenin tasarımı seçer. Teklif e-postasında düğme yoktur."""
    r = renkler(g)
    kapanis = "".join(satir(r, kacis(p), f"{govde(r)};padding:0 24px 12px") for p in paragraflar(g["kapanis"]))
    dugmeler = "" if g.get("teklif") else dugme_html(g)
    return kapanis + dugmeler if tasarim(g).get("kapanis_dugmeden_once") else dugmeler + kapanis


def kunye(v: dict) -> str:
    """Alt satırdaki kurum adı ve adresi."""
    return ", ".join([v["iletisim"].get("unvan") or v.get("marka", "Segika"), *v["iletisim"]["adres"]])


def alt_html(g: dict) -> str:
    v, r = girdinin_verisi(g), renkler(g)
    iletisim = v["iletisim"]
    kucuk = f"font-size:16px;line-height:25px;color:{r['soluk']}"
    sayi_var = any(k.get("sayi_cumlesi") for k in secilen_kartlar(g))
    site_yazi = v["site_adresi"].replace("https://", "")
    telefon = f"{bag(iletisim['telefon_baglantisi'], iletisim['telefon'], r['bag'])} &nbsp; " if iletisim.get("telefon") else ""
    eposta_bagi = f"mailto:{iletisim['eposta']}"
    return (
        satir(
            r,
            bag(f"{v['site_adresi']}/", site_yazi, r["bag"]) + "".join(f" &nbsp; {bag(s['adres'], s['ad'], r['bag'])}" for s in v["sosyal"]),
            f"{kucuk};padding:20px 24px 8px;border-top:1px solid {r['cizgi']}",
        )
        + satir(r, f"{kacis(kunye(v))}<br>{telefon}{bag(eposta_bagi, iletisim['eposta'], r['bag'])}", f"{kucuk};padding:0 24px 8px")
        + (satir(r, kacis(v.get("olcek_kaynagi", "")), f"{kucuk};padding:0 24px 8px") if sayi_var else "")
        + satir(r, f"Bu e-postaları almak istemiyorsanız {bag(eposta_bagi, 'bize yazın', r['bag'])}.", f"{kucuk};padding:0 24px 24px")
    )


def eposta_tablosu(g: dict) -> str:
    """E-postanın gövdesi: tek tablo. Frappe e-postayı gönderirken bu tabloyu kendi kabına koyar."""
    v, r, bicim, baslik = girdinin_verisi(g), renkler(g), tasarim(g), baslik_bilgisi(g)
    en, boy = baslik["logo_olcusu"]
    ust = alici_satirlari(g["alici"])
    girisler = [
        *([v["talep_tesekkuru"]] if g.get("talep") else []),
        *paragraflar(g["giris"]),
        *([] if g.get("teklif") else [firma_cumlesi(g["alici"].get("firma"))]),
    ]
    slogan = slogan_html(g)
    ust_cizgi = f"16px;border-bottom:{bicim.get('ust_cizgi') or '1px solid ' + r['cizgi']}"
    ic = (
        satir(
            r,
            f'<a href="{baslik["site_adresi"]}/" style="text-decoration:none"><img src="{baslik["logo_adresi"]}" width="{en}" '
            f'height="{boy}" alt="{kacis(baslik["marka"])}" style="display:block;border:0;width:{en}px;height:auto;{r["yazi"]};font-size:22px;'
            f'font-weight:bold;color:{r["murekkep"]}"></a>',
            f"padding:24px 24px {'8px' if slogan else ust_cizgi}",
        )
        + slogan
        + (
            satir(
                r,
                "<br>".join(kacis(s) for s in ust),
                f"font-size:16px;line-height:25px;color:{r['soluk']};padding:20px 24px 0",
            )
            if ust
            else ""
        )
        + satir(r, kacis(selamlama(g)), f"{govde(r)};font-weight:bold;padding:20px 24px 8px")
        + "".join(satir(r, kacis(p), f"{govde(r)};padding:0 24px 12px") for p in girisler)
        + randevu_html(g)
        + teklif_html(g)
        + kart_html(g)
        + urun_html(g)
        + kapanis_ve_dugme(g)
        + satir(r, imza_html(g), f"{govde(r)};padding:4px 24px 24px")
        + alt_html(g)
    )
    return (
        f'<table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" '
        f'bgcolor="{r["yuzey"]}" style="width:100%;max-width:600px;margin:0 auto;border-collapse:separate;'
        f'border-spacing:0;background-color:{r["yuzey"]}">{ic}</table>'
    )


def eposta_html(g: dict) -> str:
    """E-postanın tam HTML belgesi."""
    return (
        '<!doctype html>\n<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" '
        f'content="width=device-width, initial-scale=1"><title>{kacis(t(g["konu"]))}</title></head>'
        f'<body style="margin:0;padding:0;background-color:{renkler(g)["zemin"]}">{eposta_tablosu(g)}</body></html>'
    )


def eposta_metni(g: dict) -> str:
    """E-postanın düz metin sürümü."""
    v = girdinin_verisi(g)
    bicim, iletisim = tasarim(g), v["iletisim"]
    teklif = g.get("teklif")
    slogan, ikinci = bicim.get("slogan"), bicim.get("ikinci_baglanti")
    kapanis = paragraflar(g["kapanis"])
    dugmeler = [] if teklif else ["\n".join(dugme(g)), f"{ikinci['ad']}\n{ikinci['adres']}" if ikinci else ""]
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
    randevu = [x for x in randevu_satirlari(g) if x]
    bloklar = [
        slogan["metin"] if slogan and not teklif else "",
        "\n".join(alici_satirlari(g["alici"])),
        selamlama(g),
        v["talep_tesekkuru"] if g.get("talep") else "",
        *paragraflar(g["giris"]),
        ozet,
        "\n".join(["Görüşme zamanı", *randevu]) if randevu else "",
        *("\n".join(x for x in (k["baslik"], k["metin"], k.get("sayi_cumlesi")) if x) for k in secilen_kartlar(g)),
        *([urun_basligi(g), *urunler] if urunler else []),
        *([*kapanis, *dugmeler] if bicim.get("kapanis_dugmeden_once") else [*dugmeler, *kapanis]),
        "\n".join(imza_satirlari(g)),
        "\n".join(x for x in ("--", f"{v['site_adresi']}/", kunye(v), iletisim.get("telefon"), iletisim["eposta"]) if x),
        f"Bu e-postaları almak istemiyorsanız bize yazın: {iletisim['eposta']}",
    ]
    return "\n\n".join(b for b in bloklar if b) + "\n"

