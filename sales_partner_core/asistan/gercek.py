"""Gerçek kayıtlara dayanan kurallı asistan. Yapay zekâ kullanmaz.

Yapay zekâ bağlı değilse ya da servis cevap vermezse cevabı bu dosya verir.
Soru sabit kurallarla bir araca yönlendirilir. Araçlar `gercek_araclar.py` dosyasındadır ve yalnız okur.
Tanınmayan soruda cevap uydurulmaz. Asistan neleri cevaplayabildiğini söyler.
"""

import re

from sales_partner_core import kararlar
from sales_partner_core.asistan import gercek_araclar as araclar
from sales_partner_core.asistan.kurallar import AY_BICIMI, HAKEDIS_KAPALI, ODEME_SORULARI, YASAK_EMIRLER, acik_kayit
from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import gun_metni, kucuk
from sales_partner_core.crm import kayitlar, liste_sayfalari
from sales_partner_core.crm.yetki import satis_toplami_gorur
from sales_partner_core.hakedis.uclar_aciklama import ACIKLAMA_NESNELERI

CRM_NESNELERI = ("aday", "firsat")
NESNE_TURLERI = (*CRM_NESNELERI, *ACIKLAMA_NESNELERI)
NESNE_KIMLIGI = re.compile(r"^[\w-]{1,60}$")
EN_COK_MADDE = 5

ARAC_ACIKLAMALARI = {
    "aday_ara": "Adaylar okundu.",
    "firsat_ara": "Fırsatlar okundu.",
    "gorev_listele": "Açık görevler okundu.",
    "kayit_oku": "Kaydın ayrıntısı okundu.",
    "satis_raporu": "Satış raporu okundu.",
    "hakedis_ozeti": "Hakediş özeti okundu.",
    "karar_listele": "Bekleyen kararlar okundu.",
    "hesap_acikla": "Kaydın hesap açıklaması okundu.",
}
REDDEDILEN_EMIR = "Asistan kayıt değiştiremez, e-posta gönderemez, ödeme yapamaz ve onay veremez. Bu işleri ilgili ekranda siz yaparsınız."
TASLAK_YOK = (
    "Taslak metnini yapay zekâ yazar, şu an kullanılamıyor. "
    "Sistem yöneticisi “Yapay zekâ” ekranındaki anahtarı denetler."
)
ANLASILMADI = (
    "Bu soruya hazır bir cevabım yok. Adayları, fırsatları, görevleri, satış özetini ve hakedişi sorabilirsiniz. "
    'Bir kaydı bulmak için adını yazın. Örneğin "Geciken görevlerim hangileri?" yazın.'
)
# Kayıt adı aranırken atılan sözler. Kalan söz üç harften kısaysa aranmaz.
_BOS_SOZLER = {
    "bir", "bana", "beni", "benim", "bu", "şu", "için", "hakkında", "nedir", "nerede", "hangi", "hangisi", "hangileri",
    "kim", "kimdir", "var", "yok", "mı", "mi", "mu", "mü", "ile", "ve", "ne", "nasıl", "durum", "durumu", "durumda",
    "bilgi", "bilgisi", "ver", "verin", "göster", "gösterin", "bul", "bulun", "ara", "arayın", "anlat", "anlatın",
    "listele", "listeleyin", "açıkla", "açıklayın", "kaydı", "kayıt", "olan", "lütfen", "kaç", "son", "tüm", "bütün",
    "liste", "listesi", "listesini",
}


def zaman() -> str:
    return kararlar.bugun()


def soru_kapsami(govde) -> dict:
    """Sorunun ayı ve ilgili kaydı. Değerler yalnız ipucudur. Yetkiyi araçlar yeniden denetler."""
    kapsam = govde.get("kapsam") if isinstance(govde, dict) else None
    kapsam = kapsam if isinstance(kapsam, dict) else {}
    ay = kapsam.get("ay")
    nesne = kapsam.get("nesne") if isinstance(kapsam.get("nesne"), dict) else {}
    tur, kimlik = nesne.get("tur"), nesne.get("kimlik")
    gecerli = tur in NESNE_TURLERI and isinstance(kimlik, str) and NESNE_KIMLIGI.match(kimlik)
    return {
        "ay": ay if isinstance(ay, str) and AY_BICIMI.match(ay) else kararlar.bu_ay(),
        "ortak_kodu": None,
        "nesne_turu": tur if gecerli else None,
        "nesne_kimligi": kimlik if gecerli else None,
        "acik_kayit": acik_kayit(nesne),
    }


# --- Öneriler --------------------------------------------------------------------


def oneriler(b: Baglam) -> list[dict]:
    """Kayıtlardan çıkan sonraki adımlar. Öneri yalnız karşılığı varsa görünür. Öneride tutar yazılmaz."""
    firsatlar = [f for f in kayitlar.firsat_panosu(b)["firsatlar"] if f["acik"]]
    gorevler = kayitlar.gorev_listesi(b, "acik")["ozet"]
    gorusulmemis = liste_sayfalari.gorusulmemis_aday_sayisi(b)
    issiz = sum(1 for f in firsatlar if not f["siradaki_is"])
    bekleyen = kararlar.bekleyen_karar_sayisi(b.proje) if b.personel and b.hakedis_gorur else 0
    # Fırsatı yazamayan destek ekibine fırsat işi ve satış özeti önerilmez.
    satis = satis_toplami_gorur(b)
    adimlar = [
        ("geciken-gorevler", gorevler["gecikti"], "Günü geçen görevler hangileri?", "{} görevin günü geçti."),
        ("bugunku-gorevler", gorevler["bugun"], "Bugün yapılacak görevler hangileri?", "{} görevin günü bugün."),
        ("bekleyen-kararlar", bekleyen, "Hangi kararlar beni bekliyor?", "{} karar onayınızı bekliyor."),
        ("issiz-firsatlar", issiz if satis else 0, "Açık fırsatların durumu nedir?", "{} açık fırsatta sıradaki iş yok."),
        ("gorusulmemis-adaylar", gorusulmemis, "Henüz görüşülmemiş adaylar hangileri?", "{} yeni adayla henüz görüşülmedi."),
        ("satis-ozeti", len(firsatlar) if satis else 0, "Satış özetini anlatın.", "{} açık fırsat var."),
        ("hakedis-ozeti", 1 if b.ortak_kodu else 0, "Bu ay ne kadar kazandım?", "Bu ayın hakedişini görebilirsiniz."),
    ]
    return [
        {
            "kod": kod,
            "soru": soru,
            "kip": "sor",
            "neden": neden.format(sayi),
            "oncelik": sira,
            "kaynak": f"oneri.{kod}",
        }
        for sira, (kod, sayi, soru, neden) in enumerate((a for a in adimlar if a[1]), start=1)
    ]


# --- Cevap -----------------------------------------------------------------------


def _madde(metin: str, *ekler) -> str:
    ek = ", ".join(e for e in ekler if e)
    return f"- {metin}{f' ({ek})' if ek else ''}"


def _maddeler(ad: str, veri: dict) -> list[str]:
    """Araç sonucunun ilk satırları. Yazılan her değer araçtan gelir."""
    if ad == "hesap_acikla":
        return [_madde(a) for a in veri["adimlar"]]
    if ad == "aday_ara":
        return [_madde(a["ad"], a["kurum"], a["durum"], a["siradaki_is"]) for a in veri["adaylar"]]
    if ad == "firsat_ara":
        return [_madde(f["ad"], f["asama"], f["tutar"], f["siradaki_is"] or ("sıradaki iş yok" if f["acik"] else None)) for f in veri["firsatlar"]]
    if ad == "gorev_listele":
        return [_madde(g["baslik"], g["kayit"], gun_metni(g["bitis_tarihi"]) if g["bitis_tarihi"] else None) for g in veri["gorevler"]]
    if ad == "karar_listele":
        return [_madde(k["baslik"], k["son_tarih"]) for k in veri.get("kararlar", [])]
    if ad == "satis_raporu":
        return [
            _madde(s["ad"], f"{s['acik_sayisi']} açık", f"{s['kazanilan_sayisi']} kazanılan", s["kazanilan_tutar"])
            for s in veri.get("sorumlular", [])
        ]
    if ad == "kayit_oku":
        k = veri["kayit"]
        satirlar = [_madde(f"Sorumlu: {k['sorumlu']}")] if k["sorumlu"] else []
        if k["ihtiyac"]:
            satirlar.append(_madde(f"İhtiyaç: {k['ihtiyac']}"))
        satirlar.append(_madde(f"Sıradaki iş: {k['siradaki_is'] or 'yok'}"))
        return satirlar + [_madde(f"Öneri: {o['is']}", o["neden"]) for o in veri["oneriler"]]
    return []


def _cevap(metin: str, adimlar=(), kaynaklar=(), **ek) -> dict:
    return {"cevap": metin, "adimlar": list(adimlar), "kaynaklar": list(kaynaklar), "kartlar": [], **ek}


def _calistir(b: Baglam, ad: str, **girdi) -> dict:
    sonuc = getattr(araclar, ad)(b, **girdi)
    maddeler = _maddeler(ad, sonuc["veri"])
    satirlar = [sonuc["ozet"], *maddeler[:EN_COK_MADDE]]
    # Sayı toplamı söyler. Listede kaç satır olduğu ayrıca yazılır.
    toplam = max(sonuc["veri"].get("sayi", 0), len(maddeler))
    if toplam > EN_COK_MADDE and maddeler:
        satirlar.append(f"İlk {min(EN_COK_MADDE, len(maddeler))} kayıt gösterildi. Tamamı kaynaktaki ekrandadır.")
    adim = {
        "sira": 1,
        "arac": ad,
        "aciklama": ARAC_ACIKLAMALARI[ad],
        "durum": "tamamlandi",
        "girdi": {a: str(d) for a, d in girdi.items() if d not in (None, False)},
        "sonuc": sonuc["ozet"],
    }
    return _cevap("\n".join(satirlar), [adim], sonuc["kaynaklar"])


def _gecer(soru: str, *sozler) -> bool:
    return any(s in soru for s in sozler)


def _ada_gore(b: Baglam, soru: str) -> dict:
    """Sorudaki adı fırsatlarda ve adaylarda arar. Tek kayıt bulunursa ayrıntısı okunur."""
    sozler = [s for s in re.findall(r"[^\W_][\w&.-]*", soru) if s not in _BOS_SOZLER]
    # "Ada Klinik fırsatı" sorusunda ad "ada klinik" olur. Yalnız tür söylendiyse liste okunur.
    adlar = [s for s in sozler if not s.startswith(("fırsat", "aday"))]
    if sozler and not adlar:
        return _calistir(b, "firsat_ara" if any(s.startswith("fırsat") for s in sozler) else "aday_ara")
    aranan = " ".join(adlar)
    if len(aranan) < 3:
        return _cevap(ANLASILMADI, bilinmeyen=True)
    for ad, tur, liste, ek in (("firsat_ara", "firsat", "firsatlar", {"yalniz_acik": False}), ("aday_ara", "aday", "adaylar", {})):
        veri = getattr(araclar, ad)(b, ara=aranan, **ek)["veri"]
        if veri["sayi"] == 1:
            return _calistir(b, "kayit_oku", tur=tur, kod=veri[liste][0]["kod"])
        if veri["sayi"]:
            return _calistir(b, ad, ara=aranan, **ek)
    return _cevap(ANLASILMADI, bilinmeyen=True)


def _kayit_ayrintisi(b: Baglam, ad: str, kapsam: dict) -> dict:
    """Kullanıcının baktığı kaydı okur. Görülemeyen kayıtta yalnız nedeni söylenir."""
    try:
        return _calistir(b, ad, tur=kapsam["nesne_turu"], kod=kapsam["nesne_kimligi"])
    except ApiHatasi as h:
        return _cevap(h.mesaj)


def cevapla(b: Baglam, soru: str, kip: str, kapsam: dict) -> dict:
    s = kucuk(soru)
    if kip == "islem" or any(k in YASAK_EMIRLER for k in re.findall(r"[^\W\d_]+", s)):
        return _cevap(REDDEDILEN_EMIR)
    if kip == "taslak":
        return _cevap(TASLAK_YOK, model_yazar=True)
    if not b.hakedis_gorur and _gecer(s, "karar", "hakediş", "kazandım", "kazancım", "prim", "seviye", "ödeyeceğim", "ödendi"):
        return _cevap(HAKEDIS_KAPALI, bilinmeyen=True)
    # Hakediş kaydının AI düğmesi "... neden böyle?" diye sorar. Soruda geçen kayıt adı başka araca yönlendirmesin.
    hesap_kaydi = kapsam.get("nesne_turu") in ACIKLAMA_NESNELERI
    if hesap_kaydi and _gecer(s, "neden", "açıkla"):
        return _kayit_ayrintisi(b, "hesap_acikla", kapsam)
    if _gecer(s, "karar"):
        return _calistir(b, "karar_listele")
    if _gecer(s, "görev", "yapılacak", "gecik", "günü geçen", "bugün ne"):
        gecen = _gecer(s, "gecik", "günü geçen")
        return _calistir(b, "gorev_listele", zaman="gecikti" if gecen else "bugun" if "bugün" in s else None)
    if b.hakedis_gorur and _gecer(s, "hakediş", "kazandım", "kazancım", "prim", "seviye", *ODEME_SORULARI):
        return _calistir(b, "hakedis_ozeti")
    if _gecer(s, "satış özet", "rapor", "performans", "tahmin", "kayıp neden", "kazanma"):
        return _calistir(b, "satis_raporu")
    if kapsam.get("nesne_turu"):
        return _kayit_ayrintisi(b, "hesap_acikla" if hesap_kaydi else "kayit_oku", kapsam)
    if _gecer(s, "fırsatlar", "açık fırsat", "kaç fırsat"):
        return _calistir(b, "firsat_ara", yalniz_acik=not _gecer(s, "bütün", "tüm", "kazanılan", "kaybedilen"))
    if _gecer(s, "adaylar", "kaç aday", "yeni aday"):
        gorusulmemis = _gecer(s, "görüşülmemiş", "aranmamış", "görüşmedi")
        return _calistir(b, "aday_ara", durum="yeni" if gorusulmemis or "yeni" in s else None, gorusulmemis=gorusulmemis)
    return _ada_gore(b, s)
