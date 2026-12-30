"""Bir isteğin gördüğü CRM kayıtları.

`Depo` kayıtları Frappe CRM tablolarından okur ve sözleşmenin diline çevirir.
Okuma `frappe.get_list` ile yapılır. Böylece Frappe CRM'in satır izinleri de uygulanır.
Sonra sözleşmenin kuralı uygulanır: ortak yalnız sorumlusu olduğu kaydı görür.
Depoda yalnız görülebilen kayıtlar durur. Depoda olmayan kayıt 404 döner.

Her liste ilk istendiğinde bir kez okunur. Döngüde kayıt başına sorgu yapılmaz.
"""

import datetime
import html
import re
from functools import cached_property
from zoneinfo import ZoneInfo

import frappe
from pypika import Order

from sales_partner_core.baglam import Baglam

# `tr_anahtar` bu dosyadan da alınır: liste dosyaları sıralama anahtarını depoyla birlikte ister.
from sales_partner_core.bicim import kucuk, tr_anahtar  # noqa: F401
from sales_partner_core.crm import bolge, durum_gruplari, sabitler, segment, segment_sutunlari
from sales_partner_core.crm.sabitler import ASAMALAR, GORUSME_TURLERI, KAYIT_TURLERI, TABLOLAR
from sales_partner_core.crm.yetki import Kisiler

SIRKET_EKI = re.compile(r"(^|\s)(a\.?\s?ş\.?|ltd\.?\s?şti\.?)(?=\s|$)")
BELIRTILMEDI = "Belirtilmedi"
# Eşlemesi olmayan Frappe CRM durumunun kodu, durumun türünden bulunur.
ADAY_DURUMU_TURDEN = {"Open": "yeni", "Ongoing": "gorusuluyor", "On Hold": "gorusuluyor", "Won": "uygun", "Lost": "kayip"}
# Sözleşmede kaynak beş koddan biridir. Frappe CRM'de başka kaynaklar da vardır.
# Eşlemesi olmayan ya da boş kaynak "Diğer" görünür. Frappe CRM kaydındaki kaynak değişmez.
VARSAYILAN_KAYNAK = "diger"


def bugun() -> str:
    """Bugünün günü. `sp_bugun` site ayarı doluysa o gün kullanılır.

    Ayar tanıtım ve test içindir. Örnek veri 18 Kasım 2026 gününe göre yazılmıştır.
    """
    ayar = frappe.conf.get("sp_bugun")
    if not ayar and frappe.conf.get("sp_simdi"):
        # `sp_simdi` tek başına yazıldıysa gün de o zamandan okunur. Böylece gün ve saat çelişmez.
        return str(frappe.conf.get("sp_simdi"))[:10]
    return str(ayar or frappe.utils.today())


def simdi() -> datetime.datetime:
    """Şu an. Destek taleplerinin çözüm süresi bu zamana göre hesaplanır.

    `sp_simdi` site ayarı doluysa o zaman kullanılır. Örnek: "2026-11-18 10:00:00".
    Ayar yoksa ve `sp_bugun` doluysa gün `sp_bugun` günüdür, saat sunucunun o anki saatidir.
    İki ayar da yoksa sunucunun gerçek zamanı kullanılır. Ayarlar tanıtım ve test içindir.
    """
    ayar = frappe.conf.get("sp_simdi")
    if ayar:
        return frappe.utils.get_datetime(str(ayar)).replace(microsecond=0)
    gercek = frappe.utils.now_datetime().replace(microsecond=0)
    gun_ayari = frappe.conf.get("sp_bugun")
    if gun_ayari:
        return datetime.datetime.combine(frappe.utils.getdate(str(gun_ayari)), gercek.time())
    return gercek


def sade(deger) -> str:
    """Karşılaştırma için sadeleştirir: küçük harf, boşluksuz, şirket eki ve noktalama olmadan."""
    metin = SIRKET_EKI.sub(" ", kucuk(deger or ""))
    return "".join(harf for harf in metin if harf.isalnum() or harf in "@+")


def gun(deger) -> str | None:
    return str(deger)[:10] if deger else None


def duz_metin(icerik) -> str:
    """Frappe CRM notu HTML saklayabilir. Sözleşmede not düz metindir."""
    return html.unescape(frappe.utils.strip_html(icerik or "")).strip()


def eski_destek(s) -> bool:
    """Eski sürüm destek olayını "not" türüyle ve `destek-` önekli işaretle yazdı. O satırlar "destek" okunur."""
    return s.tur == "not" and (s.ek or "").startswith("destek-")


def zaman_metni(zaman) -> str:
    """Zamanı saat dilimiyle yazar: 2026-11-18T09:00:00+03:00."""
    zaman = frappe.utils.get_datetime(zaman)
    return zaman.replace(tzinfo=ZoneInfo(frappe.utils.get_system_timezone())).isoformat(timespec="seconds")


class Depo:
    # Sayfa deposu yalnız seçilen adayları okur. Orada aday listesi zaten kısadır.
    _kisa_liste = False

    def __init__(self, b: Baglam):
        self.b = b
        self.kisi_rehberi = Kisiler(b)
        self.bugun = bugun()

    def _oku(self, tablo: str, sahip_alani: str | None = None, **girdiler) -> list:
        """Kayıtları okur. Olağan yol `frappe.get_list` yoludur. Frappe izinleri orada uygulanır.

        Ağ liderinin ekibi varsa okuma `frappe.get_all` ile yapılır. Frappe CRM satış kullanıcısına
        yalnız kendi kaydını verir, ekip üyesinin kaydını vermez. Sözleşme ise ağ liderine ekibini gösterir.
        Bu yüzden kapsamı burada sunucu kurar: sorumlu, liderin kendisi ya da ekibindeki bir üyedir.
        Hedef küme kullanıcıdan gelmez, `Sales Team` kaydından gelir.
        """
        ekip = self.kisi_rehberi.ekip
        if not ekip:
            return frappe.get_list(tablo, **girdiler)
        if sahip_alani:
            girdiler["filters"] = {**girdiler.get("filters", {}), sahip_alani: ("in", [self.b.kullanici, *ekip])}
        return frappe.get_all(tablo, **girdiler)

    def _kayitlari_oku(self, tablo: str, sahip_alani: str | None, fields: list[str], filters: dict) -> list:
        """Bir listenin kayıtlarını açılış sırasıyla okur. En çok `KAYIT_SINIRI` kayıt döner.

        Sınır aşılırsa en yeni kayıtlar kalır, en eski kayıtlar düşer. Bu yüzden okuma yeniden eskiye yapılır.
        Sonra sıra çevrilir: çağıranlar kayıtları açılış sırasıyla bekler.
        Böylece yeni açılan kayıt hep görünür. Eski kod en eski kayıtları bırakıyordu.
        """
        satirlar = self._oku(
            tablo,
            sahip_alani,
            fields=fields,
            filters=self._suzgec(tablo, filters),
            order_by="creation desc, name desc",
            limit=sabitler.KAYIT_SINIRI,
        )
        satirlar.reverse()
        return satirlar

    def _suzgec(self, tablo: str, filters: dict) -> dict:
        """Tablonun okuma süzgeci. Bu depo süzgeci değiştirmez: bütün görünen kayıtları okur.

        Sayfa deposu (`liste_sayfalari.SayfaDeposu`) süzgeci daraltır: yalnız istenen sayfanın kayıtlarını okur.
        """
        return filters

    @staticmethod
    def _ozel_oku(ham) -> dict:
        from sales_partner_core.crm.ozel_alan import degerleri_oku

        return degerleri_oku(ham)

    @cached_property
    def _kart_haritasi(self) -> dict[tuple[str, str], dict[str, dict]]:
        """(tablo, kayıt adı) -> kartın kimliği -> kart. Bir liste için tek sorgu çalışır.

        Sistem işi: `SP CRM Ek` iç tablodur. Kart yalnız depodan gelen kaydın satırına yazılır.
        O kaydı görme kuralı depoda uygulanmıştır.
        """
        sonuc: dict[tuple[str, str], dict[str, dict]] = {}
        for s in frappe.get_all(
            "SP CRM Ek",
            filters=self._suzgec("SP CRM Ek", {"kartvizit": 1}),
            fields=["name", "belge_turu", "belge_adi", "kart_kimligi", "kart_yuzu", "kart_ana", "kart_kisi"],
            order_by="creation asc, name asc",
            limit=0,
        ):
            kartlar = sonuc.setdefault((s.belge_turu, s.belge_adi), {})
            kart = kartlar.setdefault(s.kart_kimligi, {"ana": bool(s.kart_ana), "kisi": s.kart_kisi, "yuzler": {}})
            kart["yuzler"].setdefault(s.kart_yuzu, s.name)
        return sonuc

    @cached_property
    def _karttaki_kisiler(self) -> dict[str, dict]:
        """Kartı olan kişilerin adı ve kodu. Göremediği kişinin kodu kullanıcıya gitmez."""
        adlar = {k["kisi"] for kartlar in self._kart_haritasi.values() for k in kartlar.values() if k["kisi"]}
        if not adlar:
            return {}
        alanlar = ["name", "sp_kod", "full_name", "sp_sahip", "owner"]
        return {
            s.name: {
                "kod": s.sp_kod if self.kisi_rehberi.gorebilir(s.sp_sahip or s.owner) else None,
                "ad": s.full_name or s.name,
                "ana": False,
            }
            for s in frappe.get_all("Contact", filters={"name": ("in", sorted(adlar))}, fields=alanlar, limit=0)
        }

    def kartvizitler(self, tablo: str, ad: str, ana_adi: str | None = None) -> list[dict]:
        """Kaydın kartları. İlk eklenen kart önce gelir. Kartın ön yüzü arka yüzünden önce gelir.

        `ana_adi` adayın adıdır. Kişisi bilinmeyen kartın `kisi` alanı boştur.
        """
        return [
            {
                "kimlik": kimlik,
                "kisi": {"kod": None, "ad": ana_adi or "", "ana": True} if kart["ana"] else self._karttaki_kisiler.get(kart["kisi"]),
                "yuzler": [{"kod": kart["yuzler"][yuz], "yuz": yuz} for yuz in ("on", "arka") if yuz in kart["yuzler"]],
            }
            for kimlik, kart in self._kart_haritasi.get((tablo, ad), {}).items()
        ]

    # --- Eşlemeler -----------------------------------------------------------

    def _eslesme(self, tablo: str, alanlar: list[str]) -> list:
        return frappe.get_list(tablo, fields=["name", "sp_kod", *alanlar], limit=500, order_by="name asc")

    @cached_property
    def asama_kayitlari(self) -> list:
        return self._eslesme("CRM Deal Status", ["type", "position", "probability"])

    @cached_property
    def asamalar(self) -> list[dict]:
        """Sözleşmedeki beş aşama. Açıklık ve olasılık eşleşen Frappe CRM aşamasından okunur."""
        kayitlar = {k.sp_kod: k for k in self.asama_kayitlari if k.sp_kod}
        sonuc = []
        for a in ASAMALAR:
            kayit = kayitlar.get(a["kod"])
            kapali = a["kod"] in ("kazanildi", "kaybedildi")
            olasilik = float(kayit.probability or 0) / 100 if kayit else (1.0 if a["kod"] == "kazanildi" else 0.0)
            sonuc.append(
                {
                    **a,
                    "acik": (kayit.type not in ("Won", "Lost")) if kayit else not kapali,
                    "olasilik": round(olasilik, 4),
                    "_ad": kayit.name if kayit else None,
                }
            )
        return sonuc

    @cached_property
    def asama_haritasi(self) -> dict[str, dict]:
        return {a["kod"]: a for a in self.asamalar}

    @cached_property
    def _asama_kodu(self) -> dict[str, str]:
        """Frappe CRM aşaması -> sözleşme kodu. Eşlemesi olmayan aşama en yakın önceki aşamaya düşer."""
        eslesen = sorted((k for k in self.asama_kayitlari if k.sp_kod), key=lambda k: k.position or 0)
        sonuc = {}
        for k in self.asama_kayitlari:
            if k.sp_kod:
                sonuc[k.name] = k.sp_kod
            elif k.type == "Won":
                sonuc[k.name] = "kazanildi"
            elif k.type == "Lost":
                sonuc[k.name] = "kaybedildi"
            else:
                onceki = [e for e in eslesen if e.type not in ("Won", "Lost") and (e.position or 0) <= (k.position or 0)]
                sonuc[k.name] = onceki[-1].sp_kod if onceki else "gorusme"
        return sonuc

    @cached_property
    def aday_durum_kayitlari(self) -> list:
        return self._eslesme("CRM Lead Status", ["type", "position"])

    @cached_property
    def _aday_durum_kodu(self) -> dict[str, str]:
        """Frappe CRM aday durumu -> sözleşme kodu.

        Eşlemesi olmayan durumun kodu türünden bulunur. Frappe CRM'in bazı sürümlerinde aday durumunun türü yoktur.
        O zaman durum, sırada kendinden önce gelen eşlenmiş duruma düşer. Örnek: "Nurture" görüşülüyor sayılır.
        """
        eslesen = sorted((k for k in self.aday_durum_kayitlari if k.sp_kod), key=lambda k: k.position or 0)
        sonuc = {}
        for k in self.aday_durum_kayitlari:
            kod = k.sp_kod or ADAY_DURUMU_TURDEN.get(k.get("type"))
            if not kod:
                # Dönüşme durumla değil `converted` alanıyla belirlenir. Bu yüzden "donustu" komşu sayılmaz.
                onceki = [
                    e for e in eslesen if e.sp_kod != "donustu" and (e.position or 0) <= (k.position or 0)
                ]
                kod = onceki[-1].sp_kod if onceki else "yeni"
            sonuc[k.name] = kod
        return sonuc

    @cached_property
    def kaynak_kayitlari(self) -> list:
        return self._eslesme("CRM Lead Source", [])

    @cached_property
    def kayip_nedeni_kayitlari(self) -> list:
        return self._eslesme("CRM Lost Reason", [])

    def frappe_adi(self, kayitlar: list, kod: str) -> str | None:
        """Sözleşme kodunun bağlı olduğu Frappe CRM kaydı."""
        return next((k.name for k in kayitlar if k.sp_kod == kod), None)

    # --- Kayıtlar ------------------------------------------------------------

    @cached_property
    def ozel_gruplari(self) -> dict[str, list[dict]]:
        """Form -> o formda açık olan özel alanların tanımları. Formlar: aday, fırsat, kurum ve kişi."""
        from sales_partner_core.crm import ozel_alan

        etkin = ozel_alan.etkin_tanimlar(self.b.proje)
        return {hedef: [t for t in etkin if t["hedef"] == hedef] for hedef in ozel_alan.HEDEF_ADLARI}

    @cached_property
    def ozel_alanlar(self) -> list[dict]:
        """Aday formunda açık olan özel alanların tanımları."""
        return self.ozel_gruplari["aday"]

    @cached_property
    def adaylar(self) -> list[dict]:
        """Görülebilen bütün adaylar. On binlerce kayıt olabilir: tek kayıt için `bul`, bağlı kayıtlar için `_bagli` kullanılır."""
        return self._adaylari_oku({})

    def _adaylar_okundu(self) -> bool:
        return self._kisa_liste or "adaylar" in self.__dict__

    def _adaylari_oku(self, suzgec: dict) -> list[dict]:
        durumlar = self._aday_durum_kodu
        kaynaklar = {k.name: k.sp_kod for k in self.kaynak_kayitlari if k.sp_kod}
        from sales_partner_core.crm.ozel_alan import degerleri_oku

        satirlar = self._kayitlari_oku(
            "CRM Lead",
            "lead_owner",
            fields=[
                "name", "sp_kod", "lead_name", "organization", "mobile_no", "email", "source", "status",
                "converted", "lead_owner", "creation", "modified", "sp_son_temas", "sp_ihtiyac", "sp_ozel",
                "job_title", "phone", *segment_sutunlari.mevcut("CRM Lead", ("sp_kurum_adi", *segment.SUTUNLAR)), "sp_sehir", "sp_ilce", "sp_is_merkezi",
                *(f"sp_{ad}" for ad in durum_gruplari.SAKLANANLAR),
            ],
            filters={"sp_kod": ("is", "set"), **suzgec},
        )
        sonuc = []
        for s in satirlar:
            if not self.kisi_rehberi.gorebilir(s.lead_owner):
                continue
            durum = "donustu" if s.converted else durumlar.get(s.status, "yeni")
            sonuc.append(
                {
                    "_ad": s.name,
                    "_sahip": s.lead_owner,
                    "kod": s.sp_kod,
                    "ad": s.lead_name or "",
                    "kurum_adi": s.organization or s.get("sp_kurum_adi") or "",
                    "telefon": s.mobile_no or s.phone or None,
                    "eposta": s.email or None,
                    "kaynak": kaynaklar.get(s.source, VARSAYILAN_KAYNAK),
                    "durum": durum,
                    **durum_gruplari.satir(self.b.proje, durum, durum_gruplari.ham(s)),
                    "sahip_kodu": self.kisi_rehberi.kod(s.lead_owner),
                    "kayit_tarihi": gun(s.creation),
                    "son_temas_tarihi": gun(s.sp_son_temas),
                    "ihtiyac": s.sp_ihtiyac or None,
                    **segment.gorunen_alanlar(s),
                    **bolge.oku(s),
                    "ozel": degerleri_oku(s.sp_ozel),
                    "surum": str(s.modified),
                }
            )
        return sonuc

    @cached_property
    def _butun_kurumlar(self) -> list:
        # Kurum ve kişi `frappe.get_list` ile okunur: ağ liderinin ekibi bu iki tabloda Frappe izniyle zaten görünür.
        satirlar = frappe.get_list(
            "CRM Organization",
            fields=[
                "name", "sp_kod", "organization_name", "industry", *segment_sutunlari.mevcut("CRM Organization", segment.SUTUNLAR),
                "sp_sehir", "sp_ilce", "sp_is_merkezi", "sp_sahip", "sp_ust_kurum",
                "owner", "modified", "sp_ozel",
            ],
            filters=self._suzgec("CRM Organization", {"sp_kod": ("is", "set")}),
            order_by="creation desc, name desc",
            limit=sabitler.KAYIT_SINIRI,
        )
        satirlar.reverse()
        return satirlar

    @cached_property
    def kurum_kodlari(self) -> dict[str, str]:
        """Kurumun Frappe adı -> kodu. Görülemeyen kurumun kodu da buradadır, adı değildir."""
        return {s.name: s.sp_kod for s in self._butun_kurumlar}

    @cached_property
    def ust_kurumlar(self) -> dict[str, str | None]:
        """Kurumun Frappe adı -> üst kurumunun Frappe adı. Döngü denetimi bütün kurumlara bakar."""
        return {s.name: s.sp_ust_kurum or None for s in self._butun_kurumlar}

    @cached_property
    def kurumlar(self) -> list[dict]:
        sonuc = []
        for s in self._butun_kurumlar:
            sahip = s.sp_sahip or s.owner
            if not self.kisi_rehberi.gorebilir(sahip):
                continue
            sonuc.append(
                {
                    "_ad": s.name,
                    "_sahip": sahip,
                    "_ust": s.sp_ust_kurum or None,
                    "kod": s.sp_kod,
                    "ad": s.organization_name or s.name,
                    "sektor": s.industry or BELIRTILMEDI,
                    **bolge.oku(s),
                    "sehir": bolge.sehir_yaz(s.sp_sehir) or BELIRTILMEDI,
                    "surum": str(s.modified),
                    # Düzenleme formu boş alanı "Belirtilmedi" diye açmaz. Ham değerler ayrıca tutulur.
                    "_sektor": s.industry or None,
                    "_segment": segment.oku(s),
                    "_sehir": bolge.sehir_yaz(s.sp_sehir),
                    "_ozel": self._ozel_oku(s.sp_ozel),
                }
            )
        return sonuc

    @cached_property
    def _butun_kisiler(self) -> list:
        satirlar = frappe.get_list(
            "Contact",
            fields=[
                "name", "sp_kod", "full_name", "designation", "company_name", "mobile_no", "phone", "status",
                *segment_sutunlari.mevcut("Contact", (*segment.SUTUNLAR, *bolge.ALANLAR.values())), "email_id", "sp_sahip", "owner", "modified", "sp_ozel",
            ],
            # Kullanıcı hesabının kendi kişi kartı CRM kişisi sayılmaz.
            filters=self._suzgec("Contact", {"sp_kod": ("is", "set"), "user": ("is", "not set")}),
            order_by="creation desc, name desc",
            limit=sabitler.KAYIT_SINIRI,
        )
        satirlar.reverse()
        return satirlar

    @cached_property
    def kisi_kodlari(self) -> dict[str, str]:
        return {s.name: s.sp_kod for s in self._butun_kisiler}

    @cached_property
    def kisiler(self) -> list[dict]:
        sonuc = []
        for s in self._butun_kisiler:
            sahip = s.sp_sahip or s.owner
            if not self.kisi_rehberi.gorebilir(sahip):
                continue
            sonuc.append(
                {
                    "_ad": s.name,
                    "_sahip": sahip,
                    "kod": s.sp_kod,
                    "ad": s.full_name or s.name,
                    **segment.gorunen_alanlar(s),
                    **bolge.oku(s),
                    "durum": {"Open": "Açık", "Passive": "Pasif", "Replied": "Yanıtlandı"}.get(s.status, s.status or None),
                    "_telefonlar": (s.mobile_no, s.phone),
                    "kurum_kodu": self.kurum_kodlari.get(s.company_name) if s.company_name else None,
                    "telefon": s.mobile_no or s.phone or None,
                    "eposta": s.email_id or None,
                    "surum": str(s.modified),
                    "_ozel": self._ozel_oku(s.sp_ozel),
                }
            )
        return sonuc

    @cached_property
    def kisi_adaylari(self):
        """Yalnız listede görülebilen adaylardan bilgi alır. Kişi belgesine yazmaz."""
        return self.kisi_adaylarini_bul(self.kisiler)

    def kisi_adaylarini_bul(self, liste):
        """Satır ve arama dizini aynı izinlerle aynı adayları bulur."""
        anahtarlar = ("sp_tel1", "sp_tel2", "sp_eposta_anahtari")
        if not frappe.has_permission("CRM Lead", "read") or segment_sutunlari.mevcut("CRM Lead", anahtarlar) != anahtarlar:
            return {}
        from sales_partner_core.crm.ozet_sorgulari import Kapsam

        t, kapsam = Kapsam(self).kayit("CRM Lead")
        adaylar = []
        for i in range(0, len(liste), 500):
            kisiler = liste[i : i + 500]
            tel = sorted({n for k in kisiler for v in k["_telefonlar"] if (n := segment.tel_anahtar(v))})
            posta = sorted({segment.posta_anahtari(k["eposta"]) for k in kisiler if k["eposta"]})
            if not tel and not posta:
                continue
            kosul = (t.sp_tel1.isin(tel) | t.sp_tel2.isin(tel)) if tel else None
            if posta:
                e = t.sp_eposta_anahtari.isin(posta)
                kosul = kosul | e if tel else e
            sutunlar = segment_sutunlari.mevcut("CRM Lead", ("sp_kurum_adi", *segment.SUTUNLAR, *bolge.ALANLAR.values()))
            sorgu = (
                frappe.qb.from_(t)
                .select(
                    t.name,
                    t.organization,
                    t.job_title,
                    t.sp_tel1,
                    t.sp_tel2,
                    t.sp_eposta_anahtari,
                    *(t[a] for a in sutunlar),
                )
                .where(kapsam & kosul)
            )
            bulunanlar = sorgu.run(as_dict=True)
            if bulunanlar and not self.kisi_rehberi.ekip:
                # Proje koşuluna ek olarak Frappe belge izinlerini de uygula.
                izinli = set(
                    frappe.get_list("CRM Lead", filters={"name": ("in", [aday.name for aday in bulunanlar])}, pluck="name", limit=0)
                )
                bulunanlar = [aday for aday in bulunanlar if aday.name in izinli]
            adaylar.extend(bulunanlar)
        return segment.eslesmeler(liste, adaylar)

    @cached_property
    def firsatlar(self) -> list[dict]:
        nedenler = {k.name: k.sp_kod for k in self.kayip_nedeni_kayitlari if k.sp_kod}
        satirlar = self._kayitlari_oku(
            "CRM Deal",
            "deal_owner",
            fields=[
                "name", "sp_kod", "sp_ad", "organization", "lead_name", "deal_value", "status",
                "expected_closure_date", "deal_owner", "creation", "modified", "sp_ihtiyac", "lost_reason",
                "sp_ozel",
            ],
            filters={"sp_kod": ("is", "set")},
        )
        satirlar = [s for s in satirlar if self.kisi_rehberi.gorebilir(s.deal_owner)]
        ilk_kisi: dict[str, str] = {}
        if satirlar:
            # Alt tablo satırları ana kayıtla birlikte okunur. Ana kayıtlar izin denetiminden geçti.
            baglar = frappe.get_all(
                "CRM Contacts",
                filters={"parenttype": "CRM Deal", "parent": ("in", [s.name for s in satirlar])},
                fields=["parent", "contact", "is_primary"],
                order_by="is_primary desc, idx asc",
                limit=sabitler.KAYIT_SINIRI * 5,
            )
            for bag in baglar:
                ilk_kisi.setdefault(bag.parent, bag.contact)
        sonuc = []
        for s in satirlar:
            kapali_neden = nedenler.get(s.lost_reason) if s.lost_reason else None
            sonuc.append(
                {
                    "_ad": s.name,
                    "_sahip": s.deal_owner,
                    "_kurum": s.organization,
                    "_kisi": ilk_kisi.get(s.name),
                    "kod": s.sp_kod,
                    "ad": s.sp_ad or s.organization or s.lead_name or s.sp_kod,
                    "kurum_kodu": self.kurum_kodlari.get(s.organization, "") if s.organization else "",
                    "kisi_kodu": self.kisi_kodlari.get(ilk_kisi.get(s.name)),
                    "tutar": float(s.deal_value or 0),
                    "asama": self._asama_kodu.get(s.status, "gorusme"),
                    "beklenen_kapanis": gun(s.expected_closure_date),
                    "sahip_kodu": self.kisi_rehberi.kod(s.deal_owner),
                    "kayit_tarihi": gun(s.creation),
                    "ihtiyac": s.sp_ihtiyac or None,
                    "kayip_nedeni": kapali_neden or ("diger" if s.lost_reason else None),
                    "surum": str(s.modified),
                    "_ozel": self._ozel_oku(s.sp_ozel),
                }
            )
        return sonuc

    # --- Bağlı kayıtlar --------------------------------------------------------

    def liste(self, tur: str) -> list[dict]:
        # Yalnız istenen liste okunur.
        return getattr(self, {"aday": "adaylar", "firsat": "firsatlar", "kisi": "kisiler", "kurum": "kurumlar"}[tur])

    @cached_property
    def _adaysiz(self) -> dict[tuple[str, str], dict]:
        """(Frappe tablosu, kayıt adı) -> görülebilen fırsat, kişi ve kurum."""
        return {(TABLOLAR[tur], k["_ad"]): {**k, "_tur": tur} for tur in TABLOLAR if tur != "aday" for k in self.liste(tur)}

    @cached_property
    def _addan(self) -> dict[tuple[str, str], dict]:
        """(Frappe tablosu, kayıt adı) -> görülebilen kayıt. Bütün aday listesini okur."""
        return self.adaylarla(self.adaylar)

    def adaylarla(self, adaylar: list[dict]) -> dict[tuple[str, str], dict]:
        """`_addan` ile aynı dizin. İçinde yalnız verilen adaylar vardır."""
        return {**{(TABLOLAR["aday"], k["_ad"]): {**k, "_tur": "aday"} for k in adaylar}, **self._adaysiz}

    def aday_sec(self, adlar: set[str], adresler: set[str]) -> list[dict] | None:
        """Adı ya da e-posta adresi verilen adaylar. Aday listesi zaten okunduysa `None` döner.

        Adresle bulunanlar önce gelir ve kendi aralarında listedeki sırayla durur.
        """
        if self._adaylar_okundu():
            return None
        adresten = self._adaylari_oku({"email": ("in", sorted(adresler))}) if adresler else []
        kalan = adlar - {a["_ad"] for a in adresten}
        return adresten + (self._adaylari_oku({"name": ("in", sorted(kalan))}) if kalan else [])

    def adindan(self, tablo: str, ad: str) -> dict | None:
        """Görülebilen kaydı Frappe adıyla bulur."""
        return next((kayit for _, kayit in self._bagli([{"tablo": tablo, "ad": ad}], "tablo", "ad")), None)

    def bul(self, tur: str, kod) -> dict | None:
        """Görülebilen kaydı koduyla bulur. Kayıt yoksa ya da görülemiyorsa `None` döner."""
        if tur not in TABLOLAR:
            return None
        if tur == "aday" and not self._adaylar_okundu():
            return self._aday_bul(kod)
        return next((k for k in self.liste(tur) if k["kod"] == kod), None)

    def _aday_bul(self, kod) -> dict | None:
        """Tek adayı okur. Görme kuralı listeyle aynıdır. Veritabanı büyük küçük harf ayırmaz, bu yüzden kod yeniden karşılaştırılır."""
        if not isinstance(kod, str) or not kod:
            return None
        if kod not in self._bulunan_adaylar:
            self._bulunan_adaylar[kod] = next((a for a in self._adaylari_oku({"sp_kod": kod}) if a["kod"] == kod), None)
        return self._bulunan_adaylar[kod]

    @cached_property
    def _bulunan_adaylar(self) -> dict:
        return {}

    def _bagli(self, satirlar: list, tablo_alani: str, ad_alani: str):
        if self._adaylar_okundu():
            addan = self._addan
        else:
            # Yalnız satırların bağlı olduğu adaylar okunur.
            tablo = TABLOLAR["aday"]
            adlar = sorted({s.get(ad_alani) for s in satirlar if s.get(tablo_alani) == tablo and s.get(ad_alani)})
            addan = self.adaylarla(self._adaylari_oku({"name": ("in", adlar)}) if adlar else [])
        for s in satirlar:
            kayit = addan.get((s.get(tablo_alani), s.get(ad_alani)))
            if kayit:
                yield s, kayit

    def yazi_bul(self, tur: str, kod) -> dict | None:
        """Tek görevi, notu ya da olayı koduyla okur: `gorevler`, `notlar`, `hareketler`. Görme kuralı listeyle aynıdır.

        Silme ve düzeltme bir satır ister. Bütün listeyi okumak binlerce adayı da okurdu.
        """
        if not isinstance(kod, str) or not kod:
            return None
        oku = {"gorevler": self._gorevleri_oku, "notlar": self._notlari_oku, "hareketler": self._hareketleri_oku}[tur]
        return next((x for x in oku(kod) if x["kod"] == kod), None)

    @cached_property
    def gorevler(self) -> list[dict]:
        return self._gorevleri_oku()

    def _gorevleri_oku(self, kod: str | None = None) -> list[dict]:
        from sales_partner_core.crm.erpnext_randevu import randevu_mu

        # Görev ve not bağlı kayıttan süzülür. Aşağıdaki `_bagli` yalnız görülebilen kayıtlarınkini bırakır.
        satirlar = self._kayitlari_oku(
            "CRM Task",
            None,
            fields=[
                "name", "sp_kod", "title", "due_date", "status", "reference_doctype", "reference_docname",
                "sp_hatirlatma", "sp_tamamlanma", "sp_durum_gorevi", "sp_durum_grubu", "sp_ms_etkinlik",
                "creation", "modified", "owner",
            ],
            filters={
                "sp_kod": kod or ("is", "set"),
                "status": ("!=", "Canceled"),
                "reference_doctype": ("in", list(KAYIT_TURLERI)),
            },
        )
        return [
            {
                "_ad": s.name,
                "kod": s.sp_kod,
                "baslik": s.title or "",
                # Günü olmayan görev açıldığı günün görevi sayılır.
                "bitis_tarihi": gun(s.due_date) or gun(s.creation),
                "durum": "tamamlandi" if s.status == "Done" else "acik",
                "kayit_turu": kayit["_tur"],
                "kayit_kodu": kayit["kod"],
                "hatirlatma": bool(s.sp_hatirlatma),
                # Müşteriyle verilen randevunun günü görevden değişmez.
                "ertelenebilir": not randevu_mu(s),
                # Görevin tamamlandığı gün. Sözleşmede yoktur. Alt çizgiyle başlayan alan yanıta çıkmaz.
                "_tamamlanma": gun(s.sp_tamamlanma) if s.status == "Done" else None,
                "_ms_takvimde": bool(s.sp_ms_etkinlik),
                # Görevi açan kullanıcı. Ortak yalnız kendi açtığı görevi siler.
                "_acan": s.owner,
                "surum": str(s.modified),
            }
            for s, kayit in self._bagli(satirlar, "reference_doctype", "reference_docname")
        ]

    @cached_property
    def notlar(self) -> list[dict]:
        return self._notlari_oku()

    def _notlari_oku(self, kod: str | None = None) -> list[dict]:
        satirlar = self._kayitlari_oku(
            "FCRM Note",
            None,
            fields=["name", "sp_kod", "title", "content", "reference_doctype", "reference_docname", "owner", "creation", "modified"],
            filters={"sp_kod": kod or ("is", "set"), "reference_doctype": ("in", list(KAYIT_TURLERI))},
        )
        return [
            {
                "_ad": s.name,
                "_sira": sira,
                "kod": s.sp_kod,
                "kayit_turu": kayit["_tur"],
                "kayit_kodu": kayit["kod"],
                "metin": duz_metin(s.content) or s.title or "",
                "yazan": s.owner,
                "tarih": gun(s.creation),
                "zaman": zaman_metni(s.creation),
                "surum": str(s.modified),
            }
            for sira, (s, kayit) in enumerate(self._bagli(satirlar, "reference_doctype", "reference_docname"))
        ]

    @cached_property
    def hareketler(self) -> list[dict]:
        """Görülebilen kayıtların olayları. Liste eskiden yeniye sıralıdır."""
        return self._hareketleri_oku()

    def _hareketleri_oku(self, kod: str | None = None) -> list[dict]:
        okundu = self._adaylar_okundu()
        h = frappe.qb.DocType("SP CRM Hareket")
        if kod:
            # Tek satır okunur. Görme kuralını aşağıda `_bagli` uygular.
            olcut = h.name == kod
        else:
            olcut = h.belge_adi.isin(list({ad for (_, ad) in (self._addan if okundu else self._adaysiz)}) or [""])
        if not kod and not okundu:
            from sales_partner_core.crm.ozet_sorgulari import Kapsam

            # Aday listesi okunmaz. Veritabanı yalnız görülebilen adayların olaylarını verir.
            # `_bagli` görme kuralını aşağıda yeniden uygular.
            t, gorunen = Kapsam(self).kayit(TABLOLAR["aday"])
            adaylar = frappe.qb.from_(t).select(t.name).where(gorunen)
            olcut = olcut | ((h.belge_turu == TABLOLAR["aday"]) & h.belge_adi.isin(adaylar))
        # `SP CRM Hareket` bu uygulamanın iç tablosudur. Kullanıcıların bu tabloda izni yoktur.
        # Yetki, olayın bağlı olduğu kayıttan gelir. O kaydı `_bagli` izin denetiminden geçirir.
        alanlar = (
            "name", "belge_turu", "belge_adi", "tur", "ozet", "ek", "asama", "yapan", "tarih", "creation", "modified",
            "grup", "sonuc", "posta_yonu", "posta_kutusu", "posta_gonderen", "posta_alintisi", "not_metni",
        )  # fmt: skip
        sorgu = frappe.qb.from_(h).select(*(h[alan] for alan in alanlar)).where(olcut)
        for alan in ("tarih", "creation", "name"):
            sorgu = sorgu.orderby(h[alan], order=Order.desc)
        # Sınır aşılırsa en eski olaylar düşer. Yeni yazılan olay her zaman listededir.
        satirlar = sorgu.limit(sabitler.KAYIT_SINIRI * 5).run(as_dict=True)
        satirlar.reverse()
        return [
            {
                "_sira": sira,
                "kod": s.name,
                "kayit_turu": kayit["_tur"],
                "kayit_kodu": kayit["kod"],
                "tur": "destek" if eski_destek(s) else s.tur,
                "ozet": s.ozet or None,
                "not_metni": s.not_metni or None,
                "zaman": zaman_metni(s.creation),
                "ek": (s.ek or "").removeprefix("destek-") if eski_destek(s) else (s.ek or ""),
                "asama": bool(s.asama),
                "grup": s.grup or None,
                "sonuc": s.sonuc or None,
                "yapan": s.yapan,
                "surum": str(s.modified),
                "tarih": gun(s.tarih),
                # Olay bağlı bir posta kutusundan düştüyse e-postanın yönü, kutusu, göndereni ve alıntısı.
                "posta": {
                    "yon": s.posta_yonu,
                    "kutu": s.posta_kutusu,
                    "gonderen": s.posta_gonderen or "",
                    "alinti": s.posta_alintisi or "",
                }
                if s.posta_yonu
                else None,
            }
            for sira, (s, kayit) in enumerate(self._bagli(satirlar, "belge_turu", "belge_adi"))
        ]

    def son_gorusme_gunu(self, tur: str, kod: str) -> str | None:
        gunler = [
            h["tarih"]
            for h in self.hareketler
            if h["kayit_turu"] == tur and h["kayit_kodu"] == kod and h["tur"] in GORUSME_TURLERI
        ]
        return max(gunler) if gunler else None
