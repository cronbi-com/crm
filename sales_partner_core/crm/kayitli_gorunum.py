"""Kayıtlı görünümler: bir listenin filtresi, sırası, sütunları ve görünümü adıyla saklanır.

Görünüm onu kaydeden kullanıcınındır. İşletme sahibi ve operasyon görünümü ekibe açabilir.
Ekibe açık görünümü projedeki herkes kullanır. Onu yalnız işletme sahibi ve operasyon değiştirir ve siler.
Görünüm kayıt taşımaz, yalnız listenin ayarını taşır. Kullanıcı listede yine yalnız görebildiği kayıtları görür.
"""

import json
import re

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok, yetki_yok
from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import liste_alanlari
from sales_partner_core.crm.depo import Depo, tr_anahtar
from sales_partner_core.crm.kayitlar import nesne, surum_eski

TABLO = "SP CRM Kayitli Gorunum"
AD_SINIRI = 40
# Bir kullanıcının bir listedeki görünüm sayısı. Şerit uzayıp aranan görünümü gizlemesin.
GORUNUM_SINIRI = 20
SUTUN_SINIRI = 60
PAYLASAN_ROLLER = ("sahip", "operasyon")
KOD_BICIMI = re.compile(r"[a-z0-9_.-]{1,60}")
SUZGEC_ALANLARI = ("ara", "adim", "durum")


def paylasabilir(b: Baglam) -> bool:
    return b.rol in PAYLASAN_ROLLER


def _degistirebilir(b: Baglam, s) -> bool:
    return paylasabilir(b) if s.ekip else s.kullanici == b.kullanici


def _gorunumler(b: Baglam, liste: str, **ek) -> list:
    """Kullanıcının kendi görünümleri ve projesinin ekibe açık görünümleri."""
    return frappe.get_all(
        TABLO,
        filters={"proje": b.proje or "", "liste": liste, **ek},
        or_filters={"kullanici": b.kullanici, "ekip": 1},
        fields=["kod", "kullanici", "liste", "ad", "ekip", "ayar", "modified"],
        limit=500,
    )


def _satir(b: Baglam, s) -> dict:
    return {
        "kod": s.kod,
        "ad": s.ad,
        "ekip": bool(s.ekip),
        "degistirebilir": _degistirebilir(b, s),
        "ayar": json.loads(s.ayar),
        "surum": str(s.modified),
    }


def _liste_oku(liste) -> str:
    if not isinstance(liste, str) or liste not in liste_alanlari.ALANLAR:
        raise liste_alanlari.liste_gecersiz()
    return liste


def liste(b: Baglam, liste: str | None) -> dict:
    """`GET /crm/kayitli-gorunumler`. Önce ekibin, sonra kullanıcının görünümleri gelir. Sıra addır."""
    satirlar = sorted(_gorunumler(b, _liste_oku(liste)), key=lambda s: (not s.ekip, tr_anahtar(s.ad), s.kod))
    return {"liste": liste, "gorunumler": [_satir(b, s) for s in satirlar], "paylasabilir": paylasabilir(b)}


def _ayar_oku(b: Baglam, liste: str, ham) -> str:
    """Listenin ayarını denetler. Filtre ve sıra, listenin kendi kuralıyla okunur. Geçersiz ayar 400 verir."""
    ham = nesne(ham)
    ayar = {}
    for ad in SUZGEC_ALANLARI:
        deger = ham.get(ad)
        if deger in (None, ""):
            continue
        if not isinstance(deger, str) or len(deger) > 140:
            raise ApiHatasi(400, "ayar-gecersiz", "Görünümün süzgecini düzeltin.")
        ayar[ad] = deger
    kosul, sirala = ham.get("kosul") or None, ham.get("sirala") or None
    if not all(d is None or isinstance(d, str) for d in (kosul, sirala)):
        raise ApiHatasi(400, "ayar-gecersiz", "Görünümün süzgecini düzeltin.")
    liste_alanlari.suzgec_oku(Depo(b), liste, kosul, sirala)
    gorunum = ham.get("gorunum") or None
    if gorunum is not None and not (isinstance(gorunum, str) and KOD_BICIMI.fullmatch(gorunum)):
        raise ApiHatasi(400, "ayar-gecersiz", "Görünümün türünü düzeltin.")
    sutunlar = ham.get("sutunlar")
    if sutunlar is not None and (
        not isinstance(sutunlar, list)
        or not 0 < len(sutunlar) <= SUTUN_SINIRI
        or not all(isinstance(s, str) and KOD_BICIMI.fullmatch(s) for s in sutunlar)
    ):
        raise ApiHatasi(400, "ayar-gecersiz", "Görünümün sütunlarını düzeltin.")
    ayar |= {ad: d for ad, d in (("kosul", kosul), ("sirala", sirala), ("gorunum", gorunum), ("sutunlar", sutunlar)) if d}
    return json.dumps(ayar, ensure_ascii=False)


def _ad_oku(b: Baglam, liste: str, ham, kod: str | None = None) -> str:
    ad = " ".join(ham.split()) if isinstance(ham, str) else ""
    if not ad or len(ad) > AD_SINIRI:
        raise ApiHatasi(400, "ad-gecersiz", f"Görünüme en çok {AD_SINIRI} harflik bir ad yazın.")
    if any(s.kod != kod and kucuk(s.ad) == kucuk(ad) for s in _gorunumler(b, liste)):
        raise ApiHatasi(409, "ad-dolu", "Bu adla bir görünüm var. Başka bir ad yazın.")
    return ad


def _ekip_oku(b: Baglam, ham) -> int:
    if not isinstance(ham, bool):
        raise ApiHatasi(400, "alan-gecersiz", "Görünümü kimin kullanacağını seçin.")
    if ham and not paylasabilir(b):
        raise yetki_yok()
    return int(ham)


def ekle(b: Baglam, govde) -> dict:
    """`POST /crm/kayitli-gorunumler`. Yazma yetkisi istenmez: görünüm CRM kaydını değiştirmez."""
    govde = nesne(govde)
    hedef = _liste_oku(govde.get("liste"))
    ad = _ad_oku(b, hedef, govde.get("ad"))
    ekip = _ekip_oku(b, govde.get("ekip", False))
    ayar = _ayar_oku(b, hedef, govde.get("ayar"))
    if frappe.db.count(TABLO, {"proje": b.proje or "", "liste": hedef, "kullanici": b.kullanici}) >= GORUNUM_SINIRI:
        raise ApiHatasi(409, "gorunum-cok", f"Bir listede en çok {GORUNUM_SINIRI} görünüm saklanır. Önce birini silin.")
    kod = frappe.generate_hash(length=16)
    # İç tablo. Kullanıcıların Frappe izni yoktur. Satırı yalnız bu modül yazar.
    frappe.get_doc(
        {"doctype": TABLO, "kod": kod, "kullanici": b.kullanici, "proje": b.proje or "", "liste": hedef, "ad": ad, "ekip": ekip, "ayar": ayar}
    ).insert(ignore_permissions=True)
    return {**liste(b, hedef), "kod": kod}


def _kilitle(b: Baglam, kod: str):
    """Görünmeyen görünüm 404 verir. Görünen ama değiştirilemeyen görünüm 403 verir."""
    belge = frappe.db.exists(TABLO, kod) and frappe.get_doc(TABLO, kod, for_update=True)
    if not belge or belge.proje != (b.proje or "") or not (belge.ekip or belge.kullanici == b.kullanici):
        raise kayit_yok()
    if not _degistirebilir(b, belge):
        raise yetki_yok()
    return belge


def guncelle(b: Baglam, kod: str, govde) -> dict:
    """`PATCH /crm/kayitli-gorunumler/<kod>`. Ad, ayar ve paylaşım ayrı ayrı değişebilir."""
    govde = nesne(govde)
    belge = _kilitle(b, kod)
    if govde.get("surum") != str(belge.modified):
        raise surum_eski()
    if not {"ad", "ekip", "ayar"} & set(govde):
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    if "ad" in govde:
        belge.ad = _ad_oku(b, belge.liste, govde["ad"], kod)
    if "ekip" in govde:
        belge.ekip = _ekip_oku(b, govde["ekip"])
        if not belge.ekip:
            # Ekipten alınan görünüm, onu alan kişinin görünümü olur. Yoksa eski sahibine dönüp gözden kaybolurdu.
            belge.kullanici = b.kullanici
    if "ayar" in govde:
        belge.ayar = _ayar_oku(b, belge.liste, govde["ayar"])
    belge.save(ignore_permissions=True)
    return {**liste(b, belge.liste), "kod": kod}


def sil(b: Baglam, kod: str) -> dict:
    """`DELETE /crm/kayitli-gorunumler/<kod>`. Yalnız ayar silinir. CRM kayıtlarına dokunulmaz."""
    belge = _kilitle(b, kod)
    frappe.db.delete(TABLO, {"name": belge.name})
    return liste(b, belge.liste)
