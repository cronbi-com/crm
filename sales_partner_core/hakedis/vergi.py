"""Vergi hesabı: KDV, stopaj ve ödenecek tutar. Saf Python'dur.

Oranlar örnektir. Mali müşavir oranları onaylamalıdır. Kaynak: örnek API'deki `odemeler.ts` ve `yonetim.ts`.

Örnek API'de iki ayrı hesap vardır. İkisi de aynen taşındı:
- `vergi_dokumu`: ortağın ödeme listesindeki döküm. Oran belli değilse stopaj boş döner.
- `yonetim_talebi`: yönetim ekibinin ödeme talebi. Oranlar vergi profilinin ayrıntısından gelir.
"""

from __future__ import annotations

from .sayi import sayi_metni, tutar_metni, yuvarla

# Ortağın dökümündeki örnek KDV oranı. Gider pusulasında KDV yoktur.
KDV_ORANI = 0.2

# Vergi profillerinin yönetim ayrıntısı. Profil kaydında bu alanlar yoksa buradaki değer kullanılır.
VERGI_EKLERI = {
    "fatura": {"hukuki_bicim": "Şirket", "kdv_orani": 0.2},
    "serbest-meslek": {"hukuki_bicim": "Serbest meslek sahibi kişi", "kdv_orani": 0.2},
    "gider-pusulasi": {"hukuki_bicim": "Vergi kaydı olmayan kişi", "kdv_orani": 0},
    "bordro": {"hukuki_bicim": "Şirketin çalışanı", "kdv_orani": 0},
    "ucretsiz-kullanim": {"hukuki_bicim": "Müşteri şirket", "kdv_orani": 0},
}


def profil_bul(profiller, kod):
    for p in profiller:
        if p["kod"] == kod:
            return p
    return None


def vergi_dokumu(talep: dict, profil) -> dict | None:
    """Ortağın gördüğü vergi dökümü. Nakit olmayan ödemede döküm yoktur. Profil seçilmediyse oranlar boş kalır."""
    if talep["odeme_bicimi"] != "nakit":
        return None
    belge = profil.get("belge_turu", "fatura") if profil else None
    kdv_orani = None if belge in (None, "gider_pusulasi") else KDV_ORANI
    kdv = None if kdv_orani is None else yuvarla(talep["tutar"] * kdv_orani)
    stopaj_orani = 0 if belge == "fatura" else (profil or {}).get("stopaj_orani")
    stopaj = None if stopaj_orani is None else yuvarla(talep["tutar"] * stopaj_orani)
    odenecek = None if stopaj is None else yuvarla(talep["tutar"] + (kdv or 0) - stopaj)
    return {
        "kdv_haric": talep["tutar"],
        "kdv_orani": kdv_orani,
        "kdv": kdv,
        "stopaj_orani": stopaj_orani,
        "stopaj": stopaj,
        "odenecek": odenecek,
    }


def profil_ayrintisi(profil: dict, ortak_sayisi: int) -> dict:
    """Sözleşmedeki `VergiProfiliAyrintisi` gövdesi: yasal biçim, KDV oranı ve ortak sayısı."""
    ek = VERGI_EKLERI.get(profil["kod"], {})
    return {
        **profil,
        "hukuki_bicim": profil.get("hukuki_bicim") or ek.get("hukuki_bicim", ""),
        "kdv_orani": profil["kdv_orani"] if "kdv_orani" in profil else ek.get("kdv_orani"),
        # Şirket faturasında stopaj kesilmez. Diğer belgelerde oranı muhasebe belirler.
        "stopaj_orani": 0 if profil.get("belge_turu") == "fatura" else profil.get("stopaj_orani"),
        "ortak_sayisi": ortak_sayisi,
    }


TEMEL_ALANLAR = ("kod", "ad", "belge_turu", "stopaj_orani", "aciklama")


def temel_profil(profil: dict) -> dict:
    """Sözleşmedeki `VergiProfili` gövdesi. Ortak yalnız bu beş alanı görür."""
    return {a: profil.get(a) for a in TEMEL_ALANLAR}


def _yuzde(oran: float) -> str:
    return f"Yüzde {sayi_metni(oran * 100)}"


def vergi_cumlesi(kdv_haric, kdv_orani, kdv_tutari, stopaj_orani, stopaj_tutari, odenecek) -> str:
    """Vergi dökümünü yalın cümlelerle yazar. Sayılar talebin kendi alanlarıdır."""
    parcalar = [f"KDV hariç tutar {tutar_metni(kdv_haric)}."]
    if kdv_orani is None or kdv_tutari is None:
        parcalar.append("KDV oranını muhasebe belirleyecek.")
    elif kdv_orani == 0:
        parcalar.append("KDV yok.")
    else:
        parcalar.append(f"{_yuzde(kdv_orani)} KDV olarak {tutar_metni(kdv_tutari)} eklenir.")
    if stopaj_orani is None or stopaj_tutari is None:
        parcalar.append("Stopaj oranını muhasebe belirleyecek.")
    elif stopaj_orani == 0:
        parcalar.append("Stopaj yok.")
    else:
        parcalar.append(f"{_yuzde(stopaj_orani)} stopaj olarak {tutar_metni(stopaj_tutari)} düşülür.")
    parcalar.append(f"Ortağa {tutar_metni(odenecek)} ödenir.")
    return " ".join(parcalar)


def talep_secenekleri(durum: str, rol: str) -> list:
    if rol != "sahip":
        return []
    return {"bekliyor": ["onayla", "beklet"], "bekletildi": ["onayla"]}.get(durum, [])


def eksik_neden(profil) -> str:
    """Ödenecek tutarın neden belli olmadığını söyler."""
    return "Stopaj oranını muhasebe ekibi henüz belirlemedi." if profil else "Ortağın vergi profili henüz seçilmedi."


def profil_gerekli_mi(talep: dict, profil) -> bool:
    """Nakit ödemede vergi profili eksik mi? Eksikse ödenecek tutar bilinemez ve onay verilmez."""
    return talep["odeme_bicimi"] == "nakit" and not profil


def yonetim_talebi(talep: dict, profil, fark, rol: str) -> dict:
    """Sözleşmedeki `YonetimOdemeTalebi` gövdesi. Ön kapanış farkı varsa tutar yeni tutardır."""
    # İade eski talebi azaltmış olabilir. Bu yüzden fark talebin güncel tutarına eklenir.
    tutar = max(0, yuvarla(talep["tutar"] + fark["fark"])) if fark else talep["tutar"]
    ayrinti = profil_ayrintisi(profil, 0) if profil else None
    kdv_orani = ayrinti["kdv_orani"] if ayrinti else None
    stopaj_orani = ayrinti["stopaj_orani"] if ayrinti else None
    kdv = None if kdv_orani is None else yuvarla(tutar * kdv_orani)
    stopaj = None if stopaj_orani is None else yuvarla(tutar * stopaj_orani)
    odenecek = yuvarla(tutar + (kdv or 0) - (stopaj or 0))
    cumle = vergi_cumlesi(tutar, kdv_orani, kdv, stopaj_orani, stopaj, odenecek)
    secenekler = talep_secenekleri(talep["durum"], rol)
    if profil_gerekli_mi(talep, profil):
        cumle = f"KDV hariç tutar {tutar_metni(tutar)}. Ortağın vergi profili seçilmedi. Profil seçilmeden ödeme onaylanamaz."
        secenekler = [s for s in secenekler if s != "onayla"]
    return {
        **talep,
        "tutar": tutar,
        "kdv_haric_tutar": tutar,
        "kdv_orani": kdv_orani,
        "kdv_tutari": kdv,
        "stopaj_orani": stopaj_orani,
        "stopaj_tutari": stopaj,
        "odenecek_tutar": odenecek,
        "belge_turu": ayrinti["belge_turu"] if ayrinti else "fatura",
        "vergi_cumlesi": cumle,
        "secenekler": secenekler,
    }
