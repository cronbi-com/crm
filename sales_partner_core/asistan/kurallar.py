"""Kurallı asistan. Yapay zekâ kullanmaz.

Kurallar ön yüzün örnek API'sindeki `src/baglanti/api/mock/asistan.ts` dosyasından aktarıldı.
Soru sabit kurallarla bir araca yönlendirilir. Araçlar örnek veriyi okur.
Araçlar yalnız dört tanedir: `ozet_getir`, `hakedis_acikla`, `senaryo_calistir`,
`kural_taslagi_hazirla`. Yayınlama, ödeme ve onay aracı yoktur.
"""

import re

from sales_partner_core import kararlar
from sales_partner_core import ornek_veri as v
from sales_partner_core.baglam import Baglam, hakedis_kapisi
from sales_partner_core.bicim import ay_metni, ayin_son_gunu, gun_metni, kucuk, odeme_tarihi, tutar_metni
from sales_partner_core.kararlar import bekleyen_karar_sayisi, dosya_kararlari
from sales_partner_core.hakedis.sayi import yuvarla

KIPLER = ("sor", "taslak", "islem")
AY_BICIMI = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")
ACIK_KAYIT_BICIMI = re.compile(r"^[a-z-]{1,40} [A-Za-z0-9_-]{1,80}$")

ORTAK_ONERILERI = [
    {"kod": "bu-ay-kazanc", "soru": "Bu ay ne kadar kazandım?", "kip": "sor"},
    {"kod": "son-tutar-neden", "soru": "Son tutarım neden bu kadar?", "kip": "sor"},
    {"kod": "odeme-tarihi", "soru": "Ödemem ne zaman yapılacak?", "kip": "sor"},
    {"kod": "sonraki-seviye", "soru": "Sonraki seviyeye ne kadar kaldı?", "kip": "sor"},
]
HAKEDIS_KAPALI = "Hakediş ve ödeme bilgisini görme izniniz yok. Destek taleplerini, müşterileri ve görevleri sorabilirsiniz."
YONETIM_ONERILERI = [
    {"kod": "bu-ay-odeme", "soru": "Bu ay ortaklara ne ödeyeceğim?", "kip": "sor"},
    {"kod": "bekleyen-kararlar", "soru": "Hangi kararlar beni bekliyor?", "kip": "sor"},
    {"kod": "senaryo", "soru": "Prim senaryosunu karşılaştırın.", "kip": "islem"},
    {"kod": "kural-taslagi", "soru": "Kadrolu uzman prim kuralı için taslak hazırlayın.", "kip": "taslak"},
]


def oneriler(b: Baglam) -> list:
    return YONETIM_ONERILERI if b.personel else ORTAK_ONERILERI


def zaman() -> str:
    """Örnek verinin bugünü. Kartlardaki ve bitiş olayındaki zaman budur."""
    return kararlar.bugun()


def _iceriyor(metin: str, sozler) -> bool:
    return any(s in metin for s in sozler)


def _kaynak_karti(kaynaklar: list) -> dict:
    return {
        "katalog_kimligi": "kaynak",
        "baslik": "Bu cevabın kaynakları",
        "kaynak": {"baslik": "Örnek veri", "adres": kaynaklar[0]["adres"] if kaynaklar else "/"},
        "zaman": zaman(),
        "veri": {"kaynaklar": kaynaklar},
    }


def kartlari_tamamla(kartlar: list, kaynaklar: list) -> list:
    """Kaynak varsa kartların sonuna kaynak kartı eklenir."""
    return [*kartlar, _kaynak_karti(kaynaklar)] if kaynaklar else kartlar


def _cevap(metin: str, adimlar: list, kaynaklar: list, kartlar: list, karar=None) -> dict:
    c = {
        "cevap": metin,
        "adimlar": adimlar,
        "kaynaklar": kaynaklar,
        "kartlar": kartlari_tamamla(kartlar, kaynaklar),
    }
    if karar:
        c["karar"] = karar
    return c


def _adim(arac, aciklama, girdi, sonuc, durum="tamamlandi") -> dict:
    return {"sira": 1, "arac": arac, "aciklama": aciklama, "durum": durum, "girdi": girdi, "sonuc": sonuc}


# Araç: ozet_getir


def bekleyen_kararlar(proje: str) -> list[dict]:
    """Örnek veride dosyadaki kararlar, gerçek sitede kuyruktaki gerçek kararlar."""
    kaynak = dosya_kararlari if kararlar.ornek_veri_mi() else kararlar.proje_kararlari
    return [k for k in kaynak(proje) if k["durum"] == "bekliyor"]


def _karar_cevabi(b: Baglam, girdi: dict) -> dict:
    bekleyen = bekleyen_kararlar(b.proje)
    sonuc = f"{bekleyen_karar_sayisi(b.proje)} karar onay bekliyor."
    if not bekleyen:
        return _cevap("Bekleyen karar yok.", [_adim("ozet_getir", "Yönetim özeti okundu.", girdi, sonuc)], [], [])
    ilk = bekleyen[0]
    veri = {"aciklama": ilk["aciklama"], "durum": "bekliyor", "adres": ilk["adres"], "eylem_metni": "Kararı inceleyin"}
    if ilk["etki_tutari"] is not None:
        veri["tutar_cumlesi"] = f"Bu kararın etkisi {tutar_metni(ilk['etki_tutari'])}."
    if ilk["son_tarih"]:
        veri["son_tarih"] = ilk["son_tarih"]
    return _cevap(
        f'{len(bekleyen)} karar sizi bekliyor. İlki "{ilk["baslik"]}" kararıdır. Kararı siz verirsiniz.',
        [_adim("ozet_getir", "Yönetim özeti okundu.", girdi, sonuc)],
        [{"tur": "karar", "baslik": k["baslik"], "adres": k["adres"]} for k in bekleyen],
        [
            {
                "katalog_kimligi": "karar",
                "baslik": ilk["baslik"],
                "kaynak": {"baslik": "Kararlarım", "adres": "/yonetim/kararlar"},
                "zaman": zaman(),
                "veri": veri,
            }
        ],
        karar={
            "karar_kodu": f"karar-{ilk['no']}",
            "karar_turu": "onay",
            "ozet": f'"{ilk["baslik"]}" kararını siz verirsiniz. Asistan bu kararı veremez.',
            "adres": ilk["adres"],
            "eylem_metni": "Kararı inceleyin",
        },
    )


def gorunum(b: Baglam):
    """Projenin canlı hakediş görünümü. Dashboard ve ay kapanışı da aynı görünümü okur, bu yüzden tutarlar aynıdır."""
    hakedis_kapisi(b)
    from sales_partner_core.hakedis.frappe_depo import FrappeDepo
    from sales_partner_core.hakedis.gorunum import Gorunum

    return Gorunum(FrappeDepo(), b.proje)


def proje_ayi(g, ay: str) -> dict | None:
    """Projenin bir ayı. Geri alma ve düzeltme satırları tutara eklenmiştir."""
    kayit = g.proje_ayi(ay)
    if not kayit:
        return None
    ek = g.proje_ek_toplami(ay)
    return {
        **kayit,
        "ortaklara_odenecek": yuvarla(kayit["ortaklara_odenecek"] + ek),
        "sirkete_kalan": yuvarla(kayit["sirkete_kalan"] - ek),
    }


def _yonetim_ozet_cevabi(b: Baglam, ay: str, soru: str) -> dict:
    girdi = {"ay": ay, "proje": b.proje}
    if _iceriyor(soru, ["karar"]):
        return _karar_cevabi(b, girdi)
    kayit = proje_ayi(gorunum(b), ay)
    if not kayit:
        return _cevap(
            f"{ay_metni(ay)} için özet yok.",
            [_adim("ozet_getir", "Yönetim özeti istendi.", girdi, "Bu ay için kayıt bulunamadı.", "hata")],
            [],
            [],
        )
    odenecek = tutar_metni(kayit["ortaklara_odenecek"])
    kalan = tutar_metni(kayit["sirkete_kalan"])
    return _cevap(
        f"{ay_metni(ay)} ayında ortaklara {odenecek} ödeyeceksiniz. Şirkete {kalan} katkı payı kalıyor.",
        [_adim("ozet_getir", "Yönetim özeti okundu.", girdi, f"Ortaklara {odenecek} ödenecek. Şirkete {kalan} kalıyor.")],
        [{"tur": "ay", "baslik": ay_metni(ay), "adres": f"/yonetim/ay-kapanisi/{ay}"}],
        [],
    )


def _odeme_bicimi(ortak_kodu: str) -> str:
    tur = v.ortak_haritasi().get(ortak_kodu, {}).get("tur")
    return next((t["odeme_bicimi"] for t in v.turler() if t["kod"] == tur), "nakit")


def _ortak_ozeti(ortak_kodu: str) -> dict:
    """Ön yüzün `ortakOzeti` işlevinin asistanın kullandığı iki alanı."""
    bu_ay = v.bu_ay()
    bicim = _odeme_bicimi(ortak_kodu)
    if bicim == "bordro":
        return {"sonraki_seviye_kalan": None, "odeme_tarihi": ayin_son_gunu(bu_ay)}
    if bicim == "ucretsiz_kullanim":
        return {"sonraki_seviye_kalan": None, "odeme_tarihi": odeme_tarihi(bu_ay)}
    ay = v.ortak_ayi(ortak_kodu, bu_ay)
    return {
        "sonraki_seviye_kalan": ay.get("sonraki_seviye_kalan") if ay else None,
        "odeme_tarihi": odeme_tarihi(bu_ay),
    }


def _ortak_ozet_cevabi(ortak_kodu: str, ay: str, soru: str) -> dict:
    bu_ay = v.bu_ay()
    bu_ay_kaynagi = {"tur": "ay", "baslik": ay_metni(bu_ay), "adres": f"/hakedis/{bu_ay}"}
    girdi_bu_ay = {"ay": bu_ay, "ortak_kodu": ortak_kodu}
    if _iceriyor(soru, ["seviye"]):
        ozet = _ortak_ozeti(ortak_kodu)
        metin = (
            "En üst seviyedesiniz. Bu ay için kalan tutar yok."
            if ozet["sonraki_seviye_kalan"] is None
            else f"Sonraki seviyeye {tutar_metni(ozet['sonraki_seviye_kalan'])} tahsilat kaldı."
        )
        return _cevap(metin, [_adim("ozet_getir", "Bu ayın özeti okundu.", girdi_bu_ay, metin)], [bu_ay_kaynagi], [])
    if _iceriyor(soru, ["ödeme", "ne zaman"]):
        ozet = _ortak_ozeti(ortak_kodu)
        metin = f"{ay_metni(bu_ay)} hakedişiniz {gun_metni(ozet['odeme_tarihi'])} günü ödenecek."
        return _cevap(
            metin,
            [_adim("ozet_getir", "Bu ayın özeti okundu.", girdi_bu_ay, metin)],
            [{"tur": "belge", "baslik": "Ödemelerim", "adres": "/odemeler"}],
            [],
        )
    kayit = v.ortak_ayi(ortak_kodu, ay)
    tutar = kayit["toplam_hakedis"] if kayit else 0
    metin = f"{ay_metni(ay)} ayında {tutar_metni(tutar)} kazandınız."
    return _cevap(
        metin,
        [_adim("ozet_getir", "Ayın özeti okundu.", {"ay": ay, "ortak_kodu": ortak_kodu}, metin)],
        [{"tur": "ay", "baslik": ay_metni(ay), "adres": f"/hakedis/{ay}"}],
        [],
    )


def _ozet_getir(b: Baglam, kapsam: dict, soru: str) -> dict:
    if b.personel:
        return _yonetim_ozet_cevabi(b, kapsam["ay"], soru)
    return _ortak_ozet_cevabi(b.ortak_kodu or "", kapsam["ay"], soru)


# Araç: hakedis_acikla


def _hakedis_acikla(b: Baglam, kapsam: dict) -> dict:
    ay = kapsam["ay"]
    ortak = kapsam["ortak_kodu"] if b.personel else (b.ortak_kodu or "")
    g = gorunum(b)
    satirlar = [s for s in g.butun_satirlar if s["ay"] == ay and (ortak is None or s["ortak_kodu"] == ortak)]
    girdi = {"ay": ay}
    if kapsam["ortak_kodu"]:
        girdi["ortak_kodu"] = kapsam["ortak_kodu"]
    if not satirlar:
        return _cevap(
            f"{ay_metni(ay)} ayında açıklanacak hakediş satırı yok.",
            [_adim("hakedis_acikla", "Hakediş satırı arandı.", girdi, "Satır bulunamadı.", "hata")],
            [],
            [],
        )
    satir = max(satirlar, key=lambda s: (s["tarih"], s["id"]))
    girdi["satir"] = satir["id"]
    iz = satir["iz"]
    ozet_cumlesi = iz[-1]["aciklama"] if iz else ""
    adres = f"/hakedis/{satir['ay']}/satir/{satir['id']}"
    ortak_adi = g.ortaklar.get(satir["ortak_kodu"], {}).get("ad", satir["ortak_kodu"])
    tutar = tutar_metni(satir["hakedis"])
    baslik = f"{ortak_adi} için {tutar} hakediş" if b.personel else f"{tutar} hakedişinizin açıklaması"
    kural_surumu = satir.get("kural_surumu") or (v.meta()["kural_surumu"] if kararlar.ornek_veri_mi() else "")
    return _cevap(
        f"En son tutar {tutar}. {ozet_cumlesi} Adımlar aşağıdaki kartta.",
        [_adim("hakedis_acikla", "Hakediş satırının hesap izi okundu.", girdi, f"{len(iz)} adımlık iz bulundu.")],
        [{"tur": "hakedis_satiri", "baslik": f"Hakediş satırı {satir['id']}", "adres": adres}],
        [
            {
                "katalog_kimligi": "hakedis-aciklama",
                "baslik": baslik,
                "kaynak": {"baslik": f"Hakediş satırı {satir['id']}", "adres": adres},
                "zaman": zaman(),
                "veri": {
                    "ozet_cumlesi": ozet_cumlesi,
                    "tutar": satir["hakedis"],
                    "iz": [
                        {"blok": a["blok"], "aciklama": a["aciklama"]}
                        if a["blok"] == "olay"
                        else {"blok": a["blok"], "aciklama": a["aciklama"], "kural_surumu": str(kural_surumu)}
                        for a in iz
                    ],
                },
            }
        ],
    )


# Araç: senaryo_calistir


def _senaryo_calistir(b: Baglam) -> dict:
    senaryo = next((s for s in v.senaryolar() if s["proje"] == b.proje), None)
    girdi = {"proje": b.proje}
    if not senaryo:
        return _cevap(
            "Bu projede hazır senaryo yok.",
            [_adim("senaryo_calistir", "Senaryo arandı.", girdi, "Senaryo bulunamadı.", "hata")],
            [],
            [],
        )
    girdi["senaryo_no"] = senaryo["no"]
    adres = f"/yonetim/senaryolar/{senaryo['no']}"
    en_cok = sorted(senaryo["satirlar"], key=lambda s: abs(s["fark"]), reverse=True)[:3]
    return _cevap(
        f"{senaryo['ozet_cumlesi']} Örnek veride senaryo yeniden hesaplanmaz. Kayıtlı sonuç gösterildi.",
        [
            _adim(
                "senaryo_calistir",
                "Senaryonun kayıtlı sonucu okundu. Örnek veride yeni hesap yapılmaz.",
                girdi,
                senaryo["ozet_cumlesi"],
            )
        ],
        [{"tur": "senaryo", "baslik": senaryo["baslik"], "adres": adres}],
        [
            {
                "katalog_kimligi": "senaryo-karsilastirma",
                "baslik": senaryo["baslik"],
                "kaynak": {"baslik": f"Senaryo {senaryo['no']}", "adres": adres},
                "zaman": zaman(),
                "veri": {
                    "senaryo_no": senaryo["no"],
                    "eski_kural": senaryo["eski_kural"],
                    "yeni_kural": senaryo["yeni_kural"],
                    "toplam": senaryo["toplam"],
                    "ozet_cumlesi": senaryo["ozet_cumlesi"],
                    "satirlar": en_cok,
                },
            }
        ],
    )


# Araç: kural_taslagi_hazirla


def _kural_taslagi_hazirla(b: Baglam, soru: str) -> dict:
    turler = v.turler()
    tur = (
        next((t for t in turler if kucuk(t["ad"]) in soru), None)
        or next((t for t in turler if t["kod"].replace("-", " ", 1) in soru), None)
        or (turler[0] if turler else None)
    )
    tur_kodu = tur["kod"] if tur else "cozum-ortagi"
    tur_adi = tur["ad"] if tur else tur_kodu
    yururlukte = sorted(
        (
            k
            for k in v.kural_setleri()
            if k["proje"] == b.proje and k["tur"] == tur_kodu and k["durum"] == "yururlukte"
        ),
        key=lambda k: -k["surum"],
    )
    surum = yururlukte[0]["surum"] if yururlukte else 1
    girdi = {"proje": b.proje, "tur": tur_kodu, "temel_surum": str(surum)}
    adres = f"/yonetim/turler/{tur_kodu}/kurallar/{surum}"
    return _cevap(
        f"{tur_adi} türü için bir taslak önerisi hazırladım. Taslak kaydedilmedi. "
        "Kuralı yayınlamak için siz onay verirsiniz.",
        [
            _adim(
                "kural_taslagi_hazirla",
                "Yürürlükteki kural okundu ve taslak önerisi yazıldı.",
                girdi,
                f"{tur_adi} türü için sürüm {surum} temel alınarak taslak önerisi yazıldı.",
            )
        ],
        [{"tur": "kural_seti", "baslik": f"{tur_adi} kuralları sürüm {surum}", "adres": adres}],
        [
            {
                "katalog_kimligi": "karar",
                "baslik": f"{tur_adi} için kural taslağı",
                "kaynak": {"baslik": f"{tur_adi} kuralları sürüm {surum}", "adres": adres},
                "zaman": zaman(),
                "veri": {
                    "aciklama": f"Taslak sürüm {surum} kurallarından başlar. İsteğiniz taslağa not olarak "
                    "eklendi. Değişikliği kural ekranında siz yaparsınız.",
                    "durum": "taslak",
                    "adres": adres,
                    "eylem_metni": "Kuralı inceleyin",
                },
            }
        ],
        karar={
            "karar_kodu": f"kural-taslagi-{tur_kodu}-{surum}",
            "karar_turu": "onay",
            "ozet": "Kuralı yayınlamak için kural ekranında sizin onayınız gerekir.",
            "adres": adres,
            "eylem_metni": "Kuralı inceleyin",
        },
    )


# Yönlendirme

YASAK_EMIRLER = {
    "öde", "ödeyin", "ödesin", "yayınla", "yayınlayın", "onayla", "onaylayın",
    "gönder", "gönderin", "sil", "silin", "kapat", "kapatın",
}
ODEME_SORULARI = ["ödeme", "ödeyeceğim", "ne zaman", "ödendi"]


def _reddet(metin: str) -> dict:
    return _cevap(metin, [], [], [])


def kip_al(govde) -> str:
    kip = govde.get("kip") if isinstance(govde, dict) else None
    return kip if kip in KIPLER else "sor"


def soru_kapsami(b: Baglam, govde) -> dict:
    kapsam = govde.get("kapsam") if isinstance(govde, dict) else None
    kapsam = kapsam if isinstance(kapsam, dict) else {}
    istenen_ay = kapsam.get("ay")
    ay = istenen_ay if isinstance(istenen_ay, str) and AY_BICIMI.match(istenen_ay) else v.bu_ay()
    # Ortak kapsamı yalnız personel için geçerlidir. Ortak yalnız kendi verisini görür.
    istenen_ortak = kapsam.get("ortak_kodu")
    ortak = istenen_ortak if b.personel and isinstance(istenen_ortak, str) and _projenin_ortagi(b, istenen_ortak) else None
    return {"ay": ay, "ortak_kodu": ortak, "acik_kayit": acik_kayit(kapsam.get("nesne"))}


def acik_kayit(nesne) -> str | None:
    """Kullanıcının baktığı kayıt, örnek: `crm-firsat FRS-0001`. Yalnız ipucudur. Kaydı okuyan araç izni yeniden denetler."""
    if not isinstance(nesne, dict):
        return None
    metin = f"{nesne.get('tur') or ''} {nesne.get('kimlik') or ''}".strip()
    return metin if ACIK_KAYIT_BICIMI.match(metin) else None


def _projenin_ortagi(b: Baglam, ortak_kodu: str) -> bool:
    """Ortak, oturumdaki projenin ortağı mı? Proje ortağın kaydından okunur.

    Eski kod yalnız kodun başına bakıyordu. Projenin kodu tire taşıyabilir: `istoc-` başı `istoc-yeni` projesinin
    ortağını da tutardı. Kaydı olmayan kodda eski kural kalır. O kodun verisi de yoktur.
    """
    kayit = v.ortak_haritasi().get(ortak_kodu)
    if kayit:
        return kayit.get("proje") == b.proje
    return ortak_kodu.startswith(f"{b.proje}-")


def ornekten_mi(b: Baglam) -> bool:
    """Cevap örnek hakediş kurallarından mı gelir? Hakedişi göremeyen rol her sitede CRM kayıtlarından cevap alır."""
    return b.hakedis_gorur and kararlar.ornek_veri_mi()


def cevapla(b: Baglam, soru: str, kip: str, kapsam: dict) -> dict:
    s = kucuk(soru)
    if any(k in YASAK_EMIRLER for k in re.findall(r"[^\W\d_]+", s)):
        return _reddet(
            "Asistan ödeme yapamaz, kural yayınlayamaz ve onay veremez. Bu işleri ilgili ekranda siz yaparsınız."
        )
    if not b.hakedis_gorur:
        # Bu dosyanın bütün cevapları hakediş, ödeme ve karar bilgisi taşır.
        return {**_reddet(HAKEDIS_KAPALI), "bilinmeyen": True}
    if kip == "taslak":
        if not b.personel:
            return _reddet('Kural taslağını yönetim ekibi hazırlar. Sorunuzu "Sor" kipinde yazabilirsiniz.')
        return _kural_taslagi_hazirla(b, s)
    if kip == "islem":
        if not b.personel:
            return _reddet('Bu işi yönetim ekibi başlatır. Sorunuzu "Sor" kipinde yazabilirsiniz.')
        if _iceriyor(s, ["senaryo", "karşılaştır", "prim"]):
            return _senaryo_calistir(b)
        return _reddet(
            'Örnek asistan yalnız senaryo karşılaştırması başlatabilir. Örneğin "Prim senaryosunu karşılaştırın." yazın.'
        )
    if not b.personel and not b.ortak_kodu:
        return _reddet("Bu oturumda ortak kodu yok. Bu yüzden cevap verilemez.")
    if _iceriyor(s, ["neden", "açıkla", "nereden", "nasıl hesap", "nasil hesap"]):
        return _hakedis_acikla(b, kapsam)
    if b.personel and _iceriyor(s, ["senaryo", "karşılaştır"]):
        return _senaryo_calistir(b)
    if _iceriyor(s, ["kazan", "seviye", "özet", "ne kadar", "karar", *ODEME_SORULARI]):
        return _ozet_getir(b, kapsam, s)
    # Kurallar bu soruyu tanımıyor. Hazır bir anahtar varsa cevabı model yazar: `canli.py`.
    return {**_reddet("Örnek veride bu sorunun hazır cevabı yok. Lütfen hazır sorulardan birini seçin."), "bilinmeyen": True}
