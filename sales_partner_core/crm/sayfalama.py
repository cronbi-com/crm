"""CRM listelerinin sayfa, arama ve sayaç cümlesi kuralları. Altı kayıt listesi aynı kuralı kullanır.

- `sayfa` gönderilmezse liste sayfalanmaz. Yanıt eskisiyle aynıdır.
- `sayfa` gönderilirse yalnız o sayfanın kayıtları döner ve yanıta `sayfalama` eklenir.
- Arama bütün kayıtlarda yapılır. Sayfa aramadan sonra kesilir.
- Sayaç cümlesini backend yazar. Frontend cümleyi olduğu gibi gösterir.

Bu dosya saftır: Frappe ve veritabanı istemez. Uçlar `liste_sayfalari.py` dosyasındadır.
Kaynak: frontend deposundaki `src/baglanti/api/mock/crmSayfalama.ts` dosyası.
"""

import re

from sales_partner_core.bicim import kucuk
from sales_partner_core.crm.segment import numara

VARSAYILAN_SAYFA_BOYUTU = 50
EN_BUYUK_SAYFA_BOYUTU = 200
ARAMA_EN_UZUN = 80
# Kaydın adı: yalın hâli ve "5 adayın" gibi ekli hâli.
ADLAR = {
    "aday": ("aday", "adayın"),
    "firsat": ("fırsat", "fırsatın"),
    "kisi": ("kişi", "kişinin"),
    "kurum": ("kurum", "kurumun"),
    "gorev": ("görev", "görevin"),
    "talep": ("talep", "talebin"),
    "grup": ("grup", "grubun"),
}
# Pano sütunlarının sayaç cümlesi de aynı kalıbı kullanır: `pano_gruplari.py`.
SUTUN_ADLARI = ("sütun", "sütunun")
_TAM_SAYI = re.compile(r"[0-9]{1,9}")


class SayfaGecersiz(ValueError):
    """`sayfa` ya da `sayfa_boyutu` geçersiz. Uç bu hatayı 400 `sayfa-gecersiz` yanıtına çevirir. Hatanın metni yanıtın cümlesidir."""


def _tam_sayi(deger) -> int | None:
    metin = str(deger)
    return int(metin) if _TAM_SAYI.fullmatch(metin) else None


def sayi_oku(deger, en_az: int = 1, en_cok: int | None = None) -> int | None:
    """Sorgu değerini tam sayı olarak okur. Değer tam sayı değilse ya da aralığın dışındaysa `None` döner."""
    sayi = _tam_sayi(deger)
    if sayi is None or sayi < en_az or (en_cok is not None and sayi > en_cok):
        return None
    return sayi


def sayfa_oku(sayfa, sayfa_boyutu) -> tuple[int, int] | None:
    """İstenen sayfa ve sayfa boyutu. `sayfa` gönderilmediyse `None` döner. Değer geçersizse `SayfaGecersiz` verir."""
    if sayfa is None:
        if sayfa_boyutu is None:
            return None
        raise SayfaGecersiz("Sayfa boyutunu sayfa numarasıyla birlikte gönderin.")
    no = _tam_sayi(sayfa)
    if no is None or no < 1:
        raise SayfaGecersiz("Sayfa 1 ya da daha büyük bir tam sayı olmalı.")
    boyut = VARSAYILAN_SAYFA_BOYUTU if sayfa_boyutu is None else _tam_sayi(sayfa_boyutu)
    if boyut is None or not 1 <= boyut <= EN_BUYUK_SAYFA_BOYUTU:
        raise SayfaGecersiz(f"Sayfa boyutu 1 ile {EN_BUYUK_SAYFA_BOYUTU} arasında bir tam sayı olmalı.")
    return no, boyut


def arama_oku(ara) -> str:
    """Aranan metin. Baştaki ve sondaki boşluk atılır. Harfler Türkçe kurala göre küçültülür. Boş metin arama yok demektir."""
    return kucuk((ara if isinstance(ara, str) else "").strip()[:ARAMA_EN_UZUN])


def aramaya_uyar(aranan: str, *alanlar) -> bool:
    """Alanlardan biri aranan metni taşıyor mu? `aranan`, `arama_oku` işlevinden gelir.

    Metin alanın içinde geçiyorsa kayıt bulunur. `I` harfi `ı`, `İ` harfi `i` ile eşleşir.
    """
    if not aranan:
        return True
    return any(aranan in kucuk(alan) for alan in alanlar if alan)


# Liste -> aranan alanlar. `kod` ve `telefon` alanlarının kendi eşleme kuralı vardır: `satir_uyar`.
# Fırsatın kişisi ve görevin bağlı kaydı satırda yoktur. O alanları `liste_sayfalari.arama_ekleri` ekler.
ARANAN_ALANLAR = {
    "aday": ("ad", "kurum_adi", "eposta"),
    "firsat": ("ad", "kurum_adi", "kisi_adi", "iletisim_epostasi"),
    "kisi": ("ad", "kurum_adi", "eposta"),
    "kurum": ("ad", "sehir", "ilce", "is_merkezi"),
    "gorev": ("baslik", "kayit_adi", "iletisim_epostasi"),
    # Talebin kodu harfle de aranır. Telefon satırda yoktur, `destek.talep_listesi` ekler.
    "talep": ("konu", "musteri_adi", "musteri_eposta", "kod"),
}
KOD_ALANLARI = ("kod", "kayit_kodu")
TELEFON_ALANLARI = ("telefon", "iletisim_telefonu")
# Daha kısa metin kodda ve telefonda aranmaz. Yoksa "a" araması bütün `ADY` kodlarını bulurdu.
EN_KISA_KOD = 3
_TELEFON_YAZISI = re.compile(r"[0-9\s()+./-]+")


def telefon_rakamlari(metin) -> str:
    """Telefonun ülke kodu ve baştaki sıfır olmadan rakamları. "+90 (532) 111 22 33" ile "05321112233" aynı sonucu verir."""
    metin = str(metin or "").strip()
    rakamlar = "".join(harf for harf in metin if "0" <= harf <= "9")
    ulkeli = metin.startswith("+")
    if rakamlar.startswith("00"):
        rakamlar, ulkeli = rakamlar[2:], True
    if rakamlar.startswith("90") and (ulkeli or len(rakamlar) == 12):
        return rakamlar[2:]
    return rakamlar[1:] if rakamlar.startswith("0") else rakamlar


def telefon_anahtari(metin: str) -> str:
    """Telefon yazımlarını birleştir. Telefon olmayan değerler birbirinden ayrı kalsın."""
    # Liste aramasında alan kodundan sonraki eğik çizgi de ayraçtır.
    sayi = numara(metin.replace("/", ""))
    return f"tel:{sayi}" if sayi and sayi != "hatali" else f"metin:{kucuk(metin.strip())}"


def telefon_aramasi(aranan: str) -> str:
    """Aramaya uygun telefon parçası. Koşul okunurken bir kez hazırlanır."""
    if not _TELEFON_YAZISI.fullmatch(aranan):
        return ""
    rakamlar = telefon_rakamlari(aranan)
    return rakamlar if len(rakamlar) >= EN_KISA_KOD else ""


def telefon_uyar(aranan: str, telefon) -> bool:
    """Yazılan rakamlar telefonda geçiyor mu? Boşluk, ayraç, baştaki sıfır ve ülke kodu farkı önemsizdir."""
    rakamlar = telefon_aramasi(aranan)
    return bool(telefon and rakamlar and rakamlar in telefon_rakamlari(telefon))


def kod_uyar(aranan: str, kod) -> bool:
    """Yazılan metin kayıt kodunun içinde geçiyor mu? Metinde rakam olmalıdır. Örnek: `ady-0003` ya da `0003`."""
    if not kod or len(aranan) < EN_KISA_KOD or not any("0" <= harf <= "9" for harf in aranan):
        return False
    # Kodlar Latin harflidir. `KSI-0001` kodu `ksi-0001` yazınca da bulunur.
    return aranan.replace("ı", "i") in str(kod).lower()


def satir_uyar(aranan: str, liste: str, satir: dict) -> bool:
    """Liste satırı aranan metne uyuyor mu? Ad ve e-posta metin olarak, kod ve telefon kendi kuralıyla aranır."""
    if not aranan or aramaya_uyar(aranan, *(satir.get(alan) for alan in ARANAN_ALANLAR[liste])):
        return True
    return any(kod_uyar(aranan, satir.get(alan)) for alan in KOD_ALANLARI) or any(
        telefon_uyar(aranan, satir.get(alan)) for alan in TELEFON_ALANLARI
    )


def sayi_metni(sayi: int) -> str:
    """Tam sayıyı Türkçe biçimle yazar: `5.100`."""
    return f"{sayi:,}".replace(",", ".")


def sayac_cumlesi(adlar: tuple[str, str], toplam: int, gorunen: int) -> str:
    """Sayaç cümlesinin dört kalıbı. `adlar` sayılan şeyin yalın ve ekli adıdır. Örnek: `("sütun", "sütunun")`."""
    yalin, ekli = adlar
    if toplam <= 0:
        return f"Gösterilecek {yalin} yok."
    if toplam == 1:
        return f"1 {yalin} görünüyor."
    if gorunen >= toplam:
        return f"{sayi_metni(toplam)} {ekli} hepsi görünüyor."
    return f"{sayi_metni(toplam)} {ekli} {sayi_metni(gorunen)} tanesi görünüyor."


def sayfa_cumlesi(liste: str, toplam: int, gorunen: int) -> str:
    """Sayaç cümlesi. Örnek: "5.100 adayın 50 tanesi görünüyor."."""
    return sayac_cumlesi(ADLAR[liste], toplam, gorunen)


def sayac_bilgisi(adlar: tuple[str, str], toplam: int, istek: tuple[int, int]) -> dict:
    """Sayfa bilgisinin altı alanı: sayfa, sayfa boyutu, sayfa sayısı, toplam, görünen ve cümle."""
    sayfa, boyut = istek
    gorunen = min(toplam, sayfa * boyut)
    return {
        "sayfa": sayfa,
        "sayfa_boyutu": boyut,
        "sayfa_sayisi": max(1, -(-toplam // boyut)),
        "toplam": toplam,
        "gorunen": gorunen,
        "cumle": sayac_cumlesi(adlar, toplam, gorunen),
    }


def sayfa_bilgisi(liste: str, toplam: int, istek: tuple[int, int]) -> dict:
    """Yanıttaki `sayfalama` alanı. Sayılar süzgeçten ve aramadan geçen bütün kayıtları kapsar."""
    return sayac_bilgisi(ADLAR[liste], toplam, istek)


def dilim(sirali: list, istek: tuple[int, int]) -> list:
    """Sıralı listenin istenen sayfası. Son sayfadan büyük sayfa boş liste döner."""
    sayfa, boyut = istek
    return sirali[(sayfa - 1) * boyut : sayfa * boyut]


def sayfala(liste: str, sirali: list, istek: tuple[int, int] | None) -> tuple[list, dict | None]:
    """Sıralı listeyi sayfalar. `istek` yoksa bütün liste döner ve sayfa bilgisi `None` olur."""
    if istek is None:
        return sirali, None
    return dilim(sirali, istek), sayfa_bilgisi(liste, len(sirali), istek)
