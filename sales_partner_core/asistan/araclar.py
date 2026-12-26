"""Asistanın okuma araçları. Soruya hangi verinin gerektiğini model seçer.

Model bu araçlarla yalnız okur. Kayıt değiştiren araç burada yoktur.

- Her araç ekranın kendi okuma işlevini çağırır. Rol, proje ve kayıt izni o işlevdedir. Burada ikinci bir kural yazılmaz.
- Kapsamı (proje, rol, ortak) model seçemez. Kapsam oturumdan gelir ve araca bağlı kurulur.
- Kayıtlardan yalnız `crm_veri.ALANLAR` tablosundaki alanlar gider. Telefon ve e-posta gitmez.
- Metnin içinde geçen telefon ve e-posta da maskelenir. Kural bütün araçların sonucunda aynıdır.
- Her çalışan araç gerçek bir adımdır. Ekran adımın adını, girdisini ve sonucunu gösterir.
"""

from __future__ import annotations

import json
from collections.abc import Callable

from sales_partner_core import kararlar
from sales_partner_core.asistan import kurallar as k
from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.bicim import ay_metni, tutar_metni
from sales_partner_core.hakedis import uclar_hakedis as hakedis
from sales_partner_core.yapay_zeka import crm_veri
from sales_partner_core.yapay_zeka.cekirdek.dogrulama import kisisel_maskele
from sales_partner_core.yapay_zeka.cekirdek.dongu import AracTanimi
from sales_partner_core.yapay_zeka.cekirdek.turler import Arac

SAYFA_BOYUTU = 25
BOLUM_SATIRI = 10
ORTAK_EN_COK = 15
KAYNAK_EN_COK = 6
# Yönetim ekibinde para bilgisini ve karar kuyruğunu gören roller. “Bugün” ekranı da aynı ayrımı yapar.
PARA_GOREN_ROLLER = ("sahip", "muhasebe")
# Müşteri desteğinin “Genel özet” ekranında yalnız destek rakamları vardır. Araç tarifi de bunu söyler.
DESTEK_TARIFLERI = {
    "donem_rakamlari": "Dönemin destek rakamları: açık, yeni ve çözülen talepler, kullanıcının kendi işleri. Genel “nasıl gidiyoruz” sorularında ilk bakılacak yer.",
    "grafik_oku": "Genel özet grafiğinin verisi: talepler grafiği destek taleplerini gösterir.",
}
TURLER = tuple(crm_veri.ALANLAR)
TUR_ADLARI = {"aday": "aday", "firsat": "fırsat", "kisi": "kişi", "kurum": "kurum", "gorev": "görev", "teklif": "teklif", "destek": "destek talebi"}
# Kaydın ekrandaki yeri. Görevin kendi ekranı yoktur, görev listesi açılır.
KAYIT_ADRESLERI = {
    "aday": "/crm/adaylar/{kod}", "firsat": "/crm/firsatlar/{kod}", "kisi": "/crm/kisiler/{kod}", "kurum": "/crm/kurumlar/{kod}",
    "gorev": "/crm/gorevler", "teklif": "/crm/teklifler/{kod}", "destek": "/crm/destek/{kod}",
}  # fmt: skip
DONEMLER = ("bu-hafta", "bu-ay", "bu-ceyrek")


def _nesne(ozellikler: dict, zorunlu: tuple = ()) -> dict:
    return {"type": "object", "properties": ozellikler, "required": list(zorunlu), "additionalProperties": False}


def _metin(aciklama: str, **ek) -> dict:
    return {"type": "string", "description": aciklama, **ek}


def maskeli(veri):
    """Verinin içindeki bütün metinleri maskeler. Başlık, not ve özel alan gibi serbest metinler de buradan geçer."""
    if isinstance(veri, dict):
        return {ad: maskeli(deger) for ad, deger in veri.items()}
    if isinstance(veri, (list, tuple)):
        return [maskeli(deger) for deger in veri]
    return kisisel_maskele(veri)


def _secim(deger, izinli, varsayilan):
    return deger if deger in izinli else varsayilan


class Okuyucu:
    """Bir sorunun araçlarını kurar ve çalışan adımları, kaynakları, kartları ve veriyi biriktirir."""

    def __init__(self, b: Baglam, kapsam: dict, bildir: Callable[[int, dict], None] | None = None):
        self.b = b
        self.kapsam = kapsam
        self.bildir = bildir
        self.adimlar: list[dict] = []
        self.kartlar: list[dict] = []
        # Sayı denetimi bu veriye bakar: cevaptaki her sayı buradan gelmelidir.
        self.veriler: list = []
        self._kaynaklar: list[dict] = []
        self._kayitlar: dict[tuple, dict] = {}
        # Kullanıcı çalışmayı durdurursa araç hatası sayılmaz, çalışma burada biter.
        self.durduran: Exception | None = None

    # --- Ortak işler ---------------------------------------------------------------------

    def _bildir(self, no: int, adim: dict) -> None:
        if not self.bildir or self.durduran:
            return
        try:
            self.bildir(no, adim)
        except Exception as hata:  # noqa: BLE001
            self.durduran = hata

    def _calistir(self, ad: str, aciklama: str, is_: Callable[[dict], tuple], girdi: dict) -> str:
        no = len(self.adimlar) + 1
        adim = {
            "sira": no,
            "arac": ad,
            "aciklama": aciklama,
            "durum": "basladi",
            "girdi": {str(a): kisisel_maskele(str(d)) for a, d in girdi.items() if d not in (None, "")},
            "sonuc": "",
        }
        self.adimlar.append(adim)
        self._bildir(no, dict(adim))
        try:
            veri, sonuc = is_(girdi)
            adim.update(durum="tamamlandi", sonuc=sonuc)
        except ApiHatasi as hata:
            veri = {"hata": hata.mesaj}
            adim.update(durum="hata", sonuc=hata.mesaj)
        except Exception:
            adim.update(durum="hata", sonuc="Veri okunamadı.")
            self._bildir(no, dict(adim))
            raise
        self._bildir(no, dict(adim))
        veri = maskeli(veri)
        self.veriler.append(veri)
        return json.dumps(veri, ensure_ascii=False, default=str)

    def _kayit_gordu(self, tur: str, kod: str, baslik) -> None:
        if kod and baslik:
            self._kayitlar[(tur, kod)] = {"tur": "kayit", "baslik": str(baslik), "adres": KAYIT_ADRESLERI[tur].format(kod=kod)}

    def kaynaklar(self, metin: str) -> list[dict]:
        """Cevabın kaynakları: hakediş araçlarının kaynakları ve cevapta adı geçen kayıtlar."""
        gorulen, liste = set(), []
        anilan = [s for s in self._kayitlar.values() if s["baslik"] in metin]
        for s in (*anilan, *self._kaynaklar):
            if s["adres"] not in gorulen:
                gorulen.add(s["adres"])
                liste.append(s)
        return liste[:KAYNAK_EN_COK]

    def _satir(self, tur: str, satir: dict) -> dict:
        self._kayit_gordu(tur, satir.get("kod"), satir.get("ad") or satir.get("baslik") or satir.get("konu") or satir.get("firsat_adi"))
        sade = {ad: satir[ad] for ad in crm_veri.ALANLAR[tur] if satir.get(ad) not in (None, "", [])}
        return {"kod": satir.get("kod"), **sade}

    # --- CRM -----------------------------------------------------------------------------

    def _ara(self, girdi: dict) -> tuple:
        from sales_partner_core.crm import arama

        sonuclar = arama.ara(self.b, girdi.get("sorgu"))["sonuclar"]
        for s in sonuclar[:SAYFA_BOYUTU]:
            if s["tur"] in KAYIT_ADRESLERI:
                self._kayit_gordu(s["tur"], s["kod"], s["ad"])
        satirlar = sonuclar[:SAYFA_BOYUTU]
        return {"toplam": len(sonuclar), "sonuclar": satirlar}, f"{len(sonuclar)} kayıt bulundu."

    def _listele(self, girdi: dict) -> tuple:
        from sales_partner_core.crm import liste_sayfalari as ls
        from sales_partner_core.crm import teklif

        tur = girdi.get("tur")
        if tur not in TURLER:
            raise crm_veri.tur_gecersiz()
        ara = girdi.get("ara") or None
        try:
            sayfa = max(1, int(girdi.get("sayfa") or 1))
        except (TypeError, ValueError):
            sayfa = 1
        b, boy = self.b, SAYFA_BOYUTU
        okuyan = {
            "aday": lambda: (ls.aday_listesi(b, None, sayfa, boy, ara), "adaylar"),
            "firsat": lambda: (ls.firsat_panosu(b, sayfa, boy, ara), "firsatlar"),
            "kisi": lambda: (ls.kisi_listesi(b, sayfa, boy, ara), "kisiler"),
            "kurum": lambda: (ls.kurum_listesi(b, sayfa, boy, ara), "kurumlar"),
            "gorev": lambda: (ls.gorev_listesi(b, None, sayfa, boy, ara), "gorevler"),
            "destek": lambda: (ls.talep_listesi(b, None, None, None, ara, sayfa, boy), "talepler"),
            "teklif": lambda: (teklif.teklif_listesi(b, None), "teklifler"),
        }[tur]
        govde, anahtar = okuyan()
        satirlar = govde[anahtar][:boy]
        toplam = (govde.get("sayfalama") or {}).get("toplam", len(govde[anahtar]))
        veri = {
            "toplam": toplam,
            "sayfa": sayfa,
            "sayfa_sayisi": (govde.get("sayfalama") or {}).get("sayfa_sayisi", 1),
            "kayitlar": [self._satir(tur, s) for s in satirlar],
        }
        for ad in ("ozet", "asamalar", "durumlar"):
            if govde.get(ad):
                veri[ad] = govde[ad]
        return veri, f"{len(satirlar)} {TUR_ADLARI[tur]} okundu. Toplam {toplam} kayıt var."

    def _kayit_oku(self, girdi: dict) -> tuple:
        kayit = crm_veri.oku(self.b, girdi.get("tur"), girdi.get("kod"))
        self._kayit_gordu(kayit.tur, kayit.kod, kayit.baslik)
        veri = {"tur": kayit.tur, "kod": kayit.kod, "baslik": kayit.baslik, **kayit.gorunum}
        return veri, f"“{kayit.baslik}” kaydı okundu."

    def _bugun(self, girdi: dict) -> tuple:
        from sales_partner_core.crm import bugun

        govde = bugun.bugun_getir(self.b)
        bolumler = {}
        for bolum in govde["bolumler"]:
            try:
                icerik = bugun.bolum_getir(self.b, bolum["kimlik"])
            except ApiHatasi:
                continue
            if icerik.get("satirlar"):
                bolumler[bolum["baslik"]] = [
                    {ad: s[ad] for ad in ("tur_adi", "baslik", "kayit_adi", "durum_cumlesi", "sorumlu_cumlesi") if s.get(ad)}
                    for s in icerik["satirlar"][:BOLUM_SATIRI]
                ]
        return {"tarih": govde["tarih"], "ozet": govde["ozet_cumlesi"], "bolumler": bolumler}, govde["ozet_cumlesi"]

    def _donem(self, girdi: dict) -> tuple:
        from sales_partner_core.crm import dashboard

        donem = _secim(girdi.get("donem"), DONEMLER, "bu-ay")
        liste = dashboard.gostergeleri_getir(self.b, donem)["gostergeler"]
        veri = [
            {"ad": g["baslik"], "deger": g["deger_metni"], "cumle": g["cumle"], "onceki_doneme_gore": (g.get("degisim") or {}).get("cumle")}
            for g in liste
        ]
        return {"donem": donem, "rakamlar": veri}, f"{len(veri)} rakam okundu."

    def _grafik(self, girdi: dict) -> tuple:
        from sales_partner_core.crm import dashboard

        donem = _secim(girdi.get("donem"), DONEMLER, "bu-ay")
        g = dashboard.grafigi_getir(self.b, girdi.get("grafik"), donem)
        veri = {ad: d for ad, d in g.items() if ad not in ("baglanti", "surum") and d not in (None, "", [])}
        return veri, "Grafiğin verisi okundu."

    # --- Hakediş -------------------------------------------------------------------------

    def _kuraldan(self, cevap: dict) -> tuple:
        """Hakediş kurallarının cevabını araç sonucuna çevirir. Kart ve kaynak ekranda aynen görünür."""
        self._kaynaklar += cevap["kaynaklar"]
        kartlar = [x for x in cevap["kartlar"] if x["katalog_kimligi"] != "kaynak"]
        self.kartlar += [x for x in kartlar if x not in self.kartlar]
        veri = {"cevap": cevap["cevap"], "ayrinti": [{"baslik": x["baslik"], **x["veri"]} for x in kartlar]}
        return veri, cevap["adimlar"][-1]["sonuc"] if cevap["adimlar"] else cevap["cevap"]

    def _ay_kapsami(self, girdi: dict) -> dict:
        ay = girdi.get("ay")
        return {**self.kapsam, "ay": ay} if isinstance(ay, str) and k.AY_BICIMI.match(ay) else self.kapsam

    def _hakedis_ozeti(self, girdi: dict) -> tuple:
        b, ay = self.b, self._ay_kapsami(girdi)["ay"]
        g = k.gorunum(b)
        if not b.personel:
            kod = b.ortak_kodu or ""
            ozet = hakedis.ortak_ayi_ozeti(g, kod, ay)
            veri = {"ay": ay, **{ad: d for ad, d in ozet.items() if d is not None}}
            if ay == g.bu_ay:
                bugunku = hakedis.ortak_ozeti(g, kod)
                veri.update({ad: bugunku[ad] for ad in ("sonraki_seviye_kalan", "sonraki_oran") if bugunku.get(ad) is not None})
                veri["yapilacaklar"] = [i["metin"] for i in bugunku.get("yapilacaklar") or []]
            self._kaynaklar.append({"tur": "ay", "baslik": ay_metni(ay), "adres": f"/hakedis/{ay}"})
            return veri, f"{ay_metni(ay)} hakedişi: {tutar_metni(ozet['toplam_hakedis'])}."
        proje = k.proje_ayi(g, ay)
        if not proje:
            return {"ay": ay, "sonuc": "Bu ay için kayıt yok."}, "Bu ay için kayıt yok."
        ortaklar = sorted((o for o in g.ortak_aylari if o["ay"] == ay), key=lambda o: -(o["toplam_hakedis"] or 0))
        self._kaynaklar.append({"tur": "ay", "baslik": ay_metni(ay), "adres": f"/yonetim/ay-kapanisi/{ay}"})
        veri = {
            "ay": ay,
            "ortaklara_odenecek": proje["ortaklara_odenecek"],
            "musterilerden_tahsilat": proje["tahsilat"],
            "hakedis_yazilan_ortak_sayisi": len(ortaklar),
            "en_cok_kazanan_ortaklar": [
                {"ad": g.ortaklar.get(o["ortak_kodu"], {}).get("ad", o["ortak_kodu"]), "hakedis": o["toplam_hakedis"], "tahsilat": o["tahsilat"]}
                for o in ortaklar[:ORTAK_EN_COK]
            ],
        }
        sonuc = f"Ortaklara {tutar_metni(proje['ortaklara_odenecek'])} ödenecek."
        if b.rol == "sahip":
            # Şirkete kalan tutarı dashboard da yalnız işletme sahibine gösterir.
            veri["sirkete_kalan"] = proje["sirkete_kalan"]
            sonuc += f" Şirkete {tutar_metni(proje['sirkete_kalan'])} kalıyor."
        return veri, sonuc

    def _kararlar(self, girdi: dict) -> tuple:
        _, sonuc = self._kuraldan(k._karar_cevabi(self.b, {"proje": self.b.proje}))
        alanlar = ("baslik", "aciklama", "etki_tutari", "son_tarih")
        bekleyen = k.bekleyen_kararlar(self.b.proje)
        return {"toplam": len(bekleyen), "kararlar": [{ad: x[ad] for ad in alanlar if x.get(ad) is not None} for x in bekleyen]}, sonuc

    # --- Araç listesi --------------------------------------------------------------------

    def araclar(self) -> dict[str, AracTanimi]:
        from sales_partner_core.crm.dashboard import rolun_grafikleri

        donem = _metin("Dönem. Yazılmazsa bu ay.", enum=list(DONEMLER))
        ay = _metin("Ay. Biçim: 2026-11. Yazılmazsa kullanıcının seçtiği ay.")
        tanimlar = [
            ("donem_rakamlari", "Dönemin ana rakamlarını okudu.",
             "Dönemin ana rakamları: yeni aday, kazanılan fırsat ve tutarı, açık fırsatlar, tahsilat, destek. Genel “nasıl gidiyoruz” ve “ne kazandık” sorularında ilk bakılacak yer.",
             _nesne({"donem": donem}), self._donem),
            ("grafik_oku", "Genel özet grafiğinin verisini okudu.",
             "Bir dashboard grafiğinin verisi: huni aşamaları, zaman satışın seyrini, temsilciler kişilere göre satışı, talepler desteği, kayip-nedenleri kaybın nedenini gösterir.",
             _nesne({"grafik": _metin("Grafik.", enum=rolun_grafikleri(self.b)), "donem": donem}, ("grafik",)), self._grafik),
            ("bugunun_isleri", "Bugünün işlerini okudu.",
             "Kullanıcının bugün yapacağı işler: geciken işler, bugünkü görevler, cevap bekleyen talepler. “Ne yapmalıyım” sorularında kullanın.",
             _nesne({}), self._bugun),
            ("crm_listele", "CRM listesini okudu.",
             "Bir CRM listesini okur. Satırlarda aşama, tutar, sahip, son görüşme, sıradaki iş ve eksikler vardır. Karşılaştırma, sıralama ve “hangi kayıt” sorularında kullanın.",
             _nesne({"tur": _metin("Kaydın türü.", enum=list(TURLER)), "ara": _metin("Ada göre süzme metni."), "sayfa": {"type": "integer", "description": "Sayfa numarası. İlk sayfa 1."}}, ("tur",)),
             self._listele),
            ("crm_ara", "CRM kayıtlarında aradı.",
             "Adı bilinen bir kişiyi, kurumu, adayı ya da fırsatı bulur ve kodunu verir.",
             _nesne({"sorgu": _metin("Aranacak ad. En az 2 harf.")}, ("sorgu",)), self._ara),
            ("crm_kayit_oku", "CRM kaydını okudu.",
             "Bir kaydın ayrıntısını okur: notlar, yazışma, sıradaki iş, bağlı fırsatlar. Kod listeden, aramadan ya da açık ekrandan gelir.",
             _nesne({"tur": _metin("Kaydın türü.", enum=list(TURLER)), "kod": _metin("Kaydın kodu. Örnek: FRS-0001.")}, ("tur", "kod")), self._kayit_oku),
            ("hakedis_ozeti", "Ayın hakediş özetini okudu.",
             "Bir ayın hakediş özeti. Yönetim için tahsilat, ortaklara ödenecek tutar, şirkete kalan ve en çok kazanan ortaklar. Ortak için kendi kazancı, seviyesi ve ödeme günü.",
             _nesne({"ay": ay}), self._hakedis_ozeti),
            ("hakedis_acikla", "Son hakediş satırının hesabını okudu.",
             "En son hakediş satırının adım adım hesabı. “Bu tutar ya da oran neden böyle” sorularında kullanın.",
             _nesne({"ay": ay}), lambda g: self._kuraldan(k._hakedis_acikla(self.b, self._ay_kapsami(g)))),
        ]  # fmt: skip
        if not self.b.hakedis_gorur:
            # Araç listesinde ve tarifinde para bilgisi yoktur. Model olmayan aracı çağıramaz.
            tanimlar = [(ad, aciklama, DESTEK_TARIFLERI.get(ad, tarif), sema, is_) for ad, aciklama, tarif, sema, is_ in tanimlar]
        if self.b.personel and self.b.rol not in PARA_GOREN_ROLLER:
            tanimlar = [t for t in tanimlar if t[0] not in ("hakedis_ozeti", "hakedis_acikla")]
        if self.b.rol in PARA_GOREN_ROLLER:
            tanimlar += [
                ("bekleyen_kararlar", "Bekleyen kararları okudu.",
                 "Yönetimin onayını bekleyen kararlar. Kararı kullanıcı kendi ekranında verir.",
                 _nesne({}), self._kararlar),
                ("prim_senaryosu", "Prim senaryosunu karşılaştırdı.",
                 "Kadrolu uzman priminde bugünkü kural ile hazır senaryonun farkı. Yalnız prim kuralı değişirse ne olur sorularında kullanın.",
                 _nesne({}), lambda g: self._kuraldan(k._senaryo_calistir(self.b))),
            ]  # fmt: skip
        if not kararlar.ornek_veri_mi():
            # Hazır senaryo yalnız örnek veri dosyasındadır. Gerçek sitede model uydurma tutar okumaz.
            tanimlar = [t for t in tanimlar if t[0] != "prim_senaryosu"]
        return {
            ad: AracTanimi(Arac(ad, tarif, sema), lambda girdi, ad=ad, aciklama=aciklama, is_=is_: self._calistir(ad, aciklama, is_, girdi))
            for ad, aciklama, tarif, sema, is_ in tanimlar
        }
