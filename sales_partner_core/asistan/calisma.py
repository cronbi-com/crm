"""Asistan çalışmaları ve yalnız eklenen olay günlüğü.

Akış şöyledir:
1. `POST /asistan/calismalar` çalışmayı kaydeder. İlk iki olayı yazar ve işi kuyruğa koyar.
2. Arka plan işi (`frappe.enqueue`) cevabı hazırlar. Her olayı sıra numarasıyla yazar.
   Örnek veride cevabı `kurallar.py` verir. Gerçek sitede OpenAI anahtarı varsa cevabı yapay zekâ yazar (`yapay_zeka.py`).
   Anahtar yoksa ya da servis cevap vermezse gerçek kayıtlardan kurallı cevap hazırlanır (`gercek.py`).
3. Ön yüz `GET .../olaylar?sonra=N` ile N'den sonraki olayları okur.
   Sayfa yenilense de olaylar tabloda durur. Ön yüz son sıradan sürer.
4. `POST .../iptal` çalışmayı durdurur. Sona `sonuc: durduruldu` taşıyan `bitti` olayı yazılır.

Olay eklerken çalışma satırı kilitlenir. Böylece sıra numarası tekrar etmez.
Bitmiş çalışmaya yeni olay eklenmez.
"""

import json
import re
import time

import frappe
from frappe.utils import cint, now_datetime

from sales_partner_core import kararlar
from sales_partner_core.asistan import gercek, kurallar, yapay_zeka
from sales_partner_core.baglam import ApiHatasi, Baglam, baglam_al, denetim_yaz

BITMIS = ("tamam", "durduruldu", "hata")
# Yapay zekâ cevabı kurallı cevaptan uzun sürer. Kuyruk sınırı yapay zekânın süre sınırından uzundur.
IS_SINIRI = 300
# Konuşmada modele giden önceki soru sayısı.
EN_COK_GECMIS = 4
CEVAP_VERMEDI = "Yapay zekâ servisi şu an cevap vermedi. Cevap sabit kurallarla hazırlandı.\n"


class CalismaBitti(Exception):
    """Çalışma bitti ya da durduruldu. Yeni olay yazılmaz."""


def _bulunamadi():
    return ApiHatasi(404, "calisma-yok", "Bu çalışma bulunamadı.")


def _gecikme(ms_carpani: float = 1.0) -> None:
    """Olaylar arasındaki örnek bekleme. Site ayarı `sp_olay_gecikmesi_ms` belirler."""
    ms = cint(frappe.conf.get("sp_olay_gecikmesi_ms") or 0)
    if ms > 0:
        time.sleep(ms * ms_carpani / 1000)


def olay_ekle(kod: str, tur: str, veri: dict | None = None, son_olay: bool = False, yeni_durum: str | None = None) -> int:
    """Olayı günlüğe ekler ve sırasını döner. Çalışma bitmişse `CalismaBitti` verir."""
    satir = frappe.db.get_value(
        "SP Asistan Calismasi", kod, ["son_sira", "durum"], as_dict=True, for_update=True
    )
    if not satir:
        raise CalismaBitti()
    if satir.durum in BITMIS:
        frappe.db.rollback()
        raise CalismaBitti()
    sira = cint(satir.son_sira) + 1
    frappe.get_doc(
        {
            "doctype": "SP Asistan Olayi",
            "calisma": kod,
            "sira": sira,
            "tur": tur,
            "veri": json.dumps(veri or {}, ensure_ascii=False),
            "zaman": now_datetime(),
        }
    ).insert(ignore_permissions=True)
    degerler = {"son_sira": sira}
    if yeni_durum:
        degerler["durum"] = yeni_durum
    if son_olay:
        degerler["bitis"] = now_datetime()
    frappe.db.set_value("SP Asistan Calismasi", kod, degerler, update_modified=False)
    frappe.db.commit()
    return sira


def _metin_parcalari(metin: str) -> list[str]:
    kelimeler = re.findall(r"\S+\s*", metin)
    return ["".join(kelimeler[i : i + 3]) for i in range(0, len(kelimeler), 3)]


def _sahip_mi(c, b: Baglam) -> bool:
    return c.kullanici == b.kullanici and c.proje == b.proje and c.rol == b.rol


def _calisma_al(kod: str, b: Baglam):
    if not isinstance(kod, str) or not frappe.db.exists("SP Asistan Calismasi", kod):
        raise _bulunamadi()
    c = frappe.db.get_value(
        "SP Asistan Calismasi", kod, ["name", "kullanici", "proje", "rol", "durum", "son_sira"], as_dict=True
    )
    # Başkasının çalışması yok sayılır. Varlığı da söylenmez.
    if not _sahip_mi(c, b):
        raise _bulunamadi()
    return c


# ---------------------------------------------------------------------------
# Uçlar
# ---------------------------------------------------------------------------


def _onceki_calisma(b: Baglam, onceki) -> str | None:
    """Konuşmanın önceki sorusu. Başkasının ya da başka rolün çalışması kullanılmaz."""
    try:
        return _calisma_al(onceki, b).name
    except ApiHatasi:
        return None


def baslat(govde, idempotency_anahtari: str | None) -> dict:
    b = baglam_al()
    soru = govde.get("soru") if isinstance(govde, dict) else None
    soru = soru.strip() if isinstance(soru, str) else ""
    if not soru:
        raise ApiHatasi(400, "soru-bos", "Lütfen bir soru yazın.")
    if len(soru) > 2000:
        raise ApiHatasi(400, "soru-uzun", "Soru en çok 2000 harf olabilir.")
    anahtar = (idempotency_anahtari or "").strip()[:128] or None
    if anahtar:
        onceki = frappe.db.get_value(
            "SP Asistan Calismasi",
            {"kullanici": b.kullanici, "proje": b.proje, "rol": b.rol, "idempotency_anahtari": anahtar},
            "name",
        )
        if onceki:
            return {"kod": onceki, "akis_adresi": f"/asistan/calismalar/{onceki}/olaylar"}

    ornek = kararlar.ornek_veri_mi()
    kapsam = kurallar.soru_kapsami(b, govde) if ornek else gercek.soru_kapsami(govde)
    kod = f"calisma-{frappe.generate_hash(length=12)}"
    frappe.get_doc(
        {
            "doctype": "SP Asistan Calismasi",
            "kod": kod,
            "kullanici": b.kullanici,
            "proje": b.proje,
            "rol": b.rol,
            "ortak_kodu": b.ortak_kodu,
            "durum": "kuyrukta",
            "soru": soru,
            "kip": kurallar.kip_al(govde),
            "kapsam_ay": kapsam["ay"],
            "kapsam_ortak_kodu": kapsam["ortak_kodu"],
            "kapsam_nesne_turu": kapsam.get("nesne_turu"),
            "kapsam_nesne_kimligi": kapsam.get("nesne_kimligi"),
            "onceki_calisma": None if ornek else _onceki_calisma(b, govde.get("onceki_calisma")),
            "adres": (govde.get("adres") if isinstance(govde.get("adres"), str) else None),
            "son_sira": 0,
            "idempotency_anahtari": anahtar,
            "baslama": now_datetime(),
        }
    ).insert(ignore_permissions=True)
    denetim_yaz(b, "calisma.baslat", "SP Asistan Calismasi", kod, "Asistan çalışması sıraya alındı.", {"soru": soru})
    frappe.db.commit()
    olay_ekle(kod, "calisma_basladi", {"calisma_kodu": kod})
    olay_ekle(kod, "durum", {"asama": "kuyrukta"})
    frappe.enqueue(
        "sales_partner_core.asistan.calisma.yurut",
        queue="short" if ornek else "default",
        timeout=IS_SINIRI,
        kod=kod,
        enqueue_after_commit=False,
    )
    return {"kod": kod, "akis_adresi": f"/asistan/calismalar/{kod}/olaylar"}


def olaylar(kod: str, sonra) -> tuple[list[dict], bool]:
    b = baglam_al()
    c = _calisma_al(kod, b)
    try:
        sonra = max(0, int(sonra or 0))
    except (TypeError, ValueError):
        sonra = 0
    satirlar = frappe.get_all(
        "SP Asistan Olayi",
        filters={"calisma": c.name, "sira": [">", sonra]},
        fields=["sira", "tur", "veri"],
        order_by="sira asc",
        limit_page_length=0,
    )
    liste = []
    for s in satirlar:
        veri = json.loads(s.veri) if s.veri else {}
        liste.append({"sira": s.sira, "tur": s.tur, **veri})
    bitti = (liste and liste[-1]["tur"] == "bitti") or (c.durum in BITMIS and sonra >= cint(c.son_sira))
    return liste, bool(bitti)


def iptal(kod: str) -> None:
    b = baglam_al()
    c = _calisma_al(kod, b)
    if c.durum in BITMIS:
        return
    try:
        olay_ekle(
            kod,
            "bitti",
            {"bitti": {"sonuc": "durduruldu", "uretim": "kural", "zaman": _zaman()}},
            son_olay=True,
            yeni_durum="durduruldu",
        )
    except CalismaBitti:
        return
    denetim_yaz(b, "calisma.iptal", "SP Asistan Calismasi", kod, "Kullanıcı çalışmayı durdurdu.")


# ---------------------------------------------------------------------------
# Arka plan işi
# ---------------------------------------------------------------------------


def _zaman() -> str:
    return kurallar.zaman() if kararlar.ornek_veri_mi() else gercek.zaman()


def _suruyor_mu(kod: str) -> bool:
    return frappe.db.get_value("SP Asistan Calismasi", kod, "durum") not in BITMIS


def _adim_basla(kod: str, no: int, a: dict) -> None:
    olay_ekle(
        kod,
        "adim",
        {"adim": {"adim_no": no, "arac": a["arac"], "durum": "basladi", "aciklama": a["aciklama"], "girdi": a["girdi"]}},
    )


def _adim_bitir(kod: str, b: Baglam, no: int, a: dict, sure_ms: int) -> None:
    """Aracın girdisini ve sonucunu kayda ve denetime yazar, sonra ekrana bildirir."""
    frappe.get_doc(
        {
            "doctype": "SP Arac Cagrisi",
            "calisma": kod,
            "adim": no,
            "arac": a["arac"],
            "aciklama": a["aciklama"],
            "girdi": json.dumps(a["girdi"], ensure_ascii=False),
            "sonuc": json.dumps({"ozet": a["sonuc"]}, ensure_ascii=False),
            "durum": a["durum"],
            "sure_ms": sure_ms,
            "kullanici": b.kullanici,
            "zaman": now_datetime(),
        }
    ).insert(ignore_permissions=True)
    denetim_yaz(
        b,
        "arac.cagri",
        "SP Arac Cagrisi",
        f"{kod}-A{no}",
        f"{a['arac']} aracı çalıştı. Durum: {a['durum']}.",
        {"girdi": a["girdi"], "sonuc": a["sonuc"]},
    )
    frappe.db.commit()
    _gecikme(2)
    olay_ekle(
        kod,
        "adim",
        {
            "adim": {
                "adim_no": no,
                "arac": a["arac"],
                "durum": a["durum"],
                "aciklama": a["aciklama"],
                "girdi": a["girdi"],
                "sonuc": a["sonuc"],
            }
        },
    )


def _gecmis(c) -> list[tuple[str, str]]:
    """Konuşmanın önceki soru ve cevapları, eskiden yeniye. Yalnız aynı kullanıcının, projenin, rolün ve ortağın kayıtları okunur."""
    gecmis: list[tuple[str, str]] = []
    kod, gorulen = c.onceki_calisma, set()
    while kod and kod not in gorulen and len(gorulen) < EN_COK_GECMIS:
        gorulen.add(kod)
        o = frappe.db.get_value(
            "SP Asistan Calismasi",
            {"name": kod, "kullanici": c.kullanici, "proje": c.proje, "rol": c.rol},
            ["soru", "onceki_calisma", "ortak_kodu"],
            as_dict=True,
        )
        # Kullanıcı başka ortak kaydına bağlandıysa eski konuşma başka ortağın verisini taşır.
        if not o or (o.ortak_kodu or None) != (c.ortak_kodu or None):
            break
        parcalar = frappe.get_all("SP Asistan Olayi", {"calisma": kod, "tur": "metin"}, pluck="veri", order_by="sira asc")
        cevap = "".join(json.loads(p)["parca"] for p in parcalar).removeprefix(CEVAP_VERMEDI)
        gecmis = [("user", o.soru), *([("assistant", cevap)] if cevap else []), *gecmis]
        kod = o.onceki_calisma
    return gecmis


def _yapay_zeka_cevabi(c, b: Baglam, kapsam: dict) -> dict:
    """Yapay zekâ cevabı. Adımlar geldikçe yazılır. Kullanıcı durdurduysa `CalismaBitti` verir."""
    baslangiclar: dict[int, float] = {}

    def basla(a):
        baslangiclar[a["sira"]] = time.monotonic()
        _adim_basla(c.name, a["sira"], a)

    def bitir(a):
        _adim_bitir(c.name, b, a["sira"], a, int((time.monotonic() - baslangiclar[a["sira"]]) * 1000))

    cevap = yapay_zeka.cevapla(
        b, yapay_zeka.soru_metni(c.soru, c.kip or "sor", kapsam), _gecmis(c), basla, bitir, lambda: _suruyor_mu(c.name)
    )
    if cevap is None:
        raise CalismaBitti()
    # Adımlar zaten yazıldı.
    return {**cevap, "adimlar": [], "kartlar": []}


def _cevap_hazirla(c, b: Baglam) -> tuple[dict, str, int]:
    """Cevap, üretim biçimi ve o ana kadar yazılmış adım sayısı."""
    kapsam = {"ay": c.kapsam_ay, "ortak_kodu": c.kapsam_ortak_kodu or None}
    kip = c.kip or "sor"
    if kararlar.ornek_veri_mi():
        return kurallar.cevapla(b, c.soru, kip, kapsam), "kural", 0
    kapsam.update(nesne_turu=c.kapsam_nesne_turu or None, nesne_kimligi=c.kapsam_nesne_kimligi or None)
    not_ = ""
    # Ön yüzün "İşlem yap" kipi kayıt değiştirmek ister. Bu istek yapay zekâya gitmez.
    if kip != "islem" and yapay_zeka.hazir_mi():
        try:
            return _yapay_zeka_cevabi(c, b, kapsam), "yapay_zeka", 0
        except yapay_zeka.CevapVermedi as h:
            # Yalnız kısa neden yazılır. Hata dökümü servisin yanıtını ve anahtar parçasını kayda taşıyabilir.
            frappe.log_error(title=f"Asistan: yapay zekâ cevap vermedi: {c.name}", message=str(h))
            frappe.db.commit()
            not_ = CEVAP_VERMEDI
    cevap = gercek.cevapla(b, c.soru, kip, kapsam)
    # Yapay zekâ yarıda kaldıysa kurallı adım onun adımlarından sonra gelir.
    onceki = frappe.db.count("SP Arac Cagrisi", {"calisma": c.name}) if not_ else 0
    return {**cevap, "cevap": not_ + cevap["cevap"]}, "kural", onceki


def yurut(kod: str) -> None:
    """Cevabı olaylara çevirir. Durdurulan çalışmada sessizce biter."""
    c = frappe.get_doc("SP Asistan Calismasi", kod)
    b = Baglam(kullanici=c.kullanici, ad=c.kullanici, rol=c.rol, proje=c.proje, ortak_kodu=c.ortak_kodu or None)
    uretim = "kural"
    isci_kullanicisi = frappe.session.user
    try:
        # Kayıtlar soruyu soran kullanıcının izniyle okunur.
        if frappe.session.user != c.kullanici:
            frappe.set_user(c.kullanici)
        _gecikme(0.8)
        olay_ekle(kod, "durum", {"asama": "calisiyor"}, yeni_durum="calisiyor")
        baslangic = time.monotonic()
        cevap, uretim, onceki_adim = _cevap_hazirla(c, b)
        sure_ms = int((time.monotonic() - baslangic) * 1000)

        for no, a in enumerate(cevap["adimlar"], start=onceki_adim + 1):
            _gecikme(0.5)
            _adim_basla(kod, no, a)
            _adim_bitir(kod, b, no, a, sure_ms)
        for parca in _metin_parcalari(cevap["cevap"]):
            _gecikme(0.15)
            olay_ekle(kod, "metin", {"parca": parca})
        for kart in cevap["kartlar"]:
            if kart["katalog_kimligi"] != "kaynak":
                _gecikme(0.4)
                olay_ekle(kod, "kart", {"kart": kart})
        for kaynak in cevap["kaynaklar"]:
            _gecikme(0.2)
            olay_ekle(kod, "kaynak", {"kaynak": kaynak})
        if cevap.get("karar"):
            _gecikme(0.25)
            olay_ekle(kod, "karar_gerekli", {"karar": cevap["karar"]})
        _gecikme(0.25)
        olay_ekle(
            kod,
            "bitti",
            {"bitti": {"sonuc": "tamam", "uretim": uretim, "zaman": _zaman()}},
            son_olay=True,
            yeni_durum="tamam",
        )
        denetim_yaz(b, "calisma.bitti", "SP Asistan Calismasi", kod, "Çalışma bitti.", kullanici=b.kullanici)
        frappe.db.commit()
    except CalismaBitti:
        return
    except Exception:
        frappe.db.rollback()
        frappe.log_error(title=f"Asistan çalışması hata verdi: {kod}")
        try:
            olay_ekle(
                kod,
                "hata",
                {"hata": {"kod": "sunucu-hatasi", "mesaj": "Cevap hazırlanırken bir sorun oldu.", "yeniden_denenebilir": True}},
            )
            olay_ekle(
                kod,
                "bitti",
                {"bitti": {"sonuc": "hata", "uretim": uretim, "zaman": _zaman()}},
                son_olay=True,
                yeni_durum="hata",
            )
        except CalismaBitti:
            pass
    finally:
        if frappe.session.user != isci_kullanicisi:
            frappe.set_user(isci_kullanicisi)
