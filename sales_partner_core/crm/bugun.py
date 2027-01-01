"""Bugün sayfası: `GET /bugun` ve `GET /bugun/bolumler/{bolum}`.

Sayfa "Bugün ne yapmalıyım?" sorusuna cevap verir. Bütün cümleleri ve sayıları backend yazar.
Cümleler `bugun_cumleleri.py` dosyasındadır. Sorgular `ozet_sorgulari.py` ve `ozet_talepleri.py` dosyalarındadır.

Rol ve proje oturumdan gelir. İstekte rol ya da proje parametresi yoktur.
- Ortak ve ağ lideri yalnız kendi kayıtlarının işlerini görür. Sahip ve operasyon projenin işlerini görür.
- Muhasebe yalnız para işlerini görür. Başka projenin kaydı hiçbir cümlede ve sayıda yer almaz.
- Para bilgisi hakediş modülünden okunur. Hakediş uçlarının kuralı geçerlidir: profili olmayan hesap para bilgisi almaz.
  Ortak kodu olmayan ortak hesabı da para bilgisi almaz. Bu hesaplarda "Bugün para" bölümü yoktur.

"Şimdi" tek işlevden okunur: `simdi`. Testler bu işlevi değiştirir. Gün, o anın günüdür.
Zaman sitenin saat dilimindedir. Gün sitenin saat diliminde gece yarısı değişir.

Her bölüm ayrı istektir ve tek başına çalışır. Çerçeve (`GET /bugun`) dört iş bölümünü sayar.
Bir bölüm çerçevede hata verirse öteki bölümler etkilenmez. O bölüm listede kalır ve hatayı kendi isteğinde verir.

Bu uçlar yalnız okur. Hiçbir satır yazmaz, kesinleştirme istemez ve zamanlanmış iş kullanmaz.
"""

import datetime
from functools import cached_property

import frappe

from sales_partner_core.baglam import ApiHatasi, Baglam, baglam_al, kayit_yok
from sales_partner_core.bicim import ay_metni
from sales_partner_core.crm import bugun_cumleleri as c
from sales_partner_core.crm import depo as crm_deposu
from sales_partner_core.crm import bugun_telefon, ozet_talepleri
from sales_partner_core.crm.depo import Depo
from sales_partner_core.crm.erpnext_randevu import randevu_mu
from sales_partner_core.crm.ozet_sorgulari import Sorgular, kayit_adi, okuma_izni
from sales_partner_core.crm.yetki import izinler
from sales_partner_core.hakedis import kapanis, odeme_plani
from sales_partner_core.hakedis import uclar_aciklama as aciklama
from sales_partner_core.hakedis import uclar_hakedis, uclar_odeme
from sales_partner_core.hakedis.frappe_depo import FrappeDepo
from sales_partner_core.hakedis.gorunum import Gorunum

# Satış ve destek işlerini gören roller. Muhasebe bu işleri görmez.
SATIS_ROLLERI = ("sahip", "operasyon", "ag-lideri", "ortak")
# Satış sonrası destek ekibi. Aynı CRM kayıtlarını okur ama günü yalnız kendi işlerinden kurulur.
DESTEK_ROLU = "destek"
SATIS_TABLOLARI = ("CRM Lead", "CRM Deal", "CRM Task")
KAYIT_BAGLANTILARI = {
    "aday": ("Adayı açın", "crm-aday", "adayKodu"),
    "firsat": ("Fırsatı açın", "crm-firsat", "firsatKodu"),
    "kisi": ("Kişiyi açın", "crm-kisi", "kisiKodu"),
    "kurum": ("Kurumu açın", "crm-kurum", "kurumKodu"),
    "talep": ("Talebi açın", "crm-destek-talep", "talepKodu"),
}
# Takvim kaydının türü. Frappe'nin `Event` kaydındaki tür adından okunur.
TAKVIM_TUR_ADLARI = {"Meeting": "Toplantı", "Call": "Görüşme"}


def simdi() -> datetime.datetime:
    """Şu an. Bugün ve Dashboard sayfaları zamanı yalnız bu işlevden okur. Testler bu işlevi değiştirir.

    Zaman CRM uçlarının zamanıdır: `sp_simdi` ve `sp_bugun` site ayarları burada da geçerlidir.
    Ayar yoksa sunucunun gerçek zamanı kullanılır. Zaman sitenin saat dilimindedir.
    """
    return crm_deposu.simdi()


def bag(metin: str, adres_kimligi: str, parametreler: dict | None = None, arama: dict | None = None) -> dict:
    """Uygulamanın içindeki bir sayfaya giden bağlantı. Backend adres yazmaz. Adresi frontend kendi tablosundan kurar."""
    return {"metin": metin, "adres_kimligi": adres_kimligi, "parametreler": parametreler or {}, "arama": arama or {}}


def kayit_baglantisi(tur: str, kod: str) -> dict:
    metin, kimlik, parametre = KAYIT_BAGLANTILARI[tur]
    return bag(metin, kimlik, {parametre: kod})


def baglantidaki_kayit(baglanti: dict) -> tuple[str, str] | None:
    """Bağlantının açtığı CRM kaydı: `(tür, kod)`. Bağlantı bir liste sayfasına gidiyorsa `None` döner."""
    for tur, (_, kimlik, parametre) in KAYIT_BAGLANTILARI.items():
        if baglanti["adres_kimligi"] == kimlik:
            return tur, baglanti["parametreler"][parametre]
    return None


def satir(anahtar: str, tur: str, tur_adi: str, baslik: str, durum_cumlesi: str, vurgu: str, baglanti: dict, **ek) -> dict:
    """Tek iş satırı. Alt çizgiyle başlayan alanlar sıralama ve ayıklama içindir, yanıta çıkmaz.

    `_oncelik` büyükse satır öncedir. `_talep` aynı talebin iki bölümde görünmesini önler.
    `_kayit` açıklanabilen asıl kayıttır: `(nesne, kimlik)`. Yanıta ancak açıklama ucu o kaydı tanıyorsa çıkar.
    """
    return {
        "anahtar": anahtar,
        "tur": tur,
        "tur_adi": tur_adi,
        "baslik": baslik,
        "kayit_adi": None,
        "sorumlu_cumlesi": None,
        "durum_cumlesi": durum_cumlesi,
        "vurgu": vurgu,
        "saat": None,
        "tutar": None,
        # Yalnız görev satırında dolar. Kullanıcı görevi satırdan bitirir ve erteler.
        "gorev": None,
        # Kaydın telefonu. `bolum_getir` görünen satırlar için doldurur.
        "telefon": None,
        "baglanti": baglanti,
        "_oncelik": 0,
        "_talep": None,
        "_kayit": None,
        **ek,
    }


class _GunluDepo(FrappeDepo):
    """Hakediş deposu, bu isteğin günüyle. Böylece para rakamları ve iş satırları aynı güne bakar.

    Yüklenen belgelerin listesi istek boyunca bir kez okunur. Hakediş uçları bu listeyi talep başına ister.
    """

    def __init__(self, gun: str):
        super().__init__()
        self._gun = gun
        self._belgeler = None

    def bugun(self) -> str:
        return self._gun

    def belge_dosyalari(self) -> dict:
        if self._belgeler is None:
            self._belgeler = super().belge_dosyalari()
        return self._belgeler


def hakedis_baglami() -> Baglam | None:
    """Hakediş uçlarının bağlamı. O uçların 403 verdiği hesapta `None` döner.

    Hakediş uçları profili olmayan hesaba ve ortak kodu olmayan ortak hesabına kapalıdır. Kural burada da aynıdır.
    Müşteri desteğine hakediş kapısı kapalıdır.
    """
    try:
        b = baglam_al()
    except ApiHatasi as hata:
        if hata.durum == 403:
            return None
        raise
    return b if b.hakedis_gorur and (b.personel or b.ortak_kodu) else None


def talepleri_bolustur(talepler: list[dict], an: datetime.datetime, sinir: str) -> dict[str, list[dict]]:
    """Destek taleplerini bölümlere dağıtır. Aynı talep yalnız ilk girdiği bölümde kalır.

    Bölüm sırası `once`, `isler`, `bekleyenler`, `yeniler` olur. `sinir` önceki iş günüdür.
    """
    gun = an.date()
    gorulen: set[str] = set()

    def sec(kosul, sira) -> list[dict]:
        secilen = sorted((t for t in talepler if t["kod"] not in gorulen and kosul(t)), key=sira)
        gorulen.update(t["kod"] for t in secilen)
        return secilen

    return {
        # Çözüm süresi geçen talepler. En çok geciken öncedir.
        "once": sec(lambda t: t["bitis"] is not None and t["bitis"] < an, lambda t: t["bitis"]),
        # Çözüm süresi bugün ve şimdiden sonra dolan talepler.
        "isler": sec(lambda t: t["bitis"] is not None and t["bitis"] >= an and t["bitis"].date() == gun, lambda t: t["bitis"]),
        # Bizden yanıt bekleyen talepler: durumu "açık" olan talep. Açılış sırasıyla gelir.
        "bekleyenler": sec(lambda t: t["durum"] == "acik", lambda t: t["acilis"]),
        # Önceki iş gününden beri açılan ve kapanmamış talepler. Yeni talep öncedir.
        "yeniler": sec(lambda t: t["acik"] and t["acilis"].date().isoformat() >= sinir, lambda t: -t["acilis"].timestamp()),
    }


class Gun:
    """Bir isteğin günü: an, bağlam ve kaynaklar. Her kaynak ilk istendiğinde bir kez okunur."""

    def __init__(self, b: Baglam, an: datetime.datetime | None = None):
        self.b = b
        self.an = (an or simdi()).replace(microsecond=0)
        self.gun = self.an.date().isoformat()
        self.sinir = c.onceki_is_gunu(self.gun)
        self.destek = b.rol == DESTEK_ROLU
        # CRM kayıtlarından iş satırı çıkar mı? Muhasebenin günü yalnız para işidir.
        self.satis = b.rol in SATIS_ROLLERI or self.destek

    # --- Kaynaklar ---------------------------------------------------------------------

    @cached_property
    def s(self) -> Sorgular:
        return Sorgular(Depo(self.b), self.gun)

    @cached_property
    def rehber(self):
        return self.s.rehber

    @cached_property
    def hb(self) -> Baglam | None:
        return hakedis_baglami()

    @cached_property
    def g(self) -> Gorunum:
        """Projenin hakediş görünümü. Yalnız `hb` doluysa kullanılır."""
        return Gorunum(_GunluDepo(self.gun), self.b.proje)

    @cached_property
    def talepler(self) -> dict[str, list[dict]]:
        """Görünen açık destek talepleri, bölümlere dağıtılmış. Satış rolü olmayan rolde boştur.

        Müşteri desteğine yalnız kendi talepleri ve sorumlusu olmayan talepler gelir.
        """
        ham = ozet_talepleri.gorunen_talepler(self.s, self.an) if self.satis else []
        if self.destek:
            ham = [t for t in ham if t["sorumlu"] in (None, self.b.kullanici)]
        self.rehber.adlari_yukle({t["sorumlu"] for t in ham if t["sorumlu"]})
        return talepleri_bolustur(ham, self.an, self.sinir)

    @cached_property
    def kararlar(self) -> list[dict]:
        """Projenin bekleyen kararları. Kararları Sahip görür. Muhasebe yalnız ay kapanışı işini görür."""
        if not self.hb or self.b.rol not in ("sahip", "muhasebe"):
            return []
        liste = [k for k in kapanis.proje_kararlari(self.g) if k["durum"] == "bekliyor"]
        if self.b.rol == "muhasebe":
            liste = [k for k in liste if k["tur"] == "ay_kapanisi"]
        return [{**k, "gecikti": k.get("son_tarih") is not None and k["son_tarih"] < self.gun} for k in liste]

    @cached_property
    def odeme_talepleri(self) -> list[dict]:
        """Görülebilen ödeme talepleri. Ortak kendi taleplerini, yönetim ekibi projenin taleplerini alır."""
        return uclar_odeme.gorunen_talepler(self.g, self.hb) if self.hb else []

    @cached_property
    def odeme_aylari(self) -> list[dict]:
        """Ödenmemiş ödeme talepleri, aya göre toplanmış. Yalnız muhasebe içindir."""
        aylar: dict[str, dict] = {}
        for t in self.odeme_talepleri:
            # Ödeme günü gelmeyen taksit henüz onaylanamaz. Bu yüzden bugünün işi sayılmaz.
            if t["durum"] == "odendi" or not odeme_plani.onaya_hazir_mi(t, self.g.bugun):
                continue
            ay = aylar.setdefault(t["ay"], {"ay": t["ay"], "adet": 0, "toplam": 0.0, "tarih": t["odeme_tarihi"]})
            ay["adet"] += 1
            ay["toplam"] += t["tutar"]
            ay["tarih"] = min(ay["tarih"], t["odeme_tarihi"])
        return [{**a, "toplam": round(a["toplam"], 2)} for _, a in sorted(aylar.items())]

    def talepleri_acik(self, ay: str) -> bool:
        """Ayın ödeme talepleri açıldı mı? Talepler ay kapanışı bitince açılır."""
        return kapanis.talepleri_acik_mi(self.g, ay)

    def satis_izni(self) -> None:
        okuma_izni(*SATIS_TABLOLARI)

    # --- Yardımcılar -------------------------------------------------------------------

    def sorumlu(self, kullanici: str | None) -> str | None:
        """İşin sorumlusunu söyleyen cümle. Yalnız projenin bütün işlerini gören role gelir."""
        if not self.b.personel or not kullanici:
            return None
        return c.sorumlu_cumlesi(self.rehber.ad(kullanici))

    def kayit(self, hedef: tuple[str, str] | None) -> dict | None:
        """Açıklanabilen asıl kayıt. Açıklama ucu bu kaydı bu kullanıcıya açıklamıyorsa `None` döner.

        Ekran yapay zekâ düğmesini yalnız bu alan doluyken çizer. Bu yüzden alan ancak açıklama gerçekten varsa dolar.
        """
        if not hedef or not self.hb:
            return None
        nesne, kimlik = hedef
        if nesne not in aciklama.ACIKLAMA_NESNELERI or (nesne in aciklama.PERSONEL_NESNELERI and not self.hb.personel):
            return None
        try:
            var = bool(aciklama._aciklama_kur(self.g, self.hb, nesne, kimlik, None))
        except Exception:  # noqa: BLE001 - açıklamanın hatası iş satırını durdurmaz, düğme çizilmez
            frappe.logger("sales_partner_core").exception("Bugün: açıklama denenemedi. %s", nesne)
            var = False
        return {"nesne": nesne, "kimlik": kimlik} if var else None

    def disari(self, s: dict) -> dict:
        """Satırın yanıttaki hâli: yalnız sözleşmedeki alanlar kalır."""
        govde = {alan: deger for alan, deger in s.items() if not alan.startswith("_")}
        govde["kayit"] = self.kayit(s["_kayit"])
        return govde

    def telefonlari_yaz(self, satirlar: list[dict]) -> None:
        """Görünen satırların telefonunu doldurur. Yalnız satış işlerini gören role numara gelir."""
        kayitlar = {id(s): kayit for s in satirlar if (kayit := baglantidaki_kayit(s["baglanti"]))}
        if not self.satis or not kayitlar:
            return
        numaralar = bugun_telefon.telefonlar(self.s.d, list(kayitlar.values()))
        for s in satirlar:
            s["telefon"] = numaralar.get(kayitlar.get(id(s)))

    # --- Satır kaynakları: satış işleri ---------------------------------------------------

    def talep_satiri(self, t: dict, durum_cumlesi: str, vurgu: str, **ek) -> dict:
        return satir(
            f"talep-{t['kod']}", "talep", "Destek talebi", t["konu"], durum_cumlesi, vurgu, kayit_baglantisi("talep", t["kod"]),
            kayit_adi=t["musteri_adi"], sorumlu_cumlesi=self.sorumlu(t["sorumlu"]), _talep=t["kod"], **ek,
        )  # fmt: skip

    def gorev_satirlari(self, zaman: str) -> tuple[list[dict], int]:
        """Açık görevler: günü geçenler ya da günü bugün olanlar. `(satırlar, toplam)` döner."""
        if not self.satis:
            return [], 0
        ham, toplam = self.s.gorevler(zaman, c.SATIR_SINIRI, kendi=self.destek)
        kayitlar = [(g, Sorgular.gorev_kaydi(g)) for g in ham]
        yazabilir = izinler(self.b)["kayit_yazabilir"]
        self.rehber.adlari_yukle({k["sahip"] for _, k in kayitlar if k["sahip"]})
        satirlar = []
        for g, kayit in kayitlar:
            gunu = frappe.utils.get_datetime(g.gunu)
            gecikme = c.gun_farki(gunu.date().isoformat(), self.gun)
            # Saat görevin kendi gününden okunur. Saati gece yarısı olan görev saatsizdir.
            saatli = zaman == "bugun" and g.due_date and (gunu.hour, gunu.minute) != (0, 0)
            satirlar.append(
                satir(
                    f"gorev-{g.sp_kod}", "gorev", "Görev", g.title or "", c.gorev_durumu(gecikme), zaman,
                    kayit_baglantisi(kayit["tur"], kayit["kod"]),
                    kayit_adi=kayit["ad"] or None, sorumlu_cumlesi=self.sorumlu(kayit["sahip"]),
                    saat=f"{gunu:%H:%M}" if saatli else None, _oncelik=gecikme * c.GUN,
                    gorev={
                        "kod": g.sp_kod, "surum": str(g.modified), "kayit_turu": kayit["tur"], "kayit_kodu": kayit["kod"],
                        # Müşteriyle verilen randevunun günü görevden değişmez.
                        "ertelenebilir": not randevu_mu(g),
                    } if yazabilir else None,
                )  # fmt: skip
            )
        return satirlar, toplam

    def geciken_firsatlar(self) -> tuple[list[dict], int]:
        # Müşteri desteği fırsatın kapanış gününü değiştiremez. Bu iş ona yazılmaz.
        if not self.satis or self.destek:
            return [], 0
        ham, toplam = self.s.geciken_firsatlar(c.SATIR_SINIRI)
        self.rehber.adlari_yukle({f.deal_owner for f in ham if f.deal_owner})
        satirlar = []
        for f in ham:
            gecikme = c.gun_farki(str(f.expected_closure_date)[:10], self.gun)
            satirlar.append(
                satir(
                    f"firsat-{f.sp_kod}", "firsat", "Fırsat", "Kapanış gününü güncelleyin.", c.firsat_gecikti(gecikme), "gecikti",
                    kayit_baglantisi("firsat", f.sp_kod), kayit_adi=kayit_adi("CRM Deal", f) or f.sp_kod,
                    sorumlu_cumlesi=self.sorumlu(f.deal_owner), tutar=float(f.deal_value or 0), _oncelik=gecikme * c.GUN,
                )  # fmt: skip
            )
        return satirlar, toplam

    def takvim_satirlari(self) -> list[dict]:
        """Kullanıcının bugünkü saatli takvim kayıtları. Kayıt bir CRM kaydına bağlıysa satır o kaydı açar."""
        if not self.satis:
            return []
        ham = self.s.takvim_kayitlari()
        baglar: dict[str, tuple[str, str]] = {}
        for k in self.s.takvim_katilimcilari([e.name for e in ham]):
            baglar.setdefault(k.parent, (k.reference_doctype, k.reference_docname))
        gorunen = self.s.gorunen_kayitlar(list(baglar.values()))
        satirlar = []
        for e in ham:
            kayit = gorunen.get(baglar.get(e.name))
            satirlar.append(
                satir(
                    f"gorusme-{e.name}", "gorusme", TAKVIM_TUR_ADLARI.get(e.event_category, "Görüşme"), e.subject or "",
                    c.TAKVIM_KAYDI_CUMLESI, "bugun",
                    kayit_baglantisi(kayit["tur"], kayit["kod"]) if kayit else bag("Fırsatları açın", "crm-firsatlar"),
                    kayit_adi=kayit["ad"] if kayit else None, saat=f"{frappe.utils.get_datetime(e.starts_on):%H:%M}",
                )  # fmt: skip
            )
        return satirlar

    def yeni_adaylar(self) -> tuple[list[dict], int]:
        if not self.satis:
            return [], 0
        ham, toplam = self.s.yeni_adaylar(self.sinir, c.SATIR_SINIRI)
        self.rehber.adlari_yukle({a.lead_owner for a in ham if a.lead_owner})
        satirlar = [
            satir(
                f"aday-{a.sp_kod}", "aday", "Aday", a.lead_name or "", c.yeni_kayit_cumlesi(str(a.gun), self.gun, "geldi"), "yeni",
                kayit_baglantisi("aday", a.sp_kod), kayit_adi=a.organization or None, sorumlu_cumlesi=self.sorumlu(a.lead_owner),
            )  # fmt: skip
            for a in ham
        ]
        return satirlar, toplam

    def yeni_atamalar(self) -> list[dict]:
        """Kullanıcıya yeni atanan kayıtlar: okunmamış atama bildirimleri. Yeni gelen aday ayrıca atama satırı olmaz."""
        if not self.satis:
            return []
        ham = [x for x in self.s.atama_bildirimleri(self.sinir) if x.kayit_turu in KAYIT_BAGLANTILARI and x.kayit_kodu]
        yeni_adaylar = self.s.yeni_aday_kodlari([x.kayit_kodu for x in ham if x.kayit_turu == "aday"], self.sinir)
        return [
            satir(
                f"atama-{x.name}", x.kayit_turu if x.kayit_turu in ("firsat", "talep") else "aday", "Atama", x.cumle or "",
                c.yeni_kayit_cumlesi(str(x.tarih)[:10], self.gun, "size atandı"), "yeni", kayit_baglantisi(x.kayit_turu, x.kayit_kodu),
            )  # fmt: skip
            for x in ham
            if not (x.kayit_turu == "aday" and x.kayit_kodu in yeni_adaylar)
        ]

    # --- Satır kaynakları: kararlar ve para işleri ------------------------------------------

    def karar_satirlari(self, geciken: bool) -> list[dict]:
        """Karar satırları. Ay kapanışı satırı kapanış sayfasına, öteki kararlar karar listesine gider."""
        satirlar = []
        for k in self.kararlar:
            if k["gecikti"] != geciken:
                continue
            kapanis_mi = k["tur"] == "ay_kapanisi"
            ay = k["no"].removeprefix("K-AK-")
            gecikme = c.gun_farki(k["son_tarih"], self.gun) if k.get("son_tarih") else 0
            satirlar.append(
                satir(
                    f"karar-{k['no']}", "ay-kapanisi" if kapanis_mi else "karar", "Ay kapanışı" if kapanis_mi else "Karar",
                    f"{k['baslik']}.", c.karar_durumu(k["tur"], k.get("son_tarih"), k["gecikti"], self.gun),
                    "gecikti" if k["gecikti"] else "bekliyor",
                    bag("Ay kapanışını açın", "yonetim-ay-kapanisi", {"ay": ay}) if kapanis_mi
                    else bag("Kararları açın", "yonetim-kararlar"),
                    _kayit=("ay-kapanisi", ay) if kapanis_mi else ("karar", k["no"]), _oncelik=gecikme * c.GUN,
                )  # fmt: skip
            )
        return satirlar

    def odeme_talebi_satirlari(self, geciken: bool) -> list[dict]:
        """Muhasebenin yapacağı ödemeler, aya göre.

        Kapanışı bitmeyen ayın talepleri henüz açılmadı. O ayın işi ödeme değil, ay kapanışıdır.
        """
        if not self.hb or self.b.rol != "muhasebe":
            return []
        satirlar = []
        for a in self.odeme_aylari:
            if not self.talepleri_acik(a["ay"]) or (a["tarih"] < self.gun) != geciken:
                continue
            satirlar.append(
                satir(
                    f"odeme-talebi-{a['ay']}", "odeme-talebi", "Ödeme", f"{ay_metni(a['ay'])} ödemelerini yapın.",
                    c.odeme_gunu_cumlesi(a["tarih"], self.gun), "gecikti" if geciken else "bekliyor",
                    bag("Ödeme taleplerini açın", "yonetim-odemeler", {}, {"ay": a["ay"], "durum": "bekliyor"}),
                    kayit_adi=f"{a['adet']} ödeme talebi", tutar=a["toplam"], _oncelik=max(c.gun_farki(a["tarih"], self.gun), 0) * c.GUN,
                )  # fmt: skip
            )
        return satirlar

    def odeme_bildirimi_satirlari(self) -> list[dict]:
        """Onay bekleyen abonelik ödeme bildirimleri. Muhasebe onaylar ya da reddeder."""
        if self.b.rol != "muhasebe":
            return []
        return [
            satir(
                f"odeme-bildirimi-{o.name}", "odeme-bildirimi", "Ödeme bildirimi", "Ödeme bildirimini inceleyin.",
                c.odeme_bildirimi_cumlesi(float(o.tutar or 0), str(o.odeme_tarihi)[:10]), "bekliyor",
                bag("Aboneliği açın", "crm-abonelik"),
                kayit_adi=f"{o.bildiren_adi}, dekont {o.dekont_no}", tutar=float(o.tutar or 0),
            )  # fmt: skip
            for o in self.s.odeme_bildirimleri()
        ]

    def belge_satirlari(self) -> list[dict]:
        """Ortağın kesmesi gereken belgeler: ödenmemiş ve belgesi beklenen ödeme talepleri."""
        if not self.hb or self.hb.personel:
            return []
        return [
            satir(
                f"belge-{t['no']}", "belge", "Belge", f"{ay_metni(t['ay'])} belgenizi kesin.", c.BELGE_BEKLENIYOR, "bekliyor",
                bag("Belgeleri açın", "belgeler"), kayit_adi=f"Ödeme talebi {t['no']}", tutar=t["tutar"], _kayit=("odeme", t["no"]),
            )  # fmt: skip
            for t in self.odeme_talepleri
            if t["durum"] != "odendi" and t["belge_durumu"] == "bekleniyor"
        ]

    def para_satirlari(self) -> list[dict]:
        """ "Bugün para" bölümünün satırları. Rakamlar `GET /ozet` ucundaki rakamlarla aynıdır."""
        if not self.hb:
            return []
        bu_ay = self.g.bu_ay
        if not self.hb.personel:
            ozet = uclar_hakedis.ortak_ozeti(self.g, self.hb.ortak_kodu)
            cumle, tutar = c.kazanc_cumlesi(ozet)
            # Mevcut müşterinin hakediş ayı yoktur. Bu yüzden açıklanacak kayıt da yoktur.
            kazanc = satir(
                "kazanc", "hakedis", "Hakediş", f"{ay_metni(bu_ay)} kazancınız", cumle, "bilgi",
                bag("Ayın hakedişini açın", "hakedis-ay", {"ay": bu_ay}), tutar=tutar,
                _kayit=None if tutar is None else ("hakedis-ayi", bu_ay),
            )  # fmt: skip
            odemeler = sorted((t for t in self.odeme_talepleri if t["durum"] != "odendi"), key=lambda t: t["odeme_tarihi"])
            return [
                kazanc,
                *(
                    satir(
                        f"odeme-{t['no']}", "odeme-talebi", "Ödeme", f"{ay_metni(t['ay'])} ödemeniz",
                        c.bekleyen_odeme_cumlesi(t["tutar"], t["odeme_tarihi"]), "bilgi", bag("Ödemelerinizi açın", "odemeler"),
                        tutar=t["tutar"], _kayit=("odeme", t["no"]),
                    )  # fmt: skip
                    for t in odemeler
                ),
            ]
        if self.b.rol == "muhasebe":
            return [
                satir(
                    f"odenecek-{a['ay']}", "odeme-talebi", "Ödeme", f"{ay_metni(a['ay'])} ödemeleri",
                    c.yapilacak_odeme_cumlesi(a["adet"], a["toplam"], a["tarih"]), "bilgi",
                    bag("Ödeme taleplerini açın", "yonetim-odemeler", {}, {"ay": a["ay"]})
                    if self.talepleri_acik(a["ay"])
                    else bag("Ay kapanışını açın", "yonetim-ay-kapanisi", {"ay": a["ay"]}),
                    tutar=a["toplam"],
                )  # fmt: skip
                for a in self.odeme_aylari
            ]
        if self.b.rol == "sahip":
            ozet = uclar_hakedis.yonetim_ozeti(self.g)
            return [
                satir(
                    "tahsilat", "tahsilat", "Tahsilat", f"{ay_metni(bu_ay)} tahsilatı", c.tahsilat_cumlesi("Bu ay", ozet["tahsilat"]),
                    "bilgi", bag("Karlılığı açın", "yonetim-karlilik"), tutar=ozet["tahsilat"],
                ),  # fmt: skip
                satir(
                    "odenecek", "hakedis", "Hakediş", "Ortaklara ödenecek tutar", c.odenecek_cumlesi(bu_ay, ozet["ortaklara_odenecek"]),
                    "bilgi", bag("Ay kapanışını açın", "yonetim-ay-kapanisi", {"ay": bu_ay}),
                    tutar=ozet["ortaklara_odenecek"], _kayit=("ay-kapanisi", bu_ay),
                ),  # fmt: skip
            ]
        return []

    # --- Bölümler ------------------------------------------------------------------------

    def bolumler(self) -> tuple[str, ...]:
        """Rolün gördüğü bölümler. Para bilgisi alamayan hesapta "Bugün para" bölümü yoktur."""
        return tuple(k for k in c.BOLUMLER[self.b.rol] if k != "para" or self.hb)

    def bolum(self, kimlik: str) -> tuple[list[dict], int]:
        """Bölümün satırları ve bölümdeki bütün işlerin sayısı. Satırlar sıralıdır ve en çok yedi tanedir."""
        if kimlik != "para" and self.satis:
            self.satis_izni()
        if kimlik == "once":
            talepler = [
                self.talep_satiri(
                    t, c.talep_suresi_doldu((self.an - t["bitis"]).total_seconds()), "gecikti",
                    _oncelik=(self.an - t["bitis"]).total_seconds(),
                )  # fmt: skip
                for t in self.talepler["once"]
            ]
            gorevler, gorev_sayisi = self.gorev_satirlari("gecikti")
            firsatlar, firsat_sayisi = self.geciken_firsatlar()
            kararlar, odemeler = self.karar_satirlari(True), self.odeme_talebi_satirlari(True)
            # En çok geciken iş öncedir. Gecikme süreye göre ölçülür. Eşit gecikmede kaynak sırası korunur.
            # Müşteri desteğinde talepler her zaman görevlerden önce gelir.
            satirlar = sorted(
                [*talepler, *gorevler, *firsatlar, *kararlar, *odemeler],
                key=lambda s: (self.destek and s["tur"] != "talep", -s["_oncelik"]),
            )
            return satirlar, len(talepler) + gorev_sayisi + firsat_sayisi + len(kararlar) + len(odemeler)
        if kimlik == "isler":
            talepler = [self.talep_satiri(t, c.TALEP_BUGUN_DOLUYOR, "bugun", saat=f"{t['bitis']:%H:%M}") for t in self.talepler["isler"]]
            takvim = self.takvim_satirlari()
            gorevler, gorev_sayisi = self.gorev_satirlari("bugun")
            # Saatli işler saat sırasıyla önce gelir. Saatsiz görevler sonra gelir.
            saatli = sorted(
                [*takvim, *talepler, *(g for g in gorevler if g["saat"])],
                key=lambda s: (self.destek and s["tur"] != "talep", s["saat"]),
            )
            return [*saatli, *(g for g in gorevler if not g["saat"])], len(takvim) + len(talepler) + gorev_sayisi
        if kimlik == "bekleyenler":
            talepler = [
                self.talep_satiri(t, c.talep_yanit_bekliyor((self.an - t["acilis"]).total_seconds()), "bekliyor")
                for t in self.talepler["bekleyenler"]
            ]
            satirlar = [
                *talepler, *self.karar_satirlari(False), *self.odeme_bildirimi_satirlari(), *self.odeme_talebi_satirlari(False),
                *self.belge_satirlari(),
            ]  # fmt: skip
            return satirlar, len(satirlar)
        if kimlik == "yeniler":
            adaylar, aday_sayisi = self.yeni_adaylar()
            atamalar = self.yeni_atamalar()
            talepler = [
                self.talep_satiri(t, c.yeni_kayit_cumlesi(t["acilis"].date().isoformat(), self.gun, "açıldı"), "yeni")
                for t in self.talepler["yeniler"]
            ]
            # Aynı kaydı açan satırlardan yalnız ilki kalır. Örnek: yeni açılan ve yeni atanan aynı talep.
            gorulen = {str(s["baglanti"]) for s in adaylar}
            ek = []
            for s in [*atamalar, *talepler]:
                if str(s["baglanti"]) not in gorulen:
                    gorulen.add(str(s["baglanti"]))
                    ek.append(s)
            return [*adaylar, *ek], aday_sayisi + len(ek)
        satirlar = self.para_satirlari()
        return satirlar, len(satirlar)

    def muhasebe_listesi(self, metin: str, arama: dict) -> dict | None:
        """Muhasebenin ödeme listesi. Önceki ayın kapanışı bitmediyse ödeme talepleri açılmamıştır.

        O zaman bağlantı ay kapanışı sayfasına gider.
        """
        if not self.hb:
            return None
        ay = self.g.onceki_ay
        if self.talepleri_acik(ay):
            return bag(metin, "yonetim-odemeler", {}, {"ay": ay, **arama})
        return bag("Ay kapanışını açın", "yonetim-ay-kapanisi", {"ay": ay})

    def tumu(self, kimlik: str) -> dict | None:
        """Bölümün ana listesine giden bağlantı. Liste süzülmüş açılır."""
        muhasebe = self.b.rol == "muhasebe"
        if self.destek and kimlik in ("once", "bekleyenler"):
            return bag("Açık destek taleplerini açın", "crm-destek", {}, {"durum": "acik"})
        if kimlik == "once":
            return self.muhasebe_listesi("Ödeme taleplerini açın", {}) if muhasebe else bag("Bütün görevleri açın", "crm-gorevler")
        if kimlik == "isler":
            return bag("Bütün görevleri açın", "crm-gorevler")
        if kimlik == "bekleyenler":
            if muhasebe:
                return self.muhasebe_listesi("Bekleyen ödeme taleplerini açın", {"durum": "bekliyor"})
            return bag("Açık destek taleplerini açın", "crm-destek", {}, {"durum": "acik"})
        if kimlik == "yeniler":
            return bag("Yeni adayları açın", "crm-adaylar", {}, {"adim": "arama"})
        if not self.b.personel:
            return bag("Ödemelerinizi açın", "odemeler")
        if muhasebe:
            return self.muhasebe_listesi("Ödeme taleplerini açın", {})
        return bag("Ay kapanışını açın", "yonetim-ay-kapanisi", {"ay": self.g.bu_ay})

    def siradaki(self) -> tuple[str, dict] | None:
        """Sıradaki iş: günü en yakın açık görev ya da açık fırsatın kapanış günü. Cümlesi ve bağlantısı döner."""
        if not self.satis:
            return None
        adaylar = []
        gorev = self.s.siradaki_gorev(kendi=self.destek)
        if gorev:
            kayit = Sorgular.gorev_kaydi(gorev)
            gunu = frappe.utils.get_datetime(gorev.gunu).date().isoformat()
            adaylar.append((gunu, 0, c.siradaki_cumle(gunu, "gorev", gorev.title or ""), kayit_baglantisi(kayit["tur"], kayit["kod"])))
        firsat = None if self.destek else self.s.siradaki_firsat()
        if firsat:
            gunu = str(firsat.expected_closure_date)[:10]
            ad = kayit_adi("CRM Deal", firsat) or firsat.sp_kod
            adaylar.append((gunu, 1, c.siradaki_cumle(gunu, "firsat", ad), kayit_baglantisi("firsat", firsat.sp_kod)))
        if not adaylar:
            return None
        _, _, cumle, baglanti = min(adaylar, key=lambda a: (a[0], a[1]))
        return cumle, baglanti


def _guvenli_bolum(gun: Gun, kimlik: str) -> tuple[list[dict], int] | None:
    """Çerçeve için bölümü okur. Beklenmeyen hatada `None` döner: öteki bölümler etkilenmez.

    İzin ve sözleşme hataları olduğu gibi çıkar. O hatalar isteğin tamamı içindir.
    """
    try:
        return gun.bolum(kimlik)
    except (ApiHatasi, frappe.PermissionError, frappe.ValidationError):
        raise
    except Exception:  # noqa: BLE001 - bir bölümün hatası sayfanın tamamını durdurmaz
        frappe.logger("sales_partner_core").exception("Bugün: %s bölümü okunamadı.", kimlik)
        return None


def bugun_getir(b: Baglam) -> dict:
    """`GET /bugun`. Günün tarihini, özet cümlesini, tek ana eylemi ve rolün gördüğü bölümleri döner."""
    gun = Gun(b)
    kimlikler = gun.bolumler()
    okunan = {k: _guvenli_bolum(gun, k) for k in kimlikler}
    is_bolumleri = [k for k in kimlikler if k in c.IS_BOLUMLERI]
    hatali = any(okunan[k] is None for k in is_bolumleri)
    sayi = {k: (okunan[k][1] if okunan.get(k) else 0) for k in c.BOLUM_KIMLIKLERI}
    if not hatali and sum(sayi[k] for k in is_bolumleri) == 0:
        # Gün boş: dört iş bölümünde hiç satır yok. "Bugün para" bu sayıma girmez.
        siradaki = gun.siradaki()
        return {
            "tarih": gun.gun,
            "ozet_cumlesi": c.BOS_GUN_BASLIGI,
            "ana_eylem": None,
            "bolumler": [{"kimlik": "para", "baslik": c.BOLUM_BASLIKLARI["para"]}] if sayi["para"] > 0 else [],
            "bos_gun": {
                "baslik": c.BOS_GUN_BASLIGI,
                "cumle": c.BOS_GUN_CUMLESI,
                "siradaki_cumle": siradaki[0] if siradaki else None,
                "baglanti": siradaki[1] if siradaki else None,
            },
        }
    ana_eylem = None
    # Müşteri desteğinde bölümlerin sırası farklıdır. Ana eylem ekrandaki ilk dolu bölümün işidir.
    for kimlik in kimlikler if gun.destek else c.ANA_EYLEM_METINLERI:
        metin = c.ANA_EYLEM_METINLERI[kimlik]
        if okunan.get(kimlik) and okunan[kimlik][0]:
            ana_eylem = {**okunan[kimlik][0][0]["baglanti"], "metin": metin}
            break
    gorusme = sum(1 for s in (okunan.get("isler") or ([], 0))[0] if s["tur"] == "gorusme")
    return {
        "tarih": gun.gun,
        "ozet_cumlesi": c.gunun_ozeti(b.rol, gorusme, sayi["isler"] - gorusme, sayi["once"], sayi["bekleyenler"]),
        "ana_eylem": ana_eylem,
        "bolumler": [{"kimlik": k, "baslik": c.BOLUM_BASLIKLARI[k]} for k in kimlikler],
        "bos_gun": None,
    }


def bolum_getir(b: Baglam, bolum: str) -> dict:
    """`GET /bugun/bolumler/{bolum}`. Rolün görmediği ve bilinmeyen bölüm 404 döner."""
    gun = Gun(b)
    if bolum not in gun.bolumler():
        raise kayit_yok()
    satirlar, toplam = gun.bolum(bolum)
    satirlar = satirlar[: c.SATIR_SINIRI]
    gun.telefonlari_yaz(satirlar)
    return {
        "kimlik": bolum,
        "baslik": c.BOLUM_BASLIKLARI[bolum],
        "cumle": c.bolum_cumlesi(bolum, b.rol, toplam, gun.gun),
        "toplam": toplam,
        "satirlar": [gun.disari(s) for s in satirlar],
        "fazlasi_cumlesi": c.fazlasi_cumlesi(toplam, c.SATIR_SINIRI, "iş"),
        "tumu": gun.tumu(bolum),
    }
