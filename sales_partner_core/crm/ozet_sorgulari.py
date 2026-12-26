"""Bugün ve Dashboard sayfalarının sorguları.

Bu sayfalar özet ister: sayı, toplam ve en çok yedi satır. Bu yüzden liste uçlarının deposu (`crm/depo.py`) kullanılmaz.
O depo bütün kayıtları okur. Buradaki sorgular sayıyı ve toplamı veritabanında hesaplar.
Sorgular `frappe.qb` ile kurulur. Değerler girdi olarak gider, SQL metni elle birleştirilmez. Döngüde sorgu yoktur.

Görme kuralı sorgunun içindedir ve `yetki.Kisiler.gorebilir` kuralıyla aynıdır:
- Ortak yalnız sorumlusu olduğu kaydı görür. Ağ lideri ekibindeki üyelerin kayıtlarını da görür.
- Yönetim ekibi yalnız kendi projesinin kaydını görür. Kaydın projesi sorumlusunun projesidir.
- Sorumlusu olmayan ve sorumlusunun profili olmayan kayıt sitenin varsayılan projesindedir.
Kural `Kapsam.sahip` işlevindedir. Her sorgu bu ölçütü `where` ya da `join` koşuluna koyar.

Frappe'nin satır izni bu sorgularda ayrıca uygulanmaz. Frappe CRM'in satır kuralı kullanıcının kendi kaydını kapsar.
Yukarıdaki kural ondan dardır. Tablonun okuma izni `okuma_izni` işleviyle denetlenir.
Görev, not ve olay bağlı kayıttan süzülür: bağlı kayıt görünüyorsa satır görünür.

Bütün işlevler yalnız okur. Hiçbiri yazmaz.
"""

import datetime

import frappe
from frappe.query_builder.functions import Count, Date, IfNull, Max, Sum
from pypika import Case, Criterion, Order
from pypika import analytics as an
from pypika.functions import Coalesce, NullIf

from sales_partner_core.baglam import Baglam
from sales_partner_core.crm.bildirim import AD_ALANLARI, SAHIP_ALANLARI
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.sabitler import ASAMA_ADLARI, KAYIT_TURLERI, OKUMA_SINIRI

PROFIL = "SP Kullanici Profili"
GOREV = "CRM Task"
HAREKET = "SP CRM Hareket"
TEKLIF = "SP CRM Teklif"
BILDIRIM = "SP CRM Bildirim"
ODEME_BILDIRIMI = "SP CRM Odeme Bildirimi"
ETKINLIK = "Event"
# Fırsatın kapandığı günü veren geçiş olayları. Olayın `ek` alanı aşamanın adıdır.
KAPANIS_ASAMALARI = (ASAMA_ADLARI["kazanildi"], ASAMA_ADLARI["kaybedildi"])
# Kişi kartının e-posta alanı ve adayın e-posta alanı.
EPOSTA_ALANLARI = {"CRM Lead": "email", "Contact": "email_id"}


def gun_basi(gun: str) -> str:
    """Günün başladığı an. Günler sitenin saat dilimindedir: Frappe zamanı o dilimde saklar."""
    return f"{gun} 00:00:00"


def ertesi_gun(gun: str) -> str:
    return (datetime.date.fromisoformat(gun) + datetime.timedelta(days=1)).isoformat()


def dolu(alan):
    """Alan dolu mu? Boş metin de boş sayılır."""
    return IfNull(alan, "") != ""


def bos(alan):
    return IfNull(alan, "") == ""


def okuma_izni(*tablolar: str) -> None:
    """Kullanıcının bu tabloları okuma izni yoksa Frappe'nin izin hatasını verir. Uç hatayı 403 yanıtına çevirir."""
    for tablo in tablolar:
        frappe.has_permission(tablo, "read", throw=True)


class Kapsam:
    """Oturumdaki kullanıcının görebildiği kayıtların ölçütü. Ölçüt sorgunun içine girer."""

    def __init__(self, d: Depo):
        self.b: Baglam = d.b
        self.rehber = d.kisi_rehberi

    def sahip(self, alan):
        """Sorumlusu `alan` olan kayıt görünür mü? `alan` bir sütun ya da ifadedir."""
        sahip = NullIf(alan, "")
        if not self.b.personel:
            return sahip.isin([self.b.kullanici, *sorted(self.rehber.ekip)])
        p = frappe.qb.DocType(PROFIL)
        projedekiler = frappe.qb.from_(p).select(p.kullanici).where(p.proje == self.b.proje)
        olcut = sahip.isin(projedekiler)
        if self.rehber.varsayilan_proje == self.b.proje:
            # Sorumlusu olmayan ve sorumlusunun profili olmayan kayıt varsayılan projededir.
            profilliler = frappe.qb.from_(p).select(p.kullanici).where(p.kullanici.isnotnull())
            olcut = olcut | sahip.isnull() | sahip.notin(profilliler)
        return olcut

    def kayit(self, tablo: str, t=None):
        """Kayıt tablosundaki satırın görünme ölçütü: kodu vardır ve sorumlusu kapsamdadır. `(tablo, ölçüt)` döner.

        Kullanıcı hesabının kendi kişi kartı CRM kişisi sayılmaz. Kural `depo.Depo` ile aynıdır.
        """
        t = t or frappe.qb.DocType(tablo)
        olcut = dolu(t.sp_kod) & self.sahip(sahip_ifadesi(tablo, t))
        if tablo == "Contact":
            olcut = olcut & bos(t.user)
        return t, olcut


def sahip_ifadesi(tablo: str, t):
    """Kaydın sorumlusunu veren ifade. Kişide ve kurumda sorumlu yoksa kaydı açan kişi sorumludur."""
    alanlar = [NullIf(t[alan], "") for alan in SAHIP_ALANLARI[tablo]]
    return alanlar[0] if len(alanlar) == 1 else Coalesce(*alanlar)


def kayit_adi(tablo: str, s: dict, onek: str = "") -> str:
    """Kaydın görünen adı. Sıra `depo.Depo` ile aynıdır. Adı olmayan adayın adı boştur."""
    for alan in AD_ALANLARI[tablo]:
        if s.get(f"{onek}{alan}"):
            return s[f"{onek}{alan}"]
    return ""


class Sorgular:
    """Bir isteğin özet sorguları. Her işlev tek sorgu çalıştırır."""

    def __init__(self, d: Depo, gun: str):
        self.d = d
        self.b = d.b
        self.rehber = d.kisi_rehberi
        self.kapsam = Kapsam(d)
        self.gun = gun

    # --- Adaylar --------------------------------------------------------------------

    def aday_gunleri(self, bas: str, bit: str) -> dict[str, int]:
        """Kayıt günü iki gün arasında olan adayların sayısı, güne göre."""
        t, olcut = self.kapsam.kayit("CRM Lead")
        satirlar = (
            frappe.qb.from_(t)
            .select(Date(t.creation).as_("gun"), Count(t.name).as_("adet"))
            .where(olcut & (t.creation >= gun_basi(bas)) & (t.creation < gun_basi(ertesi_gun(bit))))
            .groupby(Date(t.creation))
            .run(as_dict=True)
        )
        return {str(s.gun): int(s.adet) for s in satirlar}

    def yeni_adaylar(self, sinir: str, adet: int) -> tuple[list, int]:
        """Kayıt günü `sinir` günü ya da sonrası olan adaylar. Yeni aday öncedir. `(satırlar, toplam)` döner."""
        t, olcut = self.kapsam.kayit("CRM Lead")
        satirlar = (
            frappe.qb.from_(t)
            .select(t.sp_kod, t.lead_name, t.organization, t.lead_owner, Date(t.creation).as_("gun"), an.Count(t.name).over().as_("toplam"))
            .where(olcut & (t.creation >= gun_basi(sinir)))
            .orderby(Date(t.creation), order=Order.desc)
            .orderby(t.sp_kod)
            .limit(adet)
            .run(as_dict=True)
        )
        return satirlar, int(satirlar[0].toplam) if satirlar else 0

    def yeni_aday_kodlari(self, kodlar: list[str], sinir: str) -> set[str]:
        """Verilen kodlardan, kayıt günü `sinir` günü ya da sonrası olan görünen adayların kodları."""
        if not kodlar:
            return set()
        t, olcut = self.kapsam.kayit("CRM Lead")
        satirlar = frappe.qb.from_(t).select(t.sp_kod).where(olcut & t.sp_kod.isin(kodlar) & (t.creation >= gun_basi(sinir))).run()
        return {s[0] for s in satirlar}

    # --- Fırsatlar ------------------------------------------------------------------

    def asama_adlari(self, kodlar: tuple[str, ...]) -> list[str]:
        """Sözleşme aşamalarına eşlenen Frappe CRM aşamalarının adları."""
        return sorted(ad for ad, kod in self.d._asama_kodu.items() if kod in kodlar)

    def _kapali_asamalar(self) -> list[str]:
        acik = {a["kod"] for a in self.d.asamalar if a["acik"]}
        return sorted(ad for ad, kod in self.d._asama_kodu.items() if kod not in acik)

    def _acik_firsat(self, t):
        """Fırsat açık mı? Aşaması tanınmayan fırsat ilk aşamada sayılır. Kural `depo.Depo` ile aynıdır."""
        kapali = self._kapali_asamalar()
        return t.status.isnull() | t.status.notin(kapali) if kapali else t.name.isnotnull()

    def asama_kodu(self, durum: str | None) -> str:
        return self.d._asama_kodu.get(durum, "gorusme")

    def firsat_dagilimi(self) -> list:
        """Görünen bütün fırsatlar, aşamaya ve sorumluya göre: adet ve tutar toplamı."""
        t, olcut = self.kapsam.kayit("CRM Deal")
        return (
            frappe.qb.from_(t)
            .select(t.status, t.deal_owner, Count(t.name).as_("adet"), Sum(t.deal_value).as_("tutar"))
            .where(olcut)
            .groupby(t.status, t.deal_owner)
            .run(as_dict=True)
        )

    def _firsat_alanlari(self, t):
        return [t.sp_kod, t.sp_ad, t.organization, t.lead_name, t.deal_value, t.deal_owner, t.expected_closure_date]

    def geciken_firsatlar(self, adet: int) -> tuple[list, int]:
        """Beklenen kapanış günü bugünden önce olan açık fırsatlar. En çok geciken öncedir."""
        t, olcut = self.kapsam.kayit("CRM Deal")
        satirlar = (
            frappe.qb.from_(t)
            .select(*self._firsat_alanlari(t), an.Count(t.name).over().as_("toplam"))
            .where(olcut & self._acik_firsat(t) & (t.expected_closure_date < self.gun))
            .orderby(t.expected_closure_date)
            .orderby(t.sp_kod)
            .limit(adet)
            .run(as_dict=True)
        )
        return satirlar, int(satirlar[0].toplam) if satirlar else 0

    def siradaki_firsat(self):
        """Beklenen kapanış günü bugünden sonra olan en yakın açık fırsat."""
        t, olcut = self.kapsam.kayit("CRM Deal")
        satirlar = (
            frappe.qb.from_(t)
            .select(*self._firsat_alanlari(t))
            .where(olcut & self._acik_firsat(t) & (t.expected_closure_date > self.gun))
            .orderby(t.expected_closure_date)
            .orderby(t.sp_kod)
            .limit(1)
            .run(as_dict=True)
        )
        return satirlar[0] if satirlar else None

    def kapanan_firsatlar(self, bas: str, bit: str) -> list:
        """Kapandığı gün iki gün arasında olan kazanılan ve kaybedilen fırsatlar: güne, aşamaya, sorumluya ve nedene göre.

        Fırsatın kapandığı gün, "Kazanıldı" ya da "Kaybedildi" aşamasına geçtiği gündür.
        Geçiş kaydı yoksa beklenen kapanış günü, o da yoksa kayıt günü kullanılır.
        """
        kapali = self.asama_adlari(("kazanildi", "kaybedildi"))
        if not kapali:
            return []
        t, olcut = self.kapsam.kayit("CRM Deal")
        h = frappe.qb.DocType(HAREKET)
        gecis = (
            frappe.qb.from_(h)
            .select(h.belge_adi, Max(h.tarih).as_("gun"))
            .where((h.belge_turu == "CRM Deal") & (h.asama == 1) & h.ek.isin(list(KAPANIS_ASAMALARI)))
            .groupby(h.belge_adi)
        ).as_("gecis")
        kapanis = Coalesce(gecis.gun, t.expected_closure_date, Date(t.creation))
        return (
            frappe.qb.from_(t)
            .left_join(gecis)
            .on(gecis.belge_adi == t.name)
            .select(kapanis.as_("gun"), t.status, t.deal_owner, t.lost_reason, Count(t.name).as_("adet"), Sum(t.deal_value).as_("tutar"))
            .where(olcut & t.status.isin(kapali) & (kapanis >= bas) & (kapanis <= bit))
            .groupby(kapanis, t.status, t.deal_owner, t.lost_reason)
            .run(as_dict=True)
        )

    # --- Görevler -------------------------------------------------------------------

    def _gorev_sorgusu(self):
        """Görünen görevlerin sorgusu. Görev, bağlı olduğu kayıt görünüyorsa görünür.

        Her kayıt tablosu görme ölçütüyle birlikte bağlanır. Eşleşen bağ varsa bağlı kayıt görünüyordur.
        """
        g = frappe.qb.DocType(GOREV)
        sorgu = frappe.qb.from_(g)
        baglar, alanlar = [], []
        for tablo, tur in KAYIT_TURLERI.items():
            t, olcut = self.kapsam.kayit(tablo, frappe.qb.DocType(tablo).as_(tur))
            sorgu = sorgu.left_join(t).on((g.reference_doctype == tablo) & (g.reference_docname == t.name) & olcut)
            baglar.append(t.name.isnotnull())
            alanlar += [t.sp_kod.as_(f"{tur}_kod"), sahip_ifadesi(tablo, t).as_(f"{tur}_sahip")]
            alanlar += [t[alan].as_(f"{tur}_{alan}") for alan in AD_ALANLARI[tablo] if alan != "sp_kod"]
        gunu = IfNull(g.due_date, g.creation)
        sorgu = sorgu.where(dolu(g.sp_kod) & (IfNull(g.status, "") != "Canceled") & Criterion.any(baglar))
        return g, sorgu, gunu, alanlar

    @staticmethod
    def gorev_kaydi(s: dict) -> dict:
        """Görev satırının bağlı kaydı: türü, kodu, adı ve sorumlusu."""
        for tablo, tur in KAYIT_TURLERI.items():
            if s.get(f"{tur}_kod"):
                # Fırsatın adı yoksa kodu yazılır. Kural `depo.Depo` ile aynıdır.
                ad = kayit_adi(tablo, s, f"{tur}_") or (s[f"{tur}_kod"] if tur == "firsat" else "")
                return {"tur": tur, "kod": s[f"{tur}_kod"], "ad": ad, "sahip": s.get(f"{tur}_sahip")}
        return {"tur": None, "kod": None, "ad": "", "sahip": None}

    def _kendi_gorevi(self, g):
        """Görev kullanıcının kendi işi mi? Kaydın sorumlusu, görevi açan ya da görevin atandığı kişi oysa evet."""
        olcut = (g.assigned_to == self.b.kullanici) | (g.owner == self.b.kullanici)
        for tablo, tur in KAYIT_TURLERI.items():
            olcut = olcut | (sahip_ifadesi(tablo, frappe.qb.DocType(tablo).as_(tur)) == self.b.kullanici)
        return olcut

    def gorevler(self, zaman: str, adet: int, kendi: bool = False) -> tuple[list, int]:
        """Açık görevler. `zaman`: "gecikti" günü bugünden önce, "bugun" günü bugün. En çok geciken öncedir.

        Günü olmayan görev açıldığı günün görevi sayılır. Kural `depo.Depo` ile aynıdır.
        `kendi` doğruysa yalnız kullanıcının kendi görevleri gelir.
        """
        g, sorgu, gunu, alanlar = self._gorev_sorgusu()
        if kendi:
            sorgu = sorgu.where(self._kendi_gorevi(g))
        acik = IfNull(g.status, "") != "Done"
        if zaman == "gecikti":
            aralik = gunu < gun_basi(self.gun)
        else:
            aralik = (gunu >= gun_basi(self.gun)) & (gunu < gun_basi(ertesi_gun(self.gun)))
        # Saati yazılmış görev öncedir. Saatsiz görevin saati gece yarısıdır. Günü olmayan görevin saati yoktur.
        saatsiz = Case().when(g.due_date.isnull() | (g.due_date == gun_basi(self.gun)), 1).else_(0)
        sorgu = sorgu.select(g.sp_kod, g.title, gunu.as_("gunu"), g.due_date, *alanlar, an.Count(g.name).over().as_("toplam"))
        # Sürüm, satırdaki bitirme ve erteleme düğmeleri içindir. Ötekiler görevin müşteri randevusu olup olmadığını söyler.
        sorgu = sorgu.select(g.modified, g.sp_durum_gorevi, g.sp_durum_grubu, g.reference_doctype, g.reference_docname)
        sorgu = sorgu.where(acik & aralik)
        sorgu = sorgu.orderby(Date(gunu)) if zaman == "gecikti" else sorgu.orderby(saatsiz).orderby(g.due_date)
        satirlar = sorgu.orderby(g.sp_kod).limit(adet).run(as_dict=True)
        return satirlar, int(satirlar[0].toplam) if satirlar else 0

    def siradaki_gorev(self, kendi: bool = False):
        """Günü bugünden sonra olan en yakın açık görev. `kendi` doğruysa yalnız kullanıcının kendi görevine bakılır."""
        g, sorgu, gunu, alanlar = self._gorev_sorgusu()
        if kendi:
            sorgu = sorgu.where(self._kendi_gorevi(g))
        satirlar = (
            sorgu.select(g.sp_kod, g.title, gunu.as_("gunu"), *alanlar)
            .where((IfNull(g.status, "") != "Done") & (gunu >= gun_basi(ertesi_gun(self.gun))))
            .orderby(Date(gunu))
            .orderby(g.sp_kod)
            .limit(1)
            .run(as_dict=True)
        )
        return satirlar[0] if satirlar else None

    # --- Teklifler ------------------------------------------------------------------

    def teklifler(self, bas: str, bit: str) -> list:
        """Oluşturma günü iki gün arasında olan ve taslak olmayan teklifler: güne ve duruma göre adet.

        Teklif iç tablodadır. Yetki teklifin fırsatından gelir: fırsat görünüyorsa teklif görünür.
        """
        t, olcut = self.kapsam.kayit("CRM Deal")
        k = frappe.qb.DocType(TEKLIF)
        return (
            frappe.qb.from_(k)
            .join(t)
            .on((k.firsat == t.name) & olcut)
            .select(k.olusturma_tarihi.as_("gun"), k.durum, Count(k.name).as_("adet"))
            .where((IfNull(k.durum, "taslak") != "taslak") & (k.olusturma_tarihi >= bas) & (k.olusturma_tarihi <= bit))
            .groupby(k.olusturma_tarihi, k.durum)
            .run(as_dict=True)
        )

    # --- Kullanıcının kendi satırları -------------------------------------------------

    def takvim_kayitlari(self) -> list:
        """Kullanıcının bugünkü saatli takvim kayıtları. Saat sırasıyla gelir.

        Kayıt Frappe'nin `Event` tablosundadır. Bağlı Google takviminin kayıtlarını Frappe'nin kendi eşitlemesi getirir.
        Kullanıcı yalnız sahibi olduğu kaydı görür. Görevin takvimdeki kopyası sayılmaz: görev ayrı satırdır.
        """
        e = frappe.qb.DocType(ETKINLIK)
        return (
            frappe.qb.from_(e)
            .select(e.name, e.subject, e.starts_on, e.event_category)
            .where(
                (e.owner == self.b.kullanici)
                & (e.starts_on >= gun_basi(self.gun))
                & (e.starts_on < gun_basi(ertesi_gun(self.gun)))
                & (IfNull(e.all_day, 0) == 0)
                & (IfNull(e.status, "Open") == "Open")
                & (IfNull(e.reference_doctype, "") != GOREV)
            )
            .orderby(e.starts_on)
            .orderby(e.name)
            .limit(OKUMA_SINIRI)
            .run(as_dict=True)
        )

    def takvim_katilimcilari(self, etkinlikler: list[str]) -> list:
        """Takvim kayıtlarının bağlı olduğu CRM kayıtları: `(etkinlik, tablo, kayıt adı)`."""
        if not etkinlikler:
            return []
        k = frappe.qb.DocType("Event Participants")
        return (
            frappe.qb.from_(k)
            .select(k.parent, k.reference_doctype, k.reference_docname)
            .where((k.parenttype == ETKINLIK) & k.parent.isin(etkinlikler) & k.reference_doctype.isin(list(KAYIT_TURLERI)))
            .orderby(k.parent)
            .orderby(k.idx)
            .limit(OKUMA_SINIRI)
            .run(as_dict=True)
        )

    def atama_bildirimleri(self, sinir: str) -> list:
        """Kullanıcının okunmamış atama bildirimleri. Günü `sinir` günü ya da sonrasıdır. Yeni bildirim öncedir.

        Bildirim tablosu iç tablodur. Kapsamı alıcı alanı kurar: alıcı oturumdaki kullanıcıdır.
        """
        t = frappe.qb.DocType(BILDIRIM)
        return (
            frappe.qb.from_(t)
            .select(t.name, t.cumle, t.kayit_turu, t.kayit_kodu, t.tarih)
            .where(
                (t.alici == self.b.kullanici)
                & (t.tur == "atama")
                & (t.okundu == 0)
                & (t.tarih >= sinir)
                & (IfNull(t.kayit_turu, "") != "teklif")
            )
            .orderby(t.tarih, order=Order.desc)
            .orderby(t.creation, order=Order.desc)
            .orderby(t.name, order=Order.desc)
            .limit(200)
            .run(as_dict=True)
        )

    def odeme_bildirimleri(self) -> list:
        """Projenin onay bekleyen abonelik ödeme bildirimleri. Tablo iç tablodur. Süzgeç oturumdaki projedir."""
        t = frappe.qb.DocType(ODEME_BILDIRIMI)
        return (
            frappe.qb.from_(t)
            .select(t.name, t.odeme_tarihi, t.tutar, t.dekont_no, t.bildiren_adi)
            .where((t.proje == self.b.proje) & (t.durum == "onay-bekliyor"))
            .orderby(t.creation)
            .orderby(t.name)
            .limit(200)
            .run(as_dict=True)
        )

    # --- Adıyla ve adresiyle kayıt ----------------------------------------------------

    def kayitlar(self, tablo: str, adlar=None, adresler=None) -> list:
        """Adı ya da e-posta adresi verilen kayıtlar. Her satır `gorunur` alanını taşır: görme ölçütü sorguda hesaplanır.

        Görünmeyen satır yalnız iki iş içindir: müşterinin adı ve adresin kaç projede kayıtlı olduğu.
        Görünmeyen satırın bilgisi yanıta çıkmaz. Satırlar açılış sırasıyla gelir.
        """
        adlar, adresler = sorted(adlar or []), sorted(adresler or [])
        if not adlar and not adresler:
            return []
        t, olcut = self.kapsam.kayit(tablo)
        secim = []
        if adlar:
            secim.append(t.name.isin(adlar))
        if adresler:
            adres = t[EPOSTA_ALANLARI[tablo]].isin(adresler)
            secim.append(adres & bos(t.user) if tablo == "Contact" else adres)
        alanlar = [t[a] for a in dict.fromkeys(["name", "sp_kod", "creation", *AD_ALANLARI[tablo]])]
        if tablo in EPOSTA_ALANLARI:
            alanlar.append(t[EPOSTA_ALANLARI[tablo]].as_("eposta"))
        return (
            frappe.qb.from_(t)
            .select(*alanlar, sahip_ifadesi(tablo, t).as_("sahip"), Case().when(olcut, 1).else_(0).as_("gorunur"))
            .where(Criterion.any(secim))
            .orderby(t.creation)
            .orderby(t.name)
            .limit(OKUMA_SINIRI * 2)
            .run(as_dict=True)
        )

    def gorunen_kayitlar(self, baglar: list[tuple[str, str]]) -> dict[tuple[str, str], dict]:
        """`(tablo, kayıt adı)` bağlarından görünen kayıtlar: `(tablo, ad) -> {tur, kod, ad, sahip}`. Tablo başına bir sorgu."""
        sonuc = {}
        for tablo, tur in KAYIT_TURLERI.items():
            adlar = {ad for t, ad in baglar if t == tablo and ad}
            for s in self.kayitlar(tablo, adlar=adlar):
                if s.gorunur:
                    sonuc[(tablo, s.name)] = {"tur": tur, "kod": s.sp_kod, "ad": kayit_adi(tablo, s) or s.sp_kod, "sahip": s.sahip}
        return sonuc
