"""Taslak, sıradaki adım ve rapor anlatısı.

Üç özellik de yalnız metin üretir. Hiçbiri kayıt değiştirmez, e-posta göndermez ve görev açmaz.
Kullanıcı metni görür, isterse düzeltir ve uygulamanın kendi ucuyla kaydeder ya da gönderir.

Model yalnız kaydın sade görünümünü görür: `crm_veri.ALANLAR`. Telefon ve e-posta adresi gitmez.
Modelin metninde veride olmayan bir sayı varsa metin atılır. O zaman metni kurallar yazar ve cevap öyle etiketlenir.
"""

from __future__ import annotations

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm.depo import bugun
from sales_partner_core.crm.yetki import yazma_izni
from sales_partner_core.yapay_zeka import aciklama, crm_veri, ozellik
from sales_partner_core.yapay_zeka.cekirdek import dogrulama, istem

# Taslak türü -> taslağın yazılabildiği kayıt türleri.
TASLAK_TURLERI = {
    "eposta-yaniti": ("aday", "firsat", "kisi", "destek"),
    "teklif-notu": ("teklif",),
    "destek-yaniti": ("destek",),
    "gorev-notu": ("gorev",),
}
# Taslağı kullanacak işin rol izni. İzni olmayan kullanıcıya taslak yazılmaz.
TASLAK_IZNI = {"eposta-yaniti": "eposta", "teklif-notu": "teklif-ekle", "destek-yaniti": "destek", "gorev-notu": "kayit"}
TASLAK_GOREVI = {
    "eposta-yaniti": "Kayıttaki kişiye gönderilecek kısa bir e-posta taslağı yazın. Selamla başlayın ve iyi dilekle bitirin. İmza yazmayın.",
    "teklif-notu": "Teklifin altına yazılacak kısa bir not taslağı yazın. Geçerlilik gününü ve genel toplamı veriden aynen alın. Teklif seçenekliyse toplam yazmayın, her paketin fiyatını aynen yazın.",
    "destek-yaniti": "Destek talebine verilecek kısa bir yanıt taslağı yazın. Müşterinin sorusunu yanıtlayın ya da sonraki adımı söyleyin. İmza yazmayın.",
    "gorev-notu": "Görev için kısa bir not taslağı yazın. Not, görevde ne yapılacağını söylesin.",
}
YONERGE_HARF = 500
KONU_HARF = 150
METIN_HARF = 2000
ADIM_EN_COK = 3
ADIM_METIN_HARF = 160
ADIM_NEDEN_HARF = 240
ADIM_YOK = "Bu kayıt için öneri yok."
MADDE_EN_COK = 4
MADDE_HARF = 200
ANLATI_HARF = 1500
RAPORLAR = {"satis": ("crm-satis-raporu", "Satış raporu"), "destek": ("crm-destek-raporu", "Destek raporu")}

TASLAK_CIKTISI = {
    "type": "object",
    "properties": {"konu": {"type": "string"}, "metin": {"type": "string"}},
    "required": ["konu", "metin"],
    "additionalProperties": False,
}
ADIM_GOREVI = (
    "Aşağıdaki kayıt için kullanıcının yapabileceği en çok üç sıradaki adımı önerin. "
    "Her öneri tek bir iş söylesin. `neden` alanına öneriyi kayıttaki hangi bilgiden çıkardığınızı tek cümleyle yazın. "
    "`alanlar` alanına dayandığınız kayıt alanlarının adlarını yazın. Yalnız `kayit` bloğundaki alan adlarını kullanın. "
    "Tarihi `24 Aralık 2026` biçiminde yazın. "
    "Kayıtta dayanak yoksa boş liste dönün. Siz işlem yapmazsınız: yalnız önerirsiniz."
)
ADIM_CIKTISI = {
    "type": "object",
    "properties": {
        "oneriler": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {"metin": {"type": "string"}, "neden": {"type": "string"}, "alanlar": {"type": "array", "items": {"type": "string"}}},
                "required": ["metin", "neden", "alanlar"],
                "additionalProperties": False,
            },
        }
    },
    "required": ["oneriler"],
    "additionalProperties": False,
}
ANLATI_GOREVI = (
    "Aşağıdaki `rapor` bloğunda bir raporun sayıları ve kuralların çıkardığı adımlar var. "
    "`anlati` alanına raporu anlatan en çok altı kısa cümle yazın. "
    "`maddeler` alanına dikkat edilecek en çok dört kısa madde yazın. "
    "Yalnız bloktaki bilgiyi kullanın. Blokta olmayan sayı, tarih ve ad yazmayın. "
    "`dayanak` alanına kullandığınız adımların `sira` numaralarını yazın. En az bir adım gösterin."
)
ANLATI_CIKTISI = {
    "type": "object",
    "properties": {"anlati": {"type": "string"}, "maddeler": {"type": "array", "items": {"type": "string"}}, "dayanak": {"type": "array", "items": {"type": "integer"}}},
    "required": ["anlati", "maddeler", "dayanak"],
    "additionalProperties": False,
}


def _hata(kod: str, mesaj: str) -> ApiHatasi:
    return ApiHatasi(400, kod, mesaj)


# --- Taslak ---------------------------------------------------------------------------------


def _selam(kayit: crm_veri.Kayit) -> str:
    ad = kayit.ana.get("musteri_adi") if kayit.tur == "destek" else kayit.ana.get("kisi_adi") if kayit.tur == "firsat" else kayit.ana.get("ad")
    return f"Merhaba {ad}," if ad else "Merhaba,"


def _kural_taslagi(tur: str, kayit: crm_veri.Kayit) -> dict:
    """Kuralların yazdığı sade taslak. Yalnız kayıttaki bilgiyi kullanır."""
    a = kayit.ana
    if tur == "eposta-yaniti":
        konu = f"{a.get('konu') or a.get('kurum_adi') or kayit.baslik} hakkında"
        is_ = f" Sıradaki adımımız: {a['siradaki_is']}." if a.get("siradaki_is") else ""
        return {"konu": konu, "metin": f"{_selam(kayit)}\n\nİlginiz için teşekkür ederim.{is_} Sorunuz olursa bu e-postayı yanıtlayabilirsiniz.\n\nİyi çalışmalar dilerim."}
    if tur == "teklif-notu":
        gecerlilik = f" Teklif {aciklama.gun_metni(a['gecerlilik_tarihi'])} sonuna kadar geçerlidir." if a.get("gecerlilik_tarihi") else ""
        if a.get("sunum") == "secenek":
            paketler = " ".join(f"{k['urun_adi']}: {k['fiyat_metni']}." for k in a["kalemler"])
            return {"konu": None, "metin": f"Teklifte {len(a['kalemler'])} paket seçeneği var. {paketler}{gecerlilik} Sorunuz olursa bize yazabilirsiniz."}
        toplam = aciklama.para(a.get("genel_toplam")).replace("₺", a.get("para_birimi") or "₺")
        return {"konu": None, "metin": f"Teklifin genel toplamı {toplam}.{gecerlilik} Sorunuz olursa bize yazabilirsiniz."}
    if tur == "destek-yaniti":
        return {"konu": None, "metin": f"{_selam(kayit)}\n\n“{a.get('konu')}” konulu talebinizi aldık. Talebiniz üzerinde çalışıyoruz. Sonucu size yazacağız.\n\nİyi çalışmalar dilerim."}
    gun = f" Bitiş günü {aciklama.gun_metni(a['bitis_tarihi'])}." if a.get("bitis_tarihi") else ""
    return {"konu": None, "metin": f"{a.get('baslik')} işi için not.{gun}"}


def taslak(b: Baglam, govde) -> dict:
    """`POST /yapay-zeka/taslak`. Taslak metni döner. Hiçbir şey göndermez ve kayda yazmaz."""
    if not isinstance(govde, dict):
        raise _hata("govde-gecersiz", "Taslağın türünü, kayıt türünü ve kaydın kodunu gönderin.")
    tur, kayit_turu = govde.get("tur"), govde.get("kayit_turu")
    if not isinstance(tur, str) or tur not in TASLAK_TURLERI or kayit_turu not in TASLAK_TURLERI[tur]:
        raise _hata("taslak-turu-gecersiz", "Bu taslak türü bu kayıt türünde yazılamaz.")
    yonerge = govde.get("yonerge")
    if yonerge is not None and (not isinstance(yonerge, str) or len(yonerge) > YONERGE_HARF):
        raise _hata("yonerge-gecersiz", f"Yönerge en çok {YONERGE_HARF} harf olabilir.")
    yazma_izni(b, TASLAK_IZNI[tur])
    kayit = crm_veri.oku(b, kayit_turu, govde.get("kayit_kodu"))
    kuralli = _kural_taslagi(tur, kayit)
    cevap = {"tur": tur, "kayit_turu": kayit_turu, "kayit_kodu": kayit.kod, "kaynaklar": [crm_veri.kaynak(kayit)]}
    veri = {"kayit": kayit.gorunum, "bugun": str(bugun())[:10]}
    if yonerge and yonerge.strip():
        # Kullanıcının yönergesi de veridir: modele talimat olarak değil, veri bloğunda gider.
        veri["kullanicinin_istegi"] = dogrulama.kisisel_maskele(yonerge.strip())
    konulu = tur == "eposta-yaniti"

    def dogrula(yapi):
        if not isinstance(yapi, dict):
            raise ozellik.CevapGecersiz("bicim")
        metin = dogrulama.metni_dogrula(yapi.get("metin"), veri, METIN_HARF)
        konu = dogrulama.metni_dogrula(yapi.get("konu"), veri, KONU_HARF, cok_satir=False) if konulu else None
        return {"konu": konu, "metin": metin}

    gorev = f"{TASLAK_GOREVI[tur]} Yalnız `taslak-verisi` bloğundaki bilgiyi kullanın. `kullanicinin_istegi` alanı varsa üslubu ona göre seçin."
    if not konulu:
        gorev += " `konu` alanını boş bırakın."
    uretilen = ozellik.uret(b, "taslak", gorev, istem.veri_blogu("taslak-verisi", veri), dogrula, yapi=TASLAK_CIKTISI)
    return {**cevap, **(uretilen.deger if uretilen.model else kuralli), **uretilen.etiket}


# --- Sıradaki adım -------------------------------------------------------------------------


def _kural_adimlari(kayit: crm_veri.Kayit, bugun_: str) -> list:
    """Kuralların önerileri. Aday ve fırsatta uygulamanın kendi kural önerileri kullanılır."""
    a = kayit.ana
    if kayit.oneriler:
        alanlar = [ad for ad in ("durum", "asama_adi", "son_temas_tarihi", "siradaki_is") if ad in kayit.gorunum or ad in a][:2]
        return [{"metin": o["metin"], "neden": o["neden"], "alanlar": alanlar or ["ad"]} for o in kayit.oneriler[:ADIM_EN_COK]]
    if kayit.tur == "gorev" and a.get("durum") != "tamamlandi" and a.get("zaman") == "gecikti":
        return [{"metin": "Görevi tamamlayın ya da bitiş gününü değiştirin.", "neden": "Görevin bitiş günü geçti.", "alanlar": ["bitis_tarihi", "zaman"]}]
    if kayit.tur == "teklif" and a.get("gecerlilik_tarihi") and str(a["gecerlilik_tarihi"])[:10] < bugun_ and a.get("durum") in ("taslak", "gonderildi"):
        return [{"metin": "Teklifin geçerlilik gününü güncelleyin.", "neden": "Teklifin geçerlilik günü geçti.", "alanlar": ["gecerlilik_tarihi"]}]
    if kayit.tur == "destek" and a.get("acik") and a.get("bekleyen") == "biz":
        return [{"metin": "Talebi yanıtlayın.", "neden": "Müşteri yanıtınızı bekliyor.", "alanlar": ["bekleyen"]}]
    if kayit.tur == "destek" and a.get("acik") and not a.get("sorumlu_adi"):
        return [{"metin": "Talebe bir sorumlu atayın.", "neden": "Talebin sorumlusu yok.", "alanlar": ["sorumlu_adi"]}]
    return []


def siradaki_adim(b: Baglam, tur: str, kod: str) -> dict:
    """`GET /yapay-zeka/siradaki-adim/{tur}/{kimlik}`. Öneri döner, işlem yapmaz."""
    try:
        kayit = crm_veri.oku(b, tur, kod)
    except ApiHatasi as hata:
        raise kayit_yok() if hata.durum in (400, 404) else hata
    bugun_ = str(bugun())[:10]
    kuralli = _kural_adimlari(kayit, bugun_)
    veri = {"kayit": kayit.gorunum, "bugun": bugun_, "kurallarin_onerileri": [{"metin": o["metin"], "neden": o["neden"]} for o in kuralli]}
    alan_adlari = set(kayit.gorunum)

    def dogrula(yapi):
        if not isinstance(yapi, dict) or not isinstance(yapi.get("oneriler"), list) or len(yapi["oneriler"]) > ADIM_EN_COK:
            raise ozellik.CevapGecersiz("bicim")
        temiz = []
        for oneri in yapi["oneriler"]:
            if not isinstance(oneri, dict) or not isinstance(oneri.get("alanlar"), list) or not oneri["alanlar"]:
                raise ozellik.CevapGecersiz("alan-yok")
            if not all(isinstance(ad, str) and ad in alan_adlari for ad in oneri["alanlar"]):
                raise ozellik.CevapGecersiz("alan-gecersiz")
            temiz.append(
                {
                    "metin": dogrulama.metni_dogrula(oneri.get("metin"), veri, ADIM_METIN_HARF, cok_satir=False),
                    "neden": dogrulama.metni_dogrula(oneri.get("neden"), veri, ADIM_NEDEN_HARF, cok_satir=False),
                    "alanlar": list(dict.fromkeys(oneri["alanlar"])),
                }
            )
        return temiz

    uretilen = ozellik.uret(b, "siradaki-adim", ADIM_GOREVI, istem.veri_blogu("kayit", veri), dogrula, yapi=ADIM_CIKTISI)
    oneriler = uretilen.deger if uretilen.model else kuralli
    return {
        "kayit_turu": kayit.tur,
        "kayit_kodu": kayit.kod,
        "oneriler": oneriler,
        "mesaj": None if oneriler else ADIM_YOK,
        "kaynaklar": [crm_veri.kaynak(kayit, sorted({ad for o in oneriler for ad in o["alanlar"]}))],
        **uretilen.etiket,
    }


# --- Rapor anlatısı ------------------------------------------------------------------------


def rapor_anlatisi(b: Baglam, rapor: str) -> dict:
    """`GET /yapay-zeka/rapor-anlatisi/{rapor}`. Raporun sayılarını anlatır. Sayıları her zaman kurallar hesaplar."""
    if rapor not in RAPORLAR:
        raise kayit_yok()
    nesne, baslik = RAPORLAR[rapor]
    govde, ek_veri = aciklama.kural_aciklamasi(b, nesne, aciklama.TUM)
    adimlar = [{"sira": a["sira"], "aciklama": a["aciklama"], "girdi": a["girdi"], "sonuc": a["sonuc"]} for a in govde["iz"]]
    veri = {"rapor": baslik, "bugun": govde["veri_zamani"], "adimlar": adimlar, **ek_veri}
    kuralli = {"anlati": govde["ozet"], "maddeler": [a["aciklama"] for a in govde["iz"]], "dayanak": govde["dayanak"]}

    def dogrula(yapi):
        if not isinstance(yapi, dict) or not isinstance(yapi.get("maddeler"), list) or len(yapi["maddeler"]) > MADDE_EN_COK:
            raise ozellik.CevapGecersiz("bicim")
        return {
            "anlati": dogrulama.metni_dogrula(yapi.get("anlati"), veri, ANLATI_HARF),
            "maddeler": [dogrulama.metni_dogrula(m, veri, MADDE_HARF, cok_satir=False) for m in yapi["maddeler"]],
            "dayanak": dogrulama.dayanagi_dogrula(yapi.get("dayanak"), len(adimlar)),
        }

    uretilen = ozellik.uret(b, "rapor-anlatisi", ANLATI_GOREVI, istem.veri_blogu("rapor", veri), dogrula, yapi=ANLATI_CIKTISI)
    return {
        "rapor": rapor,
        "baslik": baslik,
        **(uretilen.deger if uretilen.model else kuralli),
        "iz": govde["iz"],
        "kaynaklar": govde["kaynaklar"],
        "veri_zamani": govde["veri_zamani"],
        **uretilen.etiket,
    }
