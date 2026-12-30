"""Test sitesinde bench klasöründen çalıştırın.

bench --site SITE execute "__import__('runpy').run_path('../apps/sales_partner_core/deploy/crm_liste_olc.py')['olc']"
"""

import json
from statistics import median
from time import perf_counter
from uuid import uuid4

ADET = 46_000
NOKTA = "sp_liste_olcumu"
SORGULAR = {
    "crm/liste-ozeti": {"liste": "aday"},
    "crm/liste-alanlari": {"liste": "aday"},
    "crm/adaylar": {
        "sayfa": "1",
        "sayfa_boyutu": "50",
        "kosul": json.dumps({"bag": "ve", "kurallar": [{"alan": "sehir", "islem": "biri", "deger": ["Ankara"]}]}),
    },
}


def _ekle(frappe):
    """Eski ve yeni şemada bulunan sütunları tek işlemde doldurur."""
    onek = uuid4().hex[:10]
    zaman = frappe.utils.now_datetime()
    durum = frappe.db.get_value("CRM Lead Status", {"sp_kod": "yeni"})
    if not durum:
        raise RuntimeError("Önce test sitesinin CRM kurulumunu tamamlayın.")
    sutunlar = set(frappe.db.get_table_columns("CRM Lead"))

    def satir(sira):
        """Her iki adaydan biri şehir filtresine uyar."""
        return {
            "name": f"olcum-{onek}-{sira}",
            "sp_kod": f"ADY-{onek}-{sira:05d}",
            "first_name": "Örnek",
            "lead_name": f"Örnek aday {sira:05d}",
            "organization": f"Örnek kurum {sira // 4}",
            "owner": "Administrator",
            "modified_by": "Administrator",
            "creation": zaman,
            "modified": zaman,
            "converted": 0,
            "status": durum,
            "mobile_no": f"+905550{sira:06d}",
            "email": f"olcum{sira}@example.test",
            "sp_sehir": "Ankara" if sira % 2 else "İstanbul",
            "sp_ilce": "Yenimahalle" if sira % 2 else "Bağcılar",
            "sp_is_merkezi": "GİMAT" if sira % 2 else "İSTOÇ",
            "sp_taraf": "Alıcı" if sira % 3 else "Satıcı",
            "sp_sektor": "Cam|Oyuncak" if sira % 5 else "Kitap",
            "sp_telefon_turu": "GSM",
            "sp_eposta_turu": "Kurumsal",
            "sp_etiket": "Örnek liste",
            "sp_isletme_turu": "Toptancı",
        }

    alanlar = [ad for ad in satir(0) if ad in sutunlar]
    for bas in range(0, ADET, 500):
        veriler = [satir(i) for i in range(bas, min(ADET, bas + 500))]
        frappe.db.bulk_insert("CRM Lead", alanlar, [[veri[ad] for ad in alanlar] for veri in veriler])


def calistir(frappe, cagir):
    """Bir ısınma turundan sonra beş turun ortanca süresini verir."""
    if str(frappe.conf.get("allow_tests")).lower() not in ("1", "true"):
        raise PermissionError("Bu araç yalnız test sitesinde çalışır.")
    frappe.db.savepoint(NOKTA)
    try:
        _ekle(frappe)
        sonuc = {}
        for yol, sorgu in SORGULAR.items():
            sureler = []
            for _ in range(6):
                basla = perf_counter()
                durum, govde, _ = cagir("GET", yol, sorgu=sorgu)
                sureler.append(round((perf_counter() - basla) * 1000, 2))
                if durum != 200:
                    raise RuntimeError(f"{yol} isteği {durum} döndürdü.")
            if yol == "crm/liste-ozeti":
                sayi = govde["toplam"]
                if sayi < ADET:
                    raise RuntimeError("Deneme adaylarının tamamı görünmüyor.")
            elif yol == "crm/adaylar":
                sayi = govde["sayfalama"]["toplam"]
                if sayi < ADET // 2 or any(a["sehir"] != "Ankara" for a in govde["adaylar"]):
                    raise RuntimeError("Şehir filtresi beklenen kayıtları getirmedi.")
            else:
                sayi = len(govde["alanlar"])
            sonuc[yol] = {"adet": sayi, "ortanca_ms": median(sureler[1:]), "sureler_ms": sureler[1:]}
        return sonuc
    finally:
        frappe.db.rollback(save_point=NOKTA)


def olc():
    """Frappe'nin gerçek istek yönlendiricisini ağ bağlantısı kurmadan çağırır."""
    import frappe

    if str(frappe.conf.get("allow_tests")).lower() not in ("1", "true"):
        raise PermissionError("Bu araç yalnız test sitesinde çalışır.")
    from sales_partner_core.sinama import cagir

    return calistir(frappe, cagir)
