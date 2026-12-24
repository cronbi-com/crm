"""Asistan çalışmaları ve yalnız eklenen olay günlüğü.

Akış şöyledir:
1. `POST /asistan/calismalar` çalışmayı kaydeder. İlk iki olayı yazar ve işi kuyruğa koyar.
2. Arka plan işi (`frappe.enqueue`) kurallı cevabı hesaplar. Her olayı sıra numarasıyla yazar.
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

from sales_partner_core.asistan import canli, kurallar
from sales_partner_core.baglam import ApiHatasi, Baglam, baglam_al, denetim_yaz
from sales_partner_core.yapay_zeka import asistan_uyumu

BITMIS = ("tamam", "durduruldu", "hata")
# Modele giden önceki soru ve cevap sayısı.
GECMIS_EN_COK = 4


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


def gecmis(b: Baglam, kod) -> list[dict]:
    """Aynı konuşmanın önceki soru ve cevapları, eskiden yeniye. Zincir en çok `GECMIS_EN_COK` çalışmadır.

    Zinciri istemci yalnız son çalışmanın koduyla başlatır. Metinler sunucunun kendi kaydından okunur.
    Başkasının, başka projenin ya da başka rolün çalışması zinciri sessizce bitirir.
    """
    turlar: list[dict] = []
    while isinstance(kod, str) and kod and len(turlar) < GECMIS_EN_COK:
        c = frappe.db.get_value("SP Asistan Calismasi", kod, ["name", "kullanici", "proje", "rol", "soru", "onceki_calisma"], as_dict=True)
        if not c or not _sahip_mi(c, b) or any(t["kod"] == kod for t in turlar):
            break
        parcalar = frappe.get_all("SP Asistan Olayi", filters={"calisma": c.name, "tur": "metin"}, pluck="veri", order_by="sira asc", limit_page_length=0)
        cevap = "".join(json.loads(p).get("parca") or "" for p in parcalar if p)
        if cevap:
            turlar.append({"kod": kod, "soru": c.soru, "cevap": cevap})
        kod = c.onceki_calisma
    return [{"soru": t["soru"], "cevap": t["cevap"]} for t in reversed(turlar)]


# ---------------------------------------------------------------------------
# Uçlar
# ---------------------------------------------------------------------------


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

    kapsam = kurallar.soru_kapsami(b, govde)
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
            "adres": (govde.get("adres") if isinstance(govde.get("adres"), str) else None),
            "acik_kayit": kapsam["acik_kayit"],
            "onceki_calisma": (govde.get("onceki_calisma")[:140] if isinstance(govde.get("onceki_calisma"), str) else None),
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
        queue="short",
        timeout=300,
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
    surum = asistan_uyumu.istek_surumu()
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
        # Saklanan eski olay `yapay_zeka` yazar. Etiket okunurken tek ada çevrilir.
        liste.append(asistan_uyumu.olay_gorunumu({"sira": s.sira, "tur": s.tur, **veri}, surum))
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
            {"bitti": {"sonuc": "durduruldu", "uretim": "kural", "zaman": kurallar.zaman()}},
            son_olay=True,
            yeni_durum="durduruldu",
        )
    except CalismaBitti:
        return
    denetim_yaz(b, "calisma.iptal", "SP Asistan Calismasi", kod, "Kullanıcı çalışmayı durdurdu.")


# ---------------------------------------------------------------------------
# Arka plan işi
# ---------------------------------------------------------------------------


def _adim_yaz(kod: str, b: Baglam, no: int, a: dict, saat: dict, sure_ms: int | None = None) -> None:
    """Bir adımın başladığını ya da bittiğini yazar. Biten adım araç kaydına ve denetim kaydına da girer."""
    if a["durum"] == "basladi":
        saat[no] = time.monotonic()
        olay_ekle(kod, "adim", {"adim": {"adim_no": no, "arac": a["arac"], "durum": "basladi", "aciklama": a["aciklama"], "girdi": a["girdi"]}})
        return
    if sure_ms is None:
        sure_ms = int((time.monotonic() - saat[no]) * 1000)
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
    adim = {"adim_no": no, **{ad: a[ad] for ad in ("arac", "durum", "aciklama", "girdi", "sonuc")}}
    olay_ekle(kod, "adim", {"adim": adim})


def yurut(kod: str) -> None:
    """Cevabı olaylara çevirir. Durdurulan çalışmada sessizce biter."""
    c = frappe.get_doc("SP Asistan Calismasi", kod)
    b = Baglam(kullanici=c.kullanici, ad=c.kullanici, rol=c.rol, proje=c.proje, ortak_kodu=c.ortak_kodu or None)
    try:
        _gecikme(0.8)
        olay_ekle(kod, "durum", {"asama": "calisiyor"}, yeni_durum="calisiyor")
        kapsam = {"ay": c.kapsam_ay, "ortak_kodu": c.kapsam_ortak_kodu or None, "acik_kayit": c.acik_kayit or None}
        baslangic = time.monotonic()
        cevap = kurallar.cevapla(b, c.soru, c.kip or "sor", kapsam)
        sure_ms = int((time.monotonic() - baslangic) * 1000)
        saat: dict[int, float] = {}
        # Hazır anahtar varsa soruyu model cevaplar. Bu anda bekleyen yazı yoktur: her olay kesinleşti.
        # Yapay zekâ katmanı durum ve kullanım yazılarını kendisi kesinleştirir.
        yazilan = canli.cevabi_yaz(
            b, c.soru, c.kip or "sor", cevap, kapsam, c.adres, gecmis(b, c.onceki_calisma), bildir=lambda no, a: _adim_yaz(kod, b, no, a, saat)
        )
        modelden = yazilan["uretim"] == canli.URETIM_MODEL
        bekle = (lambda carpan: None) if modelden else _gecikme
        bitis_bilgisi = {"sonuc": "tamam", "uretim": yazilan["uretim"], "zaman": kurallar.zaman(), **yazilan["ek"]}
        # Modelin çalıştırdığı adımlar yazıldı. Kuralların adımları burada yazılır.
        for no, a in enumerate(yazilan["adimlar"], start=1):
            if no in saat:
                continue
            bekle(0.5)
            _adim_yaz(kod, b, no, {**a, "durum": "basladi"}, saat)
            bekle(2)
            _adim_yaz(kod, b, no, a, saat, sure_ms)
        for parca in _metin_parcalari(yazilan["metin"]):
            bekle(0.15)
            olay_ekle(kod, "metin", {"parca": parca})
        for kart in yazilan["kartlar"]:
            if kart["katalog_kimligi"] != "kaynak":
                bekle(0.4)
                olay_ekle(kod, "kart", {"kart": kart})
        for kaynak in yazilan["kaynaklar"]:
            bekle(0.2)
            olay_ekle(kod, "kaynak", {"kaynak": kaynak})
        if yazilan["karar"]:
            bekle(0.25)
            olay_ekle(kod, "karar_gerekli", {"karar": yazilan["karar"]})
        bekle(0.25)
        olay_ekle(
            kod,
            "bitti",
            {"bitti": bitis_bilgisi},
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
                {"bitti": {"sonuc": "hata", "uretim": "kural", "zaman": kurallar.zaman()}},
                son_olay=True,
                yeni_durum="hata",
            )
        except CalismaBitti:
            pass
