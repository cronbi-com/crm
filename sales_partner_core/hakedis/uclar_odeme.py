"""Ay kapanışı, ödeme talebi, belge, vergi profili, takvim ve karlılık uçları.

Kaynak: örnek API'deki `yonetim.ts`, `odemeler.ts`, `belgeler.ts`, `vergi.ts`, `takvim.ts` ve `karlilik.ts`.
"""

from __future__ import annotations

import re

from . import kapanis, odeme_listesi, odeme_plani, ozetler, sayi, vergi
from .eylem import izinli, izinsiz
from .gorunum import Gorunum
from .hata import Hata, ay_gecersiz, gecersiz_govde, kayit_yok, yalniz_sahip
from .sayi import ay_metni, ayin_son_gunu, kurus, odeme_tarihi, tutar_metni, yuvarla
from .yetki import etkin_ortak_kodu, gorebilir, personel_sart

TALEP_DURUMLARI = ("bekliyor", "bekletildi", "onaylandi", "odendi")
BELGE_DURUMLARI = ("bekleniyor", "geldi", "gerekmiyor")

BELGE_ADLARI = {
    "fatura": "fatura",
    "serbest_meslek_makbuzu": "serbest meslek makbuzu",
    "gider_pusulasi": "gider pusulası",
    "bordro": "bordro",
    "yok": "belge",
}
EN_BUYUK_DOSYA = 5 * 1024 * 1024
IZINLI_TURLER = ("application/pdf", "application/xml", "text/xml", "image/jpeg", "image/png")
IZINLI_UZANTILAR = re.compile(r"\.(pdf|xml|jpe?g|png)$", re.IGNORECASE)
SAHIBI_YUKLER = "Belgeyi yalnız belgenin sahibi yükleyebilir."


# ---------------------------------------------------------------------------
# Ay kapanışı
# ---------------------------------------------------------------------------


def kapanisi_getir(depo, b, ay):
    """`GET /yonetim/ay-kapanisi/{ay}`. Ortak ve ağ lideri kapanışı göremez."""
    personel_sart(b)
    if not sayi.ay_gecerli(ay):
        raise ay_gecersiz()
    k = kapanis.kapanis_bul(Gorunum(depo, b.proje), ay)
    if not k:
        raise kayit_yok()
    return 200, kapanis.yanit(k, b.rol)


def kapanisi_ilerlet(depo, b, ay, govde=None):
    """`PATCH /yonetim/ay-kapanisi/{ay}`. Gövdedeki `islem`: `kapat` ya da `odeme_talebi_ac`."""
    personel_sart(b)
    if not sayi.ay_gecerli(ay):
        raise ay_gecersiz()
    islem = govde.get("islem") if isinstance(govde, dict) else None
    depo.kilitle(b.proje)
    return 200, kapanis.yanit(kapanis.ilerlet(depo, Gorunum(depo, b.proje), b, ay, islem), b.rol)


def kapanisi_baslat(depo, b, ay):
    """`POST /ay-kapanisi/{ay}/baslat`. Ön kapanışı yalnız Sahip başlatır."""
    depo.kilitle(b.proje)
    return 200, kapanis.yanit(kapanis.baslat(depo, Gorunum(depo, b.proje), b, ay), b.rol)


# ---------------------------------------------------------------------------
# Ödeme talepleri: ortak görünümü
# ---------------------------------------------------------------------------


def _guncel_talep(g: Gorunum, talep: dict, belgeler: dict | None = None) -> dict:
    """Yüklenen belge talebin belge durumunu "geldi" yapar. `belgeler` verilirse yüklenen belgeler yeniden okunmaz."""
    belgeler = g.depo.belge_dosyalari() if belgeler is None else belgeler
    yuklendi = talep["no"] in belgeler and talep["belge_durumu"] == "bekleniyor"
    durum = "geldi" if yuklendi else talep["belge_durumu"]
    # Vergi profili seçilmeden belgenin türü ve tutarı bilinmez. Ortaktan belge istenmez.
    if durum == "bekleniyor" and vergi.profil_gerekli_mi(talep, _profil(g, talep["ortak_kodu"])):
        durum = "gerekmiyor"
    return {**talep, "belge_durumu": durum, **odeme_plani.talep_alanlari(talep)}


def _ortak_gorunumu(talep: dict) -> dict:
    """Bekletme yönetimin iç durumudur. Sözleşmede ortağın talebinde bu durum yoktur. Talep bekliyor görünür."""
    if talep["durum"] == "bekletildi":
        return {**talep, "durum": "bekliyor"}
    return talep


def gorunen_talepler(g: Gorunum, b) -> list:
    """Görülebilen ödeme talepleri. Yeni ay öncedir."""
    if not b.personel:
        etkin_ortak_kodu(b)
    # Yüklenen belgeler bir kez okunur. Eski kod bu listeyi talep başına yeniden okuyordu.
    belgeler = g.depo.belge_dosyalari()
    liste = [_ortak_gorunumu(_guncel_talep(g, t, belgeler)) for t in g.odeme_talepleri if gorebilir(g, b, t["ortak_kodu"])]
    liste.sort(key=lambda t: t["no"])
    liste.sort(key=lambda t: t["ay"], reverse=True)
    return liste


def _profil(g: Gorunum, ortak_kodu: str):
    return vergi.profil_bul(g.vergi_profilleri, (g.ortaklar.get(ortak_kodu) or {}).get("vergi_profili_kodu"))


def odeme_ozeti(g: Gorunum, talepler: list) -> dict:
    """Bu yılın ödeme özeti. Toplamı sunucu hesaplar."""
    yil = int(g.bugun[:4])
    odenenler = [t for t in talepler if t["durum"] == "odendi" and t["odeme_tarihi"].startswith(f"{yil}-")]
    return {"yil": yil, "odenen_toplam": yuvarla(sum(t["tutar"] for t in odenenler)), "odenen_sayisi": len(odenenler)}


def odemeleri_getir(depo, b, durum=None, sayfa=None):
    """`GET /odemeler`. Ortak kendi taleplerini, yönetim ekibi projenin taleplerini alır.

    `durum` verilmezse bütün talepler gelir. `durum` "bekleyen" ya da "yapilan" ise o listenin istenen sayfası gelir.
    Sıra, sayfa, özet, gün başlıkları ve sayaç cümlesi `odeme_listesi.py` dosyasındadır.
    """
    g = Gorunum(depo, b.proje)
    talepler = gorunen_talepler(g, b)

    def dokumlu(talep: dict) -> dict:
        return {**talep, "dokum": vergi.vergi_dokumu(talep, _profil(g, talep["ortak_kodu"]))}

    govde = odeme_listesi.yanit(b, talepler, odeme_ozeti(g, talepler), durum, sayfa, dokumlu)
    # Eksi bakiye sonraki ödemeden düşülür. Ortak yalnız kendi bakiyesini görür.
    kodlar = [k for k in g.ortaklar if gorebilir(g, b, k)] if b.personel else [b.ortak_kodu]
    govde["devreden_bakiye"] = yuvarla(sum(g.odeme_plani.devreden(k) for k in kodlar))
    return 200, govde


# ---------------------------------------------------------------------------
# Belgeler
# ---------------------------------------------------------------------------


def _yuzde(oran: float) -> str:
    return f"%{sayi.sayi_metni(int(oran * 10000 + 0.5) / 100)}"


def _adimlar(tur: str, ay: str, fatura: dict, unvan: str) -> list:
    """Belgeyi kesmenin adımları."""
    if tur == "gider_pusulasi":
        return [
            "Gider pusulasını şirket sizin adınıza düzenler.",
            f"Belgede {tutar_metni(fatura['kdv_haric'])} yazdığını kontrol edin.",
            "Belgeyi imzalayın.",
            "İmzalı belgenin fotoğrafını ya da PDF dosyasını yükleyin.",
        ]
    if fatura["kdv_orani"] is None:
        kdv = "Bu belgede KDV yok. KDV alanını boş bırakın."
    else:
        kdv = f"KDV oranını {_yuzde(fatura['kdv_orani'])} seçin."
    if tur == "serbest_meslek_makbuzu":
        ilk = "e-SMM programınızda yeni bir serbest meslek makbuzu açın."
    else:
        ilk = "Fatura programınızda yeni bir fatura açın."
    if fatura["stopaj_orani"] is None:
        stopaj = ["Stopaj oranını muhasebe ekibine sorun."]
    elif fatura["stopaj_orani"] > 0:
        stopaj = [f"Stopaj oranını {_yuzde(fatura['stopaj_orani'])} seçin."]
    else:
        stopaj = []
    return [
        ilk,
        f"Alıcı olarak {unvan} yazın.",
        f"Hizmet adına “{ay_metni(ay)} satış ortaklığı hakedişi” yazın.",
        f"KDV hariç tutara {tutar_metni(fatura['kdv_haric'])} yazın.",
        kdv,
        *stopaj,
        "Belgeyi kesin ve dosyasını kaydedin.",
        "Dosyayı bu sayfaya yükleyin.",
    ]


def _belge_eylemleri(b, ortak_kodu: str, durum: str) -> list:
    """Belgenin yapay zekâ eylemleri. Taslağı yalnız belgenin sahibi ister."""
    taslak = izinli("taslak", True)
    if b.ortak_kodu != ortak_kodu:
        taslak = izinsiz("taslak", "Belgeyi yalnız belgenin sahibi hazırlar.")
    elif durum != "kesilmeli":
        taslak = izinsiz("taslak", "Belge geldi. Yeni taslak gerekmez.")
    return [izinli("acikla"), izinli("sor"), izinli("rapor"), taslak]


def belgeler(g: Gorunum, b) -> list:
    """Kullanıcının görebildiği belgeler. Her nakit ödeme talebinin bir belgesi olur."""
    alici = g.depo.proje_bilgisi(g.proje)["alici"]
    dosyalar = g.depo.belge_dosyalari()
    liste = []
    for talep in gorunen_talepler(g, b):
        if talep["belge_durumu"] == "gerekmiyor":
            continue
        profil = _profil(g, talep["ortak_kodu"])
        if not profil:
            # Vergi profili seçilmeden belgenin türü ve tutarı bilinmez. Ortaktan belge istenmez.
            continue
        tur = profil.get("belge_turu", "fatura")
        if tur in ("yok", "bordro"):
            continue
        dokum = vergi.vergi_dokumu(talep, profil) or {}
        fatura = {
            "kdv_haric": talep["tutar"],
            "kdv_orani": dokum.get("kdv_orani"),
            "kdv": dokum.get("kdv"),
            "toplam": yuvarla(talep["tutar"] + (dokum.get("kdv") or 0)),
            "stopaj_orani": dokum.get("stopaj_orani"),
            "stopaj": dokum.get("stopaj"),
        }
        if talep["belge_durumu"] == "bekleniyor":
            durum = "kesilmeli"
            aciklama = f"{ay_metni(talep['ay'])} için {tutar_metni(fatura['toplam'])} tutarında {BELGE_ADLARI[tur]} kesin."
        elif talep["durum"] == "odendi":
            durum = "onaylandi"
            aciklama = "Belgeniz ödemeyle eşleşti."
        else:
            durum = "yuklendi"
            aciklama = "Belgenizi aldık. Muhasebe belgeyi ödemeyle eşleştiriyor."
        liste.append(
            {
                "no": f"BL-{talep['no'][3:]}",
                "odeme_talebi_no": talep["no"],
                "ortak_kodu": talep["ortak_kodu"],
                "ortak_adi": talep["ortak_adi"],
                "tur": tur,
                "ay": talep["ay"],
                "tutar": talep["tutar"],
                "durum": durum,
                "son_tarih": talep["odeme_tarihi"],
                "aciklama": aciklama,
                "adimlar": _adimlar(tur, talep["ay"], fatura, alici["unvan"]),
                "fatura": fatura,
                "alici": alici,
                "dosya": dosyalar.get(talep["no"]),
                "eylemler": _belge_eylemleri(b, talep["ortak_kodu"], durum),
            }
        )
    return liste


def belgeleri_getir(depo, b):
    """`GET /belgeler`. Yönetim ekibinde ortak belge türü boştur."""
    g = Gorunum(depo, b.proje)
    tur = (_profil(g, b.ortak_kodu) or {}).get("belge_turu", "fatura") if b.ortak_kodu else None
    return 200, {"belgeler": belgeler(g, b), "ortak_belge_turu": tur}


def belge_yukle(depo, b, belge_no=None, dosya=None):
    """`POST /belgeler`. `dosya` yüklenen dosyanın bilgisidir: `ad`, `tur` ve `boyut`.

    Bu iş dosyanın içeriğini saklamaz. İçeriği `yollar.py` Frappe dosyası olarak saklar.
    """
    if not b.ortak_kodu:
        raise Hata(403, "yetki-yok", SAHIBI_YUKLER)
    if not isinstance(belge_no, str) or belge_no == "":
        raise Hata(400, "belge-no-eksik", "Hangi belgeyi yüklediğinizi seçin.")
    # İade aynı anda tutarı değiştirirse eski belge geçerli sayılmasın.
    depo.kilitle(b.proje)
    g = Gorunum(depo, b.proje)
    belge = next((x for x in belgeler(g, b) if x["no"] == belge_no), None)
    if not belge:
        raise kayit_yok()
    if belge["ortak_kodu"] != b.ortak_kodu:
        raise Hata(403, "yetki-yok", SAHIBI_YUKLER)
    if belge["durum"] == "onaylandi":
        raise Hata(409, "belge-onayli", "Bu belge ödemeyle eşleşti. Yeni dosya yükleyemezsiniz.")
    if not isinstance(dosya, dict) or not dosya.get("boyut"):
        raise Hata(400, "dosya-yok", "Yüklemek için bir dosya seçin.")
    if dosya.get("tur") not in IZINLI_TURLER and not IZINLI_UZANTILAR.search(dosya.get("ad") or ""):
        raise Hata(400, "dosya-turu", "Dosya PDF, XML, JPG ya da PNG olmalı.")
    if dosya["boyut"] > EN_BUYUK_DOSYA:
        raise Hata(400, "dosya-buyuk", "Dosya en çok 5 MB olmalı.")
    depo.belge_dosyasi_yaz(
        belge["odeme_talebi_no"],
        {
            "ad": dosya.get("ad") or "",
            "tur": dosya.get("tur") or "application/octet-stream",
            "boyut": dosya["boyut"],
            "yuklenme_tarihi": g.bugun,
        },
    )
    depo.denetim_yaz(b, "belge-yukle", "SP HK Odeme Talebi", belge["odeme_talebi_no"], f"{belge_no} belgesi yüklendi.")
    yeni = next((x for x in belgeler(Gorunum(depo, b.proje), b) if x["no"] == belge_no), None)
    if not yeni:
        raise kayit_yok()
    return 200, yeni


# ---------------------------------------------------------------------------
# Ödeme talepleri: yönetim görünümü
# ---------------------------------------------------------------------------


def _yonetim_talebi(g: Gorunum, talep: dict, rol: str) -> dict:
    k = kapanis.kapanis_bul(g, talep["ay"]) or {}
    # Planın kurduğu talebin tutarında ön kapanış farkı zaten vardır.
    farklar = [] if "plan_turu" in talep else k.get("farklar") or []
    fark = next((f for f in farklar if f["ortak_kodu"] == talep["ortak_kodu"]), None)
    kod = "bordro" if talep["odeme_bicimi"] == "bordro" else (g.ortaklar.get(talep["ortak_kodu"]) or {}).get("vergi_profili_kodu")
    yanit = vergi.yonetim_talebi(
        {**talep, **odeme_plani.talep_alanlari(talep)}, vergi.profil_bul(g.vergi_profilleri, kod), fark, rol
    )
    yanit["vadesi_geldi"] = odeme_plani.onaya_hazir_mi(talep, g.bugun)
    if not yanit["vadesi_geldi"]:
        yanit["secenekler"] = []
    return yanit


def _planlanan(g: Gorunum, talep: dict) -> bool:
    """Taksitin ödeme günü henüz gelmedi mi? Bu talep onay listesine girmez."""
    return not odeme_plani.onaya_hazir_mi(talep, g.bugun)


def _diger_aylar(g: Gorunum, ay: str) -> list:
    """Başka aylarda onay bekleyen talepler. Uzun vadeli taksit, ayı geçtikten sonra da böylece görünür."""
    aylar: dict = {}
    for t in g.odeme_talepleri:
        if t["ay"] == ay or t["durum"] != "bekliyor" or _planlanan(g, t) or not kapanis.talepleri_acik_mi(g, t["ay"]):
            continue
        k = aylar.setdefault(t["ay"], {"ay": t["ay"], "talep_sayisi": 0, "toplam": 0})
        k["talep_sayisi"] += 1
        k["toplam"] = yuvarla(k["toplam"] + t["tutar"])
    return [aylar[a] for a in sorted(aylar)]


def yonetim_odemelerini_getir(depo, b, ay=None, durum=None, belge=None):
    """`GET /yonetim/odemeler`. Ay verilmezse önceki ay döner. Talepler açılmadıysa liste boştur."""
    personel_sart(b)
    g = Gorunum(depo, b.proje)
    ay = ay if ay is not None else g.onceki_ay
    if not sayi.ay_gecerli(ay):
        raise ay_gecersiz()
    if durum is not None and durum not in TALEP_DURUMLARI:
        raise Hata(400, "durum-gecersiz", "Durum bekliyor, bekletildi, onaylandi ya da odendi olmalı.")
    if belge is not None and belge not in BELGE_DURUMLARI:
        raise Hata(400, "belge-gecersiz", "Belge durumu bekleniyor, geldi ya da gerekmiyor olmalı.")
    k = kapanis.kapanis_bul(g, ay)
    acik = bool(k) and k["durum"] == "odeme_talebi_acildi"
    liste, planlanan = [], []
    if acik:
        planlanan = [_yonetim_talebi(g, t, b.rol) for t in kapanis.ay_talepleri(g, ay) if _planlanan(g, t)]
        planlanan.sort(key=lambda t: (t["odeme_tarihi"], t["no"]))
        liste = [_yonetim_talebi(g, t, b.rol) for t in kapanis.ay_talepleri(g, ay) if not _planlanan(g, t)]
        liste = [
            t for t in liste if (durum is None or t["durum"] == durum) and (belge is None or t["belge_durumu"] == belge)
        ]
    # Vergi profili olmayan talep onaylanamaz. Toplu onayın sayısına ve toplamına girmez.
    profilsiz = {t["no"] for t in g.odeme_talepleri if vergi.profil_gerekli_mi(t, _profil(g, t["ortak_kodu"]))}
    bekleyenler = [t for t in liste if t["durum"] == "bekliyor" and t["no"] not in profilsiz]
    return 200, {
        "ay": ay,
        "ay_kapanisi_durumu": k["durum"] if k else "acik",
        "talepler_acik": acik,
        "odeme_talepleri": liste,
        "talep_sayisi": len(liste),
        "bekleyen_sayisi": len(bekleyenler),
        "bekleyen_toplam": yuvarla(sum(t["odenecek_tutar"] for t in bekleyenler)),
        "toplu_onay_yapabilir": b.rol == "sahip" and len(bekleyenler) > 0,
        "planlanan_talepler": planlanan,
        "planlanan_toplam": yuvarla(sum(t["tutar"] for t in planlanan)),
        "diger_aylar": _diger_aylar(g, ay),
        "devreden_bakiyeler": g.odeme_plani.devredenler(),
    }


def _acik_talep(g: Gorunum, no) -> dict:
    talep = next((t for t in g.odeme_talepleri if t["no"] == no), None)
    if not talep or not kapanis.talepleri_acik_mi(g, talep["ay"]):
        raise kayit_yok()
    if _planlanan(g, talep):
        gun = sayi.gun_metni(talep["odeme_tarihi"])
        raise Hata(409, "vade-gelmedi", f"{no} numaralı talebin ödeme günü {gun}. Talebi o gün onaylayabilirsiniz.")
    return talep


def _durum_yaz(depo, b, talep: dict, durum: str) -> dict:
    yeni = {**talep, "durum": durum}
    depo.odeme_talebi_yaz(yeni)
    depo.denetim_yaz(b, f"odeme-talebi-{durum}", "SP HK Odeme Talebi", talep["no"], f"{talep['no']} talebi: {durum}")
    return yeni


def _profil_sart(g: Gorunum, talep: dict) -> None:
    """Vergi profili olmayan ortağın nakit ödemesi onaylanmaz."""
    if vergi.profil_gerekli_mi(talep, _profil(g, talep["ortak_kodu"])):
        raise Hata(409, "vergi-profili-yok", f"{talep['no']} numaralı talepte ortağın vergi profili yok. Önce profili seçin.")


def odemeleri_toplu_onayla(depo, b, govde=None):
    """`PATCH /yonetim/odemeler`. Toplu onayı yalnız Sahip yapar. Bir talep beklemiyorsa hiçbiri onaylanmaz."""
    personel_sart(b)
    if b.rol != "sahip":
        raise yalniz_sahip()
    nolar = govde.get("nolar") if isinstance(govde, dict) else None
    if not isinstance(nolar, list) or not nolar or not all(isinstance(no, str) for no in nolar):
        raise gecersiz_govde()
    depo.kilitle(b.proje)
    g = Gorunum(depo, b.proje)
    secilenler = []
    for no in dict.fromkeys(nolar):
        talep = _acik_talep(g, no)
        ayrinti = _yonetim_talebi(g, talep, b.rol)
        if ayrinti["durum"] != "bekliyor":
            raise Hata(409, "talep-beklemiyor", f"{no} numaralı talep onay beklemiyor.")
        _profil_sart(g, talep)
        secilenler.append((talep, ayrinti))
    for talep, _ in secilenler:
        _durum_yaz(depo, b, talep, "onaylandi")
    return 200, {
        "onaylanan_sayisi": len(secilenler),
        "onaylanan_toplam": yuvarla(sum(a["odenecek_tutar"] for _, a in secilenler)),
    }


def odemeyi_isle(depo, b, no, govde=None):
    """`PATCH /yonetim/odemeler/{no}`. Gövdedeki `islem`: `onayla` ya da `beklet`."""
    personel_sart(b)
    if b.rol != "sahip":
        raise yalniz_sahip()
    islem = govde.get("islem") if isinstance(govde, dict) else None
    if islem not in ("onayla", "beklet"):
        raise gecersiz_govde()
    depo.kilitle(b.proje)
    g = Gorunum(depo, b.proje)
    talep = _acik_talep(g, no)
    if islem == "onayla":
        _profil_sart(g, talep)
    if islem not in _yonetim_talebi(g, talep, b.rol)["secenekler"]:
        raise Hata(409, "islem-yapilamaz", f"{no} numaralı talepte bu iş yapılamaz.")
    yeni = _durum_yaz(depo, b, talep, "onaylandi" if islem == "onayla" else "bekletildi")
    return 200, _yonetim_talebi(g, yeni, b.rol)


# ---------------------------------------------------------------------------
# Vergi profilleri
# ---------------------------------------------------------------------------


def vergi_profillerini_getir(depo, b):
    """`GET /vergi/profiller`. Yalnız yönetim ekibi görür."""
    personel_sart(b)
    g = Gorunum(depo, b.proje)
    # Profil değişikliği taslağını yalnız muhasebe ekibi ve Sahip ister. Taslağı bir insan onaylar.
    if b.rol in ("sahip", "muhasebe"):
        taslak = izinli("taslak", True)
    else:
        taslak = izinsiz("taslak", "Vergi profilini yalnız muhasebe ekibi ve Sahip değiştirir.")
    profiller = []
    for p in g.vergi_profilleri:
        adet = sum(1 for o in g.ortak_listesi if o.get("vergi_profili_kodu") == p["kod"])
        profiller.append({**vergi.profil_ayrintisi(p, adet), "eylemler": [izinli("acikla"), izinli("sor"), izinli("rapor"), taslak]})
    return 200, {"profiller": profiller}


# ---------------------------------------------------------------------------
# Takvim
# ---------------------------------------------------------------------------

_BOS_OLAY = {
    "ilgili_ay": None,
    "tutar": None,
    "ortak_sayisi": None,
    "kapanis_durumu": None,
    "kisi": None,
    "ortak_kodu": None,
    "baglanti_kodu": None,
    "takip_suresi": None,
}


def takvim_olaylari(g: Gorunum, ay: str) -> list:
    """Projenin bir aydaki olayları: ödeme günü, kapanış adımları, ay sonu ve bağlantı bitişleri."""

    def olay(kimlik, tarih, tur, **alanlar):
        zaman = "bugun" if tarih == g.bugun else ("gecti" if tarih < g.bugun else "gelecek")
        return {**_BOS_OLAY, **alanlar, "kimlik": kimlik, "tarih": tarih, "tur": tur, "zaman": zaman}

    olaylar = []
    onceki_ay = sayi.ay_ekle(ay, -1)
    onceki = kapanis.kapanis_bul(g, onceki_ay)
    # Taksitli ödemeler gün gün görünür. Planla açılan ayda ay sonu ödemesi de talebinden okunur.
    planli = [t for t in g.odeme_talepleri if "plan_turu" in t]
    gunler: dict = {}
    for t in planli:
        if t["odeme_tarihi"].startswith(ay):
            gunler.setdefault((t["odeme_tarihi"], t["ay"]), []).append(t)
    for (tarih, ilgili_ay), talepler in sorted(gunler.items()):
        olaylar.append(
            olay(
                f"odeme-{ilgili_ay}-{tarih}",
                tarih,
                "odeme_gunu",
                ilgili_ay=ilgili_ay,
                tutar=yuvarla(sum(t["tutar"] for t in talepler)),
                ortak_sayisi=len({t["ortak_kodu"] for t in talepler}),
            )
        )
    if onceki and odeme_tarihi(onceki_ay).startswith(ay) and not any(t["ay"] == onceki_ay for t in planli):
        olaylar.append(
            olay(
                f"odeme-{onceki_ay}",
                odeme_tarihi(onceki_ay),
                "odeme_gunu",
                ilgili_ay=onceki_ay,
                tutar=onceki["toplam_hakedis"],
                ortak_sayisi=onceki["ortak_sayisi"],
            )
        )
    if onceki:
        for adim in onceki["gecmis"]:
            if adim["durum"] == "acik" or not adim["tarih"].startswith(ay):
                continue
            olaylar.append(
                olay(
                    f"kapanis-{onceki_ay}-{adim['durum']}",
                    adim["tarih"],
                    "kapanis_adimi",
                    ilgili_ay=onceki_ay,
                    kapanis_durumu=adim["durum"],
                    kisi=adim["kisi"],
                )
            )
        if onceki["durum"] == "acik" and onceki["kapatilabilir"] and g.bugun.startswith(ay):
            olaylar.append(olay(f"kapanis-{onceki_ay}-bekliyor", g.bugun, "kapanis_bekliyor", ilgili_ay=onceki_ay))
    if kapanis.kapanis_bul(g, ay):
        olaylar.append(olay(f"ay-sonu-{ay}", ayin_son_gunu(ay), "ay_sonu", ilgili_ay=ay))
    for x in g.depo.baglantilar(g.proje):
        sure = g.takip_suresi(x["ortak_kodu"])
        bitis = sayi.sure_ekle(x["olusturma_tarihi"], sure)
        if bitis.startswith(ay):
            olaylar.append(
                olay(
                    f"baglanti-{x['kod']}",
                    bitis,
                    "baglanti_bitisi",
                    ortak_kodu=x["ortak_kodu"],
                    baglanti_kodu=x["kod"],
                    takip_suresi=sure,
                )
            )
    # Sıralama kararlıdır. Aynı gündeki kapanış adımları yapıldıkları sırada kalır.
    return sorted(olaylar, key=lambda o: o["tarih"])


def takvimi_getir(depo, b, ay=None):
    """`GET /takvim`. Uç yalnız yönetim ekibine açıktır."""
    personel_sart(b)
    g = Gorunum(depo, b.proje)
    ay = ay if ay is not None else g.bu_ay
    if not sayi.ay_gecerli(ay):
        raise ay_gecersiz()
    return 200, {"ay": ay, "bugun": g.bugun, "olaylar": takvim_olaylari(g, ay)}


# ---------------------------------------------------------------------------
# Karlılık
# ---------------------------------------------------------------------------


def karliligi_getir(depo, b):
    """`GET /karlilik`. Türlere, ortaklara ve aylara göre ciro, ortak maliyeti ve şirkete kalan."""
    personel_sart(b)
    g = Gorunum(depo, b.proje)
    satirlar = [
        {a: d for a, d in s.items() if a != "proje"}
        for s in ozetler.karlilik_satirlari(g.hesap, g.turler, g.satirlar, g.prim_satirlari, g.oduller, g.proje)
    ]
    toplam = {
        "tur": "toplam",
        "tur_adi": "Toplam",
        "musteri_sayisi": sum(s["musteri_sayisi"] for s in satirlar),
        "ciro": kurus(sum(s["ciro"] for s in satirlar)),
        "ortak_maliyeti": kurus(sum(s["ortak_maliyeti"] for s in satirlar)),
        "sirkete_kalan": kurus(sum(s["sirkete_kalan"] for s in satirlar)),
    }
    ilk_ay = g.proje_aylari[0]["ay"] if g.proje_aylari else g.bu_ay
    return 200, {
        "proje": g.proje,
        "proje_adi": depo.proje_bilgisi(g.proje)["ad"],
        "donem_baslangic": ilk_ay,
        "donem_bitis": g.bu_ay,
        "satirlar": satirlar,
        "toplam": toplam,
        "ortaklar": _ortak_karliligi(g),
        "aylar": _ay_karliligi(g, ilk_ay),
    }


def _ortak_karliligi(g: Gorunum) -> list:
    """Ortak başına karlılık. Müşteri, onu getiren ortağa yazılır."""
    musteri_cirosu: dict = {}
    for p in g.net_odemeler:
        if not p.get("iade"):
            musteri_cirosu[p["musteri_kodu"]] = musteri_cirosu.get(p["musteri_kodu"], 0) + p["tutar"]
    getirdikleri: dict = {}
    for m in g.musteri_listesi:
        kod = m.get("tanistiran_kodu") or m.get("kapatan_kodu")
        if kod:
            getirdikleri.setdefault(kod, []).append(m["kod"])
    maliyet: dict = {}
    for s in g.satirlar:
        maliyet[s["ortak_kodu"]] = maliyet.get(s["ortak_kodu"], 0) + s["hakedis"]
    for k in g.prim_satirlari:
        maliyet[k["ortak_kodu"]] = maliyet.get(k["ortak_kodu"], 0) + k["maas"] + k["prim"]
    for x in g.oduller:
        maliyet[x["ortak_kodu"]] = maliyet.get(x["ortak_kodu"], 0) + (x.get("deger") or 0)
    satirlar = []
    for o in g.ortak_listesi:
        kodlar = getirdikleri.get(o["kod"], [])
        ciro = kurus(sum(musteri_cirosu.get(k, 0) for k in kodlar))
        tutar = kurus(maliyet.get(o["kod"], 0))
        satirlar.append(
            {
                "ortak_kodu": o["kod"],
                "ad": o["ad"],
                "tur": o["tur"],
                "tur_adi": o["tur_adi"],
                "musteri_sayisi": len(kodlar),
                "ciro": ciro,
                "ortak_maliyeti": tutar,
                "sirkete_kalan": kurus(ciro - tutar),
            }
        )
    return sorted(satirlar, key=lambda s: (-s["sirkete_kalan"], s["ortak_kodu"]))


def _ay_karliligi(g: Gorunum, ilk_ay: str) -> list:
    """Projenin ilk ayından bu aya kadar her ay. Eski ay öncedir."""
    odul_degeri: dict = {}
    for x in g.oduller:
        odul_degeri[x["tarih"][:7]] = odul_degeri.get(x["tarih"][:7], 0) + (x.get("deger") or 0)
    satirlar = []
    ay = ilk_ay
    while ay <= g.bu_ay:
        k = g.proje_ayi(ay) or {}
        ciro = kurus(k.get("tahsilat", 0))
        maliyet = kurus(k.get("nakit_hakedis", 0) + k.get("kadrolu_maas", 0) + k.get("kadrolu_prim", 0) + odul_degeri.get(ay, 0))
        satirlar.append({"ay": ay, "ciro": ciro, "ortak_maliyeti": maliyet, "sirkete_kalan": kurus(ciro - maliyet)})
        ay = sayi.ay_ekle(ay, 1)
    return satirlar
