"""Bugün ve Dashboard sayfalarının gördüğü destek talepleri.

Görme kuralı `GET /crm/destek/talepler` ucundaki kuralla aynıdır. Kuralı bu dosya yeniden yazmaz.
Kural `destek.Talepler._gorunur` işlevindedir ve burada o işlev çağrılır. Böylece iki uç aynı talebi görür.

Liste ucu bütün kayıtları okuyan depoyu kullanır. Özet sayfası için bu pahalıdır.
Bu dosya `Talepler` sınıfına dar bir depo verir. Dar depo yalnız aday taleplerin gösterdiği kayıtları taşır:
- taleplerin bağlı olduğu kişi, kurum, fırsat ve aday,
- e-posta adresi taleplerdeki müşteri adresiyle eşleşen kişi ve aday.
Kayıtların görme ölçütü sorgunun içindedir. Kural `ozet_sorgulari.Kapsam` sınıfındadır.

Sorgu sayısı sabittir: talepler, dört bağlı tablo, iki adres sorgusu, durum listesi ve süre kuralları.
Talep başına sorgu yoktur. Adresin kaç projede kayıtlı olduğu da toplu okunur ve `Talepler` nesnesine önceden yazılır.

Aday talepler veritabanında daraltılır: yalnız açık talepler ve istenen günden beri açılan talepler okunur.
Projesi yazılı talepte proje de sorguda süzülür. Öteki projenin talebi hiç okunmaz.
Helpdesk kurulu değilse liste boştur.
"""

import datetime

import frappe
from frappe.query_builder.functions import IfNull
from frappe.utils import get_datetime
from pypika import Order

from sales_partner_core.bicim import kucuk
from sales_partner_core.crm import destek
from sales_partner_core.crm.ozet_sorgulari import Sorgular, bos, dolu, gun_basi, kayit_adi
from sales_partner_core.crm.sabitler import HELPDESK_ONCELIKLERI, KAYIT_TURLERI, OKUMA_SINIRI

TALEP = destek.TALEP
KAPALI_DURUMLAR = ("cozuldu", "kapali")
# Talebin CRM kaydına bağları: alan -> tablo. Sıra `destek.Talepler._gorunur` ile aynıdır.
BAGLAR = (("sp_kisi", "Contact"), ("sp_kurum", "CRM Organization"), ("sp_firsat", "CRM Deal"), ("sp_aday", "CRM Lead"))


class DarDepo:
    """`destek.Talepler` sınıfının istediği kadar depo. Yalnız taleplerin gösterdiği görünen kayıtları taşır."""

    def __init__(self, s: Sorgular):
        self.b = s.b
        self.kisi_rehberi = s.rehber
        self._addan: dict[tuple[str, str], dict] = {}
        self.kisiler: list[dict] = []
        self.adaylar: list[dict] = []

    def liste(self, tur: str) -> list[dict]:
        return {"kisi": self.kisiler, "aday": self.adaylar}[tur]

    def ekle(self, tablo: str, satir) -> dict:
        """Görünen kaydı depoya koyar. Aynı kayıt ikinci kez eklenmez."""
        anahtar = (tablo, satir.name)
        if anahtar not in self._addan:
            tur = KAYIT_TURLERI[tablo]
            eposta = satir.get("eposta") or None
            kayit = {"_ad": satir.name, "_tur": tur, "kod": satir.sp_kod, "ad": kayit_adi(tablo, satir), "eposta": eposta}
            self._addan[anahtar] = kayit
            if tur in ("kisi", "aday"):
                self.liste(tur).append(kayit)
        return self._addan[anahtar]


def _aday_talepler(s: Sorgular, kapali_durumlar: list[str], bas: str | None) -> list:
    """Görme kuralından geçecek talepler: açık talepler ve `bas` gününden beri açılan talepler. Yeni talep öncedir."""
    t = frappe.qb.DocType(TALEP)
    proje_alani = frappe.get_meta(TALEP).has_field("sp_proje")
    acik = t.status.isnull() | t.status.notin(kapali_durumlar) if kapali_durumlar else t.name.isnotnull()
    zaman = (acik | (t.creation >= gun_basi(bas))) if bas else acik
    olcut = dolu(t.sp_kod) & (IfNull(t.is_merged, 0) == 0) & zaman
    alanlar = [
        t.name, t.sp_kod, t.subject, t.status, t.priority, t.raised_by, t.contact, t._assign, t.creation,
        t.first_responded_on, t.sp_kisi, t.sp_kurum, t.sp_firsat, t.sp_aday,
    ]  # fmt: skip
    if proje_alani:
        # Talebin projesi yazılıysa öteki projenin talebi hiç okunmaz.
        olcut = olcut & (bos(t.sp_proje) | (t.sp_proje == s.b.proje))
        alanlar.append(t.sp_proje)
    return (
        frappe.qb.from_(t)
        .select(*alanlar)
        .where(olcut)
        .orderby(t.creation, order=Order.desc)
        .orderby(t.name, order=Order.desc)
        .limit(OKUMA_SINIRI)
        .run(as_dict=True)
    )


def gorunen_talepler(s: Sorgular, an: datetime.datetime, bas: str | None = None) -> list[dict]:
    """Kullanıcının gördüğü talepler: açık olanlar ve `bas` gününden beri açılanlar. Yeni talep öncedir.

    Her satır şunları taşır: `kod`, `konu`, `durum`, `acik`, `acilis`, `bitis`, `musteri_adi`, `sorumlu` ve `ilk_yanit`.
    `bitis` çözüm süresinin dolduğu andır. Kapalı talepte ve süre kuralı olmayan öncelikte boştur.
    """
    if not destek.kurulu():
        return []
    dar = DarDepo(s)
    t = destek.Talepler(dar)
    t.simdi = an
    durum_kodlari = t._durum_kodlari
    ham = _aday_talepler(s, sorted(ad for ad, kod in durum_kodlari.items() if kod in KAPALI_DURUMLAR), bas)
    if not ham:
        return []
    for satir in ham:
        satir.name = str(satir.name)
    # Bağlı kayıtlar: tablo başına bir sorgu. Görme ölçütü sorguda hesaplanır.
    for alan, tablo in BAGLAR:
        for k in s.kayitlar(tablo, adlar={h[alan] for h in ham if h[alan]}):
            if k.gorunur:
                dar.ekle(tablo, k)
    # Müşteri adresleri: adresle eşleşen kişi ve adaylar ve adresin kayıtlı olduğu projeler.
    adresler = {kucuk(h.raised_by.strip()) for h in ham if h.raised_by and h.raised_by.strip()}
    projeler: dict[str, set] = {adres: set() for adres in adresler}
    for tablo in ("Contact", "CRM Lead"):
        for k in s.kayitlar(tablo, adresler=adresler):
            adres = kucuk(k.eposta or "")
            if adres in projeler:
                projeler[adres].add(s.rehber.projesi(k.sahip))
            if k.gorunur:
                dar.ekle(tablo, k)
    t._adres_projeleri = projeler

    gorunen = []
    for h in ham:
        atananlar = destek._atananlar(h.get("_assign"))
        if t._gorunur(h, atananlar):
            gorunen.append((h, atananlar))
    if not gorunen:
        return []
    kisi_adlari, aday_adlari = t._musteri_adlari([h for h, _ in gorunen])
    sureler = destek.sla_dakikalari(s.b.proje)
    oncelikler = {ad: kod for kod, ad in HELPDESK_ONCELIKLERI.items()}
    sonuc = []
    for h, atananlar in gorunen:
        adres = destek._adres(h.raised_by)
        kisi = dar._addan.get(("Contact", h.sp_kisi)) if h.sp_kisi else t._eslesen("kisi", adres)
        aday = dar._addan.get(("CRM Lead", h.sp_aday)) if h.sp_aday else t._eslesen("aday", adres)
        durum = durum_kodlari.get(h.status, "acik")
        acik = durum not in KAPALI_DURUMLAR
        acilis = get_datetime(h.creation)
        bitis = destek.sla_hesapla(durum, acilis, sureler.get(oncelikler.get(h.priority, "orta")), an)[2]
        sonuc.append(
            {
                "kod": h.sp_kod,
                "konu": h.subject or "",
                "durum": durum,
                "acik": acik,
                "acilis": acilis,
                "bitis": bitis if acik else None,
                "musteri_adi": (kisi["ad"] if kisi else None)
                or (aday["ad"] if aday else None)
                or kisi_adlari.get(h.sp_kisi or h.contact)
                or aday_adlari.get(h.sp_aday)
                or h.raised_by
                or "Müşteri",
                "sorumlu": atananlar[0] if atananlar else None,
                "ilk_yanit": get_datetime(h.first_responded_on) if h.first_responded_on else None,
            }
        )
    return sonuc
