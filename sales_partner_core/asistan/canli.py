"""Asistan cevabının yapay zekâ ile yazılması.

Hazır bir anahtar varsa soruyu model okur. Model gereken veriyi okuma araçlarıyla kendisi seçer: `araclar.py`.
Araçlar yalnız okur. Kapsam oturumdan gelir. Model kayıt değiştiremez, ödeme yapamaz ve onay veremez.
Karar ve taslak işleri kurallarda kalır.

Cevaptaki her sayı okunan veride bulunmalıdır. Bulunmazsa modelden bir kez düzeltme istenir. Yine bulunmazsa cevap atılır.
Hazır anahtar yoksa ya da katman kapalıysa cevap bugünkü kurallı cevaptır ve gövde hiç değişmez.
Kurallı cevap hiçbir zaman yapay zekâ cevabı gibi etiketlenmez.
"""

from __future__ import annotations

import time
from dataclasses import replace

import frappe

from sales_partner_core import kararlar
from sales_partner_core.asistan import kurallar
from sales_partner_core.asistan.araclar import Okuyucu, maskeli
from sales_partner_core.baglam import Baglam
from sales_partner_core.yapay_zeka import cagri, yetki
from sales_partner_core.yapay_zeka.asistan_uyumu import uretim_gorunumu  # noqa: F401
from sales_partner_core.yapay_zeka.cekirdek import dogrulama, dongu, hatalar, havuz, istem, uretim
from sales_partner_core.yapay_zeka.cekirdek.turler import BITIS_TAMAM, ROL_ASISTAN, ROL_KULLANICI, Mesaj
from sales_partner_core.yapay_zeka.depo import ayarlar as depo_ayarlari

OZELLIK = "asistan"
KADEME = "dengeli"
CABA = "medium"
CIKTI_SINIRI = 1200
SURE_SINIRI = 40.0
EN_COK_TUR = 6
# Bütün turların toplam süresi. Web isteği ve arka plan işi bu süreden uzun beklemez.
TOPLAM_SURE = 75.0
SORU_EN_COK = 2000
GECMIS_HARF = 1500
URETIM_KURAL = uretim.URETIM_KURAL
# Model cevabının tek adı. Eski istemci `yapay_zeka` adını uyumluluk başlığıyla alır: `yapay_zeka/asistan_uyumu.py`.
URETIM_MODEL = uretim.URETIM_MODEL
# Bu durumlarda site yapay zekâ kullanmıyor. Cevap gövdesi bugünküyle aynı kalır.
SESSIZ_KODLAR = (hatalar.KOD_KAPALI, hatalar.KOD_AYAR_YOK)

SISTEM_EKI = (
    "Siz bir satış takip (CRM) ve satış ortaklığı programının asistanısınız. Kullanıcı programın içinde çalışır ve size soru sorar.\n\n"
    "Nasıl çalışırsınız:\n"
    "- Önce sorunun ne istediğini anlayın. Sonra gereken veriyi araçlarla okuyun. Gerekiyorsa birden çok aracı birlikte kullanın.\n"
    "- Soru birden çok anlama geliyorsa kullanıcıya soru sormadan en olası anlamları birlikte cevaplayın. "
    "Örneğin “ne kazandık” sorusu hem kazanılan satışları hem hakedişten şirkete kalan parayı ilgilendirir.\n"
    "- Kullanıcının baktığı ekran ve ay size verilir. “Bu”, “şu kayıt” gibi sözler o ekranı anlatır.\n"
    "- Araç gerekmeyen soruda (selam, programın kullanımı, siz ne yaparsınız) araç çağırmadan cevap verin.\n\n"
    "Nasıl cevap verirsiniz:\n"
    "- İlk cümle sorunun doğrudan cevabıdır. Sonra en önemli iki üç ayrıntıyı ve nedenini yazın.\n"
    "- Verideki kişileri, kurumları ve fırsatları adıyla anın. Genel öğüt yazmayın.\n"
    "- Veri bir sorun ya da fırsat gösteriyorsa sonda yapılacak tek bir işi önerin. İşi kimin için ve neden yapacağını yazın.\n"
    "- Sayıları, tarihleri ve adları veriden aynen alın. Kendiniz toplama, oran ya da tahmin hesabı yapmayın. Veride toplam varsa onu kullanın. Verinin teknik notlarını aktarmayın.\n"
    "- Para tutarını “1.250,50 ₺”, tarihi “18 Kasım 2026” biçiminde yazın.\n"
    "- Veri yetmiyorsa neyin eksik olduğunu bir cümleyle söyleyin.\n"
    "- Kayıt kodu, araç adı ve teknik alan adı yazmayın.\n"
    "- Kısa ve yalın Türkçe yazın. Hitap “siz” olsun. Her cümlede bir düşünce anlatın. Cevap en çok altı cümle ya da kısa bir liste ve iki cümle olsun. Kullanıcı telefondan okur.\n"
    "- Noktalı virgül, uzun çizgi ve parantez kullanmayın. Ek bilgiyi ayrı cümleyle yazın.\n"
    "- Biçim işareti ve başlık kullanmayın. Birden çok kayıt sayıyorsanız her kaydı yeni satırda “- ” ile yazın.\n\n"
    "Ödeme yapamazsınız, kayıt değiştiremezsiniz, kural yayınlayamazsınız ve onay veremezsiniz. Bu işleri kullanıcı kendi ekranında yapar."
)
DUZELTME = (
    "Cevabınızda okunan veride bulunmayan sayılar var: {sayilar}. "
    "Cevabı baştan yazın. Yalnız verideki sayıları kullanın. Kendi hesapladığınız sayıyı çıkarın. Bu uyarıdan söz etmeyin."
)


class _Durdu(Exception):
    """Model yanıt veremedi. `sonuc` nedenini taşır."""

    def __init__(self, sonuc: cagri.Sonuc):
        super().__init__(sonuc.kod)
        self.sonuc = sonuc


def adlari_gorur(kullanici: str | None) -> bool:
    """Sağlayıcının ve modelin adını kim görür? Varsayılan: yalnız sistem yöneticisi.

    Öteki kullanıcı cevabı modelin yazdığını görür, hangi modelin yazdığını görmez.
    Sistem yöneticisi “Sağlayıcı ve model adını herkese göster” ayarını açarsa adları herkes görür.
    """
    return depo_ayarlari()["saglayici_adini_goster"] or yetki.super_yonetici_mi(kullanici)


def model_adlari(kullanici: str | None, yanit) -> dict:
    return {"saglayici": yanit.saglayici, "model": yanit.model} if adlari_gorur(kullanici) else {}


def modele_uygun(kip: str, kural_cevabi: dict) -> bool:
    """Model yalnız "Sor" kipinde yazar: kural motoru veri bulduysa ya da soruyu tanımadıysa.

    Taslak ve işlem kipinde karar ve taslak doğar: o metinler kurallarda kalır.
    Gerçek sitede taslak metnini de model yazar: kural cevabı `model_yazar` taşır.
    Kural motoru soruyu reddettiyse (örnek: ödeme emri) model çağrılmaz.
    """
    if kural_cevabi.get("model_yazar"):
        return True
    return kip == "sor" and bool(kural_cevabi.get("adimlar") or kural_cevabi.get("bilinmeyen"))


def _kurali_dondur(kural_cevabi: dict, neden: dict | None = None, okuyucu: Okuyucu | None = None, **ek) -> dict:
    """Kurallı cevap. Model yarıda kaldıysa o ana kadar çalışan araçlar da adım olarak kalır."""
    adimlar = [*(okuyucu.adimlar if okuyucu else []), *(kural_cevabi.get("adimlar") or [])]
    return {
        "uretim": URETIM_KURAL,
        "metin": kural_cevabi["cevap"],
        "adimlar": [{**a, "sira": no} for no, a in enumerate(adimlar, start=1)],
        "kaynaklar": kural_cevabi["kaynaklar"],
        "kartlar": kural_cevabi["kartlar"],
        "karar": kural_cevabi.get("karar"),
        "ek": {"uretim_nedeni": neden, **ek},
    }


def _durum_bilgisi(b: Baglam, kapsam: dict, adres: str | None) -> dict:
    """Soruyla giden durum. E-posta ve kullanıcı kodu gitmez."""
    return {
        "bugun": kararlar.bugun(),
        "rol": "müşteri desteği" if b.rol == "destek" else "yönetim ekibi" if b.personel else "satış ortağı",
        "secili_ay": kapsam.get("ay"),
        "acik_ekran": (adres or "").split("?")[0][:200] or None,
        "acik_kayit": kapsam.get("acik_kayit"),
    }


def _istek(b: Baglam, soru: str, kapsam: dict, adres: str | None, gecmis: list):
    # Sorudaki, geçmişteki ve açık kaydın adındaki telefon ve e-posta da sağlayıcıya gitmez.
    durum, soru, gecmis = maskeli([_durum_bilgisi(b, kapsam, adres), soru, gecmis])
    gorev = f"Kullanıcının sorusu:\n{istem.veri_blogu('soru', soru[:SORU_EN_COK])}"
    istek = istem.istek_kur(
        gorev=gorev,
        veri=istem.veri_blogu("durum", durum),
        sistem_eki=SISTEM_EKI,
        secenekler={"en_cok_belirtec": CIKTI_SINIRI, "sure_siniri": SURE_SINIRI, "caba": CABA},
    )
    onceki = []
    for tur in gecmis:
        onceki += [Mesaj(ROL_KULLANICI, istem.veri_blogu("soru", tur["soru"][:SORU_EN_COK])), Mesaj(ROL_ASISTAN, tur["cevap"][:GECMIS_HARF])]
    return replace(istek, mesajlar=(*onceki, *istek.mesajlar)), [durum, soru, gecmis]


def _model_cagir(b: Baglam, okuyucu: Okuyucu):
    bitis = time.monotonic() + TOPLAM_SURE

    def cagir(istek):
        if okuyucu.durduran:
            raise okuyucu.durduran
        kalan = bitis - time.monotonic()
        if kalan <= 1:
            raise _Durdu(cagri.Sonuc(yanit=None, kod=hatalar.KOD_HEPSI_KULLANILAMAZ, cumle="Cevap zamanında hazırlanamadı."))
        ayar = havuz.HavuzAyari(en_cok_deneme=3, toplam_sure=min(60.0, kalan))
        sonuc = cagri.calistir(b, OZELLIK, KADEME, istek, ayar=ayar)
        if not sonuc.canli:
            raise _Durdu(sonuc)
        return sonuc.yanit

    return cagir


def _arac_hatasi(ad: str, hata: BaseException) -> None:
    # Kayda soru ve müşteri verisi yazılmaz. Yalnız aracın adı ve hatanın türü yazılır.
    frappe.logger("sp_asistan").warning(f"Asistan aracı hata verdi: {ad} {type(hata).__name__}")


def cevabi_yaz(b: Baglam, soru: str, kip: str, kural_cevabi: dict, kapsam: dict, adres=None, gecmis: list | None = None, bildir=None) -> dict:
    """Cevabı döner: `uretim`, `metin`, `adimlar`, `kaynaklar`, `kartlar`, `karar` ve yanıta eklenecek `ek` alanları.

    `ek` her zaman `uretim_nedeni` taşır. Kural bir yedekse neden doludur. Kip zaten kural istiyorsa neden boştur.
    `bildir(no, adim)` araç başlarken ve biterken çağrılır. Ekran adımı çalıştığı anda görür.
    `gecmis` aynı konuşmanın önceki soru ve cevaplarıdır.
    """
    if not modele_uygun(kip, kural_cevabi):
        return _kurali_dondur(kural_cevabi)
    okuyucu = Okuyucu(b, kapsam, bildir)
    istek, bilinen = _istek(b, soru, kapsam, adres if isinstance(adres, str) else None, gecmis or [])
    cagir = _model_cagir(b, okuyucu)
    araclar = okuyucu.araclar()
    try:
        sonuc = dongu.yurut(cagir, istek, araclar, en_cok_tur=EN_COK_TUR, hata_bildir=_arac_hatasi)
        metin = _metni(sonuc)
        uydurma = dogrulama.uydurma_sayilar(metin, [bilinen, okuyucu.veriler])
        if metin and uydurma:
            duzeltme = Mesaj(ROL_KULLANICI, DUZELTME.format(sayilar=", ".join(dict.fromkeys(uydurma))))
            sonuc = dongu.yurut(cagir, replace(istek, mesajlar=(*sonuc.mesajlar, duzeltme)), araclar, en_cok_tur=2, hata_bildir=_arac_hatasi)
            metin = _metni(sonuc)
            uydurma = dogrulama.uydurma_sayilar(metin, [bilinen, okuyucu.veriler])
    except _Durdu as durdu:
        kod, cumle = durdu.sonuc.kod, durdu.sonuc.cumle
        neden = uretim.neden(uretim.neden_kodu(kod))
        if kod in SESSIZ_KODLAR:
            return _kurali_dondur(kural_cevabi, neden, okuyucu)
        # Yapay zekâ bu sitede bağlı ama şu anda yanıt veremedi. Cevap kurallıdır ve nedeni yanında yazar.
        return _kurali_dondur(kural_cevabi, neden, okuyucu, canli=False, yapay_zeka_notu=f"{cumle} Bu cevabı kurallar hazırladı.")
    if okuyucu.durduran:
        raise okuyucu.durduran
    if not metin or uydurma:
        # Model yarım, boş ya da uydurma sayılı cevap verdi. Cevap denetimden geçmedi.
        return _kurali_dondur(kural_cevabi, uretim.neden(uretim.NEDEN_DOGRULAMA), okuyucu)
    kaynaklar = okuyucu.kaynaklar(metin)
    return {
        "uretim": URETIM_MODEL,
        "metin": metin,
        "adimlar": okuyucu.adimlar,
        "kaynaklar": kaynaklar,
        "kartlar": kurallar.kartlari_tamamla(okuyucu.kartlar, kaynaklar),
        "karar": None,
        "ek": {"uretim_nedeni": None, "canli": True, **model_adlari(b.kullanici, sonuc.yanit)},
    }


def _metni(sonuc: dongu.DonguSonucu) -> str:
    """Biten cevabın metni. Yarım kalan cevap boş sayılır."""
    if sonuc.yarida or sonuc.yanit is None or sonuc.yanit.bitis != BITIS_TAMAM:
        return ""
    return (sonuc.yanit.metin or "").replace("**", "").strip()
