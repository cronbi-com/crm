"""Kişi eşitlemesi: CRM'deki kişiler ile kullanıcının Google ya da Microsoft rehberi.

Telefon rehberi bu iki hesapla kendisi eşitlenir. Bu yüzden iPhone, Android, Mac ve Windows ayrıca bağlanmaz.
Kullanıcı aynı hesabı telefonuna ekler. Kişiler telefonunda görünür.

Kurallar:
- Yalnız kullanıcının sorumlu olduğu kişiler rehberine yazılır.
- Eşi olan kişide değişiklik iki yönde gider. Aynı bilgi iki yerde birden değişirse CRM'deki bilgi kalır.
- Rehberdeki yeni kişi CRM'e kendiliğinden girmez. Rehberde aile ve arkadaş da durur.
  Kullanıcı kişileri listeden seçer: `yeni_kisiler` ve `kisileri_al`.
- Rehberde silinen kişi CRM'de kalır ve rehbere yeniden yazılmaz. Rehberde boşaltılan bilgi de CRM'de kalır.
- CRM'de silinen ya da başka temsilciye geçen kişinin rehberdeki kopyası silinir. CRM yalnız kendi açtığı kaydı siler.
  Bu kural CRM'den ayrılan kullanıcıda da geçerlidir. Onun rehberine yeni bilgi yazılmaz.
- Kullanıcı iki kaydı rehberinde birleştirirse kayıt artık kullanıcınındır. CRM o kaydı silmez.
- Kurum adı yalnız CRM'den rehbere gider. CRM'de kurum ayrı bir kayıttır.

Zamanlanmış iş yoktur. Eşitleme üç durumda çalışır: CRM'de kişi değişince, kullanıcı kişiler ekranını açınca
ve kullanıcı düğmeye basınca.

Google yazılan bilgiyi listesinde birkaç dakika geç gösterebilir. Bu yüzden yeni yazılan kayıtta rehberden gelen
eski bilgi değişiklik sayılmaz: `YAZMA_PAYI`.
"""

import datetime
import re

import frappe
import requests
from rq.timeouts import JobTimeoutException

from sales_partner_core.bicim import json_kaydi
from sales_partner_core.baglam import ApiHatasi, Baglam
from sales_partner_core.crm import baglanti
from sales_partner_core.crm.denetim import denetim_yaz
from sales_partner_core.crm.denetim_degerleri import form_farklari
from sales_partner_core.crm.depo import Depo, sade, simdi
from sales_partner_core.crm.rehber_saglayici import SAGLAYICILAR, RehberMesgul
from sales_partner_core.crm.takvim_aboneligi import _kacir, _katla, _sahibi_olarak
from sales_partner_core.crm.yetki import crm_baglami, izinler, kullanicinin_projesi, yazma_izni

TABLO = "SP Rehber Kaydi"
BAYRAK = "sp_rehber_esitleniyor"
# İki yönde giden bilgiler. Kurum adı yalnız CRM'den rehbere gider.
IKI_YONLU = ("ad", "eposta", "telefon", "unvan")
ALANLAR = (*IKI_YONLU, "kurum")
# Bu süre içinde yazdığımız kayıtta rehberden gelen farklı bilgi beklemeye alınır.
YAZMA_PAYI = datetime.timedelta(minutes=10)
IS_SURESI = 1500
# Kilit işten uzun yaşar. Yoksa süresi dolmak üzere olan işin yanında ikinci iş başlar ve kişiler iki kez açılır.
KILIT_SURESI = IS_SURESI + 120
# İstek işareti. İş kaybolursa işaret bu sürede silinir ve yeni istek iş açar.
ISTEK_OMRU = 900
# Kullanıcı bir seferde en çok bu kadar kişi ekler.
EKLEME_SINIRI = 200
ALMA_KILIDI, ALMA_BEKLEMESI = 180, 20
NOKTA = "sp_rehber_kisisi"


# --- Karşılaştırma --------------------------------------------------------------------------


def _rakamlar(telefon: str | None) -> str:
    rakamlar = re.sub(r"\D", "", telefon or "")
    # `0532…`, `532…` ve `+90 532…` aynı numaradır.
    return rakamlar[-10:]


def _eposta(adres: str | None) -> str:
    return (adres or "").strip().lower()


def esit(alan: str, bir: str | None, iki: str | None) -> bool:
    if alan == "telefon":
        return _rakamlar(bir) == _rakamlar(iki)
    if alan == "eposta":
        return _eposta(bir) == _eposta(iki)
    return " ".join((bir or "").split()) == " ".join((iki or "").split())


def _alanlar(kayit: dict) -> dict:
    return {alan: kayit.get(alan) or None for alan in ALANLAR}


def _crm_kisisi(d: Depo, k: dict) -> dict:
    from sales_partner_core.crm.kayitlar import gorunen_ad

    return {**_alanlar(k), "kurum": gorunen_ad(d, "kurum", k["kurum_kodu"]) or None}


def _adlar_benzer(bir: str | None, iki: str | None, ilk_ad_yeter: bool) -> bool:
    """Kısa ad uzun adın içindeyse doğrudur. Örnek: “Mehmet” ile “Mehmet Yılmaz”. Adı olmayan kayıt da benzer sayılır.

    `ilk_ad_yeter` doğruysa ilk adın aynı olması da yeter. Örnek: soyadı değişen kişi.
    """
    bir, iki = ([sade(kelime) for kelime in (ad or "").split()] for ad in (bir, iki))
    return not bir or not iki or set(bir) <= set(iki) or set(iki) <= set(bir) or (ilk_ad_yeter and bir[0] == iki[0])


class _Eslesme:
    """Eşi olmayan kişiler için aynı kişiyi bulur.

    E-posta ya da telefon aynı olmalıdır. Aynı bilgi birden çok kişide varsa ad da aynı olmalıdır.
    Bilgi tek kişideyse adlar benzemelidir. İki çalışan aynı santral numarasını ya da ortak e-posta kutusunu taşıyabilir.
    Onlar tek kişi sayılırsa birinin bilgisi ötekinin kaydına yazılır. E-posta kişiye daha özeldir, ilk ad yeter.
    """

    def __init__(self, kisiler: list[dict]):
        self.dizin: dict[tuple[str, str], list[dict]] = {}
        for k in kisiler:
            for anahtar in self.anahtarlar(k):
                self.dizin.setdefault(anahtar, []).append(k)

    @staticmethod
    def anahtarlar(k: dict) -> list[tuple[str, str]]:
        telefon, eposta = _rakamlar(k.get("telefon")), _eposta(k.get("eposta"))
        return [*([("e", eposta)] if eposta else []), *([("t", telefon)] if len(telefon) >= 7 else [])]

    def bul(self, k: dict, haric: set[str], kendi_tekil) -> dict | None:
        for anahtar in self.anahtarlar(k):
            adaylar = [a for a in self.dizin.get(anahtar, []) if a["kimlik"] not in haric]
            ayni_ad = next((a for a in adaylar if sade(a.get("ad")) == sade(k.get("ad"))), None)
            if ayni_ad:
                return ayni_ad
            if len(adaylar) == 1 and kendi_tekil(anahtar) and _adlar_benzer(k.get("ad"), adaylar[0].get("ad"), anahtar[0] == "e"):
                return adaylar[0]
        return None


# --- Eşler ----------------------------------------------------------------------------------


def _hesap(tur: str, kullanici: str) -> str:
    return baglanti.kayit_durumu(tur, kullanici)["adres"] or ""


def hesabi_tani(tur: str, kullanici: str) -> str:
    """Bağlanan hesabın adresini sağlayıcıdan okur ve saklar. Eşler bu adresle ayrılır, bu yüzden adres tahmin edilmez."""
    adres = SAGLAYICILAR[tur].hesap(kullanici)
    baglanti._durumu_yaz(tur, kullanici, {baglanti.ADRES_ALANI: adres})
    return adres


def _esler(tur: str, kullanici: str, hesap: str) -> list:
    # Sistem işi: iç tablodur. Yalnız kullanıcının kendi satırları okunur.
    return frappe.get_all(
        TABLO,
        filters={"kullanici": kullanici, "tur": tur, "hesap": hesap},
        fields=["name", "kisi_kodu", "dis_kimlik", "taban", "yazildi", "biz_actik", "birakildi"],
        order_by="creation asc, name asc",
        limit=0,
    )


def _es_yaz(tur: str, kullanici: str, hesap: str, kod: str, kimlik: str, crm: dict, dis: dict, biz_actik: bool) -> None:
    frappe.get_doc(
        {
            "doctype": TABLO,
            "kullanici": kullanici,
            "tur": tur,
            "hesap": hesap,
            "kisi_kodu": kod,
            "dis_kimlik": kimlik,
            "taban": _taban(crm, dis),
            "biz_actik": int(biz_actik),
            "yazildi": simdi() if biz_actik else None,
        }
    ).insert(ignore_permissions=True)


def _taban(crm: dict, dis: dict) -> str:
    return json_kaydi({"crm": _alanlar(crm), "dis": _alanlar(dis)})


def _es_guncelle(ad: str, alanlar: dict) -> None:
    frappe.db.set_value(TABLO, ad, alanlar, update_modified=False)


def _es_sil(ad: str) -> None:
    frappe.db.delete(TABLO, {"name": ad})


def _kesinlestir() -> None:
    """Dış servise yazılan parçayı hemen kesinleştirir. Sonraki parça hata verirse yazılan kişinin eşi kaybolmaz."""
    frappe.db.commit()


# --- Eşitleme -------------------------------------------------------------------------------


def _onbellek():
    return frappe.cache


def _anahtar(tur: str, kullanici: str, ne: str) -> str:
    return _onbellek().make_key(f"sp_rehber:{ne}:{tur}:{kullanici}")


def esitle(tur: str, kullanici: str) -> bool:
    """Kullanıcının rehberini eşitler. Aynı rehberde tek iş çalışır. İş çalıştıysa `True` döner.

    Rehber eşitlenirken yeni istek gelebilir. Çalışan iş bitince isteğe bakar ve bir kez daha eşitler.
    İş hata verirse istek işareti silinir. Yoksa sonraki değişiklik işaret eskiyene kadar iş açamaz.
    """
    onbellek, istek = _onbellek(), _anahtar(tur, kullanici, "istek")
    onbellek.set(istek, 1, ex=ISTEK_OMRU)
    calisti = False
    while onbellek.get(istek):
        kilit = onbellek.lock(_anahtar(tur, kullanici, "kilit"), timeout=KILIT_SURESI)
        if not kilit.acquire(blocking=False):
            return calisti
        try:
            onbellek.delete(istek)
            # Kilidi bırakan işin yazdığı eşler görünsün diye veritabanı yeniden okunur.
            _kesinlestir()
            calisti = _rehberi_esitle(tur, kullanici)
        except Exception:
            onbellek.delete(istek)
            raise
        finally:
            kilit.release()
    return calisti


def _rehberi_esitle(tur: str, kullanici: str) -> bool:
    if not baglanti.bagli_mi(tur, kullanici):
        return False
    if not frappe.db.get_value("User", kullanici, "enabled"):
        return _devredilenleri_sil(tur, kullanici)
    with _sahibi_olarak(kullanici):
        try:
            b = crm_baglami()
        except ApiHatasi:
            # Kullanıcının artık projesi ya da CRM rolü yoktur. Rehberine müşteri bilgisi yazılmaz.
            return _devredilenleri_sil(tur, kullanici)
        return _Esitleme(b, tur, _hesap(tur, kullanici) or hesabi_tani(tur, kullanici)).calis()


def _rehberi_oku(tur: str, kullanici: str, esler: list) -> dict[str, dict]:
    """Rehberdeki kişiler. Listede olmayan eşler sağlayıcıya ayrıca sorulur."""
    dis = {k["kimlik"]: k for k in SAGLAYICILAR[tur].oku(kullanici)}
    eksik = [es.dis_kimlik for es in esler if es.dis_kimlik not in dis and not es.birakildi]
    return {**dis, **(SAGLAYICILAR[tur].bul(kullanici, eksik) if eksik else {})}


def _kisi_kullanicinin(kod: str, kullanici: str) -> bool:
    """Silme geri alınamaz. Bu yüzden kişinin sorumlusu listeden değil tablodan okunur."""
    s = frappe.db.get_value("Contact", {"sp_kod": kod}, ["sp_sahip", "owner"], as_dict=True)
    return bool(s) and (s.sp_sahip or s.owner) == kullanici


def _devredilenleri_sil(tur: str, kullanici: str) -> bool:
    """CRM'den ayrılan kullanıcının rehberinden, başkasına geçen müşterileri siler. Rehbere başka hiçbir şey yazılmaz.

    Her zaman `False` döner: rehber eşitlenmiş sayılmaz.
    """
    hesap = _hesap(tur, kullanici)
    esler = [es for es in _esler(tur, kullanici, hesap) if es.biz_actik and not es.birakildi] if hesap else []
    giden = [es for es in esler if not _kisi_kullanicinin(es.kisi_kodu, kullanici)]
    if not giden:
        return False
    dis = _rehberi_oku(tur, kullanici, giden)
    silinecek = {es.dis_kimlik: es.name for es in giden if es.dis_kimlik in dis}
    for silinen in SAGLAYICILAR[tur].sil(kullanici, list(silinecek)) if silinecek else ():
        for kimlik in silinen:
            _es_sil(silinecek[kimlik])
        _kesinlestir()
    return False


class _HesapDegisti(Exception):
    """Kullanıcı eşitleme sürerken başka hesap bağladı. Eldeki kimlikler yeni hesapta geçersizdir."""


class _Esitleme:
    def __init__(self, b: Baglam, tur: str, hesap: str):
        self.b, self.tur, self.hesap = b, tur, hesap
        self.saglayici = SAGLAYICILAR[tur]
        self.d = Depo(b)
        self.crm = {k["kod"]: k for k in self.d.kisiler if k["_sahip"] == b.kullanici}
        self.crm_yazilir = izinler(b)["kayit_yazabilir"]
        self.disa: dict[str, tuple[dict, dict]] = {}
        self.silinecek: dict[str, str] = {}

    def calis(self) -> bool:
        """Eşitlemeyi yapar. Kullanıcı bu sırada başka hesap bağladıysa `False` döner."""
        esler = _esler(self.tur, self.b.kullanici, self.hesap)
        self.dis = _rehberi_oku(self.tur, self.b.kullanici, esler)
        esli = {es.dis_kimlik for es in esler}
        self.isaretli = {x["crm_kodu"]: x for x in self.dis.values() if x["crm_kodu"] and x["kimlik"] not in esli}
        for es in esler:
            self._es_isle(es)
        yeni = self._eslestir({es.kisi_kodu for es in esler}, {es.dis_kimlik for es in esler})
        _kesinlestir()
        return self._rehbere_yaz(yeni)

    def _taze(self, es) -> bool:
        return bool(es.yazildi) and simdi() - frappe.utils.get_datetime(es.yazildi) < YAZMA_PAYI

    def _es_isle(self, es) -> None:
        k, dis = self.crm.get(es.kisi_kodu), self.dis.get(es.dis_kimlik)
        if not k:
            if _kisi_kullanicinin(es.kisi_kodu, self.b.kullanici):
                return
            if dis and es.biz_actik and not es.birakildi:
                self.silinecek[es.dis_kimlik] = es.name
            elif dis and not es.biz_actik and dis["crm_kodu"] == es.kisi_kodu:
                # Birleşen kaydın eşi durur. Silinirse geri dönen kişi işaretten bulunur ve CRM'in açtığı kayıt sanılır.
                return
            else:
                _es_sil(es.name)
        elif es.birakildi:
            return
        elif not dis and es.kisi_kodu in self.isaretli:
            # Kullanıcı Google'da iki kaydı birleştirmiştir. Google kişiye yeni kimlik verir, işaretimiz yeni kayıtta durur.
            yeni = self.isaretli.pop(es.kisi_kodu)
            es.dis_kimlik = yeni["kimlik"]
            # Birleşen kayıt kullanıcının kendi numaralarını ve notlarını da taşır. CRM onu artık silmez.
            _es_guncelle(es.name, {"dis_kimlik": es.dis_kimlik, "biz_actik": 0})
            self._birlestir(es, k, yeni)
        elif not dis:
            if not self._taze(es):
                _es_guncelle(es.name, {"birakildi": 1})
        else:
            self._birlestir(es, k, dis)

    def _birlestir(self, es, k: dict, dis: dict) -> None:
        taban = frappe.parse_json(es.taban) or {}
        eski_crm, eski_dis = taban.get("crm") or {}, taban.get("dis") or {}
        crm, taze = _crm_kisisi(self.d, k), self._taze(es)
        disa, crme = {}, {}
        for alan in ALANLAR:
            c, x = crm[alan], dis[alan]
            if esit(alan, c, x):
                continue
            if not esit(alan, c, eski_crm.get(alan)):
                # Kurum CRM'de boşsa rehberdeki kurum silinmez.
                if c or alan in IKI_YONLU:
                    disa[alan] = c
            elif not taze and alan in IKI_YONLU and x and not esit(alan, x, eski_dis.get(alan)):
                crme[alan] = x
        yazilan = self._crme_yaz(k, crme) if crme else {}
        if yazilan is None:
            return
        yeni_crm = {**crm, **yazilan}
        if disa:
            # Eş, yazma başarılı olunca güncellenir. Yazma olmazsa sonraki eşitleme yeniden dener.
            self.disa[dis["kimlik"]] = (dis, disa)
            yeni_crm |= {alan: eski_crm.get(alan) for alan in disa}
        # Taze kayıtta rehberin eski bilgisi taban olmaz. Yoksa kullanıcının gerçek değişikliği görünmez.
        yeni_dis = eski_dis if taze else _alanlar(dis)
        yeni_taban = _taban(yeni_crm, yeni_dis)
        if yeni_taban != es.taban:
            _es_guncelle(es.name, {"taban": yeni_taban})

    def _crme_yaz(self, k: dict, degisen: dict) -> dict | None:
        """Rehberdeki değişikliği CRM kişisine yazar. Yazılan alanları döner. Geçersiz değer yazılmaz.

        Kişi bu sırada CRM'de değiştiyse ya da CRM kaydı yazamadıysa `None` döner. Sonraki eşitleme yeniden dener.
        """
        from sales_partner_core.crm.kayitlar import kisi_bilgilerini_yaz
        from sales_partner_core.crm.sema import form_semasi

        if not self.crm_yazilir:
            return {}
        gecerli = {}
        for alan, deger in degisen.items():
            temiz = _dogrula(self.d, {"ad": k["ad"], alan: deger})
            if temiz:
                gecerli[alan] = temiz[alan]
        if not gecerli:
            return {}
        frappe.db.savepoint(NOKTA)
        onceki, frappe.flags[BAYRAK] = frappe.flags.get(BAYRAK), True
        try:
            belge = frappe.get_doc("Contact", k["_ad"], for_update=True)
            if str(belge.modified) != k["surum"]:
                return None
            kisi_bilgilerini_yaz(belge, gecerli)
            belge.save()
            ad = gecerli.get("ad") or k["ad"]
            form = form_semasi("kisi-duzenle", {})["properties"]
            denetim_yaz(
                self.b,
                "kayit-degisikligi",
                f"“{ad}” adlı kişinin bilgilerini rehberinden güncelledi.",
                {"kod": k["kod"], "ad": ad},
                degisiklikler=form_farklari({alan: form[alan] for alan in gecerli}, k, gecerli),
            )
        except JobTimeoutException:
            raise
        except Exception:
            # Bilerek geniş yakalama: bir kişinin hatası öteki kişilerin eşitlemesini durdurmaz.
            if not baglanti.hatayi_kaydet(NOKTA, "Rehberdeki değişiklik CRM'e yazılamadı", f"Kişi: {k['kod']}"):
                # Önceki kişilerin yazıları da geri alındı. Eşitleme durur, sonraki eşitleme baştan okur.
                raise
            return None
        finally:
            frappe.flags[BAYRAK] = onceki
        return gecerli

    def _eslestir(self, esli_kodlar: set[str], esli_kimlikler: set[str]) -> dict[str, dict]:
        """Eşi olmayan CRM kişisini rehberde arar. Bulunmayan kişiler rehbere eklenecek kişilerdir."""
        bostakiler = [x for x in self.dis.values() if x["kimlik"] not in esli_kimlikler]
        eslesme = _Eslesme(bostakiler)
        kisiler = {kod: _crm_kisisi(self.d, k) for kod, k in self.crm.items() if kod not in esli_kodlar}
        sayac: dict[tuple, int] = {}
        for k in kisiler.values():
            for anahtar in _Eslesme.anahtarlar(k):
                sayac[anahtar] = sayac.get(anahtar, 0) + 1
        aranan = [kod for kod in kisiler if kod not in self.isaretli]
        for kod, x in (self.saglayici.isaretliler(self.b.kullanici, aranan) if aranan else {}).items():
            if x["kimlik"] not in esli_kimlikler:
                self.isaretli[kod] = x
        kullanilan: set[str] = set()
        eklenecek = {}
        for kod, k in kisiler.items():
            # Önceki iş kişiyi açmış, eşini yazamamış olabilir. Rehberdeki işaret kişiyi gösterir.
            bizim = self.isaretli.get(kod)
            bulunan = bizim or eslesme.bul(k, kullanilan, lambda a: sayac[a] == 1)
            if not bulunan or bulunan["kimlik"] in kullanilan:
                eklenecek[kod] = k
                continue
            kullanilan.add(bulunan["kimlik"])
            # Yalnız boş bilgi doldurulur. İki yandaki farklı bilgi değiştikçe eşitlenir.
            crme = {a: bulunan[a] for a in IKI_YONLU if bulunan[a] and not k[a]}
            yazilan = self._crme_yaz(self.crm[kod], crme) if crme else {}
            if yazilan is None:
                # Eş şimdi kurulursa rehberdeki bilgi eski sayılır ve CRM'e bir daha gelmez.
                continue
            disa = {a: k[a] for a in ALANLAR if k[a] and not bulunan[a]}
            yeni_crm = {**k, **yazilan}
            if disa:
                self.disa[bulunan["kimlik"]] = (bulunan, disa)
                yeni_crm |= dict.fromkeys(disa)
            _es_yaz(self.tur, self.b.kullanici, self.hesap, kod, bulunan["kimlik"], yeni_crm, bulunan, bool(bizim))
        return eklenecek

    def _rehbere_yaz(self, eklenecek: dict[str, dict]) -> bool:
        """Önce silinecek kişiler gider. Başka temsilciye geçen müşteri eski temsilcinin rehberinde kalmamalıdır.

        Bir adımın hatası öteki adımı durdurmaz. Hata en sonda verilir, eşitleme bitmiş sayılmaz.
        """
        ilk_hata = None
        for adim, isler in ((self._sil, self.silinecek), (self._degistir, self.disa), (self._ekle, eklenecek)):
            if not isler:
                continue
            try:
                self._hesap_ayni_mi()
                adim(isler)
            except _HesapDegisti:
                return False
            except JobTimeoutException:
                raise
            except Exception as hata:
                # Bilerek geniş yakalama: hata aşağıda yeniden verilir.
                if baglanti.yetki_hatasi_mi(hata):
                    raise
                ilk_hata = ilk_hata or hata
        if ilk_hata:
            raise ilk_hata
        return True

    def _hesap_ayni_mi(self) -> None:
        if _hesap(self.tur, self.b.kullanici) != self.hesap:
            raise _HesapDegisti

    def _parcalar(self, sonuclar):
        """Sağlayıcının yazdığı parçaları sırayla verir ve her parçayı kesinleştirir.

        Kullanıcı uzun yazma sırasında başka hesap bağlayabilir. O zaman parçanın eşi yazılmaz ve iş durur.
        """
        for sonuc in sonuclar:
            # Veritabanı yeniden okunur. Yoksa hesabın değiştiği görünmez.
            _kesinlestir()
            self._hesap_ayni_mi()
            yield sonuc
            _kesinlestir()

    def _sil(self, silinecek: dict[str, str]) -> None:
        for silinen in self._parcalar(self.saglayici.sil(self.b.kullanici, list(silinecek))):
            for kimlik in silinen:
                _es_sil(silinecek[kimlik])

    def _degistir(self, disa: dict[str, tuple[dict, dict]]) -> None:
        for sonuc in self._parcalar(self.saglayici.degistir(self.b.kullanici, disa)):
            for kimlik, dis in sonuc.items():
                self._yazildi(kimlik, dis)

    def _ekle(self, eklenecek: dict[str, dict]) -> None:
        belirsiz = _anahtar(self.tur, self.b.kullanici, f"belirsiz:{self.hesap}")
        onceki = _onbellek().get(belirsiz)
        if onceki and simdi() - frappe.utils.get_datetime(onceki.decode()) < YAZMA_PAYI:
            raise RehberMesgul("Önceki yazmanın yanıtı kayboldu. Kişiler rehberde görünene kadar yeni kişi açılmaz.")
        try:
            for sonuc in self._parcalar(self.saglayici.ekle(self.b.kullanici, eklenecek)):
                for kod, dis in sonuc.items():
                    if kod in eklenecek:
                        _es_yaz(self.tur, self.b.kullanici, self.hesap, kod, dis["kimlik"], eklenecek[kod], dis, True)
        except (requests.RequestException, JobTimeoutException) as hata:
            # Yanıt gelmediyse, iş süresi dolduysa ya da sunucu hatası varsa kişilerin açılıp açılmadığı bilinmez.
            yanit = getattr(hata, "response", None)
            if self.saglayici.gec_gosterir and (yanit is None or yanit.status_code >= 500):
                _onbellek().set(belirsiz, str(simdi()), ex=int(YAZMA_PAYI.total_seconds()))
            raise

    def _yazildi(self, kimlik: str, dis: dict) -> None:
        """Rehbere yazılan alanların tabanını günceller. Yanıttaki öteki farklar yeni değişikliktir, tabana girmez."""
        suzgec = {"kullanici": self.b.kullanici, "tur": self.tur, "hesap": self.hesap, "dis_kimlik": kimlik}
        es = frappe.db.get_value(TABLO, suzgec, ["name", "taban"], as_dict=True)
        if not es or kimlik not in self.disa:
            return
        taban = frappe.parse_json(es.taban)
        yazilan = self.disa[kimlik][1]
        crm, uzak = {**taban["crm"], **yazilan}, {**taban["dis"], **{alan: dis[alan] for alan in yazilan}}
        _es_guncelle(es.name, {"taban": _taban(crm, uzak), "yazildi": simdi()})


def _dogrula(d: Depo, alanlar: dict) -> dict | None:
    """Rehberdeki bilgiyi kişi formunun kuralıyla denetler. Geçersizse `None` döner. Özel alan sorulmaz."""
    from sales_partner_core.crm.kayitlar import secenekler
    from sales_partner_core.crm.sema import form_semasi, semayla_dogrula

    alanlar = {a: v for a, v in alanlar.items() if v}
    if alanlar.get("telefon"):
        # Rehber numaranın içine görünmeyen boşluk ve nokta koyabilir.
        alanlar["telefon"] = " ".join(re.sub(r"[^+0-9()\-]", " ", alanlar["telefon"]).split())
    temiz, hata = semayla_dogrula(form_semasi("kisi-duzenle", secenekler(d), {}), alanlar)
    return None if hata else temiz


# --- CRM'de kişi değişince ---------------------------------------------------------------------


def kisi_degisti(doc, method=None) -> None:
    """`Contact` kancası (`on_update`, `on_trash`). Sorumlunun ve eski sorumlunun rehberini eşitleyecek işi ister."""
    if frappe.flags.get(BAYRAK) or doc.get("user") or not doc.get("sp_kod"):
        return
    onceki = doc.get_doc_before_save() if method != "on_trash" else None
    for kullanici in {k.get("sp_sahip") or k.get("owner") for k in (doc, onceki) if k}:
        iste(kullanici)


def iste(kullanici: str | None) -> None:
    """Kullanıcının bağlı rehberleri için eşitleme ister. Bağlı rehber yoksa iş açılmaz."""
    if not kullanici:
        return
    proje = kullanicinin_projesi(kullanici)
    for tur in SAGLAYICILAR:
        if not baglanti.uygulama_adi(tur, proje) or not baglanti.bagli_mi(tur, kullanici):
            continue
        # Bir istekte yüzlerce kişi değişebilir. Örneğin dosyadan içe aktarmada. İş kayıt kesinleşince bir kez istenir.
        istenen = frappe.flags.setdefault("sp_rehber_istenen", set())
        anahtar = (tur, kullanici)
        if anahtar in istenen:
            continue
        istenen.add(anahtar)
        frappe.db.after_rollback.add(lambda a=anahtar: istenen.discard(a))
        frappe.db.after_commit.add(lambda a=anahtar: (istenen.discard(a), siraya_koy(*a)))


def siraya_koy(tur: str, kullanici: str) -> None:
    """Eşitleme işini sıraya koyar. Bekleyen istek varsa yeni iş açılmaz. Bekleyen iş bu değişikliği de okur."""
    if not _onbellek().set(_anahtar(tur, kullanici, "istek"), 1, ex=ISTEK_OMRU, nx=True):
        return
    frappe.enqueue(
        "sales_partner_core.crm.baglanti.baglantiyi_esitle", **baglanti._is_suresi(tur), tur=tur, kullanici=kullanici
    )


# --- Rehberden CRM'e kişi alma -------------------------------------------------------------------


def _bagli_tur(b: Baglam, tur: str) -> None:
    if tur not in SAGLAYICILAR:
        raise baglanti.tur_gecersiz()
    ad, durum = baglanti.TURLER[tur]["ad"], baglanti.kayit_durumu(tur, b.kullanici)["durum"]
    if durum == "hata":
        raise ApiHatasi(409, "baglanti-hatali", baglanti.calismiyor(ad))
    if durum != "bagli":
        raise ApiHatasi(409, "baglanti-yok", baglanti.bagli_degil(ad))


def _yeniler(b: Baglam, d: Depo, tur: str) -> dict[str, dict]:
    """Rehberde olup CRM'de olmayan kişiler. Adı ya da iletişim bilgisi olmayan kayıt listeye girmez."""
    try:
        hesap = _hesap(tur, b.kullanici) or hesabi_tani(tur, b.kullanici)
        rehber = SAGLAYICILAR[tur].oku(b.kullanici)
    except Exception as hata:
        # Bilerek geniş yakalama: rehber dış servistir. Kullanıcı ne yapacağını okur, ayrıntı hata kaydına yazılır.
        frappe.log_error(title="Rehber okunamadı", message=f"Tür: {tur}\n\n{frappe.get_traceback()}")
        yetki = baglanti.yetki_hatasi_mi(hata)
        if yetki:
            baglanti.hatali_yap(tur, b.kullanici)
        # Hata yanıtı yazılanları geri alır. Durum ve hata kaydı bu yüzden şimdi kesinleşir. Öncesinde yazı yoktur.
        _kesinlestir()
        if yetki:
            raise ApiHatasi(409, "baglanti-hatali", baglanti.calismiyor(baglanti.TURLER[tur]["ad"])) from hata
        raise ApiHatasi(502, "rehber-okunamadi", "Rehberiniz şu anda okunamadı. Biraz sonra yeniden deneyin.") from hata
    esli = {es.dis_kimlik for es in _esler(tur, b.kullanici, hesap) if not es.birakildi}
    kayitli = {a for k in (*d.kisiler, *d.adaylar) for a in _Eslesme.anahtarlar(k)}
    return {
        k["kimlik"]: k
        for k in rehber
        if k["ad"] and k["kimlik"] not in esli and _Eslesme.anahtarlar(k) and not kayitli.intersection(_Eslesme.anahtarlar(k))
    }


def yeni_kisiler(b: Baglam, tur: str) -> dict:
    """`GET /crm/rehber/{tur}`. Rehberde olup CRM'de olmayan kişiler. Liste saklanmaz."""
    from sales_partner_core.bicim import tr_anahtar

    _bagli_tur(b, tur)
    kisiler = sorted(_yeniler(b, Depo(b), tur).values(), key=lambda k: (tr_anahtar(k["ad"]), k["kimlik"]))
    return {
        "kisiler": [{alan: k[alan] for alan in ("kimlik", *ALANLAR)} for k in kisiler],
        "cumle": f"Rehberinizde CRM'de olmayan {len(kisiler)} kişi var." if kisiler else "Rehberinizdeki kişilerin hepsi CRM'de var.",
        "secim_siniri": EKLEME_SINIRI,
    }


def kisileri_al(b: Baglam, tur: str, govde) -> dict:
    """`POST /crm/rehber/{tur}`. Seçilen kişileri CRM'e ekler ve rehberdeki kaydıyla eşler.

    Bilgi istekten değil yeniden rehberden okunur. İstek yalnız kişinin kimliğini taşır.
    """
    yazma_izni(b, "kayit")
    kimlikler = govde.get("kimlikler") if isinstance(govde, dict) else None
    if not isinstance(kimlikler, list) or not kimlikler or not all(isinstance(k, str) and k for k in kimlikler):
        raise ApiHatasi(400, "alan-eksik", "En az bir kişi seçin.")
    if len(kimlikler) > EKLEME_SINIRI:
        raise ApiHatasi(400, "cok-kisi", f"Bir seferde en çok {EKLEME_SINIRI} kişi ekleyebilirsiniz.")
    _bagli_tur(b, tur)
    # Kullanıcı düğmeye iki sekmede birden basabilir. İkinci istek birincinin eklediği kişiyi görmelidir.
    kilit = _onbellek().lock(_anahtar(tur, b.kullanici, "alma"), timeout=ALMA_KILIDI)
    if not kilit.acquire(blocking=True, blocking_timeout=ALMA_BEKLEMESI):
        raise ApiHatasi(409, "islem-suruyor", "Kişiler şu anda ekleniyor. Biraz sonra yeniden deneyin.")
    try:
        _kesinlestir()
        sonuc = _secilenleri_ekle(b, tur, kimlikler)
        _kesinlestir()
        return sonuc
    finally:
        kilit.release()


def _secilenleri_ekle(b: Baglam, tur: str, kimlikler: list[str]) -> dict:
    from sales_partner_core.crm.aktarim import kisi_ac, sade_ad

    d = Depo(b)
    yeniler, hesap = _yeniler(b, d, tur), _hesap(tur, b.kullanici)
    kurumlar = {sade_ad(k["ad"]): k["_ad"] for k in d.kurumlar if k["_sahip"] == b.kullanici}
    eklenen, atlanan, goruldu = 0, [], set()
    for kimlik in dict.fromkeys(kimlikler):
        dis = yeniler.get(kimlik)
        if not dis:
            continue
        if goruldu.intersection(_Eslesme.anahtarlar(dis)):
            atlanan.append({"ad": dis["ad"], "neden": "Aynı numara ya da e-posta başka bir kişide var."})
            continue
        temiz = _dogrula(d, {a: dis[a] for a in IKI_YONLU})
        if not temiz:
            atlanan.append({"ad": dis["ad"], "neden": "Telefon ya da e-posta geçerli değil. Rehberinizde düzeltin."})
            continue
        goruldu.update(_Eslesme.anahtarlar(dis))
        belge = kisi_ac(d, {**temiz, "_kurum": kurumlar.get(sade_ad(dis["kurum"] or ""))}, b.kullanici)
        _birakilani_sil(tur, b.kullanici, hesap, kimlik)
        crm = {**dict.fromkeys(ALANLAR), **temiz, "kurum": dis["kurum"] if belge.company_name else None}
        _es_yaz(tur, b.kullanici, hesap, belge.sp_kod, kimlik, crm, dis, False)
        denetim_yaz(b, "kayit-ekleme", f"“{temiz['ad']}” adlı kişiyi rehberinden ekledi.", {"kod": belge.sp_kod, "ad": temiz["ad"]})
        eklenen += 1
    return {"eklenen": eklenen, "atlanan": atlanan, "cumle": f"{eklenen} kişi CRM'e eklendi." if eklenen else "Yeni kişi eklenmedi."}


def _birakilani_sil(tur: str, kullanici: str, hesap: str, kimlik: str) -> None:
    """Kullanıcının seçtiği kaydın eski, bırakılmış eşini siler."""
    frappe.db.delete(TABLO, {"kullanici": kullanici, "tur": tur, "hesap": hesap, "dis_kimlik": kimlik})


# --- Kişi kartı: bağlantı kurmadan telefona kaydetme ----------------------------------------------


def _kart(kisi: dict) -> str:
    """Kişinin vCard 3.0 kartı (RFC 2426). iPhone, Android, Mac ve Windows bu biçimi açar."""
    from sales_partner_core.crm.kayitlar import ad_bol

    ilk, soyad = ad_bol(kisi["ad"])
    satirlar = ["BEGIN:VCARD", "VERSION:3.0", f"N:{_kacir(soyad or '')};{_kacir(ilk)};;;", f"FN:{_kacir(kisi['ad'])}"]
    for alan, baslik in (("kurum", "ORG"), ("unvan", "TITLE"), ("telefon", "TEL;TYPE=CELL"), ("eposta", "EMAIL;TYPE=INTERNET")):
        if kisi[alan]:
            satirlar.append(f"{baslik}:{_kacir(kisi[alan])}")
    return "".join(_katla(s) + "\r\n" for s in (*satirlar, "END:VCARD"))


def kisi_karti(b: Baglam, kod: str) -> dict:
    """`GET /crm/kisiler/{kod}/kart`. Kullanıcı kişiyi görebiliyorsa kartını indirir."""
    from sales_partner_core.crm.kayitlar import bul_ya_da_404

    d = Depo(b)
    k = bul_ya_da_404(d, "kisi", kod)
    return {"dosya_adi": f"{kod}.vcf", "kisi_sayisi": 1, "icerik": _kart(_crm_kisisi(d, k))}


def kisi_kartlari(b: Baglam) -> dict:
    """`GET /crm/rehber/kart`. Kullanıcının sorumlu olduğu bütün kişiler tek dosyadadır."""
    from sales_partner_core.bicim import tr_anahtar

    d = Depo(b)
    kisiler = [_crm_kisisi(d, k) for k in d.kisiler if k["_sahip"] == b.kullanici]
    kisiler.sort(key=lambda k: tr_anahtar(k["ad"]))
    return {"dosya_adi": "crm-kisileri.vcf", "kisi_sayisi": len(kisiler), "icerik": "".join(_kart(k) for k in kisiler)}
