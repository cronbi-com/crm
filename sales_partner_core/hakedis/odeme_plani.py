"""Ödeme planı: taksitler, ödeme talepleri, iade ve devreden eksi bakiye. Saf Python'dur.

Plan her seferinde kayıtlardan yeniden hesaplanır. Aynı kayıtlar her zaman aynı planı verir.
Bu yüzden zamanlanmış iş gerekmez ve aynı işi iki kez çalıştırmak zarar vermez.

Kurallar:
- Hakediş satırı, doğduğu günün ödeme takvimini `odeme_takvimi` alanında taşır. Yeni sürüm eski satırı değiştirmez.
- Takvimi olmayan satır eskisi gibi ödenir: ayın toplamı sonraki ayın son günü ödenir.
- Vade olaydan sayılır. Ancak kota oranı ay bitmeden değişebilir. Bu yüzden ayın ödeme talepleri
  açılmadan taksit ödenebilir olmaz. Vade erken gelirse taksit, tutar kesinleşince ödenir.
- Onaylanan ya da ödenen talep kilitlidir ve hiç değişmez. Bekleyen talepler her olayda yeniden kurulur.
- İade, satırın net hakedişini azaltır. Net tutar yeniden bölünür. Bekleyen taksit azalır.
  Kilitli taksitin fazlası eksi bakiyeye yazılır.
- Eksi bakiye ortağın en yakın bekleyen taleplerinden düşülür. Kalan bakiye sonraki talebe devreder.
  Böylece ortağa kazandığından fazla ödeme önerilmez.

Talepteki ek alanlar (`veri` içinde durur, tablo sütunu değildir):
- `plan_turu`: `taksit` ya da `ay_toplami`. Eski taleplerde yoktur.
- `taksitler`: talebin içindeki taksitler: `satir_id`, `sira` ve `tutar`.
- `dusulen`: talepten düşülen eksi bakiye. Talebin tutarı bu düşüşten sonraki tutardır.
"""

from __future__ import annotations

from decimal import Decimal

from . import kapanis, sayi, taksit

KILITLI = ("onaylandi", "odendi")
SIFIR = Decimal("0")

ACIKLAMALAR = {
    "tutar_bekliyor": "Ay kapanmadı. Tutar kesinleşince ödenir.",
    "talep_bekliyor": "Tutar kesinleşti. Ödeme talepleri açılınca onaya gider.",
    "vade_bekliyor": "Ödeme günü bekleniyor.",
    "odenebilir": "Ödeme günü geldi. İşletme sahibinin onayı bekleniyor.",
    "onaylandi": "İşletme sahibi ödemeyi onayladı.",
    "odendi": "Taksit ödendi.",
    "sonraya_kaldi": "Tutar asgari ödeme tutarının altında. Sonraki ödemeye eklenecek.",
    "mahsup": "Taksit, iadeden doğan eksi bakiyeye sayıldı. Ayrıca ödeme yapılmaz.",
    "iptal": "Müşteri ödemesini geri aldı. Taksit iptal oldu.",
}


def _d(x) -> Decimal:
    return Decimal(str(x or 0)).quantize(taksit.KURUS, taksit.ROUND_HALF_UP)


def _f(x: Decimal) -> float:
    return float(x)


def satir_turu(s: dict) -> str:
    return s.get("satir_turu", "hakedis")


def taksitli_mi(satir: dict) -> bool:
    """Satır taksitle mi ödenir? Ters kayıt taksit açmaz."""
    return bool(satir.get("odeme_takvimi")) and satir_turu(satir) != "geri_alma" and satir["hakedis"] > 0


def onaya_hazir_mi(talep: dict, bugun: str) -> bool:
    """Talebin ödeme günü geldi mi? Ay toplamı talebi eskisi gibi ödeme gününden önce de onaylanır."""
    return talep.get("plan_turu") != "taksit" or talep["odeme_tarihi"] <= bugun


def talep_alanlari(talep: dict) -> dict:
    """Talebin sözleşmedeki plan alanları. Eski talepte alanlar boş değerle dolar."""
    return {
        "plan_turu": talep.get("plan_turu", "ay_toplami"),
        "taksitler": [dict(t) for t in talep.get("taksitler") or []],
        "dusulen": talep.get("dusulen") or 0,
    }


def talep_ac(depo, g, ay: str) -> None:
    """Ayın ödeme taleplerini kurar. Ayın talepleri daha önce kurulduysa dokunmaz.

    Kapanış kaydı bu işten önce yazılmış olmalıdır. Kayıttaki `odeme_plani` alanı ayın bu planla açıldığını söyler.
    """
    if (kapanis.kapanis_bul(g, ay) or {}).get("odeme_plani"):
        esitle(depo, g)


def esitle(depo, g, ortaklar=None, eski_talepler: bool = False) -> list:
    """Bekleyen talepleri güncel plana eşitler. Yalnız değişen talepleri yazar ve onları döner.

    `ortaklar` verilirse yalnız o ortakların talepleri değişir.
    `eski_talepler` doğruysa bu plandan önce açılan bekleyen taleplerden de eksi bakiye düşülür. İade bunu ister.
    """
    g.__dict__.pop("odeme_plani", None)
    yazilan = OdemePlani(g).talepleri_kur(ortaklar, eski_talepler)
    onceki = {t["no"]: t for t in g.butun_talepler}
    belgeler = dict(depo.belge_dosyalari()) if yazilan else {}
    for talep in yazilan:
        eski = onceki.get(talep["no"])
        if eski and eski["tutar"] != talep["tutar"]:
            # Tutar değişti. Eski tutarla kesilen belge artık uymaz. Ortak belgeyi yeniden yükler.
            if talep["belge_durumu"] == "geldi":
                talep["belge_durumu"] = "bekleniyor"
            if talep["no"] in belgeler:
                depo.belge_dosyasi_yaz(talep["no"], {**belgeler[talep["no"]], "gecersiz": True})
        depo.odeme_talebi_yaz(talep)
    for ad in ("butun_talepler", "odeme_talepleri", "odeme_plani"):
        g.__dict__.pop(ad, None)
    return yazilan


class OdemePlani:
    """Bir projenin ödeme planı. `g` projenin görünümüdür. Görünümdeki kayıtları değiştirmez."""

    def __init__(self, g):
        self.g = g
        self.kapanislar = kapanis.kapanislar(g)
        self.talepler: dict = {}
        for t in g.butun_talepler:
            self.talepler.setdefault(t["ortak_kodu"], []).append(t)
        self.satirlar: dict = {}
        self.ters: dict = {}
        for s in g.butun_satirlar:
            self.satirlar.setdefault(s["ortak_kodu"], []).append(s)
            if satir_turu(s) == "geri_alma" and s.get("ilgili_id"):
                self.ters[s["ilgili_id"]] = self.ters.get(s["ilgili_id"], SIFIR) + _d(s["hakedis"])
        # (satır, sıra) çiftinden o taksiti taşıyan talebe.
        self.taksit_talebi = {
            (x["satir_id"], x["sira"]): t for t in g.butun_talepler for x in t.get("taksitler") or []
        }

    # -- satırın taksitleri ------------------------------------------------------

    def net(self, satir: dict) -> Decimal:
        """İadeden sonra kalan hakediş. Sıfırın altına inmez."""
        return max(SIFIR, _d(satir["hakedis"]) + self.ters.get(satir["id"], SIFIR))

    def taksitler(self, satir: dict) -> list:
        """Satırın taksitleri: sıra, oran, gün, ilk tutar, güncel tutar ve vade."""
        takvim = satir["odeme_takvimi"]
        oranlar = [t["oran"] for t in takvim["taksitler"]]
        ilk, guncel = taksit.bol(satir["hakedis"], oranlar), taksit.bol(_f(self.net(satir)), oranlar)
        olay_gunu = satir.get("olay_tarihi") or satir["tarih"]
        return [
            {
                "sira": i + 1,
                "oran": t["oran"],
                "gun": t["gun"],
                "ilk_tutar": ilk[i],
                "tutar": guncel[i],
                "vade": taksit.vade(takvim, olay_gunu, satir["ay"], t["gun"]),
            }
            for i, t in enumerate(takvim["taksitler"])
        ]

    def _acilis_gunu(self, ay: str):
        """Ayın ödeme taleplerinin açıldığı gün. Talepler açılmadıysa `None` döner."""
        k = self.kapanislar.get(ay)
        if not k or k["durum"] != "odeme_talebi_acildi":
            return None
        return next((x["tarih"] for x in reversed(k["gecmis"]) if x["durum"] == "odeme_talebi_acildi"), self.g.bugun)

    def satir_plani(self, satir: dict):
        """Sözleşmedeki `OdemePlani` gövdesi. Satır taksitle ödenmiyorsa `None` döner."""
        if not taksitli_mi(satir):
            return None
        liste = []
        for t in self.taksitler(satir):
            talep = self.taksit_talebi.get((satir["id"], t["sira"]))
            durum, geri = self._durum(satir, t, talep)
            if durum in KILITLI:
                # Kilitli taksitin tutarı değişmez. İadenin payı ayrı alanda görünür.
                pay = next(x for x in talep["taksitler"] if (x["satir_id"], x["sira"]) == (satir["id"], t["sira"]))
                tutar = pay["tutar"]
            else:
                tutar = t["tutar"]
            liste.append(
                {
                    **t,
                    "tutar": tutar,
                    "geri_alinan": _f(geri),
                    "odeme_tarihi": talep["odeme_tarihi"] if talep and durum not in ("iptal", "mahsup") else None,
                    "durum": durum,
                    "aciklama": ACIKLAMALAR[durum],
                    "talep_no": talep["no"] if talep and durum not in ("iptal", "mahsup") else None,
                }
            )
        takvim = satir["odeme_takvimi"]
        return {
            "olay": takvim["olay"],
            "kosul": takvim["kosul"],
            "kural_surumu": satir.get("kural_surumu"),
            "taksitler": liste,
        }

    def _durum(self, satir: dict, t: dict, talep) -> tuple:
        """Taksitin durumu ve kilitli taksitten geri alınacak tutar."""
        if talep and talep["durum"] in KILITLI:
            odenen = sum(
                (_d(x["tutar"]) for x in talep["taksitler"] if (x["satir_id"], x["sira"]) == (satir["id"], t["sira"])), SIFIR
            )
            return talep["durum"], max(SIFIR, odenen - _d(t["tutar"]))
        if t["tutar"] <= 0 and t["ilk_tutar"] > 0:
            return "iptal", SIFIR
        if talep:
            if talep["tutar"] <= 0:
                return "mahsup", SIFIR
            return ("odenebilir" if talep["odeme_tarihi"] <= self.g.bugun else "vade_bekliyor"), SIFIR
        k = self.kapanislar.get(satir["ay"])
        if not k or k["durum"] == "acik":
            return "tutar_bekliyor", SIFIR
        return ("sonraya_kaldi" if k["durum"] == "odeme_talebi_acildi" else "talep_bekliyor"), SIFIR

    # -- ortağın hesabı ----------------------------------------------------------

    def _ay_toplami(self, kod: str, ay: str) -> Decimal:
        """Ayın taksitsiz tutarı: normal satırlar, prim, düzeltmeler ve ön kapanış farkı. Ters kayıtlar girmez."""
        # Primi olan ayın özetinde yalnız prim vardır. O toplamdan taksitli satır düşülmez.
        primli = any(p["ortak_kodu"] == kod and p["ay"] == ay for p in self.g.prim_satirlari)
        toplam = _d((self.g.ortak_ayi(kod, ay) or {}).get("toplam_hakedis", 0))
        for s in self.satirlar.get(kod, []):
            if s["ay"] != ay:
                continue
            tur = satir_turu(s)
            if tur == "hakedis" and taksitli_mi(s) and not primli:
                toplam -= _d(s["hakedis"])
            elif tur == "duzeltme" and not taksitli_mi(s) and not self._baska_ayin_eksisi(s):
                toplam += _d(s["hakedis"])
        for f in self.kapanislar[ay].get("farklar") or []:
            if f["ortak_kodu"] == kod:
                toplam += _d(f["fark"])
        return toplam

    def _baska_ayin_eksisi(self, s: dict) -> bool:
        """Satır başka aydaki bir satırı eksilten düzeltme mi? Bu eksi ay toplamına girmez, yalnız eksi bakiyede sayılır."""
        if satir_turu(s) != "duzeltme" or s["hakedis"] >= 0:
            return False
        ilgili = self.g.satir_haritasi.get(s.get("ilgili_id"))
        return ilgili is not None and ilgili["ay"] != s["ay"]

    def _fark(self, kod: str, ay: str) -> Decimal:
        farklar = (self.kapanislar.get(ay) or {}).get("farklar") or []
        return sum((_d(f["fark"]) for f in farklar if f["ortak_kodu"] == kod), SIFIR)

    def _hesap(self, kod: str, eski_talepler: bool = False) -> tuple:
        """Ortağın bekleyen alacakları ve düşülmemiş eksi bakiyesi: `(alacaklar, eksi)`.

        `eski_talepler` yanlışsa eski talepler sabit sayılır. Onlardan önceden düşülen tutar yeniden düşülmez.
        """
        talepler = self.talepler.get(kod, [])
        eski = {t["ay"]: t for t in talepler if "plan_turu" not in t}
        yeni_kilitli = [t for t in talepler if "plan_turu" in t and t["durum"] in KILITLI]
        satir_haritasi = self.g.satir_haritasi
        alacaklar: list = []
        sabit = [t for t in talepler if t["durum"] in KILITLI or ("plan_turu" not in t and not eski_talepler)]
        eksi = -sum((_d(t.get("dusulen")) for t in sabit), SIFIR)

        # 1. Eski talepler. Tutarları değişmez, yalnız eksi bakiye düşülür.
        for t in eski.values():
            if t["durum"] in KILITLI or not eski_talepler:
                continue
            ilk = _d(t["tutar"]) + _d(t.get("dusulen"))
            tavan = max(SIFIR, min(ilk, ilk + self._fark(kod, t["ay"])))
            alacaklar.append({"tarih": t["odeme_tarihi"], "ay": t["ay"], "tur": "eski", "tutar": tavan, "talep": t, "ilk": ilk})

        # 2. Taksitsiz ay toplamları.
        odenen_ay = {t["ay"]: _d(t["tutar"]) + _d(t.get("dusulen")) for t in yeni_kilitli if t["plan_turu"] == "ay_toplami"}
        planli_aylar = set()
        for ay, k in self.kapanislar.items():
            if k["durum"] != "odeme_talebi_acildi":
                continue
            if k.get("odeme_plani"):
                planli_aylar.add(ay)
                kalan = self._ay_toplami(kod, ay) - odenen_ay.get(ay, SIFIR)
            elif ay in eski:
                continue
            else:
                # Eski yolla açılan ayda talep yoksa toplam artı değildi. Eksi toplam o gün kaybolmuştu.
                ay_toplami = (self.g.ortak_ayi(kod, ay) or {}).get("toplam_hakedis", 0)
                kalan = min(SIFIR, _d(ay_toplami) + _d(self.g.ek_toplam(kod, ay)))
            if kalan < 0:
                eksi += -kalan
            elif kalan > 0:
                alacaklar.append({"tarih": sayi.odeme_tarihi(ay), "ay": ay, "tur": "ay_toplami", "tutar": kalan})

        # 3. Taksitsiz satırların ters kayıtları. Eski yolla açılan ayın toplamında zaten sayıldılar.
        for s in self.satirlar.get(kod, []):
            if satir_turu(s) != "geri_alma":
                continue
            ilgili = satir_haritasi.get(s.get("ilgili_id"))
            if ilgili is not None and taksitli_mi(ilgili):
                continue
            k = self.kapanislar.get(s["ay"])
            if s["ay"] in eski or (k and k["durum"] == "odeme_talebi_acildi" and s["ay"] not in planli_aylar):
                continue
            # Asıl satırın ayı açılmadıysa alacağı da yoktur. İade o ay açılınca düşülür.
            if not self._acilis_gunu(s["ay"]) and not (ilgili is not None and self._acilis_gunu(ilgili["ay"])):
                continue
            eksi -= _d(s["hakedis"])

        # 4. Başka aydaki satırı eksilten düzeltmeler. İki aydan biri açılınca eksi bir kez düşülür.
        # Eski yolla açılan ayın toplamında bu eksi zaten sayıldı.
        for s in self.satirlar.get(kod, []):
            if not self._baska_ayin_eksisi(s):
                continue
            acildi = self._acilis_gunu(s["ay"])
            if s["ay"] in eski or (acildi and s["ay"] not in planli_aylar):
                continue
            if acildi or self._acilis_gunu(satir_haritasi[s["ilgili_id"]]["ay"]):
                eksi -= _d(s["hakedis"])

        # 5. Taksitler.
        kilitli = {}
        for t in yeni_kilitli:
            for x in t.get("taksitler") or []:
                anahtar = (x["satir_id"], x["sira"])
                kilitli[anahtar] = kilitli.get(anahtar, SIFIR) + _d(x["tutar"])
        taksitler = []
        for s in self.satirlar.get(kod, []):
            acilis = self._acilis_gunu(s["ay"]) if taksitli_mi(s) else None
            if acilis is None:
                continue
            for t in self.taksitler(s):
                kalan = _d(t["tutar"]) - kilitli.get((s["id"], t["sira"]), SIFIR)
                if kalan < 0:
                    eksi += -kalan
                elif kalan > 0:
                    taksitler.append(
                        {
                            "tarih": max(t["vade"], acilis),
                            "ay": s["ay"],
                            "asgari": _d(s["odeme_takvimi"].get("asgari_tutar")),
                            "pay": {"satir_id": s["id"], "sira": t["sira"], "tutar": _f(kalan)},
                        }
                    )
        alacaklar += self._taksitleri_topla(taksitler)
        alacaklar.sort(key=lambda a: (a["tarih"], a["ay"], a["tur"]))
        return alacaklar, max(SIFIR, eksi)

    @staticmethod
    def _taksitleri_topla(taksitler: list) -> list:
        """Aynı ayın aynı gün ödenecek taksitlerini tek alacakta toplar. Asgari tutarın altı sonraki güne eklenir."""
        gruplar: dict = {}
        for t in taksitler:
            gruplar.setdefault((t["tarih"], t["ay"]), []).append(t)
        sonuc, biriken = [], []
        for tarih, ay in sorted(gruplar):
            biriken += gruplar[(tarih, ay)]
            toplam = sum((_d(t["pay"]["tutar"]) for t in biriken), SIFIR)
            if toplam < max(t["asgari"] for t in biriken):
                continue
            paylar = sorted((t["pay"] for t in biriken), key=lambda p: (p["satir_id"], p["sira"]))
            sonuc.append({"tarih": tarih, "ay": ay, "tur": "taksit", "tutar": toplam, "taksitler": paylar})
            biriken = []
        return sonuc

    def _dagit(self, kod: str, eski_talepler: bool) -> tuple:
        """Eksi bakiyeyi yakın tarihli alacaktan başlayarak düşer: `(alacaklar, devreden)`."""
        alacaklar, eksi = self._hesap(kod, eski_talepler)
        for a in alacaklar:
            a["dusulen"] = min(eksi, a["tutar"])
            eksi -= a["dusulen"]
        return alacaklar, eksi

    def devreden(self, kod: str) -> float:
        """Taleplerden henüz düşülmemiş eksi bakiye. Tutar artı sayıdır. Sonraki talepten düşülür."""
        _, eksi = self._hesap(kod)
        dusulen = sum((_d(t.get("dusulen")) for t in self.talepler.get(kod, []) if t["durum"] not in KILITLI and "plan_turu" in t), SIFIR)
        return _f(max(SIFIR, eksi - dusulen))

    def devredenler(self) -> list:
        """Eksi bakiyesi olan ortaklar."""
        sonuc = []
        for kod, ortak in self.g.ortaklar.items():
            tutar = self.devreden(kod)
            if tutar > 0:
                sonuc.append({"ortak_kodu": kod, "ortak_adi": ortak["ad"], "tutar": tutar})
        return sonuc

    # -- talepler ----------------------------------------------------------------

    def talepleri_kur(self, ortaklar=None, eski_talepler: bool = False) -> list:
        """Güncel planın istediği talepler. Yalnız yeni ya da değişen talepler döner."""
        yazilacak = []
        numaralar: dict = {}
        for kod in sorted(self.g.ortaklar):
            if ortaklar is not None and kod not in ortaklar:
                continue
            alacaklar, _ = self._dagit(kod, eski_talepler)
            bekleyen = {
                (t["odeme_tarihi"], t["ay"], t["plan_turu"]): t
                for t in self.talepler.get(kod, [])
                if "plan_turu" in t and t["durum"] not in KILITLI
            }
            for a in alacaklar:
                if a["tur"] == "eski":
                    yeni = self._eski_talep(a)
                    if yeni != a["talep"]:
                        yazilacak.append(yeni)
                    continue
                eski = bekleyen.pop((a["tarih"], a["ay"], a["tur"]), None)
                # Talebin tamamı eksi bakiyeye sayılırsa sıfır tutarlı kayıt kalır. Uçlar bu kaydı göstermez.
                yeni = {
                    **(eski or self._yeni_talep(kod, a, numaralar)),
                    "tutar": _f(a["tutar"] - a["dusulen"]),
                    "dusulen": _f(a["dusulen"]),
                    "taksitler": a.get("taksitler", []),
                }
                if yeni != eski:
                    yazilacak.append(yeni)
            for t in bekleyen.values():
                bos = {**t, "tutar": 0.0, "dusulen": 0.0, "taksitler": []}
                if bos != t:
                    yazilacak.append(bos)
        return yazilacak

    @staticmethod
    def _eski_talep(a: dict) -> dict:
        if not a["dusulen"] and not a["talep"].get("dusulen"):
            return a["talep"]
        return {**a["talep"], "tutar": _f(a["ilk"] - a["dusulen"]), "dusulen": _f(a["dusulen"])}

    def _yeni_talep(self, kod: str, a: dict, numaralar: dict) -> dict:
        bordro = self.g.odeme_bicimi(kod) == "bordro"
        return {
            "no": self._sonraki_no(a["ay"], numaralar),
            "ortak_kodu": kod,
            "ortak_adi": self.g.ortaklar[kod]["ad"],
            "ay": a["ay"],
            "tutar": 0.0,
            "odeme_bicimi": "bordro" if bordro else "nakit",
            "durum": "bekliyor",
            "odeme_tarihi": a["tarih"],
            "belge_durumu": "gerekmiyor" if bordro else "bekleniyor",
            "plan_turu": a["tur"],
        }

    def _sonraki_no(self, ay: str, numaralar: dict) -> str:
        """Numara ay içinde bütün projeler için tektir. Sayım var olan en büyük numaradan sürer."""
        onek = f"OT-{ay}-"
        if ay not in numaralar:
            nolar = [t["no"][len(onek) :] for t in self.g.depo.odeme_talepleri(None) if t["no"].startswith(onek)]
            numaralar[ay] = max((int(no) for no in nolar if no.isdigit()), default=0)
        numaralar[ay] += 1
        return f"{onek}{numaralar[ay]:04d}"

    # -- ay --------------------------------------------------------------------

    def ay_odeme_gunleri(self, ay: str, ortak_kodu=None) -> list:
        """Aydaki taksitlerin kalan ödeme günleri, sırasıyla. Ayda taksitli satır yoksa liste boştur."""
        gunler = set()
        for s in self.g.butun_satirlar:
            if s["ay"] != ay or not taksitli_mi(s) or (ortak_kodu is not None and s["ortak_kodu"] != ortak_kodu):
                continue
            for t in self.satir_plani(s)["taksitler"]:
                if t["durum"] not in ("iptal", "mahsup"):
                    gunler.add(t["odeme_tarihi"] or t["vade"])
        return sorted(gunler)

    def ay_bitti_mi(self, ay: str, ortak_kodu=None) -> bool:
        """Ayın onay bekleyen, vadesi gelmemiş ya da sonraya kalan ödemesi kalmadı mı?"""
        for s in self.g.butun_satirlar:
            if s["ay"] != ay or not taksitli_mi(s) or (ortak_kodu is not None and s["ortak_kodu"] != ortak_kodu):
                continue
            if any(t["durum"] == "sonraya_kaldi" for t in self.satir_plani(s)["taksitler"]):
                return False
        return not any(
            t["ay"] == ay and t["tutar"] > 0 and (t["durum"] not in KILITLI or t["odeme_tarihi"] >= self.g.bugun)
            for t in self.g.butun_talepler
            if ortak_kodu is None or t["ortak_kodu"] == ortak_kodu
        )
