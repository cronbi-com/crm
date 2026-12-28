"""CRM kayıtlarının, listelerinin, raporlarının ve sayılarının açıklaması ve özeti.

Açıklamanın izini her zaman kurallar kurar. Her adım hangi alanı kullandığını `girdi` alanında gösterir.
`kaynaklar` açıklamanın dayandığı kayıtları ve satırları listeler. Her kaynak kullanılan alan adlarını taşır.
Hazır anahtar varsa model iki metin yazar: “neden böyle?” cümlesi ve kısa özet. Model yalnız izi ve sade kaydı görür.
Model dayandığı adımların numarasını da verir. Olmayan adımı gösteren ya da veride olmayan sayı yazan cevap atılır.
O zaman cümleyi ve özeti kurallar yazar ve cevap öyle etiketlenir.

Kaydı ve listeyi uygulamanın kendi okuma işlevi okur. Kullanıcının göremediği kayıt burada da görünmez.

“Bugün” ve “Genel özet” sayıları için giriş `sayi_kaydet` işlevidir. Sayının sahibi bir işlev kaydeder.
İşlev sayının adını, tanımını, değerini ve arkasındaki satırları döner. Açıklama bu dört bilgiden kurulur.
"""

from __future__ import annotations

import datetime
from collections import Counter
from dataclasses import dataclass, field

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm import destek, gorunum, kayitlar, teklif
from sales_partner_core.crm.depo import Depo, bugun
from sales_partner_core.crm.sabitler import ADAY_DURUM_ADLARI
from sales_partner_core.crm.yetki import satis_raporu_izni, satis_toplami_gorur
from sales_partner_core.yapay_zeka import crm_veri, ozellik
from sales_partner_core.yapay_zeka.cekirdek import dogrulama, istem, sozler

KAYIT_NESNELERI = tuple(f"crm-{tur}" for tur in crm_veri.KAYIT_TURLERI)
LISTE_NESNELERI = tuple(f"crm-{tur}-listesi" for tur in crm_veri.KAYIT_TURLERI)
RAPOR_NESNELERI = ("crm-satis-raporu", "crm-destek-raporu")
SAYI_NESNESI = "crm-sayi"
NESNELER = (*KAYIT_NESNELERI, *LISTE_NESNELERI, *RAPOR_NESNELERI, SAYI_NESNESI)
# Listenin ve raporun kimliği sabittir. Kayıt türünde kimlik kaydın kodudur. Sayıda kimlik sayının kodudur.
TUM = "tum"
NESNE_ADLARI = {
    "crm-aday": "Aday", "crm-firsat": "Fırsat", "crm-kisi": "Kişi", "crm-kurum": "Kurum", "crm-gorev": "Görev",
    "crm-teklif": "Teklif", "crm-destek": "Destek talebi", "crm-aday-listesi": "Aday listesi",
    "crm-firsat-listesi": "Fırsat listesi", "crm-kisi-listesi": "Kişi listesi", "crm-kurum-listesi": "Kurum listesi",
    "crm-gorev-listesi": "Görev listesi", "crm-teklif-listesi": "Teklif listesi", "crm-destek-listesi": "Destek talebi listesi",
    "crm-satis-raporu": "Satış raporu", "crm-destek-raporu": "Destek raporu", "crm-sayi": "Sayı",
}  # fmt: skip
EKSIK_ADLARI = {"kisi": "kişi", "ihtiyac": "ihtiyaç", "son-gorusme": "son görüşme", "siradaki-is": "sıradaki iş"}
SATIR_EN_COK = 10
NEDEN_HARF = 300
OZET_HARF = 1200

GOREV = (
    "Aşağıdaki `aciklama` bloğunda bir kaydın ya da bir listenin durumu ve kuralların çıkardığı adımlar var. "
    "İki metin yazın. `neden` alanına durumun nedenini tek cümleyle yazın. "
    "`ozet` alanına en çok dört kısa cümlelik bir özet yazın. "
    "Yalnız bloktaki bilgiyi kullanın. Blokta olmayan sayı, tarih ve ad yazmayın. "
    "`dayanak` alanına kullandığınız adımların `sira` numaralarını yazın. En az bir adım gösterin."
)
CIKTI = {
    "type": "object",
    "properties": {"neden": {"type": "string"}, "ozet": {"type": "string"}, "dayanak": {"type": "array", "items": {"type": "integer"}}},
    "required": ["neden", "ozet", "dayanak"],
    "additionalProperties": False,
}

# Sayı kodu -> sayıyı anlatan işlev. İşlev `(b)` alır. Dönen sözlük: `ad`, `tanim`, `deger`, `birim`, `satirlar`.
# Satır: `tur`, `kimlik`, `baslik` ve kullanılan `alanlar` sözlüğü. İşlev kullanıcının iznini kendisi uygular.
SAYILAR: dict = {}


def sayi_kaydet(kod: str, saglayici) -> None:
    """Bir sayıyı açıklanabilir yapar. Örnek kod: `bugun.geciken-gorev`."""
    if not isinstance(kod, str) or not kod or "/" in kod or not callable(saglayici):
        raise ValueError("Sayının kodu eğik çizgi taşımayan bir metin, sağlayıcısı bir işlev olmalı.")
    SAYILAR[kod] = saglayici


@dataclass
class Taslak:
    """Kuralların kurduğu açıklama. `veri` modele giden sade bilgidir."""

    adimlar: list = field(default_factory=list)
    kaynaklar: list = field(default_factory=list)
    veri: dict = field(default_factory=dict)

    def adim(self, blok: str, cumle: str, girdi: dict, sonuc: dict | None = None) -> None:
        self.adimlar.append({"blok": blok, "kural_surumu": None, "girdi": girdi, "sonuc": sonuc or {}, "aciklama": cumle})


def para(tutar) -> str:
    """Tutarı yazar. Örnek: `12.500 ₺` ve `1.250,50 ₺`."""
    tutar = float(tutar or 0)
    tam, kesir = divmod(round(abs(tutar) * 100), 100)
    metin = f"{tam:,}".replace(",", ".")
    if kesir:
        metin += f",{kesir:02d}"
    return f"{'-' if tutar < 0 else ''}{metin} ₺"


def yuzde(oran) -> str:
    deger = float(oran or 0) * 100
    return str(round(deger)) if abs(deger - round(deger)) < 1e-9 else f"{deger:.1f}".replace(".", ",")


def _gun(metin) -> datetime.date | None:
    try:
        return datetime.date.fromisoformat(str(metin)[:10])
    except ValueError:
        return None


def gun_metni(metin) -> str:
    gun = _gun(metin)
    return sozler.tarih_metni(datetime.datetime.combine(gun, datetime.time())) if gun else str(metin)


def _fark(bugun_: str, gun) -> int | None:
    bas, son = _gun(gun), _gun(bugun_)
    return (son - bas).days if bas and son else None


def _siradaki_is(t: Taslak, satir: dict, ad: str) -> None:
    if satir.get("siradaki_is"):
        t.adim(
            "siradaki-is",
            f"Sıradaki iş: {satir['siradaki_is']}. İşin günü {gun_metni(satir.get('siradaki_is_tarihi'))}.",
            {"siradaki_is": satir["siradaki_is"], "siradaki_is_tarihi": satir.get("siradaki_is_tarihi")},
        )
    else:
        t.adim("siradaki-is", f"Bu {ad} için açık görev yok.", {"siradaki_is": None})


def _oneriler(t: Taslak, kayit: crm_veri.Kayit) -> None:
    for oneri in kayit.oneriler:
        t.adim("oneri", f"{oneri['metin']} {oneri['neden']}", {"oneri": oneri.get("kimlik")})


def _aday(b: Baglam, t: Taslak, k: crm_veri.Kayit, bugun_: str) -> None:
    a = k.ana
    t.adim("durum", f"Aday “{ADAY_DURUM_ADLARI.get(a['durum'], a['durum'])}” durumunda.", {"durum": a["durum"]})
    if a.get("son_temas_tarihi"):
        gecen = _fark(bugun_, a["son_temas_tarihi"])
        t.adim(
            "son-temas",
            f"Son temas {gun_metni(a['son_temas_tarihi'])} oldu. Üzerinden {gecen} gün geçti.",
            {"son_temas_tarihi": a["son_temas_tarihi"]},
            {"gecen_gun": gecen},
        )
    else:
        t.adim("son-temas", "Bu adayla henüz görüşme kaydı yok.", {"son_temas_tarihi": None})
    _siradaki_is(t, a, "aday")
    _oneriler(t, k)


def _firsat(b: Baglam, t: Taslak, k: crm_veri.Kayit, bugun_: str) -> None:
    f = k.ana
    durum = "Fırsat açık." if f.get("acik") else "Fırsat kapandı."
    t.adim("asama", f"Fırsat “{f['asama_adi']}” aşamasında. {durum}", {"asama_adi": f["asama_adi"], "acik": bool(f.get("acik"))})
    t.adim(
        "tutar",
        f"Tutar {para(f['tutar'])}. Kazanma olasılığı yüzde {yuzde(f.get('olasilik'))}. Beklenen tutar {para(f.get('beklenen_tutar'))}.",
        {"tutar": f["tutar"], "olasilik": f.get("olasilik")},
        {"beklenen_tutar": f.get("beklenen_tutar")},
    )
    if f.get("beklenen_kapanis"):
        gecen = _fark(bugun_, f["beklenen_kapanis"])
        gecti = " Bu gün geçti." if f.get("acik") and gecen is not None and gecen > 0 else ""
        t.adim("kapanis", f"Beklenen kapanış günü {gun_metni(f['beklenen_kapanis'])}.{gecti}", {"beklenen_kapanis": f["beklenen_kapanis"]}, {"gecen_gun": gecen})
    if f.get("kayip_nedeni_adi"):
        t.adim("kayip", f"Fırsat kaybedildi. Nedeni: {f['kayip_nedeni_adi']}.", {"kayip_nedeni_adi": f["kayip_nedeni_adi"]})
    if f.get("eksikler"):
        adlar = ", ".join(EKSIK_ADLARI.get(e, str(e)) for e in f["eksikler"])
        t.adim("eksikler", f"Fırsatta eksik bilgi var: {adlar}.", {"eksikler": list(f["eksikler"])})
    if f.get("acik"):
        _siradaki_is(t, f, "fırsat")
    _oneriler(t, k)


def _bagli_firsatlar(t: Taslak, ayrinti: dict) -> None:
    for f in (ayrinti.get("firsatlar") or [])[: crm_veri.BAGLI_EN_COK]:
        t.kaynaklar.append({"tur": "crm-firsat", "kimlik": f["kod"], "surum": None, "baslik": f["ad"], "adres": None, "alanlar": ["asama_adi", "tutar"]})


def _kisi(b: Baglam, t: Taslak, k: crm_veri.Kayit, bugun_: str) -> None:
    kisi = k.ana
    unvan = f" Unvanı {kisi['unvan']}." if kisi.get("unvan") else ""
    t.adim("kurum", f"{kisi['ad']}, {kisi.get('kurum_adi') or 'kurumu yazılmamış bir yerde'} çalışıyor.{unvan}", {"kurum_adi": kisi.get("kurum_adi"), "unvan": kisi.get("unvan")})
    t.adim("firsatlar", f"Bu kişinin {kisi.get('acik_firsat_sayisi', 0)} açık fırsatı var.", {"acik_firsat_sayisi": kisi.get("acik_firsat_sayisi", 0)})
    _bagli_firsatlar(t, k.ayrinti)


def _kurum(b: Baglam, t: Taslak, k: crm_veri.Kayit, bugun_: str) -> None:
    kurum = k.ana
    t.adim("kurum", f"{kurum['ad']}, {kurum.get('sehir') or 'şehri yazılmamış'} şehrinde ve {kurum.get('sektor') or 'yazılmamış'} sektöründe.", {"sehir": kurum.get("sehir"), "sektor": kurum.get("sektor")})
    t.adim("kisiler", f"Kurumda {kurum.get('kisi_sayisi', 0)} kişi kayıtlı.", {"kisi_sayisi": kurum.get("kisi_sayisi", 0)})
    t.adim(
        "firsatlar",
        f"Kurumun {kurum.get('acik_firsat_sayisi', 0)} açık fırsatı var. Açık fırsatların tutarı {para(kurum.get('acik_firsat_tutari'))}.",
        {"acik_firsat_sayisi": kurum.get("acik_firsat_sayisi", 0), "acik_firsat_tutari": kurum.get("acik_firsat_tutari", 0)},
    )
    if kurum.get("ust_kurum_adi"):
        t.adim("ust-kurum", f"Kurum, {kurum['ust_kurum_adi']} kurumuna bağlı.", {"ust_kurum_adi": kurum["ust_kurum_adi"]})
    _bagli_firsatlar(t, k.ayrinti)


def _gorev(b: Baglam, t: Taslak, k: crm_veri.Kayit, bugun_: str) -> None:
    g = k.ana
    girdi = {"durum": g["durum"], "bitis_tarihi": g["bitis_tarihi"], "zaman": g.get("zaman")}
    if g["durum"] == "tamamlandi":
        t.adim("durum", "Görev tamamlandı.", girdi)
    elif g.get("zaman") == "gecikti":
        gecen = _fark(bugun_, g["bitis_tarihi"])
        t.adim("durum", f"Görevin bitiş günü {gun_metni(g['bitis_tarihi'])} idi. Görev {gecen} gündür gecikmiş durumda.", girdi, {"gecen_gun": gecen})
    elif g.get("zaman") == "bugun":
        t.adim("durum", "Görevin bitiş günü bugün.", girdi)
    else:
        t.adim("durum", f"Görevin bitiş günü {gun_metni(g['bitis_tarihi'])}.", girdi)
    if g.get("kayit_adi"):
        t.adim("kayit", f"Görev “{g['kayit_adi']}” kaydına bağlı.", {"kayit_turu": g.get("kayit_turu"), "kayit_adi": g["kayit_adi"]})
        t.kaynaklar.append({"tur": f"crm-{g.get('kayit_turu')}", "kimlik": g.get("kayit_kodu"), "surum": None, "baslik": g["kayit_adi"], "adres": None, "alanlar": ["ad"]})
    if g.get("sorumlu_adi"):
        t.adim("sorumlu", f"Görevin sorumlusu {g['sorumlu_adi']}.", {"sorumlu_adi": g["sorumlu_adi"]})


def _teklif(b: Baglam, t: Taslak, k: crm_veri.Kayit, bugun_: str) -> None:
    tk = k.ana
    t.adim("durum", f"Teklif “{tk['durum_adi']}” durumunda.", {"durum_adi": tk["durum_adi"]})
    if tk["sunum"] == "secenek":
        for p in tk["kalemler"]:
            secildi = " Müşteri bu paketi seçti." if p["sira"] == tk["secilen_paket"] else ""
            t.adim("paket", f"{p['urun_adi']} paketinin fiyatı {p['fiyat_metni']}.{secildi}", {"fiyat_metni": p["fiyat_metni"]})
    else:
        t.adim(
            "tutar",
            f"Ara toplam {para(tk['ara_toplam'])}. İskonto {para(tk['iskonto_tutari'])}. KDV {para(tk['kdv_tutari'])}. Genel toplam {para(tk['genel_toplam'])}.",
            {"ara_toplam": tk["ara_toplam"], "iskonto_tutari": tk["iskonto_tutari"], "kdv_tutari": tk["kdv_tutari"]},
            {"genel_toplam": tk["genel_toplam"], "para_birimi": tk.get("para_birimi")},
        )
    if tk.get("gecerlilik_tarihi"):
        gecen = _fark(bugun_, tk["gecerlilik_tarihi"])
        gecti = " Bu gün geçti." if gecen is not None and gecen > 0 else ""
        t.adim("gecerlilik", f"Teklif {gun_metni(tk['gecerlilik_tarihi'])} sonuna kadar geçerli.{gecti}", {"gecerlilik_tarihi": tk["gecerlilik_tarihi"]}, {"gecen_gun": gecen})
    t.adim("kalemler", f"Teklifte {len(tk.get('kalemler') or [])} kalem var.", {"kalem_sayisi": len(tk.get("kalemler") or [])})
    t.kaynaklar.append({"tur": "crm-firsat", "kimlik": tk.get("firsat_kodu"), "surum": None, "baslik": tk.get("firsat_adi") or "", "adres": None, "alanlar": ["ad"]})


def _destek(b: Baglam, t: Taslak, k: crm_veri.Kayit, bugun_: str) -> None:
    talep = k.ana
    t.adim(
        "durum",
        f"Talep “{talep['durum_adi']}” durumunda. Önceliği “{talep.get('oncelik_adi') or 'yazılmamış'}”.",
        {"durum_adi": talep["durum_adi"], "oncelik_adi": talep.get("oncelik_adi"), "bekleyen": talep.get("bekleyen")},
    )
    if talep.get("sla_cumlesi"):
        t.adim("sure", str(talep["sla_cumlesi"]), {"sla_durumu": talep.get("sla_durumu"), "cozum_bitis_zamani": talep.get("cozum_bitis_zamani")})
    sorumlu = f"Talebin sorumlusu {talep['sorumlu_adi']}." if talep.get("sorumlu_adi") else "Talebin sorumlusu yok."
    t.adim("sorumlu", sorumlu, {"sorumlu_adi": talep.get("sorumlu_adi")})


_KAYIT_KURUCULARI = {"aday": _aday, "firsat": _firsat, "kisi": _kisi, "kurum": _kurum, "gorev": _gorev, "teklif": _teklif, "destek": _destek}


def _kayit_taslagi(b: Baglam, tur: str, kimlik: str, bugun_: str) -> Taslak:
    try:
        kayit = crm_veri.oku(b, tur, kimlik)
    except ApiHatasi as hata:
        # Açıklama bir okuma ucudur. Kayıt yoksa ya da görülemiyorsa cevap her zaman 404 olur.
        raise kayit_yok() if hata.durum in (400, 404) else hata
    t = Taslak(veri={"kayit": kayit.gorunum})
    _KAYIT_KURUCULARI[tur](b, t, kayit, bugun_)
    kullanilan = sorted({ad for adim in t.adimlar for ad in adim["girdi"]})
    t.kaynaklar.insert(0, crm_veri.kaynak(kayit, kullanilan))
    return t


def _satir_kaynaklari(t: Taslak, tur: str, satirlar: list, baslik_alani: str, alanlar: list) -> None:
    for s in satirlar[:SATIR_EN_COK]:
        t.kaynaklar.append({"tur": tur, "kimlik": s["kod"], "surum": None, "baslik": str(s.get(baslik_alani) or s["kod"]), "adres": None, "alanlar": alanlar})
    t.veri["satirlar"] = [{"kod": s["kod"], baslik_alani: s.get(baslik_alani), **{a: s.get(a) for a in alanlar}} for s in satirlar[:SATIR_EN_COK]]


def _aday_listesi(b: Baglam, t: Taslak) -> None:
    veri = kayitlar.aday_listesi(b, None)
    adaylar = veri["adaylar"]
    t.adim("toplam", f"Listede {len(adaylar)} aday var.", {"aday_sayisi": len(adaylar)})
    for durum, sayi in Counter(a["durum"] for a in adaylar).most_common():
        t.adim("durum", f"“{ADAY_DURUM_ADLARI.get(durum, durum)}” durumunda {sayi} aday var.", {"durum": durum}, {"aday_sayisi": sayi})
    ozet = veri["ozet"]
    t.adim("isler", f"Bugün işi olan {ozet['bugun_is']} aday var. İşi geciken {ozet['gecikmis_is']} aday var.", {"bugun_is": ozet["bugun_is"], "gecikmis_is": ozet["gecikmis_is"]})
    _satir_kaynaklari(t, "crm-aday", adaylar, "ad", ["durum", "siradaki_is_tarihi"])


def _firsat_listesi(b: Baglam, t: Taslak) -> None:
    veri = kayitlar.firsat_panosu(b)
    ozet = veri["ozet"]
    if not satis_toplami_gorur(b):
        # Müşteri desteği fırsatları okur ama satış toplamını görmez. Açıklama yalnız sayı söyler.
        t.adim("acik", f"{ozet['acik_sayisi']} açık fırsat var.", {"acik_sayisi": ozet["acik_sayisi"]})
        for a in veri["asamalar"]:
            if a["firsat_sayisi"]:
                t.adim("asama", f"“{a['ad']}” aşamasında {a['firsat_sayisi']} fırsat var.", {"asama": a["kod"]}, {"firsat_sayisi": a["firsat_sayisi"]})
        _satir_kaynaklari(t, "crm-firsat", veri["firsatlar"], "ad", ["asama_adi", "beklenen_kapanis"])
        return
    t.adim("acik", f"{ozet['acik_sayisi']} açık fırsat var. Açık fırsatların tutarı {para(ozet['acik_tutar'])}.", {"acik_sayisi": ozet["acik_sayisi"], "acik_tutar": ozet["acik_tutar"]})
    t.adim("kazanilan", f"{ozet['kazanilan_sayisi']} fırsat kazanıldı. Kazanılan tutar {para(ozet['kazanilan_tutar'])}.", {"kazanilan_sayisi": ozet["kazanilan_sayisi"], "kazanilan_tutar": ozet["kazanilan_tutar"]})
    for a in veri["asamalar"]:
        if a["firsat_sayisi"]:
            t.adim("asama", f"“{a['ad']}” aşamasında {a['firsat_sayisi']} fırsat var. Tutarı {para(a['toplam_tutar'])}.", {"asama": a["kod"]}, {"firsat_sayisi": a["firsat_sayisi"], "toplam_tutar": a["toplam_tutar"]})
    _satir_kaynaklari(t, "crm-firsat", veri["firsatlar"], "ad", ["asama_adi", "tutar", "beklenen_kapanis"])


def _kisi_listesi(b: Baglam, t: Taslak) -> None:
    kisiler = Depo(b).kisiler
    kurum_sayisi = len({k.get("kurum_kodu") for k in kisiler if k.get("kurum_kodu")})
    t.adim("toplam", f"Listede {len(kisiler)} kişi var. Kişiler {kurum_sayisi} kurumda çalışıyor.", {"kisi_sayisi": len(kisiler), "kurum_sayisi": kurum_sayisi})
    _satir_kaynaklari(t, "crm-kisi", [{"kod": k["kod"], "ad": k["ad"], "unvan": k.get("unvan")} for k in kisiler], "ad", ["unvan"])


def _kurum_listesi(b: Baglam, t: Taslak) -> None:
    kurumlar = Depo(b).kurumlar
    t.adim("toplam", f"Listede {len(kurumlar)} kurum var.", {"kurum_sayisi": len(kurumlar)})
    for sehir, sayi in Counter(k.get("sehir") or "Şehri yazılmamış" for k in kurumlar).most_common(3):
        t.adim("sehir", f"{sehir}: {sayi} kurum.", {"sehir": sehir}, {"kurum_sayisi": sayi})
    _satir_kaynaklari(t, "crm-kurum", [{"kod": k["kod"], "ad": k["ad"], "sehir": k.get("sehir"), "sektor": k.get("sektor")} for k in kurumlar], "ad", ["sehir", "sektor"])


def _gorev_listesi(b: Baglam, t: Taslak) -> None:
    veri = kayitlar.gorev_listesi(b, None)
    ozet = veri["ozet"]
    t.adim(
        "zaman",
        f"{ozet['gecikti']} görev gecikti. Bugün {ozet['bugun']} görev var. Sonraki günlerde {ozet['sonra']} görev var.",
        {"gecikti": ozet["gecikti"], "bugun": ozet["bugun"], "sonra": ozet["sonra"]},
    )
    geciken = [g for g in veri["gorevler"] if g.get("zaman") == "gecikti"] or veri["gorevler"]
    _satir_kaynaklari(t, "crm-gorev", geciken, "baslik", ["bitis_tarihi", "zaman", "durum"])


def _teklif_listesi(b: Baglam, t: Taslak) -> None:
    teklifler = teklif.teklif_listesi(b, None)["teklifler"]
    t.adim("toplam", f"Listede {len(teklifler)} teklif var.", {"teklif_sayisi": len(teklifler)})
    for durum, sayi in Counter(tk["durum_adi"] for tk in teklifler).most_common():
        t.adim("durum", f"“{durum}” durumunda {sayi} teklif var.", {"durum_adi": durum}, {"teklif_sayisi": sayi})
    toplamlar: Counter = Counter()
    # Seçenekli teklifin toplamı yoktur. Paketleri toplamak yanlış tutar verir.
    for tk in (x for x in teklifler if x["genel_toplam"] is not None):
        toplamlar[tk.get("para_birimi") or "TRY"] += float(tk.get("genel_toplam") or 0)
    for birim, toplam in toplamlar.items() if satis_toplami_gorur(b) else ():
        t.adim("toplam-tutar", f"Tekliflerin genel toplamı {para(toplam).replace('₺', birim)}.", {"para_birimi": birim}, {"genel_toplam": round(toplam, 2)})
    secenekli = sum(1 for x in teklifler if x["genel_toplam"] is None)
    if secenekli:
        t.adim("secenekli", f"{secenekli} teklifte müşteri paketlerden birini seçer. Bu teklifler toplama girmez.", {"teklif_sayisi": secenekli})
    _satir_kaynaklari(t, "crm-teklif", [{**tk, "ad": f"{tk.get('firsat_adi') or tk['kod']} teklifi"} for tk in teklifler], "ad", ["durum_adi", "genel_toplam", "gecerlilik_tarihi"])


def _destek_listesi(b: Baglam, t: Taslak) -> None:
    veri = destek.talep_listesi(b, None, None, None, None)
    ozet = veri["ozet"]
    t.adim(
        "ozet",
        f"{ozet['acik_sayisi']} açık talep var. {ozet['yanit_bekleyen_sayisi']} talep yanıt bekliyor. {ozet['sla_gecen_sayisi']} talebin süresi geçti.",
        {"acik_sayisi": ozet["acik_sayisi"], "yanit_bekleyen_sayisi": ozet["yanit_bekleyen_sayisi"], "sla_gecen_sayisi": ozet["sla_gecen_sayisi"]},
    )
    for durum in veri.get("durumlar") or []:
        if durum.get("sayi"):
            t.adim("durum", f"“{durum['ad']}” durumunda {durum['sayi']} talep var.", {"durum": durum["kod"]}, {"talep_sayisi": durum["sayi"]})
    _satir_kaynaklari(t, "crm-destek", veri["talepler"], "konu", ["durum_adi", "oncelik_adi", "sla_durumu"])


def _satis_raporu(b: Baglam, t: Taslak) -> None:
    rapor = gorunum.rapor(b)
    hat = rapor["hat"]
    t.adim(
        "hat",
        f"Bugün {hat['acik_sayisi']} açık fırsat var. Tutarı {para(hat['acik_tutar'])}. Beklenen tutar {para(hat['beklenen_tutar'])}.",
        {"acik_sayisi": hat["acik_sayisi"], "acik_tutar": hat["acik_tutar"]},
        {"beklenen_tutar": hat["beklenen_tutar"]},
    )
    t.adim(
        "kazanma",
        f"Bütün tarihlerde {hat['kazanilan_sayisi']} fırsat kazanıldı. {hat['kaybedilen_sayisi']} fırsat kaybedildi. Kapanan fırsatları kazanma oranı yüzde {yuzde(hat['kazanma_orani'])}.",
        {"kazanilan_sayisi": hat["kazanilan_sayisi"], "kaybedilen_sayisi": hat["kaybedilen_sayisi"]},
        {"kazanma_orani": hat["kazanma_orani"]},
    )
    for ay in rapor["tahmin"][:6]:
        t.adim("tahmin", f"{ay['ad']}: {ay['firsat_sayisi']} fırsat. Beklenen tutar {para(ay['beklenen_tutar'])}.", {"ay": ay["kod"], "firsat_sayisi": ay["firsat_sayisi"]}, {"beklenen_tutar": ay["beklenen_tutar"]})
    for neden in rapor["kayip_nedenleri"][:3]:
        t.adim("kayip-nedeni", f"“{neden['ad']}” nedeniyle {neden['firsat_sayisi']} fırsat kaybedildi. Tutarı {para(neden['toplam_tutar'])}.", {"kayip_nedeni": neden["kod"]}, {"firsat_sayisi": neden["firsat_sayisi"], "toplam_tutar": neden["toplam_tutar"]})
    t.veri["sorumlular"] = [{"ad": s["ad"], "acik_sayisi": s["acik_sayisi"], "kazanilan_sayisi": s["kazanilan_sayisi"], "kazanma_orani": s["kazanma_orani"]} for s in rapor["sorumlular"][:SATIR_EN_COK]]


def _destek_raporu(b: Baglam, t: Taslak) -> None:
    rapor = destek.rapor(b)
    t.adim("sayilar", f"{rapor['acik_sayisi']} açık talep var. {rapor['cozulen_sayisi']} talep çözüldü.", {"acik_sayisi": rapor["acik_sayisi"], "cozulen_sayisi": rapor["cozulen_sayisi"]})
    t.adim(
        "sureler",
        f"İlk yanıt ortalama {round(rapor['ilk_yanit_dakika'])} dakikada verildi. Çözüm ortalama {round(rapor['cozum_saat'])} saat sürdü.",
        {"ilk_yanit_dakika": round(rapor["ilk_yanit_dakika"]), "cozum_saat": round(rapor["cozum_saat"])},
    )
    t.adim("sure-uyumu", f"Taleplerin yüzde {yuzde(rapor['sla_uyum_orani'])} kadarı süresinde çözüldü.", {"sla_uyum_orani": rapor["sla_uyum_orani"]})
    for kategori in [k for k in rapor["kategoriler"] if k.get("sayi")][:3]:
        t.adim("kategori", f"“{kategori['ad']}” kategorisinde {kategori['sayi']} talep var.", {"kategori": kategori["kod"]}, {"talep_sayisi": kategori["sayi"]})


_LISTE_KURUCULARI = {
    "crm-aday-listesi": _aday_listesi, "crm-firsat-listesi": _firsat_listesi, "crm-kisi-listesi": _kisi_listesi,
    "crm-kurum-listesi": _kurum_listesi, "crm-gorev-listesi": _gorev_listesi, "crm-teklif-listesi": _teklif_listesi,
    "crm-destek-listesi": _destek_listesi, "crm-satis-raporu": _satis_raporu, "crm-destek-raporu": _destek_raporu,
}  # fmt: skip


def _ekran_sayisi(b: Baglam, kod: str, donem: str | None) -> dict | None:
    """“Bugün” ve “Genel özet” ekranlarının sayıları. O ekranların kendi okuma işlevleri çağrılır: izin orada uygulanır.

    Kod üç biçimdedir: `bugun.<bölüm>`, `dashboard.<gösterge anahtarı>` ve `grafik.<grafik kimliği>`.
    Tanım cümlesini o ekranın backend'i yazar. Bu dosya o cümleyi değiştirmez.
    """
    alan, _, ad = kod.partition(".")
    if alan not in ("bugun", "dashboard", "grafik") or not ad:
        return None
    try:
        from sales_partner_core.crm import bugun as bugun_sayfasi
        from sales_partner_core.crm import dashboard
    except ImportError:
        return None
    if alan == "bugun":
        bolum = bugun_sayfasi.bolum_getir(b, ad)
        satirlar = [
            {"tur": f"bugun-{s.get('tur')}", "kimlik": str(s.get("anahtar")), "baslik": dogrulama.kisisel_maskele(s.get("baslik") or ""), "alanlar": {"durum_cumlesi": s.get("durum_cumlesi"), "tur_adi": s.get("tur_adi")}}
            for s in bolum["satirlar"]
        ]
        return {"ad": bolum["baslik"], "tanim": bolum["cumle"], "deger": bolum["toplam"], "birim": "iş", "satirlar": satirlar}
    if alan == "dashboard":
        gosterge = next((g for g in dashboard.gostergeleri_getir(b, donem)["gostergeler"] if g["anahtar"] == ad), None)
        if not gosterge:
            raise kayit_yok()
        return {"ad": gosterge["baslik"], "tanim": gosterge["cumle"], "deger": gosterge["deger_metni"], "birim": None, "satirlar": []}
    grafik = dashboard.grafigi_getir(b, ad, donem)
    sutunlar = [str(sutun) for sutun in grafik["tablo"]["sutunlar"]]
    satirlar = []
    for no, satir in enumerate(grafik["tablo"]["satirlar"], start=1):
        # Grafik tablosunun satırı `{anahtar, hucreler}` biçimindedir. İlk hücre satırın adıdır.
        hucreler = list(satir.get("hucreler") or []) if isinstance(satir, dict) else list(satir)
        kimlik = str(satir.get("anahtar") or f"{ad}-{no}") if isinstance(satir, dict) else f"{ad}-{no}"
        satirlar.append({"tur": "grafik-satiri", "kimlik": kimlik, "baslik": str(hucreler[0]) if hucreler else "", "alanlar": dict(zip(sutunlar[1:], hucreler[1:], strict=False))})
    return {"ad": grafik["baslik"], "tanim": grafik["ozet"] or grafik.get("bos_cumle") or grafik["baslik"], "deger": len(satirlar), "birim": "satır", "satirlar": satirlar}


def _sayi_taslagi(b: Baglam, kod: str, donem: str | None = None) -> Taslak:
    saglayici = SAYILAR.get(kod)
    sayi = saglayici(b) if saglayici else _ekran_sayisi(b, kod, donem)
    if not sayi:
        raise kayit_yok()
    satirlar = list(sayi.get("satirlar") or [])
    t = Taslak()
    t.adim("tanim", str(sayi["tanim"]), {"sayi": kod, "ad": sayi["ad"]})
    birim = f" {sayi['birim']}" if sayi.get("birim") else ""
    t.adim("deger", f"{sayi['ad']}: {sayi['deger']}{birim}.", {"sayi": kod}, {"deger": sayi["deger"], "birim": sayi.get("birim")})
    t.adim("satirlar", f"Bu sayının arkasında {len(satirlar)} kayıt var.", {"satir_sayisi": len(satirlar)})
    for s in satirlar[:SATIR_EN_COK]:
        t.kaynaklar.append({"tur": s["tur"], "kimlik": s["kimlik"], "surum": None, "baslik": str(s.get("baslik") or s["kimlik"]), "adres": None, "alanlar": list(s.get("alanlar") or {})})
    t.veri["satirlar"] = [{"kimlik": s["kimlik"], "baslik": s.get("baslik"), **dict(s.get("alanlar") or {})} for s in satirlar[:SATIR_EN_COK]]
    return t


def kural_aciklamasi(b: Baglam, nesne: str, kimlik: str, donem: str | None = None) -> tuple[dict, dict]:
    """Kuralların açıklamasını kurar. `(açıklama gövdesi, modele giden veri)` döner. Tanınmayan tür 404 verir."""
    bugun_ = str(bugun())[:10]
    if nesne in KAYIT_NESNELERI:
        t = _kayit_taslagi(b, nesne[len("crm-") :], kimlik, bugun_)
    elif nesne in _LISTE_KURUCULARI:
        t = Taslak()
        _LISTE_KURUCULARI[nesne](b, t)
    elif nesne == SAYI_NESNESI:
        t = _sayi_taslagi(b, kimlik, donem)
    else:
        raise kayit_yok()
    iz = [{"sira": no, **adim} for no, adim in enumerate(t.adimlar, start=1)]
    govde = {
        "nesne": nesne,
        "kimlik": kimlik,
        "ozet_cumlesi": iz[0]["aciklama"] if iz else "",
        "ozet": " ".join(adim["aciklama"] for adim in iz),
        "dayanak": [adim["sira"] for adim in iz],
        "iz": iz,
        "kaynaklar": t.kaynaklar,
        "veri_zamani": bugun_,
    }
    return govde, t.veri


def zenginlestir(b: Baglam, govde: dict, veri: dict, ozellik_adi: str) -> dict:
    """Kurallı açıklamaya modelin cümlesini ve özetini ekler. Model yazamazsa kurallı metin kalır ve nedeni yazar."""
    adimlar = [{"sira": a["sira"], "blok": a["blok"], "aciklama": a["aciklama"], "girdi": a["girdi"], "sonuc": a["sonuc"]} for a in govde["iz"]]
    giden = dogrulama_verisi = {"tur": NESNE_ADLARI.get(govde["nesne"], govde["nesne"]), "bugun": govde["veri_zamani"], "adimlar": adimlar, **veri}

    def dogrula(yapi):
        if not isinstance(yapi, dict):
            raise ozellik.CevapGecersiz("bicim")
        return {
            "neden": dogrulama.metni_dogrula(yapi.get("neden"), dogrulama_verisi, NEDEN_HARF, cok_satir=False),
            "ozet": dogrulama.metni_dogrula(yapi.get("ozet"), dogrulama_verisi, OZET_HARF),
            "dayanak": dogrulama.dayanagi_dogrula(yapi.get("dayanak"), len(adimlar)),
        }

    uretilen = ozellik.uret(b, ozellik_adi, GOREV, istem.veri_blogu("aciklama", giden), dogrula, yapi=CIKTI)
    if not uretilen.model:
        return {**govde, **uretilen.etiket}
    return {**govde, "ozet_cumlesi": uretilen.deger["neden"], "ozet": uretilen.deger["ozet"], "dayanak": uretilen.deger["dayanak"], **uretilen.etiket}


def acikla(b: Baglam, nesne: str, kimlik: str, donem: str | None = None) -> dict:
    """`GET /aciklama/crm-…/{kimlik}`. CRM kaydını, listesini, raporunu ya da sayısını açıklar.

    `donem` yalnız dashboard sayılarında kullanılır. Değerleri dashboard ucunun dönemleridir.
    """
    govde, veri = kural_aciklamasi(b, nesne, kimlik, donem)
    return zenginlestir(b, govde, veri, "aciklama")


def turler(b: Baglam) -> dict:
    """`GET /yapay-zeka/aciklama-turleri`. Açıklanabilen türleri ve kayıtlı sayıları listeler."""

    def kimlik(nesne: str) -> str:
        if nesne in KAYIT_NESNELERI:
            return "kayit-kodu"
        return "sayi-kodu" if nesne == SAYI_NESNESI else TUM

    sayilar = []
    for kod in sorted(SAYILAR):
        try:
            sayilar.append({"kod": kod, "ad": str(SAYILAR[kod](b)["ad"])})
        except ApiHatasi:
            # Kullanıcının göremediği sayı listeye girmez.
            continue
    gorunen = [n for n in NESNELER if n != "crm-satis-raporu" or satis_toplami_gorur(b)]
    return {"turler": [{"nesne": n, "ad": NESNE_ADLARI[n], "kimlik": kimlik(n)} for n in gorunen], "sayilar": sayilar}


def ornek_kimlikler(b: Baglam) -> dict:
    """Her tür için açıklanabilir bir kimlik. Testler ve keşif için."""
    kodlar = crm_veri.ornek_kayitlar(b)
    ornekler = {f"crm-{tur}": kod for tur, kod in kodlar.items()}
    ornekler.update({nesne: TUM for nesne in _LISTE_KURUCULARI})
    if SAYILAR:
        ornekler[SAYI_NESNESI] = min(SAYILAR)
    return ornekler


# --- Hazır sayılar: bugünkü uçların zaten döndüğü sayılar. Yeni ekranlar kendi sayılarını `sayi_kaydet` ile ekler. ---


def _geciken_gorev(b: Baglam) -> dict:
    gorevler = [g for g in kayitlar.gorev_listesi(b, None)["gorevler"] if g.get("zaman") == "gecikti"]
    return {
        "ad": "Geciken görev",
        "tanim": "Bitiş günü geçmiş ve tamamlanmamış görevlerin sayısıdır.",
        "deger": len(gorevler),
        "birim": "görev",
        "satirlar": [{"tur": "crm-gorev", "kimlik": g["kod"], "baslik": g["baslik"], "alanlar": {"bitis_tarihi": g["bitis_tarihi"], "durum": g["durum"]}} for g in gorevler],
    }


def _acik_firsat_tutari(b: Baglam) -> dict:
    satis_raporu_izni(b)
    pano = kayitlar.firsat_panosu(b)
    acik = [f for f in pano["firsatlar"] if f.get("acik")]
    return {
        "ad": "Açık fırsat tutarı",
        "tanim": "Kazanılmamış ve kaybedilmemiş fırsatların tutarlarının toplamıdır.",
        "deger": pano["ozet"]["acik_tutar"],
        "birim": "₺",
        "satirlar": [{"tur": "crm-firsat", "kimlik": f["kod"], "baslik": f["ad"], "alanlar": {"tutar": f["tutar"], "asama_adi": f["asama_adi"]}} for f in acik],
    }


sayi_kaydet("gorev.geciken", _geciken_gorev)
sayi_kaydet("firsat.acik-tutar", _acik_firsat_tutari)
