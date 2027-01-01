"""Kayıt raporları: bağlantı, huni, belge, vergi profili, müşteri özeti, ödeme talepleri, ödeme yılı ve kârlılık ayı.

Sayılar depodaki kayıtlardan ve var olan özetlerden gelir. Tutarı olmayan kayıtta rapor sayılara ve tarihlere dayanır.
Kullanıcının göremediği kayıt için işlev boş döner. Uç bu durumda 404 verir.

Kaynak: ön yüzün örnek API'sindeki `raporKayitlari.ts`.
"""

from __future__ import annotations

import re

from . import kapanis, ozetler, sayi, vergi
from . import uclar_kisiler as uk
from . import uclar_odeme as uo
from .gorunum import Gorunum
from .rapor_kurallar import ortaklarin_aylari
from .rapor_ortak import (
    TALEP_DURUM_SOZU,
    aralik,
    degisim_cifti,
    etkin_kod,
    kapanis_kaynagi,
    kural_kaynagi,
    oran_hesapla,
    rapor,
    sutun,
    talepler,
    tam,
    topla,
    vergi_dokumu,
    yuzde_metni,
)
from .sayi import ay_ekle, ay_metni, gun_metni, kurus, tutar_metni
from .yetki import gorebilir

YIL_DESENI = re.compile(r"^[0-9]{4}$")

# ---------------------------------------------------------------------------
# Bağlantı ve huni
# ---------------------------------------------------------------------------

ADIM_ADI = {"tiklama": "Tıklama", "kayit": "Kayıt", "musteri": "Müşteri", "tahsilat": "Tahsilat"}
ADIM_CUMLESI = {
    "tiklama": "{} kişi bağlantıya tıkladı.",
    "kayit": "{} kişi bağlantıyla kayıt oldu.",
    "musteri": "{} kişi müşteri oldu.",
    "tahsilat": "{} müşterinin ödemesi alındı.",
}
GECIS_CUMLESI = {
    "tiklama": "Bu kişilerden {} kişi bağlantıya tıkladı.",
    "kayit": "Bu kişilerden {} kişi kayıt oldu.",
    "musteri": "Bu kişilerden {} kişi müşteri oldu.",
    "tahsilat": "Bu müşterilerden {} müşterinin ödemesi alındı.",
}
HUNI_OZETI = "Grafik huninin her adımında kaç kişi olduğunu gösterir."


def _huni_grafigi(olculen: list, ozet: str) -> dict:
    """Ölçülen adımların grafiği ve tablosu. Ölçülmeyen adım grafiğe girmez."""
    return {
        "grafik": {
            "tur": "cubuk",
            "ozet": ozet,
            "etiketler": [ADIM_ADI[a["adim"]] for a in olculen],
            "seriler": [{"ad": "Kişi", "degerler": [a["sayi"] for a in olculen]}],
            "birim": "adet",
        },
        "tablo": {
            "sutunlar": [
                sutun("adim", "Adım", "metin"),
                sutun("kisi", "Kişi", "metin"),
                sutun("kayip", "Geçmeyen", "metin"),
                sutun("oran", "Geçiş oranı", "yuzde"),
            ],
            "satirlar": [
                {
                    "adim": ADIM_ADI[a["adim"]],
                    "kisi": f"{tam(a['sayi'])} kişi",
                    "kayip": None if a["kayip"] is None else f"{tam(a['kayip'])} kişi",
                    "oran": a["gecis_orani"],
                }
                for a in olculen
            ],
        },
    }


def _gecis_ciftleri(olculen: list) -> list:
    """Ölçülen iki komşu adımın çiftleri. Her çift bir adımdan sonrakine geçişi anlatır. Çift `adim` alanını da taşır."""
    ciftler = []
    for onceki, adim in zip(olculen, olculen[1:]):
        # Önceki adımda kimse yoksa geçiş de yoktur. Bu çift yazılmaz.
        if onceki["sayi"] == 0:
            continue
        ciftler.append(
            {
                "adim": adim["adim"],
                "neden": ADIM_CUMLESI[onceki["adim"]].format(tam(onceki["sayi"])),
                "sonuc": GECIS_CUMLESI[adim["adim"]].format(tam(adim["sayi"])),
            }
        )
    return ciftler


def _adimsiz(cift: dict) -> dict:
    return {"neden": cift["neden"], "sonuc": cift["sonuc"]}


def _huni_kaynagi() -> dict:
    return {"tur": "baglanti", "kimlik": "huni", "surum": None, "baslik": "Bağlantı hunisi", "adres": "/baglantilar"}


def _gorunen_baglantilar(g: Gorunum, b) -> list:
    return [x for x in g.depo.baglantilar(g.proje) if gorebilir(g, b, x["ortak_kodu"])]


def _huni_raporu(g: Gorunum, b):
    """Bütün görünen bağlantıların hunisi. Kimlik `huni` olur."""
    liste = _gorunen_baglantilar(g, b)
    if not liste:
        return None
    adimlar = uk.huni_adimlari(g, liste)
    olculen = [a for a in adimlar if a["sayi"] is not None]
    if not olculen:
        return None
    ciftler = [_adimsiz(c) for c in _gecis_ciftleri(olculen)]
    ilk = olculen[0]
    if ilk["sayi"] == 0:
        ciftler.append({"neden": "Bağlantılarla henüz kimse kayıt olmadı.", "sonuc": "Bu yüzden huninin sonraki adımları boş."})
    if any(a["sayi"] is None for a in adimlar):
        ciftler.append({"neden": "Tıklama sayısı henüz ölçülmüyor.", "sonuc": "Huni kayıt adımıyla başlar."})
    if ilk["sayi"] > 0:
        ozet = f"{len(liste)} bağlantıyla {tam(ilk['sayi'])} kişi {'tıkladı' if ilk['adim'] == 'tiklama' else 'kayıt oldu'}."
    else:
        ozet = f"{len(liste)} bağlantıyla henüz kimse kayıt olmadı."
    return rapor(
        g,
        "baglanti",
        "huni",
        {
            "baslik": "Bağlantı hunisinin adımları",
            "ozet_cumlesi": ozet,
            **_huni_grafigi(olculen, HUNI_OZETI),
            "neden_sonuc": ciftler,
            "kaynaklar": [_huni_kaynagi()],
        },
    )


def _huni_adimi_raporu(g: Gorunum, b, adim_kodu: str):
    """Huninin tek adımı. Ölçülmeyen adımın raporu yoktur."""
    adimlar = uk.huni_adimlari(g, _gorunen_baglantilar(g, b))
    adim = next((a for a in adimlar if a["adim"] == adim_kodu), None)
    if not adim or adim["sayi"] is None:
        return None
    olculen = [a for a in adimlar if a["sayi"] is not None]
    sira = next(i for i, a in enumerate(olculen) if a["adim"] == adim["adim"])
    ciftler = [_adimsiz(c) for i, c in enumerate(_gecis_ciftleri(olculen)) if c["adim"] == adim["adim"] or i == sira]
    if sira == 0 and any(a["sayi"] is None for a in adimlar):
        ciftler.insert(0, {"neden": "Tıklama sayısı henüz ölçülmüyor.", "sonuc": "Bu adımın öncesi hesaplanmaz."})
    return rapor(
        g,
        "huni-adimi",
        adim["adim"],
        {
            "baslik": f"Hunide “{ADIM_ADI[adim['adim']]}” adımı",
            "ozet_cumlesi": f"Bu adımda {tam(adim['sayi'])} kişi var.",
            **_huni_grafigi(olculen, HUNI_OZETI),
            "neden_sonuc": ciftler,
            "kaynaklar": [_huni_kaynagi()],
        },
    )


def _baglanti_raporu(g: Gorunum, b, kod: str):
    """Tek bağlantının raporu. Kimlik bağlantının kodudur, örneğin `B-istoc-cozum-03`."""
    if kod == "huni":
        return _huni_raporu(g, b)
    baglanti = next((x for x in g.depo.baglantilar(g.proje) if x["kod"] == kod), None)
    if not baglanti or not gorebilir(g, b, baglanti["ortak_kodu"]):
        return None
    ortak_kodu = baglanti["ortak_kodu"]
    siz = not b.personel and b.ortak_kodu == ortak_kodu
    ortak = g.ortaklar.get(ortak_kodu) or {}
    ad = ortak.get("ad", ortak_kodu)
    sayilar = ozetler.baglanti_sayilari(g.hesap, ortak_kodu)
    n, satis = sayilar["tanistirma_sayisi"], sayilar["satis_sayisi"]
    # Ödemesi alınmış ve iade edilmemiş müşteriler. Huninin tahsilat adımı da bunu sayar.
    odeyenler = {o["musteri_kodu"] for o in g.odemeler if not o.get("iade")}
    tahsilat = sum(
        1 for m in g.musteri_listesi if m.get("tanistiran_kodu") == ortak_kodu and m.get("tanistirma_gecerli") and m["kod"] in odeyenler
    )
    adimlar = [
        {"adim": "kayit", "sayi": n, "kayip": None, "gecis_orani": None},
        {"adim": "musteri", "sayi": satis, "kayip": max(n - satis, 0), "gecis_orani": oran_hesapla(satis, n)},
        {"adim": "tahsilat", "sayi": tahsilat, "kayip": max(satis - tahsilat, 0), "gecis_orani": oran_hesapla(tahsilat, satis)},
    ]
    tiklama = baglanti.get("tiklama_sayisi")
    if tiklama is not None:
        adimlar.insert(0, {"adim": "tiklama", "sayi": tiklama, "kayip": None, "gecis_orani": None})
    if n == 0:
        ilk_sonuc = "Bu bağlantıyla henüz müşteri tanıştırmadınız." if siz else "Bu bağlantıyla henüz müşteri tanıştırılmadı."
    else:
        ilk_sonuc = (
            f"Bu günden beri bağlantınızla {n} müşteri tanıştırdınız."
            if siz
            else f"Bu günden beri bağlantıyla {n} müşteri tanıştırıldı."
        )
    ciftler = [{"neden": f"Bağlantı {gun_metni(baglanti['olusturma_tarihi'])} günü oluşturuldu.", "sonuc": ilk_sonuc}]
    if n > 0:
        ciftler.extend(_adimsiz(c) for c in _gecis_ciftleri(adimlar))
    sure = g.takip_suresi(ortak_kodu)
    tur_kodu = ortak.get("tur")
    ciftler.append(
        {
            "neden": f"Bağlantı {tam(sure['deger'])} {'gün' if sure['birim'] == 'gun' else 'ay'} geçerlidir.",
            "sonuc": "Müşteri bu süre içinde satın alırsa satış bağlantıya yazılır.",
            "kaynak": kural_kaynagi(g, b, tur_kodu),
        }
    )
    if tiklama is None:
        ciftler.append({"neden": "Tıklama sayısı henüz ölçülmüyor.", "sonuc": "Raporda tıklama adımı yok."})
    if siz:
        ozet = f"Bu bağlantıyla {n} müşteri tanıştırdınız." if n > 0 else "Bu bağlantıyla henüz müşteri tanıştırmadınız."
    else:
        ozet = f"Bu bağlantıyla {n} müşteri tanıştırıldı." if n > 0 else "Bu bağlantıyla henüz müşteri tanıştırılmadı."
    return rapor(
        g,
        "baglanti",
        kod,
        {
            "baslik": "Bağlantınızın adımları" if siz else f"{ad} bağlantısının adımları",
            "ozet_cumlesi": ozet,
            **_huni_grafigi(adimlar, "Grafik bu bağlantının her adımında kaç kişi olduğunu gösterir."),
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {
                    "tur": "baglanti",
                    "kimlik": kod,
                    "surum": None,
                    "baslik": "Bağlantınız" if siz else f"{ad} bağlantısı",
                    "adres": "/baglantilar",
                },
                kural_kaynagi(g, b, tur_kodu),
            ],
        },
    )


# ---------------------------------------------------------------------------
# Belge eşleşmesi
# ---------------------------------------------------------------------------

BELGE_ADLARI = {
    "fatura": "fatura",
    "serbest_meslek_makbuzu": "serbest meslek makbuzu",
    "gider_pusulasi": "gider pusulası",
    "bordro": "bordro",
    "yok": "belge",
}
BELGE_DURUMU = {"kesilmeli": "Bekleniyor", "yuklendi": "Yüklendi", "onaylandi": "Eşleşti"}


def _belge_raporu(g: Gorunum, b, nesne: str, no: str):
    """Belgenin raporu. Grafik aynı ortağın son altı belgesinin toplamını gösterir."""
    liste = uo.belgeler(g, b)
    belge = next((x for x in liste if x["no"] == no), None)
    if not belge:
        return None
    siz = b.ortak_kodu == belge["ortak_kodu"]
    ad = belge["ortak_adi"]
    belge_adi = BELGE_ADLARI.get(belge["tur"], "belge")
    ay_adi = ay_metni(belge["ay"])
    sira = sorted((x for x in liste if x["ortak_kodu"] == belge["ortak_kodu"] and x["ay"] <= belge["ay"]), key=lambda x: x["ay"])[-6:]
    f = belge["fatura"]
    tutar = tutar_metni(belge["tutar"])
    toplam = tutar_metni(f["toplam"])
    ciftler = [
        {
            "neden": f"{ay_adi} ayı için {tutar} ödeme talebiniz var." if siz else f"{ad} için {ay_adi} ayında {tutar} ödeme talebi var.",
            "sonuc": f"Bu talep için {belge_adi} kesersiniz." if siz else f"Bu talep için {belge_adi} gerekir.",
        }
    ]
    if f["kdv"] is not None and f["kdv_orani"] is not None and f["kdv"] > 0:
        ciftler.append({"neden": f"Belgeye {yuzde_metni(f['kdv_orani'])} KDV eklenir.", "sonuc": f"Belgenin toplamı {toplam} olur."})
    else:
        ciftler.append({"neden": "Bu belgede KDV yok.", "sonuc": f"Belgenin toplamı {toplam} olur."})
    if f["stopaj"] is not None and f["stopaj_orani"] is not None and f["stopaj"] > 0:
        ciftler.append(
            {
                "neden": f"Ödemeden {yuzde_metni(f['stopaj_orani'])} stopaj kesilir.",
                "sonuc": f"Stopaj {tutar_metni(f['stopaj'])} olur.",
            }
        )
    elif f["stopaj_orani"] is None:
        ciftler.append(
            {"neden": "Stopaj oranını muhasebe ekibi henüz belirlemedi.", "sonuc": "Hesaba yatacak tutar henüz belli değil."}
        )
    if belge["durum"] == "kesilmeli":
        ciftler.append({"neden": "Belge henüz yüklenmedi.", "sonuc": "Belge gelmeden ödeme onaylanmaz."})
    elif belge["durum"] == "yuklendi":
        ciftler.append({"neden": "Belge yüklendi.", "sonuc": "Muhasebe ekibi belgeyi ödeme talebiyle karşılaştırıyor."})
    else:
        ciftler.append({"neden": "Belge ödeme talebiyle eşleşti.", "sonuc": "Ödeme yapıldı."})
    profil = (g.ortaklar.get(belge["ortak_kodu"]) or {}).get("vergi_profili_kodu")
    kaynaklar = [
        {
            "tur": "odeme-talebi",
            "kimlik": belge["odeme_talebi_no"],
            "surum": None,
            "baslik": f"{belge['odeme_talebi_no']} numaralı ödeme talebi",
            "adres": "/yonetim/odemeler" if b.personel else "/odemeler",
        },
        {"tur": "belge", "kimlik": belge["no"], "surum": None, "baslik": f"{belge['no']} numaralı belge", "adres": "/belgeler"},
    ]
    if profil:
        kaynaklar.append(
            {
                "tur": "vergi-profili",
                "kimlik": profil,
                "surum": None,
                "baslik": "Vergi profili",
                "adres": "/yonetim/vergi" if b.personel else "/profil",
            }
        )
    return rapor(
        g,
        nesne,
        no,
        {
            "baslik": f"Son {len(sira)} belgeniz" if siz else f"{ad} için son {len(sira)} belge",
            "ozet_cumlesi": f"{ay_adi} ayı için {toplam} tutarında {belge_adi} gerekir."
            if siz
            else f"{ad} için {ay_adi} ayında {toplam} tutarında {belge_adi} gerekir.",
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik son {len(sira)} belgenin KDV dahil toplamını gösterir.",
                "etiketler": [ay_metni(x["ay"]) for x in sira],
                "seriler": [{"ad": "Belge toplamı", "degerler": [x["fatura"]["toplam"] for x in sira]}],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("haric", "KDV hariç", "tutar"),
                    sutun("kdv", "KDV", "tutar"),
                    sutun("toplam", "Belge toplamı", "tutar"),
                    sutun("durum", "Durum", "metin"),
                ],
                "satirlar": [
                    {
                        "ay": x["ay"],
                        "haric": x["fatura"]["kdv_haric"],
                        "kdv": x["fatura"]["kdv"],
                        "toplam": x["fatura"]["toplam"],
                        "durum": BELGE_DURUMU.get(x["durum"]),
                    }
                    for x in sira
                ],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": kaynaklar,
        },
    )


# ---------------------------------------------------------------------------
# Vergi profili
# ---------------------------------------------------------------------------


def _belge_nedeni(tur: str, siz: bool) -> dict:
    if tur in ("fatura", "serbest_meslek_makbuzu"):
        return {
            "neden": f"Her ödeme için {BELGE_ADLARI[tur]} kesersiniz."
            if siz
            else f"Bu profildeki ortak her ödeme için {BELGE_ADLARI[tur]} keser.",
            "sonuc": "Belge gelmeden ödeme onaylanmaz.",
        }
    if tur == "gider_pusulasi":
        return {"neden": "Gider pusulasını şirket ortak adına düzenler.", "sonuc": "Ortak belgeyi imzalayınca ödeme onaylanır."}
    if tur == "bordro":
        return {"neden": "Bu profilde belge gerekmez.", "sonuc": "Prim maaşla birlikte bordroya eklenir."}
    return {"neden": "Bu profilde belge gerekmez.", "sonuc": "Ödül ücretsiz kullanım olarak verilir."}


def _vergi_aylari(g: Gorunum, liste: list) -> list:
    """Talepleri aylara göre toplar. Bir talepte stopaj belli değilse o ayın yatan tutarı boştur."""
    aylar = sorted({t["ay"] for t in liste})[-6:]
    sonuc = []
    for ay in aylar:
        grup = [t for t in liste if t["ay"] == ay]
        dokumler = [vergi_dokumu(g, t) or {} for t in grup]
        stopaj_belli = all(d.get("stopaj") is not None for d in dokumler)
        sonuc.append(
            {
                "ay": ay,
                "hakedis": kurus(topla(t["tutar"] for t in grup)),
                "kdv": kurus(topla(d.get("kdv") or 0 for d in dokumler)),
                "stopaj": kurus(topla(d.get("stopaj") or 0 for d in dokumler)) if stopaj_belli else None,
                "yatan": kurus(topla(d.get("odenecek") or 0 for d in dokumler)) if stopaj_belli else None,
            }
        )
    return sonuc


def _vergi_profili_raporu(g: Gorunum, b, kod: str):
    """Vergi profilinin raporu. Ortak yalnız kendi profilini açar.

    Nakit ödenen profilde grafik talep tutarını ve hesaba yatan tutarı gösterir.
    Bordro ve ücretsiz kullanımda grafik ayın kazancını gösterir. Bu profillerde vergi dökümü yoktur.
    """
    kayit = vergi.profil_bul(g.vergi_profilleri, kod)
    if not kayit:
        return None
    kendi = etkin_kod(b)
    if not b.personel and (g.ortaklar.get(kendi or "") or {}).get("vergi_profili_kodu") != kod:
        return None
    siz = not b.personel
    if siz and kendi:
        kodlar = [kendi]
    else:
        kodlar = [o["kod"] for o in g.ortak_listesi if o.get("vergi_profili_kodu") == kod]
    p = vergi.profil_ayrintisi(kayit, len(kodlar) if b.personel else 1)
    ciftler = []
    if b.personel:
        ciftler.append(
            {
                "neden": f"Bu projede {len(kodlar)} ortak bu profili kullanıyor.",
                "sonuc": "Bu ortakların ödemeleri bu profile göre hesaplanır.",
            }
        )
    ciftler.append(_belge_nedeni(p["belge_turu"], siz))
    liste = [t for t in talepler(g, b) if t["ortak_kodu"] in kodlar and vergi_dokumu(g, t) is not None]
    kaynak = {
        "tur": "vergi-profili",
        "kimlik": kod,
        "surum": None,
        "baslik": f"{p['ad']} vergi profili",
        "adres": "/yonetim/vergi" if b.personel else "/profil",
    }
    ozet = f"Vergi profiliniz “{p['ad']}”." if siz else f"Bu projede {len(kodlar)} ortak “{p['ad']}” profilini kullanıyor."

    if liste:
        aylar = _vergi_aylari(g, liste)
        son = aylar[-1]
        son_ay = ay_metni(son["ay"])
        if p["kdv_orani"] is None:
            ciftler.append({"neden": "KDV oranını muhasebe ekibi henüz belirlemedi.", "sonuc": "KDV tutarı henüz belli değil."})
        elif p["kdv_orani"] == 0:
            ciftler.append({"neden": "Bu profilde KDV yok.", "sonuc": "Ödemeye KDV eklenmez."})
        else:
            ciftler.append(
                {
                    "neden": f"Belgeye {yuzde_metni(p['kdv_orani'])} KDV eklenir.",
                    "sonuc": f"{son_ay} ayında KDV toplam {tutar_metni(son['kdv'])} oldu.",
                }
            )
        if p["stopaj_orani"] is None:
            ciftler.append(
                {"neden": "Stopaj oranını muhasebe ekibi henüz belirlemedi.", "sonuc": "Hesaba yatacak tutar henüz belli değil."}
            )
        elif p["stopaj_orani"] == 0:
            ciftler.append({"neden": "Bu profilde stopaj kesilmez.", "sonuc": "Hakedişten kesinti yapılmaz."})
        elif son["stopaj"] is not None:
            ciftler.append(
                {
                    "neden": f"Ödemeden {yuzde_metni(p['stopaj_orani'])} stopaj kesilir.",
                    "sonuc": f"{son_ay} ayında stopaj toplam {tutar_metni(son['stopaj'])} oldu.",
                }
            )
        if son["yatan"] is not None:
            yatan = tutar_metni(son["yatan"])
            ciftler.append(
                {
                    "neden": f"{son_ay} ayında {tutar_metni(son['hakedis'])} hakediş için talep açıldı.",
                    "sonuc": f"Hesabınıza {yatan} yatar." if siz else f"Ortakların hesabına toplam {yatan} yatar.",
                }
            )
        # Hesaba yatan tutar belliyse grafik onu da gösterir. Değilse KDV varsa KDV gösterilir.
        yatan_belli = all(a["yatan"] is not None for a in aylar)
        kdv_var = any(a["kdv"] > 0 for a in aylar)
        talep_serisi = {"ad": "Talep tutarı", "degerler": [a["hakedis"] for a in aylar]}
        if yatan_belli:
            ikinci = {"ad": "Hesaba yatan", "degerler": [a["yatan"] or 0 for a in aylar]}
        elif kdv_var:
            ikinci = {"ad": "KDV", "degerler": [a["kdv"] for a in aylar]}
        else:
            ikinci = None
        if ikinci:
            ne = "KDV tutarını" if ikinci["ad"] == "KDV" else "hesaba yatan tutarı"
            grafik_ozeti = f"Grafik son {len(aylar)} ayda talep tutarını ve {ne} gösterir."
        else:
            grafik_ozeti = f"Grafik son {len(aylar)} ayda talep tutarını gösterir."
        return rapor(
            g,
            "vergi-profili",
            kod,
            {
                "baslik": f"“{p['ad']}” profilinin son {len(aylar)} ayı",
                "ozet_cumlesi": ozet,
                "grafik": {
                    "tur": "cubuk",
                    "ozet": grafik_ozeti,
                    "etiketler": [ay_metni(a["ay"]) for a in aylar],
                    "seriler": [talep_serisi, ikinci] if ikinci else [talep_serisi],
                    "birim": "tl",
                },
                "tablo": {
                    "sutunlar": [
                        sutun("ay", "Ay", "ay"),
                        sutun("hakedis", "Talep tutarı", "tutar"),
                        sutun("kdv", "KDV", "tutar"),
                        sutun("stopaj", "Stopaj", "tutar"),
                        sutun("yatan", "Hesaba yatan", "tutar"),
                    ],
                    "satirlar": [
                        {"ay": a["ay"], "hakedis": a["hakedis"], "kdv": a["kdv"], "stopaj": a["stopaj"], "yatan": a["yatan"]} for a in aylar
                    ],
                },
                "neden_sonuc": ciftler,
                "kaynaklar": [kaynak],
            },
        )

    # Bordro ve ücretsiz kullanımda vergi dökümü yoktur. Rapor ayın kazancına dayanır.
    aylar = aralik(g.bu_ay, 6)
    ucretsiz = p["belge_turu"] == "yok"
    satirlar = ortaklarin_aylari(g, kodlar, aylar, ucretsiz)
    ad = "Ücretsiz ay" if ucretsiz else "Prim"
    return rapor(
        g,
        "vergi-profili",
        kod,
        {
            "baslik": f"“{p['ad']}” profilinin son {len(aylar)} ayı",
            "ozet_cumlesi": ozet,
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik son {len(aylar)} ayda kazanılan ücretsiz kullanım ayını gösterir."
                if ucretsiz
                else f"Grafik son {len(aylar)} ayda bordroya eklenen primi gösterir.",
                "etiketler": [ay_metni(ay) for ay in aylar],
                "seriler": [{"ad": ad, "degerler": [s["toplam"] for s in satirlar]}],
                "birim": "adet" if ucretsiz else "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("ortak", "Kazanan ortak", "metin"),
                    sutun("toplam", ad, "metin" if ucretsiz else "tutar"),
                ],
                "satirlar": [
                    {"ay": s["ay"], "ortak": f"{s['kazanan']} ortak", "toplam": f"{tam(s['toplam'])} ay" if ucretsiz else s["toplam"]}
                    for s in satirlar
                ],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [kaynak],
        },
    )


# ---------------------------------------------------------------------------
# Müşteri özeti
# ---------------------------------------------------------------------------


def _musteri_ozeti_raporu(g: Gorunum, b, kimlik: str):
    """Müşteri listesinin özeti. Kimlik yönetim ekibinde `proje`, ortakta `ortak` olur.

    Grafik son 12 ayda satın alan yeni müşteri sayısını gösterir.
    """
    if kimlik == "proje":
        if not b.personel:
            return None
    elif b.personel or kimlik != "ortak":
        return None
    gorunen = [m for m in g.musteri_listesi if uk.musteri_gorebilir(b, m)]
    kodlar = {m["kod"] for m in gorunen}
    aylar = aralik(g.bu_ay, 12)
    odemeler: dict = {}
    odeme_toplami = 0
    for o in g.net_odemeler:
        if o.get("iade") or o["musteri_kodu"] not in kodlar:
            continue
        ay = o["tarih"][:7]
        odemeler[ay] = odemeler.get(ay, 0) + o["tutar"]
        odeme_toplami += o["tutar"]
    odeme_toplami = kurus(odeme_toplami)
    yeni = [sum(1 for m in gorunen if (m.get("satis_tarihi") or "").startswith(ay)) for ay in aylar]
    aktif = sum(1 for m in gorunen if m.get("durum") == "aktif")
    ayrildi = sum(1 for m in gorunen if m.get("durum") == "ayrildi")
    iade = sum(1 for m in gorunen if m.get("durum") == "iade")
    hakedis_toplami = kurus(
        topla(h["hakedis"] for h in g.satirlar if h["musteri_kodu"] in kodlar and (b.personel or h["ortak_kodu"] == b.ortak_kodu))
    )
    siz = not b.personel
    ciftler = [
        {
            "neden": f"Bugüne kadar {len(gorunen)} müşteriniz oldu." if siz else f"Bugüne kadar projede {len(gorunen)} müşteri oldu.",
            "sonuc": f"Bu müşterilerden {aktif} müşteri şu an aktif.",
        }
    ]
    if ayrildi > 0:
        ciftler.append({"neden": f"{ayrildi} müşteri ayrıldı.", "sonuc": "Ayrılan müşteriden yeni hakediş doğmaz."})
    if iade > 0:
        ciftler.append({"neden": f"{iade} müşterinin satışı iade edildi.", "sonuc": "İade edilen ödemenin hakedişi geri alınır."})
    ciftler.append(
        {
            "neden": f"Müşteriler bugüne kadar toplam {tutar_metni(odeme_toplami)} ödedi.",
            "sonuc": f"Bu ödemelerden toplam {tutar_metni(hakedis_toplami)} hakediş kazandınız."
            if siz
            else f"Bu ödemelerden ortaklara toplam {tutar_metni(hakedis_toplami)} hakediş doğdu.",
        }
    )
    return rapor(
        g,
        "musteri-ozeti",
        kimlik,
        {
            "baslik": "Son 12 ayda müşterileriniz" if siz else "Son 12 ayda projenin müşterileri",
            "ozet_cumlesi": f"{len(gorunen)} müşterinizden {aktif} müşteri şu an aktif."
            if siz
            else f"Projedeki {len(gorunen)} müşteriden {aktif} müşteri şu an aktif.",
            "grafik": {
                "tur": "cubuk",
                "ozet": "Grafik son 12 ayda her ay kaç yeni müşterinin satın aldığını gösterir.",
                "etiketler": [ay_metni(ay) for ay in aylar],
                "seriler": [{"ad": "Yeni müşteri", "degerler": yeni}],
                "birim": "adet",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("yeni", "Yeni müşteri", "metin"),
                    sutun("odeme", "Müşteri ödemesi", "tutar"),
                ],
                "satirlar": [{"ay": ay, "yeni": f"{yeni[i]} müşteri", "odeme": kurus(odemeler.get(ay, 0))} for i, ay in enumerate(aylar)],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {
                    "tur": "musteri",
                    "kimlik": kimlik,
                    "surum": None,
                    "baslik": "Müşterileriniz" if siz else "Projenin müşterileri",
                    "adres": "/musteriler",
                }
            ],
        },
    )


# ---------------------------------------------------------------------------
# Ödeme talepleri: ayın talepleri, ödeme kararı, banka aktarımı ve ödeme yılı
# ---------------------------------------------------------------------------


def talep_ayi_raporu(g: Gorunum, b, nesne: str, kimlik: str, ay: str, ozet=None, onceki_ciftler=(), sonraki_ciftler=(), kaynaklar=()):
    """Bir ayın ödeme talepleri durumlarına göre. Ödeme kararı, talep özeti ve banka aktarımı bunu kullanır.

    Ayda talep yoksa boş döner. `onceki_ciftler` rapora ilk sırada, `sonraki_ciftler` en sonda eklenir.
    `kaynaklar` rapora ilk sırada eklenir.
    """
    if not sayi.ay_gecerli(ay):
        return None
    liste = [t for t in talepler(g, b) if t["ay"] == ay]
    if not liste:
        return None
    durumlar = []
    for durum in ("bekliyor", "onaylandi", "odendi"):
        grup = [t for t in liste if t["durum"] == durum]
        if grup:
            durumlar.append({"durum": durum, "sayi": len(grup), "tutar": kurus(topla(t["tutar"] for t in grup))})
    ay_adi = ay_metni(ay)
    toplam = kurus(topla(t["tutar"] for t in liste))
    ciftler = list(onceki_ciftler)
    kayit = kapanis.kapanis_bul(g, ay)
    if kayit and kayit["durum"] == "odeme_talebi_acildi":
        ciftler.append(
            {
                "neden": f"{ay_adi} ay kapanışı tamamlandı.",
                "sonuc": f"{len(liste)} ödeme talebi açıldı.",
                "kaynak": kapanis_kaynagi(b, ay),
            }
        )
    belgesiz = sum(1 for t in liste if t["belge_durumu"] == "bekleniyor")
    if belgesiz > 0:
        ciftler.append(
            {"neden": f"{belgesiz} ortak henüz faturasını yüklemedi.", "sonuc": "Bu talepler fatura gelmeden onaylanmaz."}
        )
    ciftler.extend(sonraki_ciftler)
    return rapor(
        g,
        nesne,
        kimlik,
        {
            "baslik": f"{ay_adi} ödeme talepleri",
            "ozet_cumlesi": ozet
            if ozet is not None
            else f"{ay_adi} ayındaki {len(liste)} ödeme talebinin toplamı {tutar_metni(toplam)}.",
            "grafik": {
                "tur": "halka",
                "ozet": f"Grafik {ay_adi} ödeme taleplerinin tutarını durumlarına göre gösterir.",
                "etiketler": [TALEP_DURUM_SOZU[d["durum"]] for d in durumlar],
                "seriler": [{"ad": "Talep tutarı", "degerler": [d["tutar"] for d in durumlar]}],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("durum", "Durum", "metin"),
                    sutun("sayi", "Talep sayısı", "metin"),
                    sutun("tutar", "Tutar", "tutar"),
                ],
                "satirlar": [
                    {"durum": TALEP_DURUM_SOZU[d["durum"]], "sayi": f"{d['sayi']} talep", "tutar": d["tutar"]} for d in durumlar
                ],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [
                *kaynaklar,
                {
                    "tur": "odeme-talebi",
                    "kimlik": ay,
                    "surum": None,
                    "baslik": f"{ay_adi} ödeme talepleri",
                    "adres": f"/yonetim/odemeler?ay={ay}",
                },
            ],
        },
    )


def _aktarim_raporu(g: Gorunum, b, ay: str):
    """Ödeme listesinin bankaya aktarımı. Durum talep durumlarından çıkar."""
    if not sayi.ay_gecerli(ay):
        return None
    liste = [t for t in talepler(g, b) if t["ay"] == ay]
    odenen = sum(1 for t in liste if t["durum"] == "odendi")
    onaylanan = sum(1 for t in liste if t["durum"] == "onaylandi")
    bekleyen = sum(1 for t in liste if t["durum"] == "bekliyor")
    if liste and odenen == len(liste):
        cift = {"neden": f"{odenen} talebin hepsi ödendi.", "sonuc": "Liste bankaya aktarıldı."}
        ozet = f"{ay_metni(ay)} ödeme listesi bankaya aktarıldı."
    elif onaylanan > 0:
        cift = {"neden": f"{onaylanan} talep onaylandı.", "sonuc": "Onaylanan talepler bankaya aktarılıyor."}
        ozet = f"{ay_metni(ay)} ödeme listesi bankaya aktarılıyor."
    else:
        cift = {"neden": f"{bekleyen} talep onay bekliyor.", "sonuc": "Onaydan sonra aktarım başlar."}
        ozet = f"{ay_metni(ay)} ödeme listesi onay bekliyor."
    return talep_ayi_raporu(g, b, "aktarim", ay, ay, ozet=ozet, sonraki_ciftler=[cift])


def _odeme_yili_raporu(g: Gorunum, b, kimlik: str):
    """Bir yılda ödenen talepler, ödeme ayına göre. Ortak yalnız kendi taleplerini görür."""
    if not YIL_DESENI.match(kimlik):
        return None
    liste = [t for t in talepler(g, b) if t["odeme_tarihi"].startswith(f"{kimlik}-")]
    odenen = [t for t in liste if t["durum"] == "odendi"]
    if not odenen:
        return None
    aylar = sorted({t["odeme_tarihi"][:7] for t in odenen})
    satirlar = []
    for ay in aylar:
        grup = [t for t in odenen if t["odeme_tarihi"].startswith(ay)]
        satirlar.append({"ay": ay, "sayi": len(grup), "tutar": kurus(topla(t["tutar"] for t in grup))})
    toplam = tutar_metni(kurus(topla(t["tutar"] for t in odenen)))
    siz = not b.personel
    ciftler = [
        {
            "neden": f"{kimlik} yılında {len(odenen)} ödeme talebiniz ödendi."
            if siz
            else f"{kimlik} yılında {len(odenen)} ödeme talebi ödendi.",
            "sonuc": f"Size toplam {toplam} ödendi." if siz else f"Ortaklara toplam {toplam} ödendi.",
        }
    ]
    en_buyuk = sorted(satirlar, key=lambda s: -s["tutar"])[0]
    if len(satirlar) > 1:
        ciftler.append(
            {
                "neden": f"{ay_metni(en_buyuk['ay'])} ayında {en_buyuk['sayi']} talep ödendi.",
                "sonuc": f"Bu yılın en büyük ödemesi {tutar_metni(en_buyuk['tutar'])} ile bu ayda yapıldı.",
            }
        )
    bekleyen = sum(1 for t in liste if t["durum"] != "odendi")
    if bekleyen > 0:
        ciftler.append({"neden": f"{bekleyen} talep henüz ödenmedi.", "sonuc": "Bu talepler ödenince yılın toplamı artar."})
    return rapor(
        g,
        "odeme-yili",
        kimlik,
        {
            "baslik": f"{kimlik} yılında yapılan ödemeler",
            "ozet_cumlesi": f"{kimlik} yılında size toplam {toplam} ödendi." if siz else f"{kimlik} yılında ortaklara toplam {toplam} ödendi.",
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {kimlik} yılında her ay ödenen tutarı gösterir.",
                "etiketler": [ay_metni(ay) for ay in aylar],
                "seriler": [{"ad": "Ödenen", "degerler": [s["tutar"] for s in satirlar]}],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ödeme ayı", "ay"),
                    sutun("sayi", "Talep sayısı", "metin"),
                    sutun("tutar", "Ödenen", "tutar"),
                ],
                "satirlar": [{"ay": s["ay"], "sayi": f"{s['sayi']} talep", "tutar": s["tutar"]} for s in satirlar],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {
                    "tur": "odeme-talebi",
                    "kimlik": kimlik,
                    "surum": None,
                    "baslik": "Ödemeleriniz" if siz else "Ödeme talepleri",
                    "adres": "/yonetim/odemeler" if b.personel else "/odemeler",
                }
            ],
        },
    )


# ---------------------------------------------------------------------------
# Kârlılık ayı
# ---------------------------------------------------------------------------


def _karlilik_ayi_raporu(g: Gorunum, b, ay: str):
    """Tek ayın kârlılığı. Grafik o ayla biten altı ayı gösterir."""
    if not sayi.ay_gecerli(ay):
        return None
    ilk_ay = g.proje_aylari[0]["ay"] if g.proje_aylari else g.bu_ay
    hepsi = uo._ay_karliligi(g, ilk_ay)
    secilen = next((s for s in hepsi if s["ay"] == ay), None)
    if not secilen:
        return None
    sinir = ay_ekle(ay, -6)
    satirlar = [s for s in hepsi if sinir < s["ay"] <= ay]
    ay_adi = ay_metni(ay)
    kalan = tutar_metni(secilen["sirkete_kalan"])
    ciftler = [
        {
            "neden": f"{ay_adi} ayında müşteriler {tutar_metni(secilen['ciro'])} ödedi.",
            "sonuc": f"Bu ay ortaklara {tutar_metni(secilen['ortak_maliyeti'])} ödendi.",
        },
        {"neden": "Ciroden ortaklara ödenen tutar düşüldü.", "sonuc": f"Şirkete {kalan} kaldı."},
    ]
    onceki = satirlar[-2] if len(satirlar) > 1 else None
    if onceki:
        degisim = degisim_cifti(
            {"ay": onceki["ay"], "neden": onceki["ciro"], "sonuc": onceki["sirkete_kalan"]},
            {"neden": secilen["ciro"], "sonuc": secilen["sirkete_kalan"]},
            {"neden": "Ciro", "sonuc": "Şirkete kalan"},
        )
        if degisim:
            ciftler.append(degisim)
    return rapor(
        g,
        "karlilik-ayi",
        ay,
        {
            "baslik": f"Son {len(satirlar)} ayın kârlılığı",
            "ozet_cumlesi": f"{ay_adi} ayında ciroden şirkete {kalan} kaldı.",
            "grafik": {
                "tur": "cubuk",
                "ozet": f"Grafik {ay_metni(satirlar[0]['ay'] if satirlar else ay)} ile {ay_adi} arasında "
                "ortaklara ödenen tutarı ve şirkete kalan tutarı gösterir.",
                "etiketler": [ay_metni(s["ay"]) for s in satirlar],
                "seriler": [
                    {"ad": "Ortaklara ödenen", "degerler": [s["ortak_maliyeti"] for s in satirlar]},
                    {"ad": "Şirkete kalan", "degerler": [s["sirkete_kalan"] for s in satirlar]},
                ],
                "birim": "tl",
            },
            "tablo": {
                "sutunlar": [
                    sutun("ay", "Ay", "ay"),
                    sutun("ciro", "Ciro", "tutar"),
                    sutun("maliyet", "Ortaklara ödenen", "tutar"),
                    sutun("kalan", "Şirkete kalan", "tutar"),
                    sutun("pay", "Şirketin payı", "yuzde"),
                ],
                "satirlar": [
                    {
                        "ay": s["ay"],
                        "ciro": s["ciro"],
                        "maliyet": s["ortak_maliyeti"],
                        "kalan": s["sirkete_kalan"],
                        "pay": oran_hesapla(s["sirkete_kalan"], s["ciro"]),
                    }
                    for s in satirlar
                ],
            },
            "neden_sonuc": ciftler,
            "kaynaklar": [
                {
                    "tur": "karlilik",
                    "kimlik": f"{b.proje}-{ay}",
                    "surum": None,
                    "baslik": "Kârlılık raporu",
                    "adres": "/yonetim/karlilik",
                }
            ],
        },
    )


# ---------------------------------------------------------------------------
# Giriş
# ---------------------------------------------------------------------------

# Bu dosyanın raporladığı türler. Değer doğruysa türü yalnız yönetim ekibi açar.
KAYIT_RAPORLARI = {
    "baglanti": False,
    "huni-adimi": False,
    "belge-eslesmesi": False,
    "belge": False,
    "vergi-profili": False,
    "musteri-ozeti": False,
    "odeme-yili": False,
    "odeme-ozeti": True,
    "aktarim": True,
    "karlilik-ayi": True,
}


def kayit_raporu(g: Gorunum, b, nesne: str, kimlik: str):
    """Kayıt raporunu kurar. Tür bu dosyada yoksa ya da kayıt görülemiyorsa boş döner."""
    if nesne == "baglanti":
        return _baglanti_raporu(g, b, kimlik)
    if nesne == "huni-adimi":
        return _huni_adimi_raporu(g, b, kimlik)
    if nesne in ("belge-eslesmesi", "belge"):
        return _belge_raporu(g, b, nesne, kimlik)
    if nesne == "vergi-profili":
        return _vergi_profili_raporu(g, b, kimlik)
    if nesne == "musteri-ozeti":
        return _musteri_ozeti_raporu(g, b, kimlik)
    if nesne == "odeme-yili":
        return _odeme_yili_raporu(g, b, kimlik)
    if nesne == "odeme-ozeti":
        return talep_ayi_raporu(g, b, "odeme-ozeti", kimlik, kimlik)
    if nesne == "aktarim":
        return _aktarim_raporu(g, b, kimlik)
    if nesne == "karlilik-ayi":
        return _karlilik_ayi_raporu(g, b, kimlik)
    return None
