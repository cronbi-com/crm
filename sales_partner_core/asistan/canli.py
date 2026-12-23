"""Asistan cevabının yapay zekâ ile yazılması.

Kural motoru veriyi bulur: araç adımları, kaynaklar, kartlar ve karar. Bu iş değişmez ve kurallarla yapılır.
Hazır bir anahtar varsa cevabın metnini model yazar. Model yalnız kural motorunun bulduğu veriyi görür.
Model araç çağırmaz ve kayıt değiştirmez. Karar ve taslak işleri kurallarda kalır.

Hazır anahtar yoksa ya da katman kapalıysa cevap bugünkü kurallı cevaptır ve gövde hiç değişmez.
Kurallı cevap hiçbir zaman yapay zekâ cevabı gibi etiketlenmez.
"""

from __future__ import annotations

from sales_partner_core.baglam import Baglam
from sales_partner_core.yapay_zeka import cagri, yetki
from sales_partner_core.yapay_zeka.asistan_uyumu import uretim_gorunumu  # noqa: F401
from sales_partner_core.yapay_zeka.cekirdek import hatalar, havuz, istem, uretim
from sales_partner_core.yapay_zeka.cekirdek.turler import BITIS_TAMAM
from sales_partner_core.yapay_zeka.depo import ayarlar as depo_ayarlari

OZELLIK = "asistan"
KADEME = "dengeli"
CIKTI_SINIRI = 900
SURE_SINIRI = 30.0
# Web isteği sağlayıcıyı sınırsız beklemez: en çok üç deneme ve toplam 60 saniye.
HAVUZ_AYARI = havuz.HavuzAyari(en_cok_deneme=3, toplam_sure=60.0)
SORU_EN_COK = 2000
URETIM_KURAL = uretim.URETIM_KURAL
# Model cevabının tek adı. Eski istemci `yapay_zeka` adını uyumluluk başlığıyla alır: `yapay_zeka/asistan_uyumu.py`.
URETIM_MODEL = uretim.URETIM_MODEL
# Bu durumlarda site yapay zekâ kullanmıyor. Cevap gövdesi bugünküyle aynı kalır.
SESSIZ_KODLAR = (hatalar.KOD_KAPALI, hatalar.KOD_AYAR_YOK)

GOREV = (
    "Kullanıcının sorusunu yalnız verideki bilgilerle yanıtlayın. "
    "Sayıları, tarihleri ve adları veriden aynen alın. Veride olmayan sayı yazmayın. "
    "Kısa ve yalın Türkçe yazın. Hitap “siz” olsun. Her cümlede bir düşünce anlatın. "
    "Ödeme yapamazsınız, kural yayınlayamazsınız ve onay veremezsiniz. Bu işleri kullanıcı kendi ekranında yapar. "
    "Biçim işareti, başlık ve liste işareti kullanmayın. Düz metin yazın."
)
SISTEM_EKI = "Siz bir satış ortaklığı programının asistanısınız. Ortakların hakedişini ve yönetim ekibinin işlerini açıklarsınız."


def _istek(b: Baglam, soru: str, kural_cevabi: dict):
    toplayici = istem.VeriToplayici(proje=b.proje)
    # Kural motoru yalnız oturumdaki projenin ve rolün görebildiği veriyi döner. Yalıtım o kuraldadır.
    # Bu adımlar kayıt başına proje taşımaz. Bu yüzden toplayıcı burada ikinci bir çit kurmaz, yalnız boyutu sınırlar.
    for no, adim in enumerate(kural_cevabi["adimlar"], start=1):
        toplayici.ekle(
            "arac-adimi",
            {"kod": f"adim-{no}", "arac": adim["arac"], "aciklama": adim["aciklama"], "sonuc": adim["sonuc"]},
            proje=b.proje,
            baslik=adim["aciklama"],
        )
    toplayici.ekle("kural-cevabi", {"kod": "kural-cevabi", "metin": kural_cevabi["cevap"]}, proje=b.proje, baslik="Kuralların hazırladığı cevap")
    gorev = f"{GOREV}\n\nKullanıcının sorusu:\n{istem.veri_blogu('soru', soru[:SORU_EN_COK])}"
    return istem.istek_kur(
        gorev=gorev,
        veri=toplayici.blok("bulunan-veri"),
        sistem_eki=SISTEM_EKI,
        secenekler={"en_cok_belirtec": CIKTI_SINIRI, "sure_siniri": SURE_SINIRI},
    )


def adlari_gorur(kullanici: str | None) -> bool:
    """Sağlayıcının ve modelin adını kim görür? Varsayılan: yalnız sistem yöneticisi.

    Öteki kullanıcı cevabı modelin yazdığını görür, hangi modelin yazdığını görmez.
    Sistem yöneticisi “Sağlayıcı ve model adını herkese göster” ayarını açarsa adları herkes görür.
    """
    return depo_ayarlari()["saglayici_adini_goster"] or yetki.super_yonetici_mi(kullanici)


def model_adlari(kullanici: str | None, yanit) -> dict:
    return {"saglayici": yanit.saglayici, "model": yanit.model} if adlari_gorur(kullanici) else {}


def modele_uygun(kip: str, kural_cevabi: dict) -> bool:
    """Model yalnız "Sor" kipinde ve kural motoru veri bulduysa yazar.

    Taslak ve işlem kipinde karar ve taslak doğar: o metinler kurallarda kalır.
    Kural motoru soruyu reddettiyse ya da veri bulamadıysa modelin dayanacağı veri yoktur.
    """
    return kip == "sor" and bool(kural_cevabi.get("adimlar")) and not kural_cevabi.get("karar")


def cevabi_yaz(b: Baglam, soru: str, kip: str, kural_cevabi: dict) -> dict:
    """Cevabın üretim bilgisini döner. Model yazdıysa `metin` modelin metnidir.

    Dönen sözlük: `uretim`, `metin` ve yanıta eklenecek `ek` alanları. `ek` her zaman `uretim_nedeni` taşır.
    Kural bir yedekse neden doludur. Kip zaten kural istiyorsa neden boştur.
    """
    if not modele_uygun(kip, kural_cevabi):
        return {"uretim": URETIM_KURAL, "metin": kural_cevabi["cevap"], "ek": {"uretim_nedeni": None}}
    sonuc = cagri.calistir(b, OZELLIK, KADEME, _istek(b, soru, kural_cevabi), ayar=HAVUZ_AYARI)
    if sonuc.canli and sonuc.yanit.bitis == BITIS_TAMAM and sonuc.yanit.metin.strip():
        return {
            "uretim": URETIM_MODEL,
            "metin": sonuc.yanit.metin.strip(),
            "ek": {"uretim_nedeni": None, "canli": True, **model_adlari(b.kullanici, sonuc.yanit)},
        }
    # Model yarım ya da boş cevap verdiyse cevap denetimden geçmemiştir.
    neden = uretim.neden(uretim.NEDEN_DOGRULAMA if sonuc.canli else uretim.neden_kodu(sonuc.kod))
    kuralli = {"uretim": URETIM_KURAL, "metin": kural_cevabi["cevap"], "ek": {"uretim_nedeni": neden}}
    if sonuc.canli or sonuc.kod in SESSIZ_KODLAR:
        return kuralli
    # Yapay zekâ bu sitede bağlı ama şu anda yanıt veremedi. Cevap kurallıdır ve nedeni yanında yazar.
    return {**kuralli, "ek": {**kuralli["ek"], "canli": False, "yapay_zeka_notu": f"{sonuc.cumle} Bu cevabı kurallar hazırladı."}}
