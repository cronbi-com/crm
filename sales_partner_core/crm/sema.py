"""CRM formlarının şemaları ve şemayla doğrulama.

Ön yüz formu bu şemadan çizer. Sunucu gelen değerleri aynı şemayla doğrular.
Başlıklar ve yardım metinleri sunucu verisidir.
Şirketin aday kaydına eklediği alanlar `SP CRM Ozel Alan` tablosundaki tanımlardan okunur.
Yeni alan için ön yüz kodu değişmez.
"""

import math
import re

from sales_partner_core.crm import bolge, eposta_sablonu
from sales_partner_core.crm.sabitler import (
    DAVET_ROLLERI,
    KAYIP_NEDENLERI,
    KAYNAK_ADLARI,
    ROL_ADLARI,
    TALEP_KATEGORI_ADLARI,
    HAZIR_YANIT_EN_UZUN,
    TALEP_ACIKLAMASI_EN_UZUN,
    TALEP_METNI_EN_UZUN,
    TALEP_ONCELIK_ADLARI,
)

TARIH = re.compile(r"^\d{4}-\d{2}-\d{2}$")
EPOSTA = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")
# Şirket alanları formda hazır alanlardan sonra gelir.
OZEL_ALAN_ILK_SIRA = 20
OZEL_ALAN_TUR_ADLARI = {
    "metin": "Metin",
    "sayi": "Sayı",
    "secim": "Seçim",
    "tarih": "Tarih",
    "evet-hayir": "Evet ya da hayır",
}
# Özel alanın eklenebildiği formlar ve adları. Sıra sözleşmedeki sıradır.
OZEL_ALAN_HEDEF_ADLARI = {"aday": "Aday", "firsat": "Fırsat", "kurum": "Kurum", "kisi": "Kişi"}


def secim(baslik: str, secenekler: list[dict], sira: float) -> dict:
    return {
        "type": "string",
        "title": baslik,
        "enum": [s["kod"] for s in secenekler],
        "x-etiketler": {s["kod"]: s["ad"] for s in secenekler},
        "x-sira": sira,
    }


def _tutar() -> dict:
    return {"type": "number", "title": "Tutar (₺)", "minimum": 0}


def _kapanis() -> dict:
    return {
        "type": "string",
        "format": "date",
        "title": "Beklenen kapanış günü",
        "x-yardim": "Satışın kapanmasını beklediğiniz günü seçin.",
    }


def _ihtiyac() -> dict:
    return {
        "type": "string",
        "title": "Müşterinin ihtiyacı",
        "maxLength": 300,
        "x-yardim": "Müşterinin ne istediğini bir cümleyle yazın.",
    }


def ozel_alan_semasi(tanimlar: list[dict]) -> tuple[list[str], dict]:
    """Şirketin özel alanlarını form şemasına çevirir. `(zorunlu alanlar, alanlar)` döner.

    Alanlar temel alanlardan sonra çizilir. Kapalı alan buraya verilmez.
    Böylece kapalı alan formda görünmez ve doğrulanmaz.
    """
    alanlar: dict = {}
    for sira, tanim in enumerate(tanimlar):
        ortak = {"title": tanim["etiket"], "x-sira": OZEL_ALAN_ILK_SIRA + sira}
        tur = tanim["tur"]
        if tur == "metin":
            alanlar[tanim["anahtar"]] = {"type": "string", "maxLength": 200, **ortak}
        elif tur == "sayi":
            alanlar[tanim["anahtar"]] = {"type": "number", "minimum": 0, **ortak}
        elif tur == "secim":
            alanlar[tanim["anahtar"]] = secim(tanim["etiket"], tanim["secenekler"], OZEL_ALAN_ILK_SIRA + sira)
        elif tur == "tarih":
            alanlar[tanim["anahtar"]] = {"type": "string", "format": "date", **ortak}
        elif tur == "evet-hayir":
            alanlar[tanim["anahtar"]] = {"type": "boolean", **ortak}
    return [t["anahtar"] for t in tanimlar if t["zorunlu"]], alanlar


def _ozel_alan_formu(tur_ile: bool) -> dict:
    """Özel alan formunun ortak alanları. Düzenleme formunda tür yoktur. Tür sonradan değişmez."""
    return {
        "type": "object",
        "required": ["etiket", "tur"] if tur_ile else ["etiket"],
        "properties": {
            "etiket": {
                "type": "string",
                "title": "Alanın adı",
                "minLength": 1,
                "maxLength": 60,
                "x-yardim": "Bu ad formda yazar. Örneğin: Çalışan sayısı.",
                "x-sira": 1,
            },
            # Alanın formu ve türü sonradan değişmez. Bu yüzden yalnız ekleme formunda sorulur.
            **(
                {
                    "hedef": {
                        **secim(
                            "Alan hangi formda görünsün?",
                            [{"kod": kod, "ad": f"{ad} formu"} for kod, ad in OZEL_ALAN_HEDEF_ADLARI.items()],
                            0,
                        ),
                        "default": "aday",
                    },
                    "tur": secim("Alanın türü", _kodlu(OZEL_ALAN_TUR_ADLARI), 2),
                }
                if tur_ile
                else {}
            ),
            "secenekler": {
                "type": "string",
                "format": "cok-satir",
                "title": "Seçenekler",
                "maxLength": 1200,
                "x-yardim": "Yalnız seçim alanında doldurun. Her seçeneği ayrı satıra yazın.",
                "x-sira": 3,
            },
            "zorunlu": {
                "type": "boolean",
                "title": "Alanı doldurmak zorunlu olsun",
                "default": False,
                "x-sira": 4,
            },
        },
    }


ILETISIM_EKSIK = "Telefon ya da e-posta yazın. Biri yeterli."


def _kurum_adi(sira: float) -> dict:
    """Kurumun adı. Alan serbest metindir. `x-oneri` ekrana var olan kurumları önermesini söyler."""
    return {
        "type": "string",
        "title": "Kurum",
        "minLength": 1,
        "maxLength": 100,
        "x-oneri": "kurum",
        "x-sira": sira,
    }


def _ilce_ve_merkez(sira: float) -> dict:
    """Şehir alanını tamamlayan iki isteğe bağlı alan. Öneriler seçilen ile göre değişir: `GET /crm/bolgeler`."""
    return {
        "ilce": {"type": "string", "title": "İlçe", "maxLength": 60, "x-oneri": "ilce", "x-sira": sira},
        "is_merkezi": {
            "type": "string",
            "title": "İş merkezi",
            "maxLength": 80,
            "x-oneri": "is_merkezi",
            "x-yardim": "Müşteri bir iş merkezindeyse yazın. Örneğin İSTOÇ ya da PERPA.",
            "x-sira": sira + 0.1,
        },
    }


def _aday_alanlari(temsilci: dict | None = None) -> dict:
    """Aday ekleme ve düzenleme formunun ortak alanları. `temsilci` yalnız ekleme formunda vardır."""
    return {
        "ad": {"type": "string", "title": "Ad ve soyad", "minLength": 1, "maxLength": 100, "x-sira": 1},
        "kurum_adi": {**_kurum_adi(2), "x-yardim": "Kurumu bilmiyorsanız boş bırakabilirsiniz."},
        "unvan": {"type": "string", "title": "Görevi", "maxLength": 100, "x-sira": 2.5},
        "telefon": {
            "type": "string",
            "format": "telefon",
            "title": "Telefon",
            "maxLength": 20,
            "pattern": "^[+0-9 ()-]{7,20}$",
            "x-yardim": "Ülkeyi seçin. Numarayı 555 000 00 00 gibi yazın.",
            "x-sira": 3,
        },
        "eposta": {"type": "string", "format": "email", "title": "E-posta", "maxLength": 120, "x-sira": 4},
        "sehir": {"type": "string", "title": "Şehir", "maxLength": 60, "x-oneri": "sehir", "x-sira": 4.5},
        **_ilce_ve_merkez(4.6),
        "kaynak": secim("Aday nereden geldi?", [{"kod": k, "ad": ad} for k, ad in KAYNAK_ADLARI.items()], 5),
        **(temsilci or {}),
        "ihtiyac": {**_ihtiyac(), "title": "Adayın ihtiyacı", "x-sira": 7},
    }


def temsilci_alani(temsilciler: list[dict], sira: float, yardim: str) -> dict:
    """Satış temsilcisi alanı. Yalnız yönetim ekibinin formunda vardır.

    Kaydı giren kişi ile satışı getiren kişi farklı olabilir. Hakediş bu alana göre yazılır.
    Ortak kendi adına kaydeder. Bu yüzden ortağın formunda alan yoktur.
    """
    if not temsilciler:
        return {}
    return {"sahip_kodu": {**secim("Satış temsilcisi", temsilciler, sira), "x-arama": True, "x-yardim": yardim}}


def hedefin_alanlari(ozel_alanlar, hedef: str) -> tuple[list[str], dict]:
    """Bir formun açık özel alanlarını şemaya çevirir. `(zorunlu alanlar, alanlar)` döner.

    `ozel_alanlar` form -> tanımlar sözlüğüdür. Eski çağrılar yalnız aday tanımlarının listesini verir.
    """
    if isinstance(ozel_alanlar, dict):
        tanimlar = ozel_alanlar.get(hedef) or []
    else:
        tanimlar = (ozel_alanlar or []) if hedef == "aday" else []
    if hedef in ("aday", "kurum"):
        # Şirket bu alanları daha önce kendi açmış olabilir. Formda CRM'in kendi alanı kalır.
        tanimlar = [t for t in tanimlar if t["anahtar"] not in bolge.ALANLAR]
    return ozel_alan_semasi(tanimlar)


def form_semasi(form: str, secenekler: dict, ozel_alanlar: dict | list | None = None) -> dict | None:
    """Formun şemasını kurar. Tanınmayan form için `None` döner.

    `secenekler` kullanıcının görebildiği kurumları, kişileri ve ürünleri taşır.
    `secenekler["temsilciler"]` kaydın satış temsilcisi olabilecek kişilerdir. Yalnız yönetim ekibinde doludur.
    `ozel_alanlar` şirketin formlara eklediği açık alanlardır. Her form yalnız kendi alanlarını alır.
    """
    temsilciler = secenekler.get("temsilciler") or []
    if form == "kullanici-davet":
        return {
            "type": "object",
            "required": ["ad", "eposta", "rol"],
            "properties": {
                "ad": {"type": "string", "title": "Adı ve soyadı", "minLength": 1, "maxLength": 80, "x-sira": 1},
                "eposta": {
                    "type": "string",
                    "format": "email",
                    "title": "E-posta adresi",
                    "maxLength": 120,
                    "x-yardim": "Davet bu adrese gider.",
                    "x-sira": 2,
                },
                "rol": {
                    **secim("Rolü", [{"kod": rol, "ad": ROL_ADLARI[rol]} for rol in DAVET_ROLLERI], 3),
                    "x-yardim": "Rol, kullanıcının ne yapabileceğini belirler. Rolü sonra değiştirebilirsiniz.",
                },
            },
        }
    if form == "ozel-alan":
        return _ozel_alan_formu(True)
    if form == "ozel-alan-duzenle":
        return _ozel_alan_formu(False)
    if form == "odeme-bildirimi":
        return {
            "type": "object",
            "required": ["odeme_tarihi", "tutar", "dekont_no"],
            "properties": {
                "odeme_tarihi": {
                    "type": "string",
                    "format": "date",
                    "title": "Ödeme günü",
                    "x-yardim": "Havaleyi ya da EFT işlemini yaptığınız günü seçin.",
                    "x-sira": 1,
                },
                "tutar": {"type": "number", "title": "Ödediğiniz tutar (₺)", "minimum": 1, "x-sira": 2},
                "dekont_no": {
                    "type": "string",
                    "title": "Dekont numarası",
                    "minLength": 1,
                    "maxLength": 40,
                    "x-yardim": "Numara bankanın verdiği dekontta yazar.",
                    "x-sira": 3,
                },
                "aciklama": {
                    "type": "string",
                    "format": "cok-satir",
                    "title": "Notunuz",
                    "maxLength": 300,
                    "x-sira": 4,
                },
            },
        }
    if form == "aday":
        ozel_zorunlu, ozel_alanlari = hedefin_alanlari(ozel_alanlar, "aday")
        return {
            "type": "object",
            "required": ["ad", "kaynak", *(["sahip_kodu"] if temsilciler else []), *ozel_zorunlu],
            # Kurum isteğe bağlıdır. Adaya ulaşmak için telefon ya da e-posta gerekir.
            "x-en-az-biri": {"alanlar": ["telefon", "eposta"], "mesaj": ILETISIM_EKSIK},
            "properties": {
                **_aday_alanlari(
                    temsilci_alani(
                        temsilciler,
                        6,
                        "Adayı getiren kişiyi seçin. Müşteri satın alırsa hakediş bu kişiye yazılır.",
                    )
                ),
                **ozel_alanlari,
            },
        }
    if form == "aday-duzenle":
        # Satış temsilcisi ve durum kendi yoluyla değişir. Bu yüzden formda yoktur.
        ozel_zorunlu, ozel_alanlari = hedefin_alanlari(ozel_alanlar, "aday")
        return {
            "type": "object",
            "required": ["ad", "kaynak", *ozel_zorunlu],
            "properties": {**_aday_alanlari(), **ozel_alanlari},
        }
    if form == "firsat":
        firsat_zorunlu, firsat_alanlari = hedefin_alanlari(ozel_alanlar, "firsat")
        return {
            "type": "object",
            "required": ["ad", "kurum_kodu", "tutar", *firsat_zorunlu],
            "properties": {
                **_firsat_alanlari(secenekler),
                **temsilci_alani(
                    temsilciler,
                    7,
                    "Satış kapanırsa hakediş bu kişiye yazılır. Seçmezseniz kurumun satış temsilcisi yazılır.",
                ),
                **firsat_alanlari,
            },
        }
    if form == "firsat-duzenle":
        firsat_zorunlu, firsat_alanlari = hedefin_alanlari(ozel_alanlar, "firsat")
        return {
            "type": "object",
            # Kurum zorunlu değildir: adaydan dönüşen fırsatın kurumu olmayabilir. Dolu kurum boşaltılamaz.
            "required": ["ad", "tutar", *firsat_zorunlu],
            "properties": {**_firsat_alanlari(secenekler), **firsat_alanlari},
        }
    if form in ("kurum", "kurum-duzenle"):
        # Yeni kurumun formunda satış temsilcisi de vardır. Kurumun temsilcisi sonradan bu formla değişmez.
        temsilci = temsilci_alani(temsilciler, 4, "Kurumla ilgilenecek kişiyi seçin.") if form == "kurum" else {}
        kurum_zorunlu, kurum_alanlari = hedefin_alanlari(ozel_alanlar, "kurum")
        return {
            "type": "object",
            "required": ["ad", "sektor", "sehir", *temsilci, *kurum_zorunlu],
            "properties": {
                "ad": {"type": "string", "title": "Kurumun adı", "minLength": 1, "maxLength": 120, "x-sira": 1},
                "sektor": {"type": "string", "title": "Sektör", "minLength": 1, "maxLength": 60, "x-sira": 2},
                "sehir": {"type": "string", "title": "Şehir", "minLength": 1, "maxLength": 60, "x-oneri": "sehir", "x-sira": 3},
                **_ilce_ve_merkez(3.1),
                **temsilci,
                **kurum_alanlari,
            },
        }
    if form in ("kisi", "kisi-duzenle"):
        temsilci = temsilci_alani(temsilciler, 6, "Kişiyle ilgilenecek kişiyi seçin.") if form == "kisi" else {}
        kisi_zorunlu, kisi_alanlari = hedefin_alanlari(ozel_alanlar, "kisi")
        return {
            "type": "object",
            "required": ["ad", *temsilci, *kisi_zorunlu],
            "properties": {
                "ad": {"type": "string", "title": "Ad ve soyad", "minLength": 1, "maxLength": 100, "x-sira": 1},
                "unvan": {"type": "string", "title": "Kurumdaki görevi", "maxLength": 100, "x-sira": 2},
                "telefon": {
                    "type": "string",
                    "format": "telefon",
                    "title": "Telefon",
                    "maxLength": 20,
                    "pattern": "^[+0-9 ()-]{7,20}$",
                    "x-yardim": "Ülkeyi seçin. Numarayı 555 000 00 00 gibi yazın.",
                    "x-sira": 3,
                },
                "eposta": {"type": "string", "format": "email", "title": "E-posta", "maxLength": 120, "x-sira": 4},
                "kurum_kodu": {
                    **secim("Kurum", secenekler.get("kurumlar", []), 1.5),
                    "x-arama": True,
                    "x-yardim": "Kişinin çalıştığı kurumu seçin. Kurum yoksa boş bırakın.",
                },
                **temsilci,
                **kisi_alanlari,
            },
        }
    if form == "urun":
        return {
            "type": "object",
            "required": ["ad", "birim_fiyat", "kdv_yuzdesi"],
            "properties": {
                "ad": {"type": "string", "title": "Ürünün adı", "minLength": 1, "maxLength": 100, "x-sira": 1},
                "birim_fiyat": {
                    "type": "number",
                    "title": "Birim fiyat (₺)",
                    "minimum": 0,
                    "x-yardim": "Fiyatı KDV eklemeden yazın.",
                    "x-sira": 2,
                },
                "kdv_yuzdesi": {
                    "type": "number",
                    "title": "KDV yüzdesi",
                    "minimum": 0,
                    "maximum": 100,
                    "default": 20,
                    "x-sira": 3,
                },
                "ozellikler": {
                    "type": "string",
                    "format": "cok-satir",
                    "title": "Özellikler",
                    "maxLength": 4000,
                    "x-yardim": "Her özelliği ayrı satıra yazın. Özellikler teklifte ürün adının altında yazar.",
                    "x-sira": 4,
                },
            },
        }
    if form == "gorev":
        return {
            "type": "object",
            "required": ["baslik", "bitis_tarihi"],
            "properties": {
                "baslik": {
                    "type": "string",
                    "title": "Görev",
                    "minLength": 1,
                    "maxLength": 200,
                    "x-yardim": "Görevi bir cümleyle yazın. Örneğin teklifi gönderin.",
                    "x-sira": 1,
                },
                "bitis_tarihi": {"type": "string", "format": "date", "title": "Görevin günü", "x-sira": 2},
                "hatirlatma": {
                    "type": "boolean",
                    "title": "Görev gününde hatırlatılsın",
                    "default": True,
                    "x-sira": 3,
                },
            },
        }
    if form == "gorusme":
        return {
            "type": "object",
            "required": ["tur", "ozet"],
            "properties": {
                "tur": {
                    **secim(
                        "Nasıl görüştünüz?",
                        [
                            {"kod": "arama", "ad": "Telefon"},
                            {"kod": "toplanti", "ad": "Toplantı"},
                            {"kod": "eposta", "ad": "E-posta"},
                            {"kod": "ziyaret", "ad": "Ziyaret"},
                        ],
                        1,
                    ),
                    "default": "arama",
                },
                "ozet": {
                    "type": "string",
                    "title": "Görüşmede ne oldu?",
                    "minLength": 1,
                    "maxLength": 500,
                    "x-yardim": "Sonucu bir iki cümleyle yazın.",
                    "x-sira": 2,
                },
            },
        }
    if form in ("donusum", "donusum-kurumsuz"):
        # Fırsat bir kuruma bağlıdır. Adayın kurumu yoksa form kurumu burada sorar.
        kurumsuz = form == "donusum-kurumsuz"
        return {
            "type": "object",
            "required": ["firsat_adi", *(["kurum_adi"] if kurumsuz else []), "tutar"],
            "properties": {
                "firsat_adi": {
                    "type": "string",
                    "title": "Fırsatın adı",
                    "minLength": 1,
                    "maxLength": 120,
                    "x-sira": 1,
                },
                **({"kurum_adi": {**_kurum_adi(1.5), "x-yardim": "Fırsat bu kuruma bağlanır."}} if kurumsuz else {}),
                "tutar": {**_tutar(), "x-sira": 2},
                "beklenen_kapanis": {**_kapanis(), "x-sira": 3},
            },
        }
    if form == "kayip":
        return {
            "type": "object",
            "required": ["kayip_nedeni"],
            "properties": {"kayip_nedeni": secim("Fırsat neden kaybedildi?", KAYIP_NEDENLERI, 1)},
        }
    if form == "ice-aktar-kayit":
        # Kişi ve kurum içe aktarma formu. Ortak kendi adına ekler, bu yüzden ortağın formu boştur.
        return {
            "type": "object",
            "required": ["sahip_kodu"] if temsilciler else [],
            "properties": temsilci_alani(
                temsilciler, 1, "Bu kayıtların satış temsilcisini seçin. Kayıtları bu kişi görür."
            ),
        }
    if form == "ice-aktar":
        return {
            "type": "object",
            "required": ["kaynak", *(["sahip_kodu"] if temsilciler else [])],
            "properties": {
                "kaynak": secim(
                    "Bu adaylar nereden geldi?", [{"kod": k, "ad": ad} for k, ad in KAYNAK_ADLARI.items()], 1
                ),
                **temsilci_alani(
                    temsilciler,
                    2,
                    "Bu adayları getiren kişiyi seçin. Müşteri satın alırsa hakediş bu kişiye yazılır.",
                ),
            },
        }
    if form == "eposta":
        return _eposta_semasi(secenekler.get("metin_projesi") or eposta_sablonu.KOK_PROJE)
    if form == "eposta-imza":
        return {
            "type": "object",
            "required": [],
            "properties": {
                "ad": {"type": "string", "title": "Adınız ve soyadınız", "maxLength": 80, "x-sira": 0},
                "unvan": {
                    "type": "string",
                    "title": "Unvanınız",
                    "maxLength": 80,
                    "x-yardim": "Örneğin: Satış danışmanı",
                    "x-sira": 1,
                },
                "telefon": {
                    "type": "string",
                    "title": "Telefonunuz",
                    "maxLength": 40,
                    "x-yardim": "Örneğin: 0 (532) 000 00 00",
                    "x-sira": 2,
                },
                "eposta": {
                    "type": "string",
                    "format": "email",
                    "title": "İmzada görünen e-posta adresiniz",
                    "maxLength": 120,
                    "x-sira": 3,
                },
            },
        }
    if form == "eposta-teklif":
        return {"type": "object", "required": [], "properties": _eposta_metin_alanlari(1)}
    if form == "eposta-ayarlari":
        return _eposta_ayar_semasi()
    if form in AYAR_BOLUMLERI:
        return ayar_bolumu_semasi(form)
    if form == "kurum-ust":
        return {
            "type": "object",
            "required": [],
            "properties": {
                "ust_kurum_kodu": {
                    **secim("Bu kurum hangi kuruma bağlı?", secenekler.get("kurumlar", []), 1),
                    "x-yardim": "Boş bırakırsanız kurum hiçbir kuruma bağlı olmaz.",
                },
            },
        }
    if form == "destek-talep":
        return _destek_talep_semasi(secenekler)
    if form == "destek-talep-duzenle":
        # Konuyu ve mesajı müşteri yazdı. Yazışma müşterinin adresiyle eşlenir. Sorumlu kendi yoluyla değişir.
        alanlar = _destek_talep_semasi(secenekler)["properties"]
        return {
            "type": "object",
            "required": ["kategori"],
            "properties": {ad: alanlar[ad] for ad in ("kategori", "oncelik", "tur", "kisi_kodu", "kurum_kodu", "firsat_kodu", "aday_kodu")},
        }
    if form == "destek-yanit":
        return {
            "type": "object",
            "required": ["tur", "metin"],
            "properties": {
                "tur": {
                    **secim(
                        "Ne yazıyorsunuz?",
                        [{"kod": "yanit", "ad": "Müşteriye yanıt"}, {"kod": "ic-not", "ad": "İç not"}],
                        1,
                    ),
                    "default": "yanit",
                    "x-yardim": "Yanıt müşteriye e-postayla gider. İç notu yalnız ekip görür.",
                },
                "metin": {
                    "type": "string",
                    "format": "cok-satir",
                    "title": "Metin",
                    "minLength": 1,
                    "maxLength": TALEP_METNI_EN_UZUN,
                    "x-sira": 2,
                },
            },
        }
    if form == "hazir-yanit":
        return {
            "type": "object",
            "required": ["baslik", "icerik"],
            "properties": {
                "baslik": {"type": "string", "title": "Başlık", "minLength": 1, "maxLength": 80, "x-sira": 1},
                "icerik": {
                    "type": "string",
                    "format": "cok-satir",
                    "title": "Yanıtın metni",
                    "minLength": 1,
                    "maxLength": HAZIR_YANIT_EN_UZUN,
                    "x-yardim": "Şu yer tutucuları yazabilirsiniz: {musteri_adi}, {talep_kodu}, {sorumlu_adi}. "
                    "Sunucu bunları talebe göre doldurur.",
                    "x-sira": 2,
                },
                "kategori": {
                    **secim("Hangi konuda kullanılır?", _kodlu(TALEP_KATEGORI_ADLARI), 3),
                    "x-yardim": "Boş bırakırsanız her konuda kullanılır.",
                },
            },
        }
    if form == "teklif":
        return {
            "type": "object",
            "required": ["para_birimi", "kalemler"],
            "properties": {
                "para_birimi": {
                    **secim(
                        "Para birimi",
                        [
                            {"kod": "TRY", "ad": "Türk lirası"},
                            {"kod": "USD", "ad": "ABD doları"},
                            {"kod": "EUR", "ad": "Avro"},
                        ],
                        1,
                    ),
                    "default": "TRY",
                },
                "gecerlilik_tarihi": {
                    "type": "string",
                    "format": "date",
                    "title": "Teklif hangi güne kadar geçerli?",
                    "x-sira": 2,
                },
                "sunum": {
                    **secim(
                        "Fiyat nasıl gösterilsin?",
                        [{"kod": "toplam", "ad": "Tek toplam"}, {"kod": "secenek", "ad": "Paket seçenekleri"}],
                        3,
                    ),
                    "default": "toplam",
                    "x-yardim": "“Tek toplam” kalemleri toplar. “Paket seçenekleri” her kalemi ayrı paket yapar. "
                    "Müşteri paketlerden birini seçer.",
                },
                "kalemler": {
                    "type": "array",
                    "title": "Kalemler",
                    "x-paket-adi": {"alan": "sunum", "deger": "secenek", "baslik": "Paketler"},
                    "minItems": 1,
                    "x-sira": 4,
                    "items": {
                        "type": "object",
                        "required": ["urun_kodu", "miktar"],
                        "properties": {
                            "urun_kodu": secim("Ürün", secenekler.get("urunler", []), 1),
                            "miktar": {"type": "integer", "title": "Miktar", "minimum": 1, "default": 1, "x-sira": 2},
                            "kapsam": {
                                "type": "string",
                                "title": "Kapsam",
                                "maxLength": 80,
                                "x-yardim": "Fiyatın neyi kapsadığını kısaca yazın. Örneğin: Aylık, 100 kullanıcı. "
                                "Bu yazı fiyatı değiştirmez. Başka çalışan sayısı için yöneticiniz fiyatı ürün listesinde değiştirir.",
                                "x-sira": 3,
                            },
                            "iskonto_yuzdesi": {
                                "type": "number",
                                "title": "İskonto yüzdesi",
                                "minimum": 0,
                                "maximum": 100,
                                "default": 0,
                                "x-sira": 4,
                            },
                        },
                    },
                },
                "kapak_yazisi": {
                    "type": "string",
                    "format": "cok-satir",
                    "title": "Kapak yazısı",
                    "maxLength": 600,
                    "x-yardim": "En çok 5 paragraf ve 600 karakter yazın. Boş bırakırsanız belgede ortak giriş yazısı görünür. "
                    "Yazı “Sayın Yetkili,” diye başlayabilir. Belge müşterinin adını biliyorsa onun yerine adı yazar.",
                    "x-sira": 5,
                },
                "kosullar": {
                    "type": "string",
                    "format": "cok-satir",
                    "title": "Bu teklifin koşulları",
                    "maxLength": 1000,
                    "x-yardim": "Her koşulu ayrı satıra yazın. Boş bırakırsanız ayarlardaki ortak koşullar kullanılır.",
                    "x-sira": 6,
                },
            },
        }
    return None


def _kodlu(adlar: dict[str, str]) -> list[dict]:
    return [{"kod": kod, "ad": ad} for kod, ad in adlar.items()]


def _firsat_alanlari(secenekler: dict) -> dict:
    """Yeni fırsat ve fırsat düzenleme formlarının ortak alanları."""
    return {
        "ad": {"type": "string", "title": "Fırsatın adı", "minLength": 1, "maxLength": 120, "x-sira": 1},
        "kurum_kodu": secim("Kurum", secenekler.get("kurumlar", []), 2),
        "kisi_kodu": secim("Görüşülen kişi", secenekler.get("kisiler", []), 3),
        "tutar": {**_tutar(), "x-sira": 4},
        "beklenen_kapanis": {**_kapanis(), "x-sira": 5},
        "ihtiyac": {**_ihtiyac(), "x-sira": 6},
    }


def _destek_talep_semasi(secenekler: dict) -> dict:
    """Destek talebi formu. Bağ listelerinde yalnız kullanıcının gördüğü kayıtlar olur."""
    return {
        "type": "object",
        "required": ["konu", "aciklama", "kategori"],
        "properties": {
            "konu": {"type": "string", "title": "Talebin konusu", "minLength": 1, "maxLength": 140, "x-sira": 1},
            "aciklama": {
                "type": "string",
                "format": "cok-satir",
                "title": "Müşteri ne istiyor?",
                "minLength": 1,
                "maxLength": TALEP_ACIKLAMASI_EN_UZUN,
                "x-yardim": "Müşterinin sorusunu ya da sorununu yazın.",
                "x-sira": 2,
            },
            "kategori": secim("Talep hangi konuda?", _kodlu(TALEP_KATEGORI_ADLARI), 3),
            "oncelik": {**secim("Öncelik", _kodlu(TALEP_ONCELIK_ADLARI), 4), "default": "orta"},
            "tur": secim("Talebin türü", secenekler.get("talep_turleri", []), 5),
            "musteri_eposta": {
                "type": "string",
                "format": "email",
                "title": "Müşterinin e-posta adresi",
                "maxLength": 120,
                "x-yardim": "E-postası olan bir kişi ya da aday seçerseniz boş bırakabilirsiniz.",
                "x-sira": 6,
            },
            "kisi_kodu": secim("Bağlı kişi", secenekler.get("kisiler", []), 7),
            "kurum_kodu": secim("Bağlı kurum", secenekler.get("kurumlar", []), 8),
            "firsat_kodu": secim("Bağlı fırsat", secenekler.get("firsatlar", []), 9),
            "aday_kodu": secim("Bağlı aday", secenekler.get("adaylar", []), 10),
        },
    }


def _eposta_metin_alanlari(ilk_sira: int) -> dict:
    """E-postanın değiştirilebilen metinleri. Boş alan hazır metinle dolar."""
    yardim = "Boş bırakırsanız hazır metin yazılır."
    return {
        "konu": {"type": "string", "title": "Konu satırı", "maxLength": 120, "x-yardim": yardim, "x-sira": ilk_sira},
        "giris": {
            "type": "string",
            "format": "cok-satir",
            "title": "Giriş metni",
            "maxLength": 1200,
            "x-yardim": yardim,
            "x-sira": ilk_sira + 1,
        },
        "kapanis": {
            "type": "string",
            "format": "cok-satir",
            "title": "Kapanış metni",
            "maxLength": 1200,
            "x-yardim": yardim,
            "x-sira": ilk_sira + 2,
        },
    }


def _coklu_secim(baslik: str, secenekler: list[dict], sira: float, ek: dict | None = None) -> dict:
    return {
        "type": "array",
        "title": baslik,
        "items": {
            "type": "string",
            "enum": [s["kod"] for s in secenekler],
            "x-etiketler": {s["kod"]: s["ad"] for s in secenekler},
        },
        "x-sira": sira,
        **(ek or {}),
    }


def _eposta_semasi(proje: str) -> dict:
    veri = eposta_sablonu.veri(proje)
    en_cok = veri["en_cok_kart"]
    return {
        "type": "object",
        "required": ["kitle"],
        "properties": {
            "kitle": {
                **secim("Kime yazıyorsunuz?", [{"kod": k["kod"], "ad": k["ad"]} for k in veri["kitleler"]], 1),
                "default": veri["kitleler"][0]["kod"],
            },
            "talep": {"type": "boolean", "title": "Alıcı önce bilgi istedi mi?", "default": False, "x-sira": 2},
            "kartlar": _coklu_secim(
                "Değer kartları",
                [{"kod": k["kod"], "ad": k["baslik"]} for k in veri["kartlar"]],
                6,
                {
                    "maxItems": en_cok,
                    "x-yardim": f"En çok {en_cok} kart seçin. Boş bırakırsanız kitlenin kartları eklenir.",
                },
            ),
            "urunler": _coklu_secim(
                veri.get("urun_alani", "Ürün tanıtımı"),
                [{"kod": u["kod"], "ad": u["ad"]} for u in veri["urunler"]],
                7,
                {"x-yardim": veri.get("urun_yardimi", "Boş bırakırsanız kitlenin ürünleri eklenir.")},
            ),
            **_randevu_alanlari(veri.get("gorusme_turleri")),
        },
    }


def _randevu_alanlari(turler: list[dict] | None) -> dict:
    """Randevu alanları. Görüşme türü yazılmamış projenin formunda randevu yoktur."""
    if not turler:
        return {}
    return {
        "randevu_tarihi": {
            "type": "string",
            "format": "date",
            "title": "Randevu günü",
            "x-yardim": "Randevu yoksa boş bırakın.",
            "x-sira": 8,
        },
        "randevu_saati": {
            "type": "string",
            "title": "Randevu saati",
            "maxLength": 5,
            "pattern": "^([01][0-9]|2[0-3]):[0-5][0-9]$",
            "x-yardim": "Örneğin: 14:30",
            "x-sira": 9,
        },
        "gorusme_turu": secim("Görüşme türü", turler, 10),
        "gorusme_baglantisi": {
            "type": "string",
            "format": "uri",
            "title": "Görüşme bağlantısı",
            "maxLength": 500,
            "x-yardim": "Çevrim içi görüşmenin adresidir. https:// ile başlar.",
            "x-sira": 11,
        },
    }


# Ayar kaydının bölümleri. Her bölümün kendi ekranı vardır. Bölüm yalnız kendi alanlarını gösterir ve yazar.
# Kayıt tektir: `SP Eposta Ayarlari`. "E-posta ayarları" bölümü öteki bölümlerin alanı olmayan her alandır.
# Böylece sonradan eklenen alan kaybolmaz, e-posta ayarlarında görünür.
AYAR_BOLUMLERI = {
    "eposta-gonderimi": None,
    "teklif-kosullari": ("teklif_kosullari",),
    "yardim-kisileri": tuple(f"yardim_{rol}_{ek}" for rol in ("muhasebe", "operasyon", "sahip") for ek in ("adi", "eposta")),
}


def ayar_bolumu_semasi(bolum: str) -> dict:
    """Ayar formunun bir bölümü. Alanların tanımı bütün formdaki tanımın aynısıdır."""
    sema = _eposta_ayar_semasi()
    secilen = AYAR_BOLUMLERI[bolum]
    ayrilan = {ad for alanlar in AYAR_BOLUMLERI.values() if alanlar for ad in alanlar}
    alanlar = {ad: a for ad, a in sema["properties"].items() if (ad in secilen if secilen else ad not in ayrilan)}
    return {"type": "object", "required": [ad for ad in sema["required"] if ad in alanlar], "properties": alanlar}


def _eposta_ayar_semasi() -> dict:
    return {
        "type": "object",
        "required": ["gonderim_yolu", "gonderen_adi", "gonderen_adresi"],
        "properties": {
            "gonderim_yolu": {
                **secim(
                    "E-posta hangi yoldan gönderilsin?",
                    [
                        {"kod": "frappe-hesabi", "ad": "Kayıtlı e-posta hesabıyla"},
                        {"kod": "mailgun-api", "ad": "Doğrudan Mailgun ile"},
                    ],
                    1,
                ),
                "default": "frappe-hesabi",
            },
            "eposta_hesabi": {
                "type": "string",
                "title": "Kayıtlı e-posta hesabının adı",
                "maxLength": 140,
                "x-yardim": "Örneğin: Mailgun. Bu hesabı sistem yöneticiniz önceden kaydeder.",
                "x-sira": 2,
            },
            "gonderen_adi": {"type": "string", "title": "Gönderen adı", "x-sira": 3, "maxLength": 80},
            "gonderen_adresi": {"type": "string", "title": "Gönderen e-posta adresi", "x-sira": 4, "format": "email"},
            "gonderen_kisi": {
                **secim(
                    "E-posta kimin adresinden gitsin?",
                    [
                        {"kod": "kullanici", "ad": "Oturum açan kullanıcının adresinden"},
                        {"kod": "sabit", "ad": "Her zaman gönderen adresinden"},
                    ],
                    4.5,
                ),
                "default": "kullanici",
                "x-yardim": "Kullanıcının adresi gönderen alan adında değilse e-posta gönderen adresinden gider. "
                "Yanıt yine kullanıcıya döner.",
            },
            "yanit_adresi": {"type": "string", "title": "Yanıtların gideceği adres", "x-sira": 5, "format": "email"},
            "api_tabani": {
                **secim(
                    "Mailgun hesabınız hangi bölgede?",
                    [
                        {"kod": "https://api.mailgun.net", "ad": "ABD bölgesi"},
                        {"kod": "https://api.eu.mailgun.net", "ad": "Avrupa bölgesi"},
                    ],
                    6,
                ),
                "default": "https://api.mailgun.net",
            },
            "alan_adi": {
                "type": "string",
                "title": "Mailgun alan adı",
                "maxLength": 120,
                "pattern": "^[a-z0-9.-]+$",
                "x-yardim": "Örneğin: mg.firmaniz.com",
                "x-sira": 7,
            },
            "api_anahtari": {
                "type": "string",
                "format": "password",
                "title": "Mailgun gönderim anahtarı",
                "maxLength": 200,
                "x-yardim": "Boş bırakırsanız kayıtlı anahtar değişmez. Anahtar bir daha gösterilmez.",
                "x-sira": 8,
            },
            "webhook_anahtari": {
                "type": "string",
                "format": "password",
                "title": "Mailgun bildirim anahtarı",
                "maxLength": 200,
                "x-yardim": "Mailgun teslim sonucunu bu anahtarla bildirir. Boş bırakırsanız kayıtlı anahtar değişmez.",
                "x-sira": 9,
            },
            "imza_unvani": {"type": "string", "title": "İmzadaki unvan", "x-sira": 10, "maxLength": 80},
            "imza_telefonu": {"type": "string", "title": "İmzadaki telefon", "x-sira": 11, "maxLength": 40},
            "firma_adi": {"type": "string", "title": "Firma adı", "x-sira": 12, "maxLength": 120},
            "firma_adresi": {
                "type": "string",
                "title": "Firma adresi",
                "x-sira": 13,
                "format": "cok-satir",
                "maxLength": 400,
            },
            "firma_telefonu": {"type": "string", "title": "Firma telefonu", "x-sira": 14, "maxLength": 40},
            "firma_sitesi": {"type": "string", "title": "Firma sitesi", "x-sira": 15, "format": "uri"},
            # Kullanıcı şirket kutusunu bağlarken sunucu adı yazmaz. Sunucu bu listeden gelir: `crm/posta_sunucusu.py`.
            "posta_sunuculari": {
                "type": "string",
                "format": "cok-satir",
                "title": "Şirket posta sunucuları",
                "maxLength": 2000,
                "x-yardim": "Her satıra bir alan adı ve posta sunucusu yazın. Örneğin: ornek.com = mail.ornek.com",
                "x-sira": 15.5,
            },
            "teklif_kosullari": {
                "type": "string",
                "format": "cok-satir",
                "title": "Teklif koşulları",
                "maxLength": 1000,
                "x-yardim": "Her koşulu ayrı satıra yazın. Koşullar teklif belgesinde madde olur.",
                "x-sira": 16,
            },
            # Yardım ekranının üç iletişim kişisi. Ortaklar bu adresleri Yardım ekranında görür.
            # Altı alan da seçmelidir. Adres boşsa ekran adresin girilmediğini söyler. Okuyan uç `crm/yardim.py` dosyasındadır.
            "yardim_muhasebe_adi": {
                "type": "string",
                "title": "Yardım ekranında muhasebe kişisinin adı",
                "maxLength": 80,
                "x-yardim": "Ortaklar bu kişileri Yardım ekranında görür. "
                "Adresi boş bırakırsanız ekran adresin girilmediğini söyler.",
                "x-sira": 17,
            },
            "yardim_muhasebe_eposta": {
                "type": "string",
                "title": "Yardım ekranında muhasebe e-posta adresi",
                "format": "email",
                "x-sira": 18,
            },
            "yardim_operasyon_adi": {
                "type": "string",
                "title": "Yardım ekranında operasyon kişisinin adı",
                "maxLength": 80,
                "x-sira": 19,
            },
            "yardim_operasyon_eposta": {
                "type": "string",
                "title": "Yardım ekranında operasyon e-posta adresi",
                "format": "email",
                "x-sira": 20,
            },
            "yardim_sahip_adi": {
                "type": "string",
                "title": "Yardım ekranında işletme sahibinin adı",
                "maxLength": 80,
                "x-sira": 21,
            },
            "yardim_sahip_eposta": {
                "type": "string",
                "title": "Yardım ekranında işletme sahibinin e-posta adresi",
                "format": "email",
                "x-sira": 22,
            },
        },
    }


def _sayi_mi(deger) -> bool:
    return isinstance(deger, int | float) and not isinstance(deger, bool) and math.isfinite(deger)


def semayla_dogrula(sema: dict | None, gelen: dict) -> tuple[dict | None, str | None]:
    """Değerleri şemayla doğrular. `(alanlar, None)` ya da `(None, hata cümlesi)` döner.

    Şemada olmayan alan atılır. Boş metin yok sayılır.
    Hata cümlesi alanın başlığıyla kurulur. Böylece kullanıcı hangi alanı düzelteceğini bilir.
    """
    if not sema:
        return None, "Bu form tanınmıyor."
    alanlar = {}
    for ad, tanim in sema["properties"].items():
        baslik = str(tanim.get("title") or ad)
        deger = gelen.get(ad)
        if isinstance(deger, str):
            deger = deger.strip()
        if deger is None or deger == "":
            if ad in sema["required"]:
                return None, f"{baslik} alanını doldurun."
            continue
        hatali = (None, f"{baslik} alanını düzeltin.")
        tur = tanim.get("type")
        if tur == "string":
            if not isinstance(deger, str):
                return hatali
            if isinstance(tanim.get("maxLength"), int) and len(deger) > tanim["maxLength"]:
                return hatali
            if isinstance(tanim.get("enum"), list) and deger not in tanim["enum"]:
                return hatali
            if tanim.get("format") == "date" and not TARIH.match(deger):
                return hatali
            if tanim.get("format") == "email" and not EPOSTA.match(deger):
                return hatali
            if isinstance(tanim.get("pattern"), str) and not re.search(tanim["pattern"], deger):
                return hatali
        elif tur in ("number", "integer"):
            if not _sayi_mi(deger):
                return hatali
            if tur == "integer":
                if float(deger) != int(deger):
                    return hatali
                deger = int(deger)
            if _sayi_mi(tanim.get("minimum")) and deger < tanim["minimum"]:
                return hatali
            if _sayi_mi(tanim.get("maximum")) and deger > tanim["maximum"]:
                return hatali
        elif tur == "boolean" and not isinstance(deger, bool):
            return hatali
        alanlar[ad] = deger
    biri = sema.get("x-en-az-biri")
    if biri and not any(ad in alanlar for ad in biri["alanlar"]):
        return None, biri["mesaj"]
    if "ilce" in sema["properties"] and "sehir" in sema["properties"]:
        yer, mesaj = bolge.duzelt(*(alanlar.get(ad) for ad in bolge.ALANLAR))
        if mesaj:
            return None, mesaj
        alanlar.update({ad: deger for ad, deger in yer.items() if deger})
    return alanlar, None
