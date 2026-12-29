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
import re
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


HITAP = r"(?:[Ss]ay[ıi]n|SAYIN)[ ]+"
# "Sayın Yetkili" ve benzeri genel hitap. Aynı paragrafta yazı sürebilir.
GENEL_HITAP = re.compile(HITAP + r"(?:(?:[Yy]etkili|[İi]lgili)(?:ler)?|YETKİLİ(?:LER)?|İLGİLİ(?:LER)?)(?:[ ]*[,:.!][ ]*|$)")
# Tek başına duran hitap satırı: "Sayın Ayşe Korkmaz,".
OZEL_HITAP = re.compile(HITAP + r"[^,.:!?]{1,80},$")


def tek_hitap(giris: list[str] | None, ad: str) -> tuple[list[str], str]:
    """Kapak yazısını ve sayfanın tek hitabını döner. Kişi biliniyorsa hitap onun adıdır.

    Kişi bilinmiyorsa satışçının yazdığı özel hitap kalır. O da yoksa "Sayın Yetkili," yazılır.
    Satışçının hitap dışındaki yazısı değişmez.
    """
    if not giris:
        return [], selam(ad)
    ilk, *kalan = giris
    ilk = ilk.strip()
    if OZEL_HITAP.fullmatch(ilk) and not GENEL_HITAP.fullmatch(ilk):
        return (kalan, selam(ad)) if t(ad) else (giris, "")
    yeni = GENEL_HITAP.sub("", ilk, count=1) if GENEL_HITAP.match(ilk) else None
    if yeni is None:
        return giris, selam(ad)
    if yeni:
        yeni = {"i": "İ", "ı": "I"}.get(yeni[0], yeni[0].upper()) + yeni[1:]
    return [x for x in (yeni, *kalan) if x], selam(ad)


def ozet(b: dict, s: dict, proje: str) -> str:
    r = renkler(proje)
    firma = t(b["alici"].get("firma"))
    toplamlar = b["toplamlar"]
    giris, hitap = tek_hitap(b.get("giris"), b["alici"].get("ad"))
    satirlar = [
        ("Firma", firma or "Belirtilmedi"),
        ("Yetkili", t(b["alici"].get("ad")) or ("Sayın Yetkili" if hitap else "Belirtilmedi")),
        ("Teklif günü", b["tarih"]),
        ("Geçerlilik süresi", _yoksa(b.get("gecerlilik_suresi"), "Belirtilmedi")),
        ("Son geçerlilik günü", _yoksa(b.get("gecerlilik_gunu"), "Belirtilmedi")),
        ("Teklif numarası", b["kod"]),
        ("Paket seçeneği", f"{len(b['paketler'])} paket") if b.get("paketler") else ("Genel toplam", toplamlar[-1][1] if toplamlar else ""),
        ("Hazırlayan", b["gonderen"]["ad"]),
    ]
    bilgi = "".join(
        f'<tr><td class="e">{kacis(e)}</td><td><div class="d">{kacis(d)}</div></td></tr>' for e, d in satirlar
    )
    neden = s.get("neden_basligi", "Neden Segika?")
    # Teklife özel kapak yazısı ortak yazıdan uzun olabilir. En uzun yazı da yan panele sığar.
    giris_bicimi = "margin-top:3mm;font-size:16px;line-height:21px" if giris else "margin-top:14mm;font-size:17px;line-height:27px"
    hitap_satiri = f'<p class="k" style="margin-top:8mm;font-size:19px;line-height:28px">{kacis(hitap)}</p>\n' if hitap else ""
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
<p style="{giris_bicimi};color:{r["gece_yazi"]}">{"<br><br>".join(kacis(x) for x in giris or s["giris"])}</p>
</div></div>
<div class="sag">
<p class="b2">Size özel</p>
<div class="bar" style="margin-top:2mm">Fiyat teklifimiz</div>
{hitap_satiri}<table class="bilgi" style="margin-top:4mm">{bilgi}</table>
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


# --- Paketli teklifin sayfaları ------------------------------------------------------
#
# PDF motoru bir sayfa taşınca yeni sayfaya logo, üst boşluk ve zemin koymaz. Bu yüzden paketli belgeyi biz böleriz.
# Yükseklikler CSS pikselidir ve biraz bol tutulur. `crmTeklifBelgesi.ts` aynı hesabı yapar.
SAYFA_PAYI = 960
PAKET_BASLIGI_BOYU = 120
# Zemin kâğıdın alt kenarına kadar iner.
TAM_BOY = ' style="min-height:297mm"'


def satir_sayisi(metin: str, en_cok_harf: int) -> int:
    """Metnin kaç satır tutacağı. Satır yalnız kelime arasından bölünür."""
    satir, dolu = 1, 0
    for kelime in metin.split(" "):
        boy = len(kelime)
        if dolu and dolu + 1 + boy > en_cok_harf:
            satir, dolu = satir + 1, boy
        else:
            dolu += boy + (1 if dolu else 0)
    return satir


def _paket_basligi_boyu(p: dict) -> int:
    return 61 + max(30, 26 * satir_sayisi(p["ad"], 26) + sum(24 * satir_sayisi(n, 34) for n in p["notlar"]))


def _ozellik_satirlari(p: dict) -> list[list[str]]:
    return [p["ozellikler"][i : i + 2] for i in range(0, len(p["ozellikler"]), 2)]


def _ozellik_boyu(satir: list[str]) -> int:
    return 24 * max(satir_sayisi(f"✓ {o}", 30) for o in satir)


def paket_karti(p: dict, r: dict, ozellik_satirlari: list[list[str]], devam: bool = False) -> str:
    """Bir paket: adı, kapsamı, KDV hariç fiyatı ve iki sütunda özellikleri."""
    ozellik = [[f'<p style="font-size:16px;line-height:24px">✓ {kacis(o)}</p>' for o in satir] for satir in ozellik_satirlari]
    satirlar = "".join(
        f'<tr><td style="width:50%;vertical-align:top;padding-right:4mm">{satir[0]}</td>'
        f'<td style="width:50%;vertical-align:top">{satir[1] if len(satir) > 1 else ""}</td></tr>'
        for satir in ozellik
    )
    notlar = "".join(f'<p class="kucuk">{kacis(n)}</p>' for n in p["notlar"])
    return (
        f'<div class="kart" style="margin-top:4mm;page-break-inside:avoid"{"" if devam else " data-paket=" + chr(34) * 2}><table style="width:100%"><tr>'
        f'<td style="vertical-align:top;padding-right:6mm"><p class="b3">{kacis(p["ad"])}{" (devamı)" if devam else ""}</p>{notlar}</td>'
        f'<td style="vertical-align:top;text-align:right;white-space:nowrap"><p class="k" style="font-size:24px;line-height:30px;color:{r["yesil"]}">{kacis(p["fiyat"])}</p></td>'
        "</tr></table>"
        + (f'<table style="width:100%;margin-top:2mm">{satirlar}</table>' if satirlar else "")
        + "</div>"
    )


def paket_sayfalari(paketler: list[dict], maddeler: list[str], bitis: str, bitis_boyu: int, r: dict) -> list[str]:
    """Paketleri, koşulları ve belgenin son bölümünü sayfalara böler. Her öğe bir sayfanın içidir."""
    sayfalar = [
        """<h2 class="k" style="margin-top:6mm;font-size:36px;line-height:46px">Paket <span class="v">seçenekleri</span></h2>
<p style="margin-top:2mm">Paketler birbirinin seçeneğidir. Birini seçersiniz.</p>
"""
    ]
    dolu = PAKET_BASLIGI_BOYU
    for p in paketler:
        satirlar = _ozellik_satirlari(p)
        baslik = _paket_basligi_boyu(p)
        boy = baslik + sum(_ozellik_boyu(x) for x in satirlar)
        yeni_sayfada_sigar = boy <= SAYFA_PAYI
        if dolu + boy > SAYFA_PAYI and yeni_sayfada_sigar and dolu > PAKET_BASLIGI_BOYU:
            sayfalar.append("")
            dolu = 0
        if dolu + boy <= SAYFA_PAYI:
            sayfalar[-1] += paket_karti(p, r, satirlar)
            dolu += boy
            continue
        # Kart bir sayfaya sığmıyor. Özellikler sığdığı yerden bölünür.
        devam = False
        while satirlar or not devam:
            if dolu + baslik + (_ozellik_boyu(satirlar[0]) if satirlar else 0) > SAYFA_PAYI and dolu:
                sayfalar.append("")
                dolu = 0
            parca = []
            dolu += baslik
            while satirlar and (not parca or dolu + _ozellik_boyu(satirlar[0]) <= SAYFA_PAYI):
                dolu += _ozellik_boyu(satirlar[0])
                parca.append(satirlar.pop(0))
            sayfalar[-1] += paket_karti(p, r, parca, devam)
            devam = True
    madde_boylari = [8 + 25 * satir_sayisi(m, 68) for m in maddeler]
    kosul_boyu = 53 + sum(madde_boylari)
    if dolu + kosul_boyu + bitis_boyu > SAYFA_PAYI:
        sayfalar.append("")
        dolu = 0
    parca, ilk = [], True
    for i, m in enumerate(maddeler):
        # Uzun koşul listesi de sığdığı yerden bölünür.
        if parca and dolu + 53 + madde_boylari[i] > SAYFA_PAYI:
            sayfalar[-1] += _kosul_listesi(parca, ilk)
            sayfalar.append("")
            parca, ilk, dolu = [], False, 0
        parca.append(f"<li>{kacis(m)}</li>")
        dolu += madde_boylari[i]
    sayfalar[-1] += _kosul_listesi(parca, ilk)
    if dolu + 53 + bitis_boyu > SAYFA_PAYI:
        sayfalar.append("")
    sayfalar[-1] += bitis
    return sayfalar


def _kosul_listesi(maddeler: list[str], ilk: bool) -> str:
    baslik = '<p class="b3">Koşullar</p>\n' if ilk else ""
    return f"""
<div style="margin-top:5mm;page-break-inside:avoid">{baslik}<ul class="m" style="margin-top:2mm">{"".join(maddeler)}</ul></div>
"""


def hesap(b: dict, s: dict, proje: str) -> str:
    r = renkler(proje)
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
        + (f'<br>{kacis(k["kapsam"])}' if k.get("kapsam") else "")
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
    madde_satirlari = "".join(f"<li>{kacis(m)}</li>" for m in maddeler)
    bitis = f"""<p class="b3" style="margin-top:5mm">Nasıl başlarız?</p>
<table class="ad"><tr>{adimlar}</tr></table>
<table class="top" style="margin-top:4mm"><tr>
<td style="width:52%;padding-right:8mm">
<p style="font-size:16px;line-height:25px">{kacis(s["kapanis"])}</p>
<p style="margin-top:3mm;font-size:16px;line-height:25px">Saygılarımızla</p>
<p class="b3" style="margin-top:1mm">{kacis(gonderen["ad"])}</p>
<p style="font-size:16px;line-height:25px">{imza}</p>
</td>
<td style="width:48%"><div class="kart"><p class="b3">{kacis(firma["ad"])}</p><p style="font-size:16px;line-height:25px">{firma_satirlari}</p></div></td>
</tr></table>"""
    if b.get("paketler"):
        bitis_boyu = (
            71
            + max(32 + 26 * satir_sayisi(a["baslik"], 14) + 24 * satir_sayisi(a["metin"], 17) for a in s["adimlar"])
            + max(
                66 + 25 * satir_sayisi(s["kapanis"], 34) + 25 * (imza.count("<br>") + 1),
                64 + 25 * (firma_satirlari.count("<br>") + 1),
            )
        )
        sayfalar = paket_sayfalari(b["paketler"], maddeler, bitis, bitis_boyu, r)
        return "".join(
            hesap_sayfasi(icerik, proje, "hesap" if i == 0 else "hesap-devam", i == len(sayfalar) - 1, TAM_BOY)
            for i, icerik in enumerate(sayfalar)
        )
    tablo = f"""<h2 class="k" style="margin-top:6mm;font-size:36px;line-height:46px">Teklifin <span class="v">hesabı</span></h2>
<table class="kalem">
<thead><tr>{baslik_satiri}</tr></thead>
<tbody>{kalemler}</tbody>
</table>
<table class="top"><tr>
<td style="width:52%;padding-right:8mm">
<p class="b3">Koşullar</p>
<ul class="m" style="margin-top:2mm">{madde_satirlari}</ul>
</td>
<td style="width:48%">
<table class="tut" style="width:100%">{tutarlar}</table>
<div class="gt"><p style="font-size:17px;line-height:26px">{kacis(genel[0] if genel else "Genel toplam")}</p><p class="t">{kacis(genel[1] if genel else "")}</p></div>
</td>
</tr></table>"""
    return hesap_sayfasi(f"{tablo}\n{bitis}", proje, "hesap", True)


def hesap_sayfasi(icerik: str, proje: str, ad: str, son: bool, ek: str = "") -> str:
    """Logosu, üst boşluğu ve zemini olan bir sayfa."""
    return f"""<div class="a{" son" if son else ""}" data-sayfa="{ad}"{ek}>
<div class="ic" style="padding-top:11mm;padding-bottom:4mm">
{kucuk_logo(proje)}
{icerik}
</div>
</div>"""


def onay_ekli(belge_html: str, onay: dict | None, proje: str = KOK_PROJE) -> str:
    """Kabul edilen teklifin çıktısı: saklanan belge ve sonuna eklenen onay sayfası. Saklanan belge değişmez.

    `onay` iki cümle taşır: `cumle` onayın gününü, `paket` seçilen paketi yazar.
    """
    if not onay:
        return belge_html
    cumleler = [c for c in (onay.get("paket"), onay["cumle"]) if c]
    satirlar = "".join(f'<p class="b3" style="margin-top:3mm">{kacis(c)}</p>' for c in cumleler)
    icerik = f"""<h2 class="k" style="margin-top:6mm;font-size:36px;line-height:46px">Onay <span class="v">bilgisi</span></h2>
<div class="kart" style="margin-top:6mm;padding-top:2mm">{satirlar}</div>
<p style="margin-top:4mm">Bu sayfa teklif kabul edildikten sonra eklendi. Önceki sayfalar kabul edilen belgedir.</p>"""
    sayfa = hesap_sayfasi(icerik, proje, "onay", True, ' style="min-height:297mm;page-break-before:always"')
    govde, kapanis, son = belge_html.rpartition("</body>")
    return f"{govde}{sayfa}{kapanis}{son}" if kapanis else belge_html + sayfa


def teklif_belgesi(b: dict) -> str:
    """Teklif belgesinin tam HTML'i: kapak, özet, özellikler ve hesap sayfaları.

    Tek toplamlı uzun teklifte hesap kendiliğinden ikinci sayfaya taşar. Paketli belgeyi `paket_sayfalari` böler.
    `b["sablon"]` verilirse hazır metinler oradan okunur.
    """
    proje = b.get("proje") or KOK_PROJE
    s = b.get("sablon") or sablon(proje)
    return f"""<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{kacis(b["kod"])}</title><style>{stil(proje)}</style></head>
<body>{kapak(b, s, proje)}{ozet(b, s, proje)}{ozellikler(s, proje)}{hesap(b, s, proje)}</body></html>"""
