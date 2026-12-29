"""E-posta şablonu. Teklif belgesi `teklif_belgesi.py` dosyasındadır. Saf işlevler: aynı girdi aynı çıktıyı verir.

E-posta gövdesi `cronbi-com/segika-web` deposundaki `src/lib/eposta-sablonu.ts` dosyasından uyarlandı
(MIT lisansı). Ön yüzün örnek API'sindeki `crmEpostaSablonu.ts` dosyasıyla aynı çıktıyı verir.
Kurallar aynıdır: tek tablo, satır içi stil, en az 16 piksel yazı. `<style>`, `<script>` ve `class` yoktur.
Kullanıcının yazdığı her metin HTML'e kaçışlanarak girer.

Hazır metinler projeye aittir. Segika'nın metni `veri/eposta.json`, iStoc'un metni `veri/istoc/eposta.json` dosyasındadır.
Thoptan iStoc ile aynı onaylı metni kullanır. `veri/thoptan/eposta.json` yalnız markasını, logosunu, firma unvanını ve e-posta adresini taşır.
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
# Şablonun üstünde değiştirilebilen metinlerin en uzun hâli. Anahtarın son parçası metnin adıdır.
# Paragraflı metinlerde satır sonu yeni paragraftır. Öteki metinler tek satırdır.
METIN_SINIRLARI = {"konu": 120, "giris": 1200, "kapanis": 1200, "govde": 4000}
METIN_SINIRI = 400
PARAGRAFLI_METINLER = ("giris", "kapanis")
# İmzanın alanları ve boş satırda düzenleme sırasında görünen ipucu.
RANDEVU_SECIMI = "Görüşme için size uygun saati seçin"
IMZA_IPUCLARI = {
    "ad": "Adınızı yazın",
    "unvan": "Unvanınızı yazın",
    "telefon": "Telefonunuzu yazın",
    "eposta": "E-posta adresinizi yazın",
}
AYLAR = ("Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık")
GUNLER = ("Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar")


def proje_dosyasi(proje: str, ad: str) -> str:
    return os.path.join(KLASOR, ad) if proje == KOK_PROJE else os.path.join(KLASOR, proje, ad)


@lru_cache(maxsize=None)
def veri(proje: str = KOK_PROJE) -> dict:
    """Projenin hazır metinleri: kitleler, kartlar, ürün tanıtımları ve iletişim bilgisi."""
    with open(proje_dosyasi(proje, "eposta.json"), encoding="utf-8") as dosya:
        icerik = json.load(dosya)
    # Onaylı metni başka projeyle ortak olan proje yalnız kendi farklarını yazar. Metin iki yerde durmaz.
    return {**veri(icerik["temel"]), **icerik} if icerik.get("temel") else icerik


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


def satirli(metin: str) -> str:
    """Kısa e-postanın metni. Kullanıcının satırları korunur. Art arda gelen boş satırlar teke iner."""
    satirlar = [re.sub(r"\s+", " ", s).strip() for s in re.split(r"\r\n|\r|\n", metin or "")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(satirlar)).strip("\n")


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


def secilen_kartlar(g: dict) -> list[dict]:
    v = girdinin_verisi(g)
    kartlar = [k for kod in g["kartlar"] for k in v["kartlar"] if k["kod"] == kod]
    return kartlar[: v["en_cok_kart"]]


def secilen_urunler(g: dict) -> list[dict]:
    return [u for kod in g["urunler"] for u in girdinin_verisi(g)["urunler"] if u["kod"] == kod]


def metin_adi(anahtar: str) -> str:
    return anahtar.rsplit(":", 1)[-1]


def metin_siniri(anahtar: str) -> int:
    return METIN_SINIRLARI.get(metin_adi(anahtar), METIN_SINIRI)


def hazir_metinler(g: dict) -> dict[str, str]:
    """Bu e-postada değiştirilebilen metinlerin hazır hâli. Anahtar metnin yerini söyler.

    Kitleye ait metnin anahtarı kitlenin kodunu taşır. Kullanıcı kitleyi değiştirince o kitlenin metni görünür.
    Alıcının bilgisi, teklifin tutarları, kurumun adresi ve abonelik satırı burada yoktur. Bunlar değiştirilemez.
    """
    if g.get("kisa"):
        return {"kisa:konu": "", "kisa:govde": ""}
    v, bicim, teklif = girdinin_verisi(g), tasarim(g), g.get("teklif")
    on_ek = "teklif:" if teklif else f"kitle:{g['kitle']}:" if g.get("kitle") else ""
    metinler = {f"{on_ek}konu": g["konu"]}
    if bicim.get("slogan") and not teklif:
        metinler["slogan"] = bicim["slogan"]["metin"]
    metinler["selam"] = selamlama(g)
    if g.get("talep"):
        metinler["talep-tesekkuru"] = v["talep_tesekkuru"]
    metinler[f"{on_ek}giris"] = "\n".join(paragraflar(g["giris"]))
    if not teklif:
        metinler["firma-cumlesi"] = firma_cumlesi(g["alici"].get("firma"))
    for k in secilen_kartlar(g):
        metinler |= {f"kart:{k['kod']}:baslik": k["baslik"], f"kart:{k['kod']}:metin": k["metin"]}
        if k.get("sayi_cumlesi"):
            metinler[f"kart:{k['kod']}:sayi"] = k["sayi_cumlesi"]
    urunler = secilen_urunler(g)
    if urunler:
        metinler["urun-basligi"] = v.get("urun_basligi", "Segika ile yapabilecekleriniz")
    for u in urunler:
        metinler |= {f"urun:{u['kod']}:ad": u["ad"], f"urun:{u['kod']}:ozet": u["ozet"]}
    if not teklif:
        metinler[f"{on_ek}dugme"] = dugme(g)[0]
        if bicim.get("ikinci_baglanti"):
            metinler["ikinci-baglanti"] = bicim["ikinci_baglanti"]["ad"]
    metinler[f"{on_ek}kapanis"] = "\n".join(paragraflar(g["kapanis"]))
    return metinler


def yazilar(g: dict) -> dict[str, str]:
    """E-postaya yazılan metinler. Kullanıcının boş bıraktığı metnin yerine hazır metin yazılır."""
    degisen = g.get("metinler") or {}

    def sade(anahtar: str) -> str:
        deger = degisen.get(anahtar)
        if metin_adi(anahtar) == "govde":
            return satirli(deger)
        return "\n".join(paragraflar(deger)) if metin_adi(anahtar) in PARAGRAFLI_METINLER else t(deger)

    return {anahtar: sade(anahtar) or hazir for anahtar, hazir in hazir_metinler(g).items()}


def yazi_bul(y: dict[str, str], ad: str) -> tuple[str, str]:
    """Kitleye ya da teklife ait metnin anahtarı ve yazısı. Anahtarın ön eki e-postanın türüne göre değişir."""
    return next((anahtar, deger) for anahtar, deger in y.items() if metin_adi(anahtar) == ad)


METIN_ISARETI = re.compile(r' data-metin="[^"]*"')


def isaret(anahtar: str) -> str:
    """Metnin yerini gösteren öznitelik. Düzenleme ekranı metni bununla bulur."""
    return f' data-metin="{kacis(anahtar)}"'


def satir(r: dict, ic: str, stil: str, ek: str = "") -> str:
    # Uzun bir adres telefonda tabloyu genişletmesin diye satır gerekirse kelimenin içinden kırılır.
    return f'<tr><td{ek} style="{r["yazi"]};word-break:break-word;{stil}">{ic}</td></tr>'


def bag(adres: str, yazi: str, renk: str) -> str:
    return f'<a href="{kacis(adres)}" style="color:{renk};text-decoration:underline">{yazi}</a>'


def dokunma_bagi(adres: str, yazi: str, renk: str) -> str:
    """Yan yana duran bağlantı. Dokunma alanı 44 pikseldir. Satır kırılınca alanlar üst üste binmez."""
    return (
        f'<a href="{kacis(adres)}" style="display:inline-block;margin-right:16px;line-height:44px;color:{renk};text-decoration:underline">{yazi}</a>'
    )


def kutu(r: dict, satirlar: list[tuple], renk: str, bolum: str, alt: int) -> str:
    """Renkli kutu: art arda gelen satırlar. Son satır alttaki beyaz boşluğu taşır.

    Satır `(yazı, stil)` ya da değiştirilebilen metinde `(yazı, stil, anahtar)` biçimindedir.
    """
    yan_bosluk = f"border-left:24px solid {r['yuzey']};border-right:24px solid {r['yuzey']}"
    parcalar = []
    for sira, (ic, stil, *anahtar) in enumerate(satirlar):
        alt_bosluk = f";border-bottom:{alt}px solid {r['yuzey']}" if sira == len(satirlar) - 1 else ""
        bolum_eki = f' data-bolum="{bolum}"' if sira == 0 else ""
        parcalar.append(
            satir(r, ic, f"{stil};background-color:{renk};{yan_bosluk}{alt_bosluk}", f' bgcolor="{renk}"{bolum_eki}' + "".join(map(isaret, anahtar)))
        )
    return "".join(parcalar)


def teklif_basligi(teklif: dict) -> str:
    return "Paket seçenekleri" if teklif.get("paketler") else "Teklifin özeti"


TEKLIF_BAGLANTI_YAZISI = "Teklifi tarayıcınızda açın"


def teklif_baglanti_yazisi(teklif: dict) -> str:
    """Bağlantı müşteriye yapacağı işi söyler. Paketli teklifte iş paket seçmektir."""
    return teklif.get("baglanti_yazisi") or TEKLIF_BAGLANTI_YAZISI


def paket_satirlari(paket: dict) -> list[str]:
    """Paketin fiyatının altındaki satırlar: kapsamı ve özellikleri."""
    return [*paket["notlar"], *(f"✓ {o}" for o in paket["ozellikler"])]


def secim_dugmesi(g: dict, r: dict) -> str:
    """Paket seçme sayfasını açan düğme. Önizlemede bağlantı henüz yoktur, düğme yalnız yerini gösterir."""
    teklif = g["teklif"]
    if not teklif.get("baglanti_yazisi"):
        return ""
    stil, yazi = dugme_stili(r, tasarim(g).get("dugme_kosesi", 5)), kacis(teklif["baglanti_yazisi"])
    if teklif.get("baglanti"):
        return f'<a href="{kacis(teklif["baglanti"])}" style="{stil}">{yazi}</a>'
    return f'<span style="{stil}">{yazi}</span>' if teklif.get("baglanti_olusacak") else ""


def teklif_html(g: dict) -> str:
    teklif = g.get("teklif")
    if not teklif:
        return ""
    r = renkler(g)
    # Paketli teklifte müşterinin işi paket seçmektir. Düğme paketlerin hem üstünde hem altında durur.
    secim = secim_dugmesi(g, r)
    satirlar = [
        (teklif_basligi(teklif), f"font-size:16px;line-height:24px;font-weight:bold;color:{r['yesil']};padding:16px 20px 4px"),
        *([(secim, f"{govde(r)};padding:8px 20px 8px")] if secim else []),
        *((kacis(s), f"{govde(r)};padding:0 20px 4px") for s in teklif["satirlar"]),
    ]
    kalin = f"font-size:18px;line-height:26px;font-weight:bold;color:{r['murekkep']}"
    for p in teklif.get("paketler") or []:
        satirlar.append((kacis(p["ad"]), f"{kalin};padding:12px 20px 0"))
        satirlar.append((kacis(p["fiyat"]), f"{kalin};padding:0 20px 4px"))
        satirlar.extend((kacis(s), f"{govde(r)};padding:0 20px 4px") for s in paket_satirlari(p))
    if teklif["toplam"]:
        satirlar.append((kacis(teklif["toplam"]), f"{kalin};padding:4px 20px {'4px' if teklif.get('gecerlilik') else '16px'}"))
    if teklif.get("gecerlilik"):
        satirlar.append(
            (kacis(teklif["gecerlilik"]), f"{govde(r)};padding:0 20px {'4px' if teklif.get('baglanti') or teklif.get('baglanti_olusacak') else '16px'}")
        )
    if secim:
        satirlar.append((secim, f"{govde(r)};padding:12px 20px 16px"))
    elif teklif.get("baglanti"):
        # Teklifin web bağlantısı. Bağlantı yoksa satır yazılmaz.
        satirlar.append((bag(teklif["baglanti"], teklif_baglanti_yazisi(teklif), r["bag"]), f"{govde(r)};padding:4px 20px 16px"))
    elif teklif.get("baglanti_olusacak"):
        # Önizleme bağlantı oluşturmaz. Yalnız bağlantının yerini ve yazısını gösterir.
        yer = f'<span style="color:{r["bag"]};text-decoration:underline">{kacis(teklif_baglanti_yazisi(teklif))}</span>'
        satirlar.append((yer, f"{govde(r)};padding:4px 20px 16px"))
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


def randevu_secimi_html(g: dict) -> str:
    """Müşterinin kendi saatini seçtiği sayfanın bağlantısı. Kullanıcı bağlantıyı eklemediyse satır yoktur."""
    adres = g.get("randevu_secimi")
    return satir(renkler(g), bag(adres, RANDEVU_SECIMI, renkler(g)["bag"]), f"{govde(renkler(g))};padding:0 24px 12px") if adres else ""


def kart_html(g: dict) -> str:
    parcalar, r, y = [], renkler(g), yazilar(g)
    for k in secilen_kartlar(g):
        baslik, metin, sayi = (f"kart:{k['kod']}:{ad}" for ad in ("baslik", "metin", "sayi"))
        satirlar = [
            (
                kacis(y[baslik]),
                f"font-size:18px;line-height:26px;font-weight:bold;color:{r['murekkep']};padding:16px 20px 4px",
                baslik,
            ),
            (
                kacis(y[metin]),
                f"font-size:16px;line-height:25px;color:{r['murekkep']};"
                f"padding:0 20px {'8px' if sayi in y else '16px'}",
                metin,
            ),
        ]
        if sayi in y:
            stil = f"font-size:16px;line-height:25px;font-weight:bold;color:{r['yesil']};padding:0 20px 16px"
            satirlar.append((kacis(y[sayi]), stil, sayi))
        parcalar.append(kutu(r, satirlar, r["kart"], "kart", 12))
    return "".join(parcalar)


def urun_html(g: dict) -> str:
    secilen = secilen_urunler(g)
    if not secilen:
        return ""
    r, y = renkler(g), yazilar(g)
    baslik = satir(
        r,
        kacis(y["urun-basligi"]),
        f"font-size:18px;line-height:26px;font-weight:bold;color:{r['murekkep']};padding:16px 24px 8px",
        isaret("urun-basligi"),
    )

    def yazi(etiket: str, anahtar: str) -> str:
        return f"<{etiket}{isaret(anahtar)}>{kacis(y[anahtar])}</{etiket}>"

    return baslik + "".join(
        satir(
            r,
            bag(u["adres"], yazi("strong", f"urun:{u['kod']}:ad"), r["bag"]) + "<br>" + yazi("span", f"urun:{u['kod']}:ozet"),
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


def dugme_stili(r: dict, kose: int = 5) -> str:
    return (
        f"display:inline-block;{r['yazi']};background-color:{r['yesil']};color:#ffffff;{f'border-radius:{kose}px;' if kose else ''}"
        "padding:13px 26px;font-size:16px;line-height:22px;font-weight:bold;text-decoration:none"
    )


def dugme_html(g: dict) -> str:
    r, bicim = renkler(g), tasarim(g)
    y, adres = yazilar(g), dugme(g)[1]
    anahtar, yazi = yazi_bul(y, "dugme")
    kose = bicim.get("dugme_kosesi", 5)
    ikinci = bicim.get("ikinci_baglanti")
    ana = satir(
        r,
        f'<a href="{adres}"{isaret(anahtar)} style="{dugme_stili(r, kose)}">{kacis(yazi)}</a>',
        f"font-size:16px;line-height:22px;padding:12px 24px {'12px' if ikinci else '20px'}",
    )
    if not ikinci:
        return ana
    return ana + satir(
        r,
        bag(ikinci["adres"], f'<span{isaret("ikinci-baglanti")}>{kacis(y["ikinci-baglanti"])}</span>', r["bag"]),
        f"{govde(r)};font-weight:bold;padding:0 24px 20px",
    )


def baslik_bilgisi(g: dict) -> dict:
    """E-postanın üstündeki logo ve imzadaki marka. Teklif ve kısa e-posta projenin kendi markasını taşır."""
    v, bicim = girdinin_verisi(g), tasarim(g)
    ortak = {
        "marka": v.get("marka", "Segika"),
        "logo": v["logo"],
        "site_adresi": v["site_adresi"],
    }
    return ortak if g.get("teklif") or g.get("kisa") else {**ortak, **bicim.get("tanitim_basligi", {})}


# `logo_html` işlevinin e-postaya koyduğu resim. Birinci grup marka adıdır.
LOGO_RESMI = re.compile(r'<img src="data:image/png;base64,[^"]*" width="\d+" height="\d+" alt="([^"]*)"[^>]*>')


# Logo resminin kendi boşluğu yanlarda 16, üstte ve altta 12 pikseldir. Hücre o kadar az boşluk bırakır.
# Böylece logo yazıyla aynı hizada başlar.
LOGO_DOLGUSU = "padding:12px 8px"


def logo_html(g: dict, sayfa: bool = False) -> str:
    """Logo. E-postada PNG resmidir, web sayfasında SVG çizimidir.

    Resim burada HTML'in içindedir, çünkü önizleme bu HTML'i gösterir. E-posta giderken resim ek parça olur (`eposta_resmi`).
    Boşluk ve köşesi yuvarlak beyaz zemin resmin içindedir. Koyu modda logo böyle okunur.
    Resim görünmezse yerinde marka adı (`alt`) yazar. Ekran okuyucu adı bir kez okur.
    Windows'taki Outlook CSS ölçüsüne bakmaz. `width` ve `height` yazılmazsa logoyu iki kat büyük gösterir.
    """
    r, baslik = renkler(g), baslik_bilgisi(g)
    logo = baslik["logo"]
    en, boy = (logo["en"], logo["boy"]) if sayfa else (logo["resim_en"], logo["resim_boy"])
    ek = f";{logo['yazi_stili']}" if logo["yazi_stili"] else ""
    yazi = f"{r['yazi']};font-size:28px;line-height:{boy}px;font-weight:bold;white-space:nowrap{ek}"
    if sayfa:
        parcalar = "".join(f'<span style="color:{renk}">{kacis(parca)}</span>' for parca, renk in logo["yazi"])
        # Yazı kutunun dışında kalır ve görünmez. Ekran okuyucu onu okur.
        resim = (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{en}" height="{boy}" viewBox="{logo["kutu"]}" aria-hidden="true" '
            f'style="display:block">{logo["cizim"]}</svg><span style="display:block;{yazi}">{parcalar}</span>'
        )
    else:
        # Marka adının en uzun parçasının rengi. Örnek: `iSTOC` için `STOC`.
        renk = max(logo["yazi"], key=lambda parca: len(parca[0]))[1]
        resim = (
            f'<img src="data:image/png;base64,{logo["resim"]}" width="{en}" height="{boy}" alt="{kacis(baslik["marka"])}" '
            f'style="display:block;border:0;{yazi};color:{renk}">'
        )
    kutu = f' style="height:{boy}px;overflow:hidden"' if sayfa else ""
    return f'<div data-bolum="logo"{kutu}><a href="{baslik["site_adresi"]}/" style="display:block;text-decoration:none">{resim}</a></div>'


def imza_satirlari(gonderen: dict, kurum: str) -> list[tuple[str, str]]:
    """İmzanın satırları: `(alan, yazı)`. Kurum adının alanı boştur, çünkü kullanıcı onu değiştiremez."""
    ad = t(gonderen.get("ad"))
    satirlar = [
        ("ad", ad),
        ("unvan", t(gonderen.get("unvan")) if ad else ""),
        ("telefon", t(gonderen.get("telefon"))),
        ("eposta", t(gonderen.get("eposta"))),
        ("", t(kurum)),
    ]
    return [(alan, yazi) for alan, yazi in satirlar if yazi]


def imza(gonderen: dict, kurum: str) -> list[str]:
    """Destek yanıtının imzası. E-posta adresi yazılmaz, çünkü müşteri yanıtı talebe döner."""
    return [yazi for alan, yazi in imza_satirlari(gonderen, kurum) if alan != "eposta"]


def imza_html(g: dict) -> str:
    """İmza. Düzenleme sırasında boş satırlar da çizilir. Böylece kullanıcı eksik bilgiyi yazabilir."""
    r, duzenleme = renkler(g), g.get("duzenleme") is True

    def yaz(alan: str, yazi: str) -> str:
        if not alan:
            return kacis(yazi)
        ipucu = f' data-ipucu="{IMZA_IPUCLARI[alan]}"' if duzenleme else ""
        ic = f"<span{isaret(f'imza:{alan}')}{ipucu}>{kacis(yazi)}</span>"
        return bag(f"mailto:{yazi}", ic, r["bag"]) if alan == "eposta" and yazi else ic

    if duzenleme:
        satirlar = [*((alan, t(g["gonderen"].get(alan))) for alan in IMZA_IPUCLARI), ("", t(baslik_bilgisi(g)["marka"]))]
    else:
        satirlar = imza_satirlari(g["gonderen"], baslik_bilgisi(g)["marka"])
    return "<br>".join(yaz(*satir_) for satir_ in satirlar)


def slogan_html(g: dict) -> str:
    """Logonun altındaki slogan ve kalın çizgi. Sloganı olmayan projede ve teklif e-postasında satır yoktur."""
    slogan, r = tasarim(g).get("slogan"), renkler(g)
    if not slogan or g.get("teklif"):
        return ""
    return satir(
        r,
        f'<a href="{kacis(slogan["adres"])}"{isaret("slogan")} style="color:{r["bag"]};text-decoration:none">'
        f"{kacis(yazilar(g)['slogan'])}</a>",
        f"font-size:16px;line-height:24px;font-weight:bold;color:{r['bag']};padding:0 24px 16px;"
        f"border-bottom:{tasarim(g)['ust_cizgi']}",
        ' data-bolum="slogan"',
    )


def paragraf_satirlari(g: dict, anahtar: str, yazi: str) -> str:
    r = renkler(g)
    return "".join(satir(r, kacis(p), f"{govde(r)};padding:0 24px 12px", isaret(anahtar)) for p in paragraflar(yazi))


def kapanis_ve_dugme(g: dict) -> str:
    """Kapanış metni ve düğme. Sırayı projenin tasarımı seçer. Teklif e-postasında düğme yoktur."""
    kapanis = paragraf_satirlari(g, *yazi_bul(yazilar(g), "kapanis"))
    dugmeler = "" if g.get("teklif") else dugme_html(g)
    return kapanis + dugmeler if tasarim(g).get("kapanis_dugmeden_once") else dugmeler + kapanis


def kunye(v: dict) -> str:
    """Alt satırdaki kurum adı ve adresi."""
    return ", ".join([v["iletisim"].get("unvan") or v.get("marka", "Segika"), *v["iletisim"]["adres"]])


def iletisim_html(g: dict) -> str:
    """Projenin sitesi, sosyal hesapları, adresi, telefonu ve e-postası. Sistem e-postaları da bu satırları kullanır."""
    v, r = girdinin_verisi(g), renkler(g)
    iletisim = v["iletisim"]
    kucuk = f"font-size:16px;line-height:25px;color:{r['soluk']}"
    site_yazi = v["site_adresi"].replace("https://", "")
    baglantilar = [(f"{v['site_adresi']}/", site_yazi), *((s["adres"], s["ad"]) for s in v["sosyal"])]
    ulasim = [(iletisim["telefon_baglantisi"], iletisim["telefon"])] if iletisim.get("telefon") else []
    ulasim.append((f"mailto:{iletisim['eposta']}", iletisim["eposta"]))

    def yan_yana(liste: list[tuple]) -> str:
        return " ".join(dokunma_bagi(adres, kacis(yazi), r["bag"]) for adres, yazi in liste)

    return satir(r, yan_yana(baglantilar), f"{kucuk};padding:12px 24px 0;border-top:1px solid {r['cizgi']}") + satir(
        r, f"{kacis(kunye(v))}<br>{yan_yana(ulasim)}", f"{kucuk};padding:4px 24px 0"
    )


def alt_html(g: dict) -> str:
    v, r = girdinin_verisi(g), renkler(g)
    kucuk = f"font-size:16px;line-height:25px;color:{r['soluk']}"
    sayi_var = any(k.get("sayi_cumlesi") for k in secilen_kartlar(g))
    eposta_bagi = f"mailto:{v['iletisim']['eposta']}"
    return (
        iletisim_html(g)
        + (satir(r, kacis(v.get("olcek_kaynagi", "")), f"{kucuk};padding:0 24px 8px") if sayi_var else "")
        + satir(r, f"Bu e-postaları almak istemiyorsanız {bag(eposta_bagi, 'bize yazın', r['bag'])}.", f"{kucuk};padding:0 24px 24px")
    )


def kisa_ic(g: dict) -> str:
    """Kısa e-postanın içi: kullanıcının metni, imza, künye ve abonelik satırı. Logo, kart ve düğme yoktur."""
    v, r = girdinin_verisi(g), renkler(g)
    eposta = v["iletisim"]["eposta"]
    kucuk = f"font-size:16px;line-height:25px;color:{r['soluk']}"
    bolumler = [b for b in yazilar(g)["kisa:govde"].split("\n\n") if b]
    return (
        satir(r, "&nbsp;", "font-size:16px;line-height:12px;padding:0")
        + "".join(satir(r, "<br>".join(kacis(s) for s in b.split("\n")), f"{govde(r)};padding:0 24px 12px") for b in bolumler)
        + randevu_secimi_html(g)
        + satir(r, imza_html(g), f"{govde(r)};padding:4px 24px 24px")
        + satir(r, kacis(kunye(v)), f"{kucuk};padding:16px 24px 8px;border-top:1px solid {r['cizgi']}")
        + satir(
            r,
            f"Bu e-postaları almak istemiyorsanız {bag(f'mailto:{eposta}', 'bize yazın', r['bag'])}.",
            f"{kucuk};padding:0 24px 24px",
        )
    )


def tablo(r: dict, ic: str) -> str:
    return (
        f'<table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0" '
        f'bgcolor="{r["yuzey"]}" style="width:100%;max-width:600px;margin:0 auto;border-collapse:separate;'
        f'border-spacing:0;background-color:{r["yuzey"]}">{ic}</table>'
    )


def eposta_tablosu(g: dict) -> str:
    """E-postanın gövdesi: tek tablo. Frappe e-postayı gönderirken bu tabloyu kendi kabına koyar."""
    r, ic = renkler(g), kisa_ic(g) if g.get("kisa") else sablon_ici(g)
    if g.get("duzenleme") is not True:
        # İşaretleri yalnız düzenleme ekranı kullanır. Müşteriye giden e-postada kalmaz.
        ic = METIN_ISARETI.sub("", ic)
    return tablo(r, ic)


def sablon_ici(g: dict) -> str:
    """Tanıtım ve teklif e-postasının içi: logodan abonelik satırına kadar bütün bölümler."""
    r, bicim, y = renkler(g), tasarim(g), yazilar(g)
    ust = alici_satirlari(g["alici"])
    girisler = [
        (anahtar, y[anahtar]) for anahtar in ("talep-tesekkuru", yazi_bul(y, "giris")[0], "firma-cumlesi") if anahtar in y
    ]
    slogan = slogan_html(g)
    ust_cizgi = f"4px;border-bottom:{bicim.get('ust_cizgi') or '1px solid ' + r['cizgi']}"
    return (
        satir(
            r,
            logo_html(g),
            f"{LOGO_DOLGUSU} {'0' if slogan else ust_cizgi}",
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
        + satir(r, kacis(y["selam"]), f"{govde(r)};font-weight:bold;padding:20px 24px 8px", isaret("selam"))
        + "".join(paragraf_satirlari(g, *giris) for giris in girisler)
        + randevu_html(g)
        + teklif_html(g)
        + kart_html(g)
        + urun_html(g)
        + kapanis_ve_dugme(g)
        + randevu_secimi_html(g)
        + satir(r, imza_html(g), f"{govde(r)};padding:4px 24px 24px")
        + alt_html(g)
    )


def konu(g: dict) -> tuple[str, str]:
    """Konu satırının anahtarı ve yazısı."""
    anahtar, yazi = yazi_bul(yazilar(g), "konu")
    return anahtar, t(yazi)


def eposta_html(g: dict) -> str:
    """E-postanın tam HTML belgesi."""
    return (
        '<!doctype html>\n<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" '
        f'content="width=device-width, initial-scale=1"><title>{kacis(konu(g)[1])}</title></head>'
        f'<body style="margin:0;padding:0;background-color:{renkler(g)["zemin"]}">{eposta_tablosu(g)}</body></html>'
    )


def eposta_metni(g: dict) -> str:
    """E-postanın düz metin sürümü."""
    v, y = girdinin_verisi(g), yazilar(g)
    bicim, iletisim = tasarim(g), v["iletisim"]
    son = [
        "\n".join(yazi for _, yazi in imza_satirlari(g["gonderen"], baslik_bilgisi(g)["marka"])),
        "\n".join(x for x in ("--", f"{v['site_adresi']}/", kunye(v), iletisim.get("telefon"), iletisim["eposta"]) if x),
        f"Bu e-postaları almak istemiyorsanız bize yazın: {iletisim['eposta']}",
    ]
    if g.get("randevu_secimi"):
        son.insert(0, f"{RANDEVU_SECIMI}: {g['randevu_secimi']}")
    if g.get("kisa"):
        return "\n\n".join(b for b in (y["kisa:govde"], *son) if b) + "\n"
    teklif = g.get("teklif")
    ikinci = bicim.get("ikinci_baglanti")
    kapanis = paragraflar(yazi_bul(y, "kapanis")[1])
    dugmeler = (
        []
        if teklif
        else [
            f"{yazi_bul(y, 'dugme')[1]}\n{dugme(g)[1]}",
            f"{y['ikinci-baglanti']}\n{ikinci['adres']}" if ikinci else "",
        ]
    )
    urunler = [
        "\n".join((y[f"urun:{u['kod']}:ad"], y[f"urun:{u['kod']}:ozet"], u["adres"])) for u in secilen_urunler(g)
    ]
    if teklif:
        baglanti = f"{teklif_baglanti_yazisi(teklif)}: {teklif['baglanti']}" if teklif.get("baglanti") else ""
        ozet = "\n".join(
            x
            for x in (
                teklif_basligi(teklif),
                baglanti if teklif.get("baglanti_yazisi") else "",
                *teklif["satirlar"],
                *(x for p in teklif.get("paketler") or [] for x in (f"{p['ad']}: {p['fiyat']}", *paket_satirlari(p))),
                teklif["toplam"],
                teklif.get("gecerlilik") or "",
                baglanti,
            )
            if x
        )
    else:
        ozet = y["firma-cumlesi"]
    randevu = [x for x in randevu_satirlari(g) if x]
    bloklar = [
        y.get("slogan", ""),
        "\n".join(alici_satirlari(g["alici"])),
        y["selam"],
        y.get("talep-tesekkuru", ""),
        *paragraflar(yazi_bul(y, "giris")[1]),
        ozet,
        "\n".join(["Görüşme zamanı", *randevu]) if randevu else "",
        *(
            "\n".join(y[a] for a in (f"kart:{k['kod']}:{ad}" for ad in ("baslik", "metin", "sayi")) if a in y)
            for k in secilen_kartlar(g)
        ),
        *([y["urun-basligi"], *urunler] if urunler else []),
        *([*kapanis, *dugmeler] if bicim.get("kapanis_dugmeden_once") else [*dugmeler, *kapanis]),
        *son,
    ]
    return "\n\n".join(b for b in bloklar if b) + "\n"

