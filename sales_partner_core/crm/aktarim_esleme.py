"""İçe aktarma dosyasının sütun eşlemesi ve örnek dosyası.

Kullanıcının dosyasında başlıklar farklı yazılabilir. Örneğin "Firma", "Cep Tel" ya da "Mail".
`sutunlar` her sütunu listenin bir alanıyla eşler ve sonucu üç duruma ayırır:

- `taninan`: başlık listenin kendi başlığıdır ya da açık bir özel alanın adıdır.
- `onerilen`: başlık yaygın bir yazımdır. Sunucu alanı önerir, kullanıcı değiştirebilir.
- `taninmayan`: sunucu alanı bilmez. Kullanıcı alan seçmezse sütun atlanır ve ekran bunu söyler.

Kullanıcının seçtiği eşleme önizlemeye, içe aktarmaya ve arka plan işine `esleme` alanıyla gelir.
"""

import re

from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import aktarim
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.kayitlar import nesne
from sales_partner_core.crm.yetki import yazma_izni

# Sütunun örnek değeri bu kadar satırda aranır. Ön yüz dosyanın yalnız başını yollar.
ORNEK_SATIR_SAYISI = 20
ORNEK_EN_UZUN = 60

_AD = ("ad", "adi", "ad soyad", "adi soyadi", "ad ve soyad", "isim", "isim soyisim", "musteri", "musteri adi", "yetkili", "yetkili kisi", "ilgili kisi", "name", "full name")
_KURUM = ("kurum", "kurum adi", "firma", "firma adi", "sirket", "sirket adi", "isletme", "isletme adi", "magaza", "magaza adi", "ticari unvan", "company", "company name")
_TELEFON = ("telefon", "telefon no", "telefon numarasi", "tel", "tel no", "cep", "cep tel", "cep telefonu", "cep no", "gsm", "gsm no", "mobil", "phone", "mobile")
_EPOSTA = ("e posta", "eposta", "e posta adresi", "eposta adresi", "mail", "e mail", "email", "mail adresi")
_KISI = {"ad": _AD, "kurum_adi": _KURUM, "telefon": _TELEFON, "eposta": _EPOSTA}
_BOLGE = {
    "sehir": ("sehir", "sehri", "il", "city"),
    "ilce": ("ilce", "ilcesi", "district"),
    "is_merkezi": ("is merkezi", "is merkezi adi", "ticaret merkezi", "sanayi sitesi", "carsi"),
}
# Liste -> alan -> başlığın yaygın yazımları. Yazımlar `sade_baslik` ile sadeleşmiş hâldedir.
YAYGIN_BASLIKLAR = {
    "aday": {**_KISI, **_BOLGE},
    "kisi": {**_KISI, "unvan": ("unvan", "gorev", "gorevi", "pozisyon", "title")},
    "kurum": {
        "ad": ("ad", "adi", *_KURUM),
        "sektor": ("sektor", "sektoru", "faaliyet alani", "is kolu", "industry"),
        **_BOLGE,
    },
}
_HARFLER = str.maketrans("çğıöşüâîû", "cgiosuaiu")


def sade_baslik(metin: str) -> str:
    """Başlığı karşılaştırma için sadeleştirir: küçük harf, Türkçe işaret yok, yalnız harf ve rakam."""
    return " ".join(re.sub(r"[^0-9a-z]+", " ", kucuk(metin).translate(_HARFLER)).split())


def alanlar(d: Depo, liste: str) -> list[dict]:
    """Dosyadan doldurulabilen alanlar: listenin temel alanları ve şirketin açık özel alanları."""
    kural = aktarim.LISTE_KURALLARI[liste]
    return [
        *({"kod": kod, "ad": ad, "zorunlu": kod in kural["zorunlu"]} for kod, ad in kural["alanlar"]),
        *({"kod": t["anahtar"], "ad": t["etiket"], "zorunlu": bool(t.get("zorunlu"))} for t in d.ozel_gruplari[liste]),
    ]


def eslemeyi_dogrula(d: Depo, liste: str, ilk_satir: list[str], esleme) -> list[str | None]:
    """Kullanıcının seçtiği eşlemeyi doğrular. Her öğe bir sütunun alanıdır. Atlanan sütun boştur."""
    adlar = {a["kod"]: a["ad"] for a in alanlar(d, liste)}
    if not isinstance(esleme, list) or len(esleme) > aktarim.EN_COK_SUTUN or not all(a is None or isinstance(a, str) for a in esleme):
        raise ApiHatasi(400, "esleme-gecersiz", "Sütunların alanlarını yeniden seçin.")
    secilen = [a for a in esleme if a]
    if any(a not in adlar for a in secilen):
        raise ApiHatasi(400, "esleme-gecersiz", "Sütun için seçtiğiniz alan bu listede yok. Başka bir alan seçin.")
    tekrar = next((a for a in secilen if secilen.count(a) > 1), None)
    if tekrar:
        raise ApiHatasi(400, "esleme-gecersiz", f"“{adlar[tekrar]}” alanını iki sütun için seçtiniz. Birini değiştirin.")
    eksik = next((a for a in aktarim.LISTE_KURALLARI[liste]["zorunlu"] if a not in secilen), None)
    if eksik:
        raise ApiHatasi(400, "esleme-gecersiz", f"“{adlar[eksik]}” alanı için bir sütun seçin.")
    # Dosyada başlığı olmayan fazla öğe yok sayılır. Eksik öğe atlanan sütundur.
    return [(esleme[i] or None) if i < len(esleme) else None for i in range(len(ilk_satir))]


def sutunlar(b: Baglam, govde) -> dict:
    """Dosyanın başlıklarını alanlarla eşler. Kayıt eklemez, satırı doğrulamaz."""
    yazma_izni(b, "ice-aktar")
    govde = nesne(govde)
    liste, kural = aktarim.listeyi_oku(govde)
    d = Depo(b)
    tablo = aktarim.tabloyu_oku(govde)
    if not tablo:
        raise aktarim.dosya_hatasi(f"Dosyada {kural['ad']} satırı yok.")
    basliklar, ornekler = tablo[0], tablo[1 : ORNEK_SATIR_SAYISI + 1]
    alan_listesi = alanlar(d, liste)
    ozel = {kucuk(t["etiket"].strip()): t["anahtar"] for t in d.ozel_gruplari[liste]}
    eslesen: list[str | None] = [None] * len(basliklar)
    durumlar = ["taninmayan"] * len(basliklar)

    def yaz(i: int, alan: str | None, durum: str) -> None:
        # Bir alan yalnız bir sütundan okunur. Önce gelen sütun kazanır.
        if alan and not eslesen[i] and alan not in eslesen:
            eslesen[i], durumlar[i] = alan, durum

    for i, baslik in enumerate(basliklar):
        yaz(i, kural["basliklar"].get(kucuk(baslik.strip())) or ozel.get(kucuk(baslik.strip())), "taninan")
    # Öneri, tanınan başlıklardan sonra verilir. Böylece "Telefon" sütunu "Cep Tel" sütunundan önce gelir.
    for alan, yazimlar in YAYGIN_BASLIKLAR[liste].items():
        for i, baslik in enumerate(basliklar):
            if sade_baslik(baslik) in yazimlar:
                yaz(i, alan, "onerilen")

    def ornek(i: int) -> str:
        return next((h[:ORNEK_EN_UZUN] for s in ornekler if i < len(s) and (h := aktarim.hucre_oku(s[i]))), "")

    taninmayan = [basliklar[i].strip() or f"{i + 1}. sütun" for i, alan in enumerate(eslesen) if not alan]
    return {
        "sutunlar": [
            {"sira": i + 1, "baslik": baslik.strip(), "ornek": ornek(i), "alan": eslesen[i], "durum": durumlar[i]}
            for i, baslik in enumerate(basliklar)
        ],
        "alanlar": alan_listesi,
        "cumle": f"Dosyada {len(basliklar)} sütun var. "
        + (f"Şu sütunları tanımadık: {', '.join(taninmayan)}." if taninmayan else "Bütün sütunların alanı bulundu."),
    }


def sablon(b: Baglam, liste, bicim) -> tuple[str, str | bytes]:
    """Örnek dosyanın adını ve içeriğini döner. Dosyada başlıklar ve bir örnek satır vardır.

    Başlıklar listenin temel alanları ve şirketin açık özel alanlarıdır. Örnek satır içe aktarılmaz.
    """
    yazma_izni(b, "ice-aktar")
    liste, kural = aktarim.listeyi_oku({"liste": liste or "aday"})
    bicim = "xlsx" if bicim is None else bicim
    if bicim not in aktarim.BICIMLER:
        raise ApiHatasi(400, "bicim-gecersiz", "Dosya biçimini listeden seçin.")
    dosya, sayfa_adi, _, _ = aktarim.LISTELER[liste]
    alan_listesi = alanlar(Depo(b), liste)
    basliklar = [a["ad"] for a in alan_listesi]
    satirlar = [[kural["ornek"].get(a["kod"]) for a in alan_listesi]]
    if bicim == "xlsx":
        return f"ornek-{dosya}.xlsx", aktarim.xlsx(sayfa_adi, basliklar, satirlar)
    return f"ornek-{dosya}.csv", aktarim.csv(basliklar, satirlar)
