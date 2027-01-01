"""Hesap motoru. Müşteri ödemesinden hakediş satırı üretir.

Bu dosya saf Python'dur. Frappe ve veritabanı kullanmaz.

Kurallar ortak türünün kural setinden okunur. Kural seti bloklardan oluşur.
Motor her bloğu sırayla uygular ve her adımı `iz` listesine yazar.

Kaynak: ön yüz deposundaki `veri/simulasyon/uret2.py` ve `scripts/fixtur-uret.mjs`.
Örnek veri bu iki dosyayla üretildi. Testler motorun aynı satırları ürettiğini doğrular.

Motorun okuduğu bloklar şunlardır:
- `takip-suresi`: tanıştırmanın geçerli olduğu süre.
- `kota` ve `taban-oran`: müşterinin ilk 12 ayındaki oran.
- `kidem`: müşterinin 2. yılından sonraki oran.
- `hak-kazanma`: ortak şartı sağlamazsa 2. yıldan sonra pay almaz.
- `pay-bolme`: tanıştıranın oranı kapatanın oranından düşülür.
- `geri-alma`: iade edilen ödemeden hakediş doğmaz.
- `maas-prim`: kadrolu uzmanın kota üstü primi.
- `ucretsiz-kullanim`: mevcut müşterinin tavsiye ödülü.
- `odeme-takvimi`: hakedişin taksitleri. Motor takvimi satıra yazar. Taksitleri `odeme_plani.py` hesaplar.

Motorun okumadığı bloklar: `ag-payi` ve `kosullu-kural`.
Örnek verinin yürürlükteki kural setlerinde bu iki blok ve `odeme-takvimi` bloğu yoktur.
"""

from __future__ import annotations

import datetime

from . import sayi, taksit
from .sayi import ay_metni, gun_metni, kurussuz_tutar_metni as para, yuzde_metni

NAKIT_BLOKLARI = ("kota", "taban-oran")
GECERLI_DURUMLAR = ("yururlukte", "eski")
YAYINLANAN_DURUMLAR = ("onayli", "yururlukte", "eski")


# ---------------------------------------------------------------------------
# Kural seti okuma
# ---------------------------------------------------------------------------


def blok_ayarlari(kural_seti, tur: str):
    """Kural setindeki ilk `tur` bloğunun ayarları. Blok yoksa `None` döner."""
    if not kural_seti:
        return None
    for blok in kural_seti.get("bloklar") or []:
        if blok.get("tur") == tur:
            return blok.get("ayarlar") or {}
    return None


def _yururluk_sirasi(kural: dict):
    return (kural["yururluk_tarihi"], kural["surum"])


def guncel_durumlar(kural_setleri, bugun: str) -> list:
    """Kural setlerini `bugun` günündeki durumlarıyla döner. Kayıtları değiştirmez.

    Yürürlük günü gelen onaylı sürüm "yururlukte" olur. Aynı türün önceki sürümü "eski" olur.
    Durum her okumada hesaplanır. Bu yüzden zamanlanmış iş gerekmez.
    """
    # Onaylı sürüm panelden yayınlanmıştır. Eski kod yayın zamanını yazmıyordu. Boş zaman burada dolar.
    # Böylece sürüm yürürlük gününden önceki güne uygulanmaz: `gecerli_kural_seti`.
    liste = [
        {**k, "yayin_zamani": k["yururluk_tarihi"]} if k.get("durum") == "onayli" and not k.get("yayin_zamani") else k
        for k in kural_setleri
    ]
    gelen: dict = {}
    for k in liste:
        if k.get("durum") in ("onayli", "yururlukte") and k.get("yururluk_tarihi") and k["yururluk_tarihi"] <= bugun:
            gelen.setdefault((k.get("proje"), k.get("tur")), []).append(k)
    # Yalnız günü gelen onaylı sürümü olan türde durum değişir.
    secilen = {
        anahtar: max(adaylar, key=_yururluk_sirasi)
        for anahtar, adaylar in gelen.items()
        if any(k["durum"] == "onayli" for k in adaylar)
    }
    sonuc = []
    for k in liste:
        yeni = secilen.get((k.get("proje"), k.get("tur")))
        if yeni is None or k.get("durum") not in ("onayli", "yururlukte"):
            sonuc.append(k)
        elif k is yeni:
            sonuc.append({**k, "durum": "yururlukte"})
        elif k["durum"] == "yururlukte" or k["yururluk_tarihi"] <= bugun:
            sonuc.append({**k, "durum": "eski"})
        else:
            sonuc.append(k)
    return sonuc


def gecerli_kural_seti(kural_setleri, proje: str, tur: str, gun: str | None = None):
    """Türün `gun` günü geçerli olan kural seti.

    Yayınlanmış sürümler arasından yürürlük günü `gun` gününü geçmeyen en yeni sürüm seçilir.
    Böyle bir sürüm yoksa yürürlüğe ilk giren sürüm döner. Panelden yayınlanan sürüm bunun dışındadır:
    o sürüm yürürlük gününden önceki güne hiç uygulanmaz.
    """
    adaylar = [
        k
        for k in kural_setleri
        if k.get("proje") == proje and k.get("tur") == tur and k.get("durum") in GECERLI_DURUMLAR
    ]
    if gun is not None:
        uygun = [k for k in adaylar if k.get("yururluk_tarihi") and k["yururluk_tarihi"] <= gun]
        if uygun:
            return max(uygun, key=_yururluk_sirasi)
        ilkler = [k for k in adaylar if not k.get("yayin_zamani")]
        tarihli = [k for k in ilkler if k.get("yururluk_tarihi")]
        if tarihli:
            return min(tarihli, key=_yururluk_sirasi)
        return next((k for k in ilkler if k["durum"] == "yururlukte"), None)
    for k in adaylar:
        if k["durum"] == "yururlukte":
            return k
    return None


def nakit_kazanir(kural_seti) -> bool:
    """Kural seti nakit hakediş veriyor mu? Kadrolu uzman ve mevcut müşteri nakit almaz."""
    return any(blok_ayarlari(kural_seti, tur) is not None for tur in NAKIT_BLOKLARI)


def takip_suresi(kural_seti) -> dict:
    """Tanıştırmanın geçerlilik süresi. Kural yoksa süre 6 aydır."""
    a = blok_ayarlari(kural_seti, "takip-suresi") or {}
    gun = a.get("gecerlilik_gun")
    if isinstance(gun, int) and not isinstance(gun, bool) and gun > 0:
        return {"deger": gun, "birim": "gun"}
    ay = a.get("gecerlilik_ay")
    if isinstance(ay, int) and not isinstance(ay, bool) and ay > 0:
        return {"deger": ay, "birim": "ay"}
    return {"deger": 6, "birim": "ay"}


def tanistirma_gecerli_mi(musteri: dict, sure: dict) -> bool:
    """Tanıştırma süresi içinde satışa döndü mü?

    Ay süresinde yalnız aylar sayılır. Örneğin Mayıs tanıştırması Kasım satışında geçerlidir.
    """
    if not musteri.get("tanistiran_kodu") or not musteri.get("tanistirma_tarihi"):
        return False
    if sure["birim"] == "gun":
        return musteri["satis_tarihi"] <= sayi.gun_ekle(musteri["tanistirma_tarihi"], sure["deger"])
    return sayi.ay_farki(musteri["tanistirma_tarihi"], musteri["satis_tarihi"]) <= sure["deger"]


def seviye_bul(esikler, ciro: float) -> int:
    seviye = 0
    for esik in esikler:
        if ciro < esik:
            break
        seviye += 1
    return seviye


# ---------------------------------------------------------------------------
# Hesap bağlamı
# ---------------------------------------------------------------------------


def net_odeme(odeme: dict) -> dict:
    """Kısmi iadesi olan ödemenin kalan tutarlı hâli. Hesap yalnız kalan tutarı görür."""
    if odeme.get("iade") or not odeme.get("iade_tutari"):
        return odeme
    return {**odeme, "tutar": sayi.yuvarla(odeme["tutar"] - odeme["iade_tutari"])}


class Hesap:
    """Bir veri kümesinin hesap bağlamı: ortaklar, müşteriler, ödemeler ve kural setleri.

    Ciro tablosu ve hak kazanma tablosu ilk istekte kurulur.
    """

    def __init__(self, ortaklar, musteriler, odemeler, kural_setleri, bugun: str):
        self.ortaklar = {o["kod"]: o for o in ortaklar}
        self.musteriler = {m["kod"]: m for m in musteriler}
        self.odemeler = [net_odeme(p) for p in odemeler]
        self.kural_setleri = guncel_durumlar(kural_setleri, bugun)
        self.bugun = bugun
        self._ciro = None
        self._k1 = None
        self._gecerli = {}

    # -- kural seti ---------------------------------------------------------

    def kural_seti(self, ortak_kodu: str, gun: str | None = None):
        ortak = self.ortaklar.get(ortak_kodu)
        if not ortak:
            return None
        return gecerli_kural_seti(self.kural_setleri, ortak["proje"], ortak["tur"], gun)

    def gecerli_tanistirma(self, musteri: dict) -> bool:
        """Müşterinin tanıştırması geçerli mi? Süre tanıştıranın kural setinden okunur."""
        kod = musteri["kod"]
        if kod not in self._gecerli:
            tanistiran = musteri.get("tanistiran_kodu")
            sure = takip_suresi(self.kural_seti(tanistiran, musteri.get("satis_tarihi"))) if tanistiran else None
            self._gecerli[kod] = bool(sure) and tanistirma_gecerli_mi(musteri, sure)
        return self._gecerli[kod]

    # -- ciro ---------------------------------------------------------------

    def ciro_tablosu(self) -> dict:
        """`(ortak, ay)` çiftinden o ayın tahsilatına.

        Ciro, ortağın o ay tahsil edilen bütün ödemeleridir. İade edilen ödeme sayılmaz.
        Kapatan ve tanıştırması geçerli olan tanıştıran aynı ödemeyi kendi cirosuna yazar.
        """
        if self._ciro is None:
            ciro: dict = {}
            for p in self.odemeler:
                if p.get("iade"):
                    continue
                m = self.musteriler.get(p["musteri_kodu"])
                if not m:
                    continue
                ay = p["tarih"][:7]
                kapatan = m.get("kapatan_kodu")
                if kapatan:
                    ciro[(kapatan, ay)] = ciro.get((kapatan, ay), 0.0) + p["tutar"]
                tanistiran = m.get("tanistiran_kodu")
                if tanistiran and tanistiran != kapatan and self.gecerli_tanistirma(m):
                    ciro[(tanistiran, ay)] = ciro.get((tanistiran, ay), 0.0) + p["tutar"]
            self._ciro = ciro
        return self._ciro

    def ciro(self, ortak_kodu: str, ay: str) -> float:
        return self.ciro_tablosu().get((ortak_kodu, ay), 0.0)

    # -- hak kazanma ----------------------------------------------------------

    def hak_kazanma(self, ortak_kodu: str, gun: str | None = None):
        """Ortak ilk aylarında eşiği geçti mi? Kural setinde şart yoksa `None` döner.

        `gun` verilirse o günün kural sürümü kullanılır. Yeni sürüm önceki günlerin şartını değiştirmez.
        """
        if self._k1 is None:
            self._k1 = {}
        kural = self.kural_seti(ortak_kodu, gun)
        anahtar = (ortak_kodu, kural["surum"] if kural else None)
        if anahtar not in self._k1:
            self._k1[anahtar] = self._hak_kazanma_hesapla(ortak_kodu, kural)
        return self._k1[anahtar]

    def _hak_kazanma_hesapla(self, ortak_kodu: str, kural):
        ortak = self.ortaklar.get(ortak_kodu)
        a = blok_ayarlari(kural, "hak-kazanma")
        if not ortak or a is None:
            return None
        ilk_ay = ortak["baslangic_tarihi"][:7]
        sure = int(a.get("olcum_suresi_ay", 12))
        esik = a.get("esik", 0)
        return any(self.ciro(ortak_kodu, sayi.ay_ekle(ilk_ay, i)) >= esik for i in range(sure))

    # -- oran ---------------------------------------------------------------

    def ilk_yil_orani(self, kural_seti, katki: str, ortak_kodu: str, ay: str):
        """İlk 12 aydaki oran ve kota seviyesi. Kota bloğu yoksa taban oran döner."""
        kota = blok_ayarlari(kural_seti, "kota")
        kademe = (kota or {}).get(katki)
        if kademe and kademe.get("oranlar"):
            seviye = seviye_bul(kademe.get("esikler") or [], self.ciro(ortak_kodu, ay))
            return round(kademe["oranlar"][seviye], 4), seviye, list(kademe.get("esikler") or [])
        taban = (blok_ayarlari(kural_seti, "taban-oran") or {}).get(katki, 0.0)
        return round(taban or 0.0, 4), None, []

    @staticmethod
    def kidem_orani(kural_seti, katki: str, yil: int) -> float:
        """Müşterinin `yil + 1`. yılındaki oran. Liste biterse oran sıfırdır."""
        oranlar = (blok_ayarlari(kural_seti, "kidem") or {}).get(katki) or []
        return oranlar[yil - 1] if 0 <= yil - 1 < len(oranlar) else 0.0

    # -- ödeme → satır ------------------------------------------------------

    def odeme_satirlari(self, odeme: dict) -> list:
        """Bir ödemenin hakediş satırları. Satırlar kimliksiz döner. En çok iki satır olur."""
        if odeme.get("iade"):
            # `geri-alma` bloğu: iade edilen ödemeden hakediş doğmaz.
            return []
        musteri = self.musteriler.get(odeme["musteri_kodu"])
        if not musteri:
            return []
        gun = odeme["tarih"]
        ay = gun[:7]
        yil = sayi.ay_farki(musteri["satis_tarihi"], gun) // 12
        gecerli = self.gecerli_tanistirma(musteri)
        tanistiran = musteri.get("tanistiran_kodu")
        kapatan = musteri.get("kapatan_kodu")
        # Tanıştıran nakit kazanıyorsa kapatanın oranından düşülür.
        dusulen = tanistiran if (tanistiran and gecerli and nakit_kazanir(self.kural_seti(tanistiran, gun))) else None

        if tanistiran == kapatan:
            # Aynı kişi hem tanıştırdı hem kapattı. Yalnız kapatış sayılır.
            tanistiran, dusulen = None, None

        satirlar = []
        for kisi in (tanistiran, kapatan):
            if not kisi or kisi not in self.ortaklar:
                continue
            if kisi == tanistiran:
                if not gecerli:
                    continue
                katki = "tanistir"
            else:
                katki = "kapatir"
            kural = self.kural_seti(kisi, gun)
            if not nakit_kazanir(kural):
                continue
            satir = self._satir(odeme, musteri, kisi, katki, kural, ay, yil, dusulen if katki == "kapatir" else None)
            if satir:
                satirlar.append(satir)
        return satirlar

    def _satir(self, odeme, musteri, kisi, katki, kural, ay, yil, dusulen):
        tutar = odeme["tutar"]
        gun = odeme["tarih"]
        ciro = round(self.ciro(kisi, ay), 2)
        iz = [
            {
                "blok": "olay",
                "girdi": {"odeme_kimligi": odeme["id"], "tarih": gun, "tutar": tutar},
                "sonuc": {"tutar": tutar},
                "aciklama": f"{musteri['ad']} {gun_metni(gun)} günü {para(tutar)} ödedi.",
            }
        ]
        if katki == "tanistir":
            sure = takip_suresi(kural)
            birim = "gün" if sure["birim"] == "gun" else "ay"
            anahtar = "gecerlilik_gun" if sure["birim"] == "gun" else "gecerlilik_ay"
            iz.append(
                {
                    "blok": "takip-suresi",
                    "girdi": {
                        "katki": katki,
                        "tanistirma_tarihi": musteri.get("tanistirma_tarihi"),
                        "satis_tarihi": musteri["satis_tarihi"],
                        anahtar: sure["deger"],
                    },
                    "sonuc": {"gecerli": True},
                    "aciklama": (
                        f"Bu müşteriyi siz getirdiniz. Müşteri {sure['deger']} {birim} içinde satın aldı. "
                        "Bu yüzden tanıştırmanız geçerli."
                    ),
                }
            )
        else:
            iz.append(
                {
                    "blok": "takip-suresi",
                    "girdi": {"katki": katki},
                    "sonuc": {"katki": katki},
                    "aciklama": "Bu satışı siz kapattınız.",
                }
            )

        seviye = None
        if yil == 0:
            donem = "ilk_12_ay"
            taban, seviye, esikler = self.ilk_yil_orani(kural, katki, kisi, ay)
            iz.append(
                {
                    "blok": "kota",
                    "girdi": {"ay": ay, "kisi_aylik_ciro": ciro, "esikler": esikler},
                    "sonuc": {"kota_seviyesi": seviye, "oran": taban},
                    "aciklama": (
                        f"{ay_metni(ay)} ayında toplam {para(ciro)} tahsilat yaptınız. "
                        f"Bu yüzden oranınız {yuzde_metni(taban)} oldu."
                    ),
                }
            )
            oran = taban
            if dusulen:
                oran = max(0.0, round(oran - self.ilk_yil_orani(self.kural_seti(dusulen, gun), "tanistir", dusulen, ay)[0], 4))
        else:
            donem = f"{yil + 1}_yil"
            taban = self.kidem_orani(kural, katki, yil)
            iz.append(
                {
                    "blok": "kidem",
                    "girdi": {"donem": donem, "musteri_yili": yil + 1},
                    "sonuc": {"oran": taban},
                    "aciklama": f"Bu müşteri {yil + 1}. yılında. Bu yüzden oranınız {yuzde_metni(taban)} oldu.",
                }
            )
            oran = taban
            if dusulen:
                oran = max(0.0, round(oran - self.kidem_orani(self.kural_seti(dusulen, gun), "tanistir", yil), 4))
            sart = blok_ayarlari(kural, "hak-kazanma")
            if sart is not None:
                if not self.hak_kazanma(kisi, gun):
                    return None
                iz.append(
                    {
                        "blok": "hak-kazanma",
                        "girdi": {"olcum_suresi_ay": sart.get("olcum_suresi_ay", 12), "esik": sart.get("esik", 0)},
                        "sonuc": {"k1_ilk_12_ay": True},
                        "aciklama": (
                            f"İlk {sart.get('olcum_suresi_ay', 12)} ayınızda en az bir ay {para(sart.get('esik', 0))} "
                            "tahsilat yaptınız. Bu yüzden pay almaya devam ediyorsunuz."
                        ),
                    }
                )
        if oran <= 0:
            return None

        fark = round(taban - oran, 4)
        if dusulen and abs(fark) > 1e-9:
            iz.append(
                {
                    "blok": "pay-bolme",
                    "girdi": {"tanistiran_kodu": dusulen, "taban_oran": taban, "tanistiran_orani": fark},
                    "sonuc": {"oran": oran},
                    "aciklama": (
                        f"Bu müşteriyi {self.ortaklar[dusulen]['ad']} tanıştırdı. "
                        f"Bu yüzden oranınızdan {yuzde_metni(fark)} düşüldü. Oranınız {yuzde_metni(oran)} oldu."
                    ),
                }
            )

        hakedis = round(tutar * oran, 2)
        iz.append(
            {
                "blok": "sonuc",
                "girdi": {"odeme_tutari": tutar, "oran": oran},
                "sonuc": {"hakedis": hakedis},
                "aciklama": f"{para(tutar)} × {yuzde_metni(oran)} = {para(hakedis)} hakediş kazandınız.",
            }
        )
        takvim = taksit.kuralin_takvimi(kural)
        return {
            "ortak_kodu": kisi,
            "ay": ay,
            "tarih": gun,
            "musteri_kodu": musteri["kod"],
            "odeme_kimligi": odeme["id"],
            "katki": katki,
            "donem": donem,
            "kota_seviyesi": seviye,
            "kisi_aylik_ciro": ciro,
            "odeme_tutari": tutar,
            "oran": oran,
            "hakedis": hakedis,
            "kural_surumu": kural.get("surum") if kural else None,
            "iz": iz,
            # Takvim satırda saklanır. Yeni kural sürümü ve tür değişikliği eski satırın ödemesini değiştirmez.
            **({"odeme_takvimi": takvim} if takvim else {}),
        }

    # -- toplu hesap --------------------------------------------------------

    def butun_satirlar(self, ilk_no: int = 1, ay: str | None = None, proje: str | None = None) -> list:
        """Bütün ödemelerin satırları, ödeme sırasıyla. Kimlik `HS-000001` biçimindedir.

        `ay` verilirse yalnız o ayın, `proje` verilirse yalnız o projenin ödemeleri hesaplanır.
        """
        satirlar = []
        no = ilk_no
        for odeme in self.odemeler:
            if ay is not None and odeme["tarih"][:7] != ay:
                continue
            if proje is not None:
                m = self.musteriler.get(odeme["musteri_kodu"])
                if not m or m.get("proje") != proje:
                    continue
            for satir in self.odeme_satirlari(odeme):
                satirlar.append({"id": satir_kimligi(no), **satir})
                no += 1
        return satirlar

    # -- kadrolu uzman -------------------------------------------------------

    def prim_satirlari(self, bu_ay: str | None = None) -> list:
        """Kadrolu uzmanların aylık maaş, kota ve prim satırları.

        Kota maaşın katıdır. Prim, kotayı aşan cironun yüzdesidir. Oranlar `maas-prim` bloğundadır.
        Maaş ortağın `alanlar.maas` alanından okunur. Her ay, ayın son günü geçerli olan sürümle hesaplanır.
        """
        bu_ay = bu_ay or self.bugun[:7]
        satirlar = []
        for ortak in self.ortaklar.values():
            maas = (ortak.get("alanlar") or {}).get("maas")
            if maas is None:
                continue
            ilk_ay = ortak["baslangic_tarihi"][:7]
            for i in range(sayi.ay_farki(f"{ilk_ay}-01", f"{bu_ay}-01") + 1):
                ay = sayi.ay_ekle(ilk_ay, i)
                a = blok_ayarlari(self.kural_seti(ortak["kod"], sayi.ayin_son_gunu(ay)), "maas-prim")
                if a is None:
                    continue
                kota = maas * a.get("kota_carpani", 0)
                c = self.ciro(ortak["kod"], ay)
                satirlar.append(
                    {
                        "ortak_kodu": ortak["kod"],
                        "ay": ay,
                        "maas": maas,
                        "kota": kota,
                        "ciro": round(c, 2),
                        "kota_tamam": c >= kota,
                        "prim": round(max(0.0, c - kota) * a.get("prim_orani", 0), 2),
                    }
                )
        return satirlar

    # -- mevcut müşteri -------------------------------------------------------

    def oduller(self) -> list:
        """Mevcut müşterilerin tavsiye ödülleri. Ödül nakit değildir, ücretsiz kullanım ayıdır.

        Yeni müşteri `kalma_gun` gün kalırsa tavsiye eden ödülü kazanır.
        Bir yılda en çok `yillik_sinir` tavsiye ödüllenir.
        """
        ilk_odeme: dict = {}
        iadeli = set()
        for p in self.odemeler:
            ilk_odeme.setdefault(p["musteri_kodu"], p)
            if p.get("iade"):
                iadeli.add(p["musteri_kodu"])
        bugun = datetime.date.fromisoformat(self.bugun)
        sonuc = []
        projeler = []
        for m in self.musteriler.values():
            if m["proje"] not in projeler:
                projeler.append(m["proje"])
        for proje in projeler:
            sayac: dict = {}
            sirali = sorted((m for m in self.musteriler.values() if m["proje"] == proje), key=lambda m: m["satis_tarihi"])
            for m in sirali:
                t = m.get("tanistiran_kodu")
                a = blok_ayarlari(self.kural_seti(t, m["satis_tarihi"]), "ucretsiz-kullanim") if t else None
                if a is None or not self.gecerli_tanistirma(m):
                    continue
                ilk = ilk_odeme.get(m["kod"])
                if not ilk or m["kod"] in iadeli:
                    durum = "kosul_yok"
                else:
                    bitis = datetime.date.fromisoformat(ilk["tarih"]) + datetime.timedelta(days=a.get("kalma_gun", 0))
                    ayrilma = m.get("ayrilma_tarihi")
                    ayrildi = bool(ayrilma) and datetime.date.fromisoformat(ayrilma) < bitis
                    if bitis >= bugun:
                        durum = "bekliyor"
                    elif ayrildi:
                        durum = "kosul_yok"
                    elif sayac.get((t, bitis.year), 0) >= a.get("yillik_sinir", 0):
                        durum = "sinir_doldu"
                    else:
                        sayac[(t, bitis.year)] = sayac.get((t, bitis.year), 0) + 1
                        durum = "kazandi"
                kazandi = durum == "kazandi"
                sonuc.append(
                    {
                        "ortak_kodu": t,
                        "musteri_kodu": m["kod"],
                        "musteri_adi": m["ad"],
                        "tarih": m["satis_tarihi"],
                        "durum": durum,
                        "tavsiye_eden_ucretsiz_ay": a.get("tavsiye_eden_ay", 0) if kazandi else 0,
                        "yeni_musteri_ucretsiz_ay": a.get("yeni_musteri_ay", 0),
                        "deger": round(a.get("tavsiye_eden_ay", 0) * m["aylik_fiyat"], 2) if kazandi else 0.0,
                    }
                )
        return sonuc


def satir_kimligi(no: int) -> str:
    return f"HS-{no:06d}"


# ---------------------------------------------------------------------------
# Geri alma (ters kayıt)
# ---------------------------------------------------------------------------


def geri_alma_satiri(satir: dict, musteri_adi: str, gun: str, iade_tutari=None, hakedis=None, sira: int = 1) -> dict:
    """Bir satırın ters kaydını kurar. Eski satır silinmez.

    Müşteri ödemeyi geri alınca hakediş de geri alınır. Tam iadede ters kaydın tutarı eski tutarın eksisidir.
    Kısmi iadede `iade_tutari` iadenin, `hakedis` geri alınan hakedişin tutarıdır.
    `sira` aynı satırın kaçıncı ters kaydı olduğudur.
    """
    ek = "" if sira == 1 else str(sira)
    iade_kimligi = f"{satir['odeme_kimligi']}-IADE{ek}"
    kismi = hakedis is not None and hakedis != satir["hakedis"]
    tutar = satir["odeme_tutari"] if iade_tutari is None else iade_tutari
    hakedis = satir["hakedis"] if hakedis is None else hakedis
    if kismi:
        olay = f"{musteri_adi} {gun_metni(gun)} günü ödemesinin {sayi.tutar_metni(tutar)} kısmını geri aldı."
        neden = (
            f"Bu ödemeden {sayi.tutar_metni(satir['hakedis'])} hakediş kazandınız. Müşteri ödemenin bir kısmını geri aldı. "
            f"Bu yüzden hakedişin {sayi.tutar_metni(hakedis)} kısmını geri aldık."
        )
    else:
        olay = f"{musteri_adi} {gun_metni(gun)} günü {sayi.tutar_metni(tutar)} ödemesini geri aldı."
        neden = (
            f"Bu ödemeden {sayi.tutar_metni(hakedis)} hakediş kazandınız. Müşteri ödemeyi geri aldı. "
            "Bu yüzden hakedişi de geri aldık."
        )
    return {
        "id": f"{satir['id']}-GA{ek}",
        "ortak_kodu": satir["ortak_kodu"],
        "ay": gun[:7],
        "tarih": gun,
        "musteri_kodu": satir["musteri_kodu"],
        "odeme_kimligi": iade_kimligi,
        "katki": satir["katki"],
        "donem": satir["donem"],
        "kota_seviyesi": satir["kota_seviyesi"],
        "kisi_aylik_ciro": satir["kisi_aylik_ciro"],
        "odeme_tutari": -tutar,
        "oran": satir["oran"],
        "hakedis": -hakedis,
        "kural_surumu": satir.get("kural_surumu"),
        "satir_turu": "geri_alma",
        "ilgili_id": satir["id"],
        "iz": [
            {
                "blok": "olay",
                "girdi": {"odeme_kimligi": iade_kimligi, "tarih": gun},
                "sonuc": {"tutar": -tutar},
                "aciklama": olay,
            },
            {
                "blok": "geri-alma",
                "girdi": {"ilgili_satir": satir["id"], "hakedis": hakedis},
                "sonuc": {"hakedis": -hakedis},
                "aciklama": neden,
            },
            {
                "blok": "sonuc",
                "girdi": {"hakedis": hakedis},
                "sonuc": {"hakedis": -hakedis},
                "aciklama": f"Hakedişinizden {sayi.tutar_metni(hakedis)} çıkarılır. Eski satır silinmez.",
            },
        ],
    }
