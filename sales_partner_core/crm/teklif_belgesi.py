"""Teklif belgesi. Dikey A4 sayfalardan oluşur ve PDF olarak basılır.

Ön yüzün örnek API'sindeki `crmTeklifBelgesi.ts` dosyasıyla aynı çıktıyı verir. Çıktı bayt bayt aynıdır.
Eşliği `veri/sablon_eslik.json` dosyası ve `test_sablon_cikti_ornek_api_ile_birebir_aynidir` testi denetler.

Tasarım kuralları:
- Her yazı en az 16 pikseldir.
- Yerleşim tabloyla ve mutlak konumla kurulur. PDF aracı eskidir: flex ve grid tanımaz.
- Renkler ve yazı tipi burada sabittir. PDF aracı CSS değişkeni tanımaz.
- Belgenin metinleri, logosu ve renkleri projeye aittir. Segika'nınkiler `veri`, öteki projelerinki kendi adlarındaki klasördedir.
- Yazı tipi ve logo belgeye gömülür. PDF üretilirken ağdan dosya istenmez.
- Kullanıcının yazdığı her metin HTML'e kaçışlanarak girer.

Saf işlevdir: aynı girdi aynı çıktıyı verir.
"""

import base64
import json
import os
from functools import lru_cache

from sales_partner_core.crm.eposta_sablonu import KLASOR, KOK_PROJE, kacis, marka, proje_dosyasi, selam, t

YAZI_TIPI_KLASORU = os.path.join(KLASOR, "yazi-tipi")
# Temel Latin harfleri `RobotoA`, genişletilmiş Latin harfleri `RobotoB` ailesindedir. Türkçe harfler ikincidedir.
YAZI_TIPI_DOSYALARI = (
    ("RobotoA", 400, "roboto-latin-400-normal.woff"),
    ("RobotoA", 700, "roboto-latin-700-normal.woff"),
    ("RobotoB", 400, "roboto-latin-ext-400-normal.woff"),
    ("RobotoB", 700, "roboto-latin-ext-700-normal.woff"),
)

R = {
    "gece": "#10272a",
    "gece2": "#183538",
    "murekkep": "#0f2326",
    "soluk": "#4a5a5c",
    "gece_yazi": "#e9f4f0",
    "gece_soluk": "#a9c2bd",
    "yesil": "#126a36",
    "canli": "#2cbc63",
    "nane": "#d7f2e1",
    "zemin": "#f5f7f5",
    "yuzey": "#ffffff",
    "cizgi": "#d9e2df",
}

INCE = 'font-family:"RobotoA","RobotoB","DejaVu Sans",Arial,sans-serif;font-weight:400'
KALIN = 'font-family:"RobotoA","RobotoB","DejaVu Sans",Arial,sans-serif;font-weight:700'
ISKONTO_BASLIGI = "İskonto"
BASLIKLAR = ("Ürün", "Miktar", "Birim fiyat", ISKONTO_BASLIGI, "KDV", "Toplam")


def _gomulu(dosya_yolu: str) -> str:
    with open(dosya_yolu, "rb") as dosya:
        return base64.b64encode(dosya.read()).decode("ascii")


@lru_cache(maxsize=None)
def sablon(proje: str = KOK_PROJE) -> dict:
    """Projenin belge metinleri: başlık, giriş, sayılar, özellikler ve adımlar."""
    with open(proje_dosyasi(proje, "teklif_sablonu.json"), encoding="utf-8") as dosya:
        return json.load(dosya)


def renkler(proje: str = KOK_PROJE) -> dict:
    """Projenin renkleri. Projenin dosyasında olmayan renk ortak renktir."""
    return {**R, **sablon(proje).get("renk", {})}


@lru_cache(maxsize=None)
def logo_verisi(proje: str = KOK_PROJE) -> str:
    """Projenin logosunun belgeye gömülen hâli."""
    return "data:image/png;base64," + _gomulu(proje_dosyasi(proje, f"{proje}-logo.png"))


def logo(proje: str, stil_eki: str = "", resim_eki: str = "") -> str:
    return f'<div class="logo"{stil_eki}><img src="{logo_verisi(proje)}" alt="{kacis(marka(proje))}"{resim_eki}></div>'


@lru_cache(maxsize=1)
def yazi_tipi_css() -> str:
    """Roboto yazı tipinin belgeye gömülen `@font-face` kuralları."""
    return "".join(
        f'@font-face{{font-family:"{aile}";font-style:normal;font-weight:{agirlik};'
        f'src:url(data:font/woff;base64,{_gomulu(os.path.join(YAZI_TIPI_KLASORU, dosya))}) format("woff")}}'
        for aile, agirlik, dosya in YAZI_TIPI_DOSYALARI
    )


@lru_cache(maxsize=None)
def stil(proje: str = KOK_PROJE) -> str:
    """Belgenin stilleri. Sınıf adları kısadır, çünkü belge her önizlemede sunucudan gelir."""
    r = renkler(proje)
    return f"""{yazi_tipi_css()}
html,body{{margin:0;padding:0}}
html{{background:{r["zemin"]}}}
body{{{INCE};font-size:16px;line-height:26px;color:{r["murekkep"]};background:{r["zemin"]}}}
.s{{position:relative;width:210mm;height:297mm;overflow:hidden;page-break-after:always;background:{r["zemin"]}}}
.a{{position:relative;width:210mm;min-height:296mm;background:{r["zemin"]};page-break-after:always}}
.son{{page-break-after:auto}}
.ic{{padding:18mm 18mm 0 18mm}}
.k{{{KALIN}}}
h1,h2,h3,p,ul,ol{{margin:0;padding:0}}
.logo{{display:inline-block;background:{r["yuzey"]};padding:5mm 7mm;border-radius:3mm}}
.logo img{{display:block;width:42mm;height:auto;border:0}}
.v{{display:inline-block;background:{r["canli"]};color:{r["gece"]};padding:1mm 4mm 2mm 4mm;border-radius:2mm}}
.d1{{position:absolute;right:-38mm;top:-38mm;width:130mm;height:130mm;border-radius:65mm;background:{r["nane"]}}}
.d2{{position:absolute;right:24mm;top:74mm;width:22mm;height:22mm;border-radius:14mm;border:2.5mm solid {r["canli"]}}}
.d3{{position:absolute;right:-22mm;bottom:-22mm;width:90mm;height:90mm;border-radius:45mm;background:{r["gece2"]}}}
.bant{{position:absolute;left:0;right:0;bottom:0;height:92mm;background:{r["gece"]};color:{r["gece_yazi"]};overflow:hidden}}
.yan{{position:absolute;left:0;top:0;bottom:0;width:74mm;background:{r["gece"]};color:{r["gece_yazi"]};overflow:hidden}}
.sag{{margin-left:74mm;padding:18mm 14mm 0 10mm}}
.bar{{background:{r["gece"]};color:{r["canli"]};padding:4mm 6mm;{KALIN};font-size:30px;line-height:38px}}
table{{border-collapse:collapse;border-spacing:0}}
.bilgi{{width:100%;margin-top:6mm}}
.bilgi td{{padding:0 0 2mm 0;vertical-align:middle;font-size:16px;line-height:24px}}
.bilgi .e{{width:39mm;color:{r["soluk"]}}}
.bilgi .d{{background:{r["yuzey"]};padding:2.2mm 4mm;{KALIN};font-size:16px}}
.kart{{background:{r["yuzey"]};border-radius:3mm;padding:5mm 6mm}}
.koyu{{background:{r["gece"]};color:{r["gece_yazi"]}}}
.ist{{width:100%;margin-top:3mm}}
.ist td{{width:50%;vertical-align:top;padding:0 0 4mm 0}}
.sayi{{{KALIN};font-size:27px;line-height:34px;color:{r["yesil"]}}}
.ist .kart{{min-height:27mm;padding:4mm 6mm}}
.oz{{width:100%;margin-top:6mm}}
.oz td{{width:50%;vertical-align:top;padding:0 0 4mm 0}}
.oz .kart{{min-height:28mm;padding:4mm 6mm}}
.no{{{KALIN};font-size:26px;line-height:32px;color:{r["canli"]}}}
.kalem{{width:100%;margin-top:5mm;background:{r["yuzey"]}}}
.kalem th,.kalem td{{padding:3mm 2.5mm;white-space:nowrap;font-size:16px;line-height:24px;text-align:right;vertical-align:top;border-bottom:0.3mm solid {r["cizgi"]}}}
.kalem th{{{KALIN};background:{r["gece"]};color:{r["gece_yazi"]};border-bottom:0}}
.kalem .u{{text-align:left;white-space:normal}}
.kalem tr.c td{{background:{r["zemin"]}}}
.top{{width:100%;margin-top:5mm;page-break-inside:avoid}}
.top td{{vertical-align:top}}
.tut td{{padding:1.5mm 0;font-size:16px;line-height:24px}}
.gt{{background:{r["gece"]};color:{r["gece_yazi"]};border-radius:3mm;padding:5mm 6mm;margin-top:3mm}}
.gt .t{{{KALIN};font-size:36px;line-height:44px;color:{r["canli"]}}}
.m li{{margin:0 0 2mm 6mm;font-size:16px;line-height:25px}}
.ad{{width:100%;margin-top:3mm;page-break-inside:avoid}}
.ad td{{width:25%;vertical-align:top;padding-right:4mm}}
.alt{{margin-top:8mm;padding-top:5mm;border-top:0.3mm solid {r["cizgi"]};font-size:16px;line-height:24px;color:{r["soluk"]}}}
.b2{{{KALIN};font-size:30px;line-height:38px;color:{r["murekkep"]}}}
.b3{{{KALIN};font-size:19px;line-height:26px}}
.kucuk{{font-size:16px;line-height:24px;color:{r["soluk"]}}}
.kaynak{{font-size:16px;line-height:22px;color:{r["soluk"]};margin-top:2mm}}
"""


def kucuk_logo(proje: str) -> str:
    return logo(proje, ' style="padding:4mm 5mm"', ' style="width:34mm"')


def iki(sayi: int) -> str:
    return str(sayi).zfill(2)


def sayi_metni(sayi) -> str:
    """Sayıyı yazar. Tam sayı ondalık kısım olmadan yazılır: 2,0 sayısı "2" olur."""
    if isinstance(sayi, float) and sayi.is_integer():
        return str(int(sayi))
    return str(sayi)


def _yoksa(deger, yedek: str) -> str:
    """Değer yoksa yedeği döner. Boş metin değer sayılır."""
    return yedek if deger is None else deger


def ikili(hucreler: list[str]) -> str:
    """İki sütunlu tablo satırları kurar. Tek kalan hücrenin yanı boş kalır."""
    satirlar = []
    for i in range(0, len(hucreler), 2):
        sol = hucreler[i]
        sag = hucreler[i + 1] if i + 1 < len(hucreler) else ""
        satirlar.append(f'<tr><td style="padding-right:3mm">{sol}</td><td style="padding-left:3mm">{sag}</td></tr>')
    return "".join(satirlar)


def kapak(b: dict, s: dict, proje: str) -> str:
    r = renkler(proje)
    firma = t(b["alici"].get("firma"))
    hitap = f"{firma} için hazırlandı." if firma else "Sizin için hazırlandı."
    return f"""<div class="s" data-sayfa="kapak">
<div class="d1"></div><div class="d2"></div>
<div class="ic">
{logo(proje)}
<p class="kucuk" style="margin-top:8mm">Teklif numarası: {kacis(b["kod"])}</p>
<h1 class="k" style="margin-top:34mm;font-size:58px;line-height:70px;color:{r["murekkep"]}">{"<br>".join(kacis(x) for x in s["baslik"])}<br><span class="v">{kacis(s["vurgu"])}</span></h1>
<p style="margin-top:12mm;font-size:24px;line-height:34px">{kacis(hitap)}</p>
</div>
<div class="bant"><div class="d3"></div>
<div style="position:relative;padding:14mm 18mm 0 18mm">
<p class="k" style="font-size:30px;line-height:40px;color:{r["gece_yazi"]}">“{kacis(s["slogan"])}”</p>
<p style="margin-top:10mm;font-size:18px;line-height:28px;color:{r["gece_soluk"]}">{kacis(b["tarih"])}<br>{kacis(_yoksa(b.get("gecerlilik"), "Geçerlilik günü belirtilmedi."))}<br>Hazırlayan: {kacis(b["gonderen"]["ad"])}</p>
</div></div>
</div>"""


def ozet(b: dict, s: dict, proje: str) -> str:
    r = renkler(proje)
    firma = t(b["alici"].get("firma"))
    toplamlar = b["toplamlar"]
    satirlar = [
        ("Firma", firma or "Belirtilmedi"),
        ("Yetkili", t(b["alici"].get("ad")) or "Sayın Yetkili"),
        ("Teklif günü", b["tarih"]),
        ("Geçerlilik süresi", _yoksa(b.get("gecerlilik_suresi"), "Belirtilmedi")),
        ("Son geçerlilik günü", _yoksa(b.get("gecerlilik_gunu"), "Belirtilmedi")),
        ("Teklif numarası", b["kod"]),
        ("Genel toplam", toplamlar[-1][1] if toplamlar else ""),
        ("Hazırlayan", b["gonderen"]["ad"]),
    ]
    bilgi = "".join(
        f'<tr><td class="e">{kacis(e)}</td><td><div class="d">{kacis(d)}</div></td></tr>' for e, d in satirlar
    )
    neden = s.get("neden_basligi", "Neden Segika?")
    istatistikler = ikili(
        [
            f'<div class="kart"><p class="sayi">{kacis(i["deger"])}</p>'
            f'<p style="font-size:16px;line-height:24px">{kacis(i["aciklama"])}</p></div>'
            for i in s["istatistikler"]
        ]
    )
    return f"""<div class="s" data-sayfa="ozet">
<div class="yan"><div class="d3"></div>
<div style="position:relative;padding:18mm 9mm 0 12mm">
{kucuk_logo(proje)}
<p class="k" style="margin-top:22mm;font-size:24px;line-height:32px;color:{r["canli"]}">FİYAT TEKLİFİ</p>
<p class="k" style="margin-top:4mm;font-size:20px;line-height:28px">{kacis(firma or "Size özel")}</p>
<p style="margin-top:14mm;font-size:17px;line-height:27px;color:{r["gece_yazi"]}">{"<br><br>".join(kacis(x) for x in s["giris"])}</p>
</div></div>
<div class="sag">
<p class="b2">Size özel</p>
<div class="bar" style="margin-top:2mm">Fiyat teklifimiz</div>
<p class="k" style="margin-top:8mm;font-size:19px;line-height:28px">{kacis(selam(b["alici"].get("ad")))}</p>
<table class="bilgi" style="margin-top:4mm">{bilgi}</table>
<p class="b3" style="margin-top:5mm">{kacis(neden)}</p>
<table class="ist">{istatistikler}</table>
<p class="kaynak">{kacis(s["istatistik_kaynagi"])}</p>
</div>
</div>"""


def ozellikler(s: dict, proje: str) -> str:
    r = renkler(proje)
    kartlar = []
    for i, o in enumerate(s["ozellikler"]):
        ilk_kart = i == 0
        canli = f' style="color:{r["canli"]}"' if ilk_kart else ""
        acik = f";color:{r['gece_yazi']}" if ilk_kart else ""
        kartlar.append(
            f'<div class="kart{" koyu" if ilk_kart else ""}"><p class="no">{iki(i + 1)}</p>'
            f'<p class="b3"{canli}>{kacis(o["baslik"])}</p>'
            f'<p style="font-size:16px;line-height:24px{acik}">{kacis(o["metin"])}</p></div>'
        )
    ilk, *kalan = s["ozellik_basligi"].split(" ")
    return f"""<div class="s" data-sayfa="ozellikler">
<div class="ic" style="padding-top:14mm">
{kucuk_logo(proje)}
<h2 class="k" style="margin-top:7mm;font-size:36px;line-height:46px"><span class="v">{kacis(ilk)}</span> {kacis(" ".join(kalan))}</h2>
<table class="oz">{ikili(kartlar)}</table>
</div>
</div>"""


def hesap(b: dict, s: dict, proje: str) -> str:
    # Teklifte iskonto var mı? Çağıran toplam iskonto tutarına bakar. Alan verilmezse iskonto var sayılır.
    # İskonto yoksa iskonto sütunu çizilmez. Çağıran toplamlara da iskonto satırı koymaz.
    iskonto_var = b.get("iskonto_var") is not False
    basliklar = [ad for ad in BASLIKLAR if iskonto_var or ad != ISKONTO_BASLIGI]
    toplamlar = b["toplamlar"]
    ara_satirlar = toplamlar[:-1]
    genel = toplamlar[-1] if toplamlar else None
    maddeler = [*([b["gecerlilik"]] if b.get("gecerlilik") else []), *b["kosullar"]]
    baslik_satiri = "".join(
        '<th scope="col"' + (' class="u"' if i == 0 else "") + f">{ad}</th>" for i, ad in enumerate(basliklar)
    )
    kalemler = "".join(
        "<tr"
        + (' class="c"' if i % 2 == 1 else "")
        + f'><td class="u"><span class="k">{kacis(k["ad"])}</span>'
        + "".join(f"<br>✓ {kacis(o)}" for o in k.get("ozellikler") or [])
        + f'</td><td>{sayi_metni(k["miktar"])}</td><td>{kacis(k["birim"])}</td>'
        + (f'<td>{kacis(k["iskonto"])}</td>' if iskonto_var else "")
        + f'<td>{kacis(k["kdv"])}</td><td class="k">{kacis(k["toplam"])}</td></tr>'
        for i, k in enumerate(b["kalemler"])
    )
    tutarlar = "".join(
        f'<tr><td>{kacis(ad)}</td><td style="text-align:right">{kacis(deger)}</td></tr>' for ad, deger in ara_satirlar
    )
    adimlar = "".join(
        f'<td><p class="no">{iki(i + 1)}</p><p class="b3">{kacis(a["baslik"])}</p>'
        f'<p style="font-size:16px;line-height:24px">{kacis(a["metin"])}</p></td>'
        for i, a in enumerate(s["adimlar"])
    )
    gonderen = b["gonderen"]
    imza = "<br>".join(kacis(x) for x in (gonderen.get("unvan"), gonderen.get("eposta"), gonderen.get("telefon")) if x)
    firma = b["firma"]
    firma_satirlari = "<br>".join(
        kacis(x) for x in (*firma.get("adres", []), firma.get("telefon"), firma.get("site")) if x
    )
    return f"""<div class="a son" data-sayfa="hesap">
<div class="ic" style="padding-top:11mm;padding-bottom:4mm">
{kucuk_logo(proje)}
<h2 class="k" style="margin-top:6mm;font-size:36px;line-height:46px">Teklifin <span class="v">hesabı</span></h2>
<table class="kalem">
<thead><tr>{baslik_satiri}</tr></thead>
<tbody>{kalemler}</tbody>
</table>
<table class="top"><tr>
<td style="width:52%;padding-right:8mm">
<p class="b3">Koşullar</p>
<ul class="m" style="margin-top:2mm">{"".join(f"<li>{kacis(m)}</li>" for m in maddeler)}</ul>
</td>
<td style="width:48%">
<table class="tut" style="width:100%">{tutarlar}</table>
<div class="gt"><p style="font-size:17px;line-height:26px">{kacis(genel[0] if genel else "Genel toplam")}</p><p class="t">{kacis(genel[1] if genel else "")}</p></div>
</td>
</tr></table>
<p class="b3" style="margin-top:5mm">Nasıl başlarız?</p>
<table class="ad"><tr>{adimlar}</tr></table>
<table class="top" style="margin-top:4mm"><tr>
<td style="width:52%;padding-right:8mm">
<p style="font-size:16px;line-height:25px">{kacis(s["kapanis"])}</p>
<p style="margin-top:3mm;font-size:16px;line-height:25px">Saygılarımızla</p>
<p class="b3" style="margin-top:1mm">{kacis(gonderen["ad"])}</p>
<p style="font-size:16px;line-height:25px">{imza}</p>
</td>
<td style="width:48%"><div class="kart"><p class="b3">{kacis(firma["ad"])}</p><p style="font-size:16px;line-height:25px">{firma_satirlari}</p></div></td>
</tr></table>
</div>
</div>"""


def teklif_belgesi(b: dict) -> str:
    """Teklif belgesinin tam HTML'i: kapak, özet, özellikler ve hesap sayfaları.

    Hesap sayfası uzun teklifte kendiliğinden ikinci sayfaya taşar.
    `b["sablon"]` verilirse hazır metinler oradan okunur.
    """
    proje = b.get("proje") or KOK_PROJE
    s = b.get("sablon") or sablon(proje)
    return f"""<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{kacis(b["kod"])}</title><style>{stil(proje)}</style></head>
<body>{kapak(b, s, proje)}{ozet(b, s, proje)}{ozellikler(s, proje)}{hesap(b, s, proje)}</body></html>"""
