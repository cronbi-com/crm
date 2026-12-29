"""Destek talepleri: liste, ayrıntı, açma, durum, yanıt, iç not, hazır yanıt ve rapor.

Talep resmî Frappe Helpdesk kaydıdır (`HD Ticket`). Bu modül o kayda bağdaştırıcıdır, ikinci kopya tutmaz.
- Müşterinin ve ekibin mesajı `Communication` kaydıdır.
- İç not ve olay, Frappe'nin `Comment` kaydıdır. Helpdesk 15 iç notu bu kayıtta tutar.
- Eski `HD Ticket Comment` satırları da okunur. tradehub_core süre uyarısını oraya yazar.
- Sorumlu, Frappe'nin atama kaydıdır (`ToDo`).

Görme kuralı sözleşmenin kuralıdır ve bu modülde kurulur:
- Sahip, operasyon, müşteri desteği ve muhasebe kendi projesinin bütün taleplerini görür. Muhasebe yazamaz.
  Talebin projesi `Talepler._projede` işlevindeki sırayla bulunur. Öteki projenin talebi 404 döner.
- Ortak kendisine atanan talebi ve kendi kişisine, kurumuna, fırsatına ya da adayına bağlı talebi görür.
- Ağ lideri ayrıca ekibindeki üyelere atanan ve onların kayıtlarına bağlı talepleri görür.
- Görülemeyen talep 404 döner.

Helpdesk, "Agent" rolü olmayan kullanıcıyı müşteri sayar. CRM kullanıcısının bu rolü yoktur.
Bu yüzden talep sistem kaydı olarak okunur ve sistem kimliğiyle yazılır.
Gerekçe `sistem_kimligi` açıklamasındadır.
Hedef talebi kullanıcı seçmez. Hedef, yukarıdaki kuraldan geçen taleplerden gelir.

Çözüm süresi önceliğe göre dakikadır. Süre talebin açılışından sayılır.
tradehub_core kuruluysa süre `Helpdesk SLA Policy`, hazır yanıt `Helpdesk Canned Response` tablosundadır.
Kurulu değilse süre kuralı bu uygulamanın `SP Destek SLA` tablosunda, hazır yanıt Helpdesk'in `HD Saved Reply` tablosunda durur.

İşlevler işlemi kesinleştirmez. İsteği Frappe kesinleştirir. Hata olursa yönlendirici geri alır.
"""

import contextlib
import datetime
import html
import json
import re
from functools import cached_property

import frappe
from frappe.model.rename_doc import rename_doc
from frappe.utils import get_datetime, now_datetime

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok, yetki_yok
from sales_partner_core.bicim import gun_metni, kucuk
from sales_partner_core.crm import bildirim, denetim, destek_ekleri, eposta, eposta_sonucu, kurulum, sayfalama
from sales_partner_core.crm import eposta_sablonu as sablon
from sales_partner_core.crm.denetim_degerleri import fark
from sales_partner_core.crm.depo import Depo, simdi, tr_anahtar
from sales_partner_core.crm.kayitlar import (
    acik_alanlar,
    bag_gorunmuyor,
    duzenleme_formu,
    eslesme_yok,
    hareket_yaz,
    kaydi_kilitle,
    nesne,
    surum_eski,
    ust_kaydi_kilitle,
)
from sales_partner_core.crm.sabitler import (
    HELPDESK_DURUMLARI,
    HELPDESK_ONCELIKLERI,
    OKUMA_SINIRI,
    SLA_YAKLASMA_DAKIKA,
    SLA_YAKLASMA_ORANI,
    TABLOLAR,
    TALEP_DURUM_ADLARI,
    TALEP_DURUMU_TURDEN,
    TALEP_GECISLERI,
    TALEP_KATEGORI_ADLARI,
    TALEP_METNI_EN_UZUN,
    TALEP_ONCELIK_ADLARI,
    TALEP_TURU_ADLARI,
    VARSAYILAN_SLA_DAKIKA,
    VARSAYILAN_TALEP_KATEGORISI,
)
from sales_partner_core.crm.sema import EPOSTA, form_semasi, semayla_dogrula
from sales_partner_core.crm.yetki import izin_gerekli, izinler, projesinde, yazma_izni

TALEP = "HD Ticket"
SISTEM = "Administrator"
KAPSAMLAR = ("hepsi", "benim", "atanmamis")
# Sorumluyu yalnız bu roller değiştirir.
ATAYAN_ROLLER = ("sahip", "operasyon", "destek", "ag-lideri")
# Bu uçların yazdığı olay satırı `Comment` kaydının "subject" alanında bu işareti taşır.
OLAY_ISARETI = "sp-destek-olayi"
# Yanıt e-posta kuyruğuna girince akışa yazılan olay. Olayı kişi değil sistem yazar.
KUYRUK_OLAYI = "Yanıt e-posta kuyruğuna alındı."
SISTEM_ADI = "Sistem"
# tradehub_core süre uyarısını iç nota bu işaretle yazar. Akışta olay olarak görünür.
SURE_UYARISI = re.compile(r"^\[SLA-[A-Z-]+\]\s*")
YER_TUTUCU = re.compile(r"\{(musteri_adi|talep_kodu|sorumlu_adi)\}")
_BLOK = re.compile(r"<(script|style)\b[^>]*>.*?</\1\s*>", re.IGNORECASE | re.DOTALL)
_YORUM = re.compile(r"<!--.*?-->", re.DOTALL)
_SATIR_SONU = re.compile(r"<br\s*/?>|</(p|div|li|tr|h[1-6]|blockquote)\s*>", re.IGNORECASE)
# Etiket, adından sonra boşluk, eğik çizgi ya da kapanış işareti taşır. "<ali@firma.test>" etiket sayılmaz.
_ETIKET = re.compile(r"</?[A-Za-z][A-Za-z0-9:-]*(\s[^>]*)?/?>")
SLA_SIRASI = {"gecti": 0, "yaklasiyor": 1, "zamaninda": 2, "yok": 2}
# Saatin "-de" eki son okunan sayıya göre değişir. Örnek: 14:00’te, 09:30’da.
_BIRLER_EKI = {1: "de", 2: "de", 3: "te", 4: "te", 5: "te", 6: "da", 7: "de", 8: "de", 9: "da"}
_ONLAR_EKI = {0: "da", 10: "da", 20: "de", 30: "da", 40: "ta", 50: "de"}


# --- Kurulum ve sistem kimliği -----------------------------------------------------


def kurulu() -> bool:
    """Frappe Helpdesk kurulu mu ve destek alanları eklenmiş mi?"""
    return kurulum.helpdesk_kurulu() and frappe.get_meta(TALEP).has_field("sp_kod")


def kurulu_olmali() -> None:
    if not kurulu():
        raise ApiHatasi(409, "kurulum-eksik", "Destek uygulaması kurulu değil. Yöneticinize haber verin.")


def tablo_var(tablo: str) -> bool:
    """tradehub_core tablosu var mı? Testler bu işlevi değiştirerek iki depoyu da dener."""
    return kurulum.tablo_var(tablo)


@contextlib.contextmanager
def sistem_kimligi():
    """İçindeki Helpdesk yazmasını sistem kimliğiyle yaptırır. Çıkışta oturumdaki kullanıcıya döner.

    Neden gerekli: Helpdesk "Agent" rolü olmayan kullanıcıyı müşteri sayar. Ölçülen davranışlar şunlardır:
    - Talebi açan kişi talebin müşterisi yazılır. Sözleşmede talep müşteri adına açılır.
    - Müşteri kapalı talebi değiştiremez ve talebi puan vermeden çözemez.
    - Mesaj kaydedilince Helpdesk talebi izin denetimiyle yeniden kaydeder. CRM kullanıcısının bu izni yoktur.
    Bu kurallar `ignore_permissions` bayrağıyla aşılmaz. tradehub_core da talebi aynı yolla açar.

    Yetkiyi bu modül verir: rol `yazma_izni` ile, talep görme kuralıyla denetlenir.
    Hedef talep kullanıcıdan gelmez, görünen taleplerden gelir. İşi yapan kişi kayıtta ayrıca yazar:
    mesajda `user`, iç notta ve olayda `comment_email`, atamada `assigned_by` alanı.
    `frappe.set_user` kullanılmaz. O işlev oturum verisini de siler.
    """
    onceki = frappe.session.user
    frappe.local.session.user = SISTEM
    try:
        yield
    finally:
        frappe.local.session.user = onceki


# --- Metin -------------------------------------------------------------------------


def _satirlari_toparla(metin: str) -> str:
    satirlar = [re.sub(r"[ \t\r\f\v\xa0]+", " ", s).strip() for s in metin.split("\n")]
    sonuc: list[str] = []
    for s in satirlar:
        # Art arda gelen boş satırlar tek boş satır olur.
        if s or (sonuc and sonuc[-1]):
            sonuc.append(s)
    return "\n".join(sonuc).strip()


def metni_temizle(giris) -> str:
    """Kullanıcının yazdığı metinden HTML etiketlerini atar. Sonuç düz metindir."""
    if not isinstance(giris, str):
        return ""
    return _satirlari_toparla(_ETIKET.sub("", _YORUM.sub("", _BLOK.sub("", giris))))


def html_duz_metin(icerik) -> str:
    """Saklanan HTML'i düz metne çevirir. Paragraf ve satır sonu yeni satır olur.

    Frappe gelen e-postadaki betik etiketini silmez, kaçışlar. Kaçış çözülünce etiket yeniden görünür.
    Bu yüzden etiketler kaçış çözüldükten sonra bir kez daha atılır.
    """
    metin = _YORUM.sub("", _BLOK.sub("", icerik or ""))
    metin = html.unescape(_ETIKET.sub("", _SATIR_SONU.sub("\n", metin)))
    return _satirlari_toparla(_ETIKET.sub("", _YORUM.sub("", _BLOK.sub("", metin))))


def metin_html(metin: str) -> str:
    """Düz metni kaçışlayarak HTML yapar. Metin alanları HTML saklar."""
    return "<br>".join(html.escape(s) for s in metin.split("\n"))


def saat_eki(zaman: datetime.datetime) -> str:
    sayi = zaman.minute or zaman.hour
    return _BIRLER_EKI[sayi % 10] if sayi % 10 else _ONLAR_EKI[sayi]


def ekli_saat(zaman: datetime.datetime) -> str:
    """Saati ekiyle yazar. Örnek: 16:30’da."""
    return f"{zaman:%H:%M}’{saat_eki(zaman)}"


# --- Çözüm süresi --------------------------------------------------------------------


def sla_dakikalari(proje: str | None) -> dict[str, int | None]:
    """Projenin önceliğe göre çözüm süresi, dakika. Değer `None` ise o öncelikte süre kuralı yoktur.

    Süre üç katmandan okunur. Sonraki katman öncekini ezer:
    1. Hazır süre. Kuralı hiç yazılmamış öncelik bu süreyi kullanır.
    2. tradehub_core kuruluysa platformun ortak kuralı: `Helpdesk SLA Policy`.
       Bu tabloda öncelik tektir. Tablo proje başına satır tutamaz. Kural bütün projelerin başlangıç değeridir.
    3. Projenin kendi kuralı: `SP Destek SLA`. Her proje yalnız kendi satırını okur.
    Kuralı kapatılmış önceliğin süresi yoktur.
    """
    sonuc: dict[str, int | None] = dict(VARSAYILAN_SLA_DAKIKA)
    kurallar = []
    if tablo_var("Helpdesk SLA Policy"):
        kodlar = {ad: kod for kod, ad in HELPDESK_ONCELIKLERI.items()}
        # Sistem işi: süre kuralı yönetim verisidir. Yanıta yalnız hesaplanan süre durumu çıkar.
        satirlar = frappe.get_all(
            "Helpdesk SLA Policy", fields=["priority", "is_active", "resolution_minutes"], limit=20
        )
        kurallar += [(kodlar.get(s.priority), s.is_active, s.resolution_minutes) for s in satirlar]
    if proje:
        # Sistem işi: `SP Destek SLA` iç tablodur. Süzgeç çağıranın projesidir. Yanıta yalnız süre durumu çıkar.
        satirlar = frappe.get_all(
            "SP Destek SLA", filters={"proje": proje}, fields=["oncelik", "etkin", "cozum_dakika"], limit=20
        )
        kurallar += [(s.oncelik, s.etkin, s.cozum_dakika) for s in satirlar]
    for kod, etkin, dakika in kurallar:
        if kod in sonuc:
            sonuc[kod] = int(dakika) if etkin and dakika else None
    return sonuc


def sla_hesapla(
    durum: str, acilis: datetime.datetime, dakika: int | None, an: datetime.datetime
) -> tuple[str, str, datetime.datetime | None]:
    """Çözüm süresinin durumunu, cümlesini ve bitiş zamanını döner.

    Bitiş, açılış zamanına sürenin eklenmesiyle bulunur. Çalışma saati ve bekleme süresi düşülmez.
    """
    bitis = acilis + datetime.timedelta(minutes=dakika) if dakika else None
    if durum == "cozuldu":
        return "yok", "Bu talep çözüldü.", bitis
    if durum == "kapali":
        return "yok", "Bu talep kapandı.", bitis
    if not bitis:
        return "yok", "Bu talep için çözüm süresi tanımlı değil.", None
    if an > bitis:
        return "gecti", "Çözüm süresi geçti.", bitis
    kalan = (bitis - an).total_seconds() / 60
    yakin = kalan < dakika * SLA_YAKLASMA_ORANI or kalan < SLA_YAKLASMA_DAKIKA
    cumle = (
        f"Çözüm süresi {gun_metni(bitis.date().isoformat())} günü saat {bitis:%H:%M}’{saat_eki(bitis)} doluyor."
    )
    return ("yaklasiyor" if yakin else "zamaninda"), cumle, bitis


# --- Okuma: görünen talepler ---------------------------------------------------------


def _atananlar(deger) -> list[str]:
    try:
        liste = json.loads(deger) if deger else []
    except ValueError:
        return []
    return [k for k in liste if isinstance(k, str)] if isinstance(liste, list) else []


def eposta_anahtari(adres: str) -> str:
    """Adresin karşılaştırma biçimi. Türkçe küçültme burada kullanılmaz: `INFO@` adresi `ınfo@` olurdu."""
    return adres.strip().lower()


def _adres(deger) -> str | None:
    """Değer e-posta adresine benziyorsa adresi döner. Helpdesk bu alana kullanıcı adı da yazabilir."""
    adres = (deger or "").strip()
    return adres if EPOSTA.match(adres) else None


class Talepler:
    """Bir isteğin gördüğü destek talepleri. Her liste ilk istendiğinde bir kez okunur.

    `adlar` verilirse yalnız o talepler okunur. Görme kuralı değişmez: talep yine `_gorunur` denetiminden geçer.
    """

    def __init__(self, d: Depo, adlar: list | None = None):
        self.d = d
        self.adlar = adlar
        self.b = d.b
        self.simdi = simdi()
        self._adres_projeleri: dict[str, set] = {}
        # Taleplerle ilgili adaylar. Aday listesinin tamamı okunmadıysa `satirlar` bu listeyi doldurur.
        self._secilen_adaylar: list[dict] | None = None

    @property
    def _adaylar(self) -> list[dict]:
        return self.d.adaylar if self._secilen_adaylar is None else self._secilen_adaylar

    @cached_property
    def _addan(self) -> dict[tuple[str, str], dict]:
        """(Frappe tablosu, kayıt adı) -> taleplerin gösterebileceği görünen kayıt."""
        return self.d._addan if self._secilen_adaylar is None else self.d.adaylarla(self._secilen_adaylar)

    @cached_property
    def durum_kayitlari(self) -> list:
        # Durum listesi sabit yönetim verisidir. Satış kullanıcısının bu tabloda izni olmayabilir.
        return frappe.get_all("HD Ticket Status", fields=["name", "category", "enabled"], limit=200)

    @cached_property
    def _durum_kodlari(self) -> dict[str, str]:
        """Helpdesk durumu -> sözleşme kodu. Adı listede olmayan durum türünden eşlenir."""
        adlar = {ad: kod for kod, ad in HELPDESK_DURUMLARI.items()}
        return {k.name: adlar.get(k.name) or TALEP_DURUMU_TURDEN.get(k.category, "acik") for k in self.durum_kayitlari}

    def helpdesk_durumu(self, kod: str) -> str:
        """Sözleşme kodunun Helpdesk durumu. Karşılığı yoksa 409 verir."""
        acik = [k for k in self.durum_kayitlari if k.enabled]
        hedef = HELPDESK_DURUMLARI[kod]
        if any(k.name == hedef for k in acik):
            return hedef
        # Hazır ad yoksa aynı koda eşlenen başka bir açık durum kullanılır.
        yedek = next((k.name for k in acik if self._durum_kodlari.get(k.name) == kod), None)
        if not yedek:
            raise eslesme_yok()
        return yedek

    @cached_property
    def _musteri_adresleri(self) -> set[str]:
        """Kullanıcının görebildiği kişilerin ve adayların e-posta adresleri."""
        kayitlar = [*self.d.kisiler, *self._adaylar]
        return {eposta_anahtari(k["eposta"]) for k in kayitlar if k["eposta"]}

    def _projede(self, s, atananlar: list[str]) -> bool:
        """Talep yönetim ekibinin projesinde mi? Talebin projesi sırayla şuradan bulunur:

        1. `sp_proje` alanı. Bu uçlardan açılan talepte alan doludur.
        2. Bağlı kişi, kurum, fırsat ya da aday. Bağlı kayıt bu projede görünüyorsa talep bu projededir.
        3. Sorumlunun projesi.
        4. Müşterinin adresi. Adres bu projenin bir kişisinde ya da adayında kayıtlıysa talep bu projededir.
        5. Sitenin varsayılan projesi. E-postayla gelen ve hiçbir kayda bağlanamayan talep buraya düşer.
        """
        if s.get("sp_proje"):
            return s.sp_proje == self.b.proje
        baglar = (("Contact", s.sp_kisi), ("CRM Organization", s.sp_kurum), ("CRM Deal", s.sp_firsat), ("CRM Lead", s.sp_aday))
        if any(ad for _, ad in baglar):
            return any(ad and (tablo, ad) in self._addan for tablo, ad in baglar)
        rehber = self.d.kisi_rehberi
        if atananlar:
            return any(rehber.projesi(k) == self.b.proje for k in atananlar)
        if self._adresle_gorunur(s):
            return True
        return rehber.varsayilan_proje == self.b.proje

    def _adres_tek_projede(self, adres: str) -> bool:
        """Adres yalnız bir projenin kişilerinde ve adaylarında mı kayıtlı?

        Aynı adres iki projede kayıtlıysa adres talebin projesini göstermez.
        Aksi hâlde bir projenin kullanıcısı, öteki projenin müşterisinin adresiyle aday açıp o müşterinin talebini görürdü.
        """
        if adres not in self._adres_projeleri:
            rehber = self.d.kisi_rehberi
            # Sistem işi: yalnız kayıtların sorumlusu okunur. Yanıta yalnız talebin görünüp görünmediği yansır.
            sahipler = frappe.get_all("CRM Lead", filters={"email": adres}, pluck="lead_owner", limit=OKUMA_SINIRI)
            for k in frappe.get_all(
                "Contact", filters={"email_id": adres, "user": ("is", "not set")}, fields=["sp_sahip", "owner"], limit=OKUMA_SINIRI
            ):
                sahipler.append(k.sp_sahip or k.owner)
            self._adres_projeleri[adres] = {rehber.projesi(sahip) for sahip in sahipler}
        return len(self._adres_projeleri[adres]) == 1

    def _adresle_gorunur(self, s) -> bool:
        """Bağı olmayan talep müşterinin adresinden eşlenir. Adres kullanıcının bir kaydında ve tek projede olmalıdır."""
        adres = eposta_anahtari(s.raised_by) if s.raised_by else ""
        return bool(adres) and adres in self._musteri_adresleri and self._adres_tek_projede(adres)

    def _gorunur(self, s, atananlar: list[str]) -> bool:
        if s.get("sp_proje") and s.sp_proje != self.b.proje:
            # Talebin projesi yazılıdır. Öteki projenin kullanıcısı talebi hiçbir yoldan göremez.
            return False
        if self.b.personel:
            # Yönetim ekibi yalnız kendi projesinin taleplerini görür.
            return self._projede(s, atananlar)
        ekip = self.d.kisi_rehberi.ekip
        if any(k == self.b.kullanici or k in ekip for k in atananlar):
            return True
        baglar = (
            ("Contact", s.sp_kisi),
            ("CRM Organization", s.sp_kurum),
            ("CRM Deal", s.sp_firsat),
            ("CRM Lead", s.sp_aday),
        )
        if any(ad for _, ad in baglar):
            # Bağı olan talebi bağlı kaydın sahibi görür. E-posta eşleşmesi bağın önüne geçmez.
            # Aksi hâlde ortak, başkasının müşterisinin adresiyle aday açıp o müşterinin talebini görürdü.
            return any(ad and (tablo, ad) in self._addan for tablo, ad in baglar)
        # Bağı olmayan talep e-postayla ya da Helpdesk ekranından açılmıştır. Müşterinin adresi eşlenir.
        return self._adresle_gorunur(s)

    @cached_property
    def _adresten(self) -> dict[str, dict[str, dict]]:
        """Kayıt türü -> e-posta adresi -> görünen ilk kayıt. Dizin bir kez kurulur."""
        dizin: dict[str, dict[str, dict]] = {"kisi": {}, "aday": {}}
        for tur, kayitlar in dizin.items():
            for k in self._adaylar if tur == "aday" else self.d.kisiler:
                if k["eposta"]:
                    kayitlar.setdefault(eposta_anahtari(k["eposta"]), k)
        return dizin

    def _eslesen(self, tur: str, adres: str | None) -> dict | None:
        """Görünen kayıtlardan e-postası bu adres olan ilk kayıt."""
        return self._adresten[tur].get(eposta_anahtari(adres)) if adres else None

    @cached_property
    def satirlar(self) -> list[dict]:
        if self.adlar is not None and not self.adlar:
            return []
        alanlar = [
            "name", "sp_kod", "subject", "status", "priority", "ticket_type", "raised_by", "contact",
            "agent_group", "_assign", "creation", "modified", "first_responded_on", "resolution_date",
            "sp_kategori", "sp_kisi", "sp_kurum", "sp_firsat", "sp_aday",
            # Alan eski kurulumda olmayabilir. Göç komutu alanı ekler.
            *(["sp_proje"] if frappe.get_meta(TALEP).has_field("sp_proje") else []),
        ]
        # Sistem işi: Helpdesk talebi yalnız "Agent" rolüne ve talebi açan müşteriye gösterir.
        # Sözleşmenin kapsamı farklıdır: rol, atama ve bağlı CRM kaydı. Kapsamı aşağıdaki `_gorunur` kurar.
        # Hedef küme kullanıcıdan gelmez. Görülemeyen talep bu listeden çıkmaz.
        ham = _talepleri_oku(alanlar, {"name": ("in", self.adlar)} if self.adlar is not None else {})
        self._secilen_adaylar = self.d.aday_sec(
            {s.sp_aday for s in ham if s.sp_aday}, {eposta_anahtari(s.raised_by) for s in ham if s.raised_by and s.raised_by.strip()}
        )
        gorunen = []
        for s in ham:
            atananlar = _atananlar(s.get("_assign"))
            if self._gorunur(s, atananlar):
                gorunen.append((s, atananlar))
        if not gorunen:
            return []
        adlar = [str(s.name) for s, _ in gorunen]
        son_mesaj = self._son_mesajlar(adlar)
        kisi_adlari, aday_adlari = self._musteri_adlari([s for s, _ in gorunen])
        sureler = sla_dakikalari(self.b.proje)
        rehber = self.d.kisi_rehberi
        rehber.adlari_yukle({a[0] for _, a in gorunen if a})
        oncelikler = {ad: kod for kod, ad in HELPDESK_ONCELIKLERI.items()}
        sonuc = []
        for s, atananlar in gorunen:
            adres = _adres(s.raised_by)
            kisi = self._addan.get(("Contact", s.sp_kisi)) if s.sp_kisi else self._eslesen("kisi", adres)
            aday = self._addan.get(("CRM Lead", s.sp_aday)) if s.sp_aday else self._eslesen("aday", adres)
            firsat = self._addan.get(("CRM Deal", s.sp_firsat)) if s.sp_firsat else None
            kurum = self._addan.get(("CRM Organization", s.sp_kurum)) if s.sp_kurum else None
            if not kurum and kisi and kisi.get("kurum_kodu"):
                kurum = self.d.bul("kurum", kisi["kurum_kodu"])
            musteri_adi = (
                (kisi["ad"] if kisi else None)
                or (aday["ad"] if aday else None)
                or kisi_adlari.get(s.sp_kisi or s.contact)  # `contact` adı yalnız yönetim ekibi için okunur
                or aday_adlari.get(s.sp_aday)
                or s.raised_by
                or "Müşteri"
            )
            durum = self._durum_kodlari.get(s.status, "acik")
            oncelik = oncelikler.get(s.priority, "orta")
            kategori = s.sp_kategori if s.sp_kategori in TALEP_KATEGORI_ADLARI else VARSAYILAN_TALEP_KATEGORISI
            acilis = get_datetime(s.creation)
            sla_durumu, sla_cumlesi, bitis = sla_hesapla(durum, acilis, sureler.get(oncelik), self.simdi)
            acik = durum not in ("cozuldu", "kapali")
            sorumlu = atananlar[0] if atananlar else None
            son_zaman, son_yon = son_mesaj.get(str(s.name), (acilis, None))
            son = max(acilis, son_zaman)
            if not acik:
                bekleyen = "yok"
            elif durum != "acik":
                bekleyen = "musteri"
            else:
                # Açık talepte son yazışma bizim yanıtımızsa sıra müşteridedir.
                bekleyen = "musteri" if son_yon == "Sent" else "biz"
            sonuc.append(
                {
                    "_ad": str(s.name),
                    "_atananlar": atananlar,
                    "_kisi": kisi["_ad"] if kisi else s.sp_kisi,
                    "_kurum": kurum["_ad"] if kurum else s.sp_kurum,
                    "_firsat": s.sp_firsat,
                    "_aday": aday["_ad"] if aday else s.sp_aday,
                    "_adres": eposta_anahtari(adres) if adres else None,
                    # Telefon yalnız aramada kullanılır ve yanıta çıkmaz. Kullanıcının göremediği kişinin telefonu aranmaz.
                    "_telefonlar": (kisi["telefon"] if kisi else None, aday["telefon"] if aday else None),
                    "_acilis": acilis,
                    "_son": son,
                    "_ilk_yanit": get_datetime(s.first_responded_on) if s.first_responded_on else None,
                    "_cozum": get_datetime(s.resolution_date) if s.resolution_date else None,
                    "_bitis": bitis,
                    "kod": s.sp_kod,
                    "konu": s.subject or "",
                    "durum": durum,
                    "durum_adi": TALEP_DURUM_ADLARI[durum],
                    "oncelik": oncelik,
                    "oncelik_adi": TALEP_ONCELIK_ADLARI[oncelik],
                    "kategori": kategori,
                    "kategori_adi": TALEP_KATEGORI_ADLARI[kategori],
                    "_tur": s.ticket_type or None,
                    "tur_adi": (TALEP_TURU_ADLARI.get(s.ticket_type) or s.ticket_type) if s.ticket_type else None,
                    "musteri_adi": musteri_adi,
                    "musteri_eposta": adres,
                    "kisi_kodu": kisi["kod"] if kisi else None,
                    "kurum_kodu": kurum["kod"] if kurum else None,
                    "kurum_adi": kurum["ad"] if kurum else None,
                    "firsat_kodu": firsat["kod"] if firsat else None,
                    "aday_kodu": aday["kod"] if aday else None,
                    # Sorumlunun kodu ortağın kodudur. Yönetim ekibinde `personel:` önekiyle e-posta adresidir.
                    "sorumlu_kodu": rehber.kimlik(sorumlu) if sorumlu else None,
                    "sorumlu_adi": rehber.ad(sorumlu) if sorumlu else None,
                    "takim_adi": s.agent_group or None,
                    "acilis_zamani": eposta.zaman_metni(acilis),
                    "son_hareket_zamani": eposta.zaman_metni(son),
                    "bekleyen": bekleyen,
                    "sla_durumu": sla_durumu,
                    "sla_cumlesi": sla_cumlesi,
                    # Çözüm süresinin bittiği an. Çözülen, kapanan ve süre kuralı olmayan talepte boştur.
                    "cozum_bitis_zamani": eposta.zaman_metni(bitis) if acik and bitis else None,
                    "acik": acik,
                    "surum": str(s.modified),
                }
            )
        return sonuc

    def _son_mesajlar(self, adlar: list[str]) -> dict[str, tuple[datetime.datetime, str]]:
        """Talep adı -> son yazışmanın zamanı ve yönü. Yön "Sent" ise son yazışma bizim yanıtımızdır."""
        # Mesaj talebin parçasıdır. Talepler yukarıda görme kuralından geçti.
        satirlar = frappe.get_all(
            "Communication",
            filters={
                "reference_doctype": TALEP,
                "reference_name": ("in", adlar),
                "communication_type": "Communication",
            },
            fields=["reference_name", "communication_date", "creation", "sent_or_received"],
            order_by="communication_date desc, creation desc",
            limit=OKUMA_SINIRI * 5,
        )
        sonuc: dict[str, tuple[datetime.datetime, str]] = {}
        for s in satirlar:
            zaman = get_datetime(s.communication_date or s.creation)
            ad = str(s.reference_name)
            if ad not in sonuc or zaman > sonuc[ad][0]:
                sonuc[ad] = (zaman, s.sent_or_received)
        return sonuc

    def _musteri_adlari(self, satirlar: list) -> tuple[dict, dict]:
        """Görünmeyen kişinin ve adayın adı. Müşterinin adı talebin kendi bilgisidir.

        Helpdesk `contact` alanını müşterinin adresinden kendisi doldurur. Bu alanın adı yalnız yönetim
        ekibine verilir. Aksi hâlde ortak, yazdığı bir adresin kime ait olduğunu öğrenirdi.
        """
        kisiler = {s.sp_kisi or (s.contact if self.b.personel else None) for s in satirlar}
        kisiler.discard(None)
        kisiler = {ad for ad in kisiler if ("Contact", ad) not in self._addan}
        adaylar = {s.sp_aday for s in satirlar if s.sp_aday and ("CRM Lead", s.sp_aday) not in self._addan}
        kisi_adlari, aday_adlari = {}, {}
        if kisiler:
            # Sistem işi: talebi gören kullanıcı müşterinin adını da görür. Yanıta yalnız ad çıkar.
            for k in frappe.get_all("Contact", filters={"name": ("in", list(kisiler))}, fields=["name", "full_name"]):
                kisi_adlari[k.name] = k.full_name or k.name
        if adaylar:
            # Sistem işi: aynı gerekçe. Yanıta yalnız adayın adı çıkar.
            for a in frappe.get_all("CRM Lead", filters={"name": ("in", list(adaylar))}, fields=["name", "lead_name"]):
                aday_adlari[a.name] = a.lead_name or ""
        return kisi_adlari, aday_adlari

    def bul(self, kod) -> dict | None:
        return next((s for s in self.satirlar if s["kod"] == kod), None)

    def bul_ya_da_404(self, kod) -> dict:
        satir = self.bul(kod)
        if not satir:
            raise kayit_yok()
        return satir

    # --- Atama ---------------------------------------------------------------------

    @cached_property
    def atanabilenler(self) -> list[str]:
        """Oturumdaki kullanıcının talep atayabildiği kişiler. Atama yetkisi yoksa liste boştur."""
        rehber = self.d.kisi_rehberi
        if self.b.rol in ("sahip", "operasyon", "destek"):
            # Muhasebe talebe yazamaz. Bu yüzden muhasebeye talep atanmaz.
            roller = ("sahip", "operasyon", "destek", "ag-lideri", "ortak")
            adaylar = [
                p.kullanici
                for p in rehber.profiller.values()
                if p.rol in roller and (not self.b.proje or p.proje == self.b.proje)
            ]
        elif self.b.rol == "ag-lideri":
            adaylar = [self.b.kullanici, *sorted(rehber.ekip)]
        else:
            return []
        # Hesabı kapalı kullanıcıya talep atanmaz.
        # Sistem işi: yalnız hesabın açık olup olmadığı okunur. Yanıta ad ve kod çıkar.
        acik = set(frappe.get_all("User", filters={"name": ("in", adaylar), "enabled": 1}, pluck="name"))
        return [k for k in adaylar if k in acik]

    def sorumlular(self) -> list[dict]:
        rehber = self.d.kisi_rehberi
        rehber.adlari_yukle(self.atanabilenler)
        secenekler = [{"kod": rehber.kimlik(k), "ad": rehber.ad(k)} for k in self.atanabilenler]
        return sorted(secenekler, key=lambda s: (tr_anahtar(s["ad"]), s["kod"]))


def _talepleri_oku(alanlar: list[str], suzgec: dict | None = None) -> list:
    """Kodu olan ve birleştirilmemiş taleplerin satırları. Görme kuralını çağıran uygular.

    Sınır aşılırsa en yeni talepler okunur. Böylece yeni açılan talep her zaman görünür.
    """
    # Sistem işi: gerekçe `Talepler.satirlar` içindedir.
    return frappe.get_all(
        TALEP,
        fields=alanlar,
        filters={"sp_kod": ("is", "set"), "is_merged": 0, **(suzgec or {})},
        order_by="creation desc, name desc",
        limit=OKUMA_SINIRI,
    )


def gorunen_konular(b: Baglam, kodlar: list[str]) -> dict[str, str]:
    """Kullanıcının görebildiği taleplerin kodu ve konusu. Yalnız verilen talepler okunur."""
    if not kodlar or not kurulu():
        return {}
    # Sistem işi: görme kuralını `Talepler` uygular. Görülemeyen talebin konusu dönmez.
    adlar = frappe.get_all(TALEP, filters={"sp_kod": ("in", kodlar)}, pluck="name", limit=len(kodlar))
    return {s["kod"]: s["konu"] for s in Talepler(Depo(b), adlar).satirlar}


def _denetim_kaydi(satir: dict) -> dict:
    """Denetim kaydında talebin kodu ve adı. Talebin adı konusudur."""
    return {"kod": satir["kod"], "ad": satir["konu"]}


def talep_deposu(d: Depo) -> Talepler:
    """Deponun talepleri. Aynı istekte talepler bir kez okunur."""
    if getattr(d, "_talepler", None) is None:
        d._talepler = Talepler(d)
    return d._talepler


def _bagli_olabilecekler(d: Depo, tur: str, kayit: dict) -> list:
    """Kayda bağlı olabilecek taleplerin adları. Bağ alanına ve müşterinin adresine bakar.

    Yalnız ad, adres ve bağ alanları okunur. Talebin görünüp görünmediğine burada karar verilmez.
    Liste gerekenden geniş olabilir, dar olamaz. Son seçimi `bagli_talepler` yapar.
    """
    kisiler = [k for k in d.kisiler if k["kurum_kodu"] == kayit["kod"]] if tur == "kurum" else []
    musteriler = kisiler if tur == "kurum" else [kayit] if tur in ("kisi", "aday") else []
    adresler = {eposta_anahtari(m["eposta"]) for m in musteriler if m.get("eposta")}
    kisi_adlari = {k["_ad"] for k in kisiler}
    alan = {"kisi": "sp_kisi", "aday": "sp_aday", "firsat": "sp_firsat", "kurum": "sp_kurum"}[tur]
    return [
        s.name
        for s in _talepleri_oku(["name", "raised_by", *{alan, "sp_kisi"}])
        if s[alan] == kayit["_ad"]
        or s.sp_kisi in kisi_adlari
        or (s.raised_by and eposta_anahtari(s.raised_by) in adresler)
    ]


def bagli_talepler(d: Depo, tur: str, kayit: dict) -> list[dict]:
    """Bir kayda bağlı görünen talepler. Yeni talep önce gelir.

    Bağ, talepteki bağ alanıdır ya da müşterinin e-posta adresidir.
    Kurumun talepleri kurumun kişilerinin taleplerini de kapsar.

    Kayıt sayfası bütün talepleri denetlemez. Bağı olmayan her talebin görme denetimi ayrı sorgu yapar.
    Bu yüzden önce bağlı olabilecek talepler bulunur, sonra yalnız onlar okunur.
    """
    t = getattr(d, "_talepler", None) or Talepler(d, _bagli_olabilecekler(d, tur, kayit))
    ad = kayit["_ad"]
    if tur == "firsat":
        secilen = [s for s in t.satirlar if s["_firsat"] == ad]
    elif tur == "kurum":
        kisiler = {k["_ad"] for k in d.kisiler if k["kurum_kodu"] == kayit["kod"]}
        secilen = [s for s in t.satirlar if s["_kurum"] == ad or (s["_kisi"] and s["_kisi"] in kisiler)]
    else:
        alan = "_kisi" if tur == "kisi" else "_aday"
        adres = eposta_anahtari(kayit["eposta"]) if kayit.get("eposta") else None
        secilen = [s for s in t.satirlar if s[alan] == ad or (adres and s["_adres"] == adres)]
    return [acik_alanlar(s) for s in sorted(secilen, key=lambda s: (s["_acilis"], s["kod"]), reverse=True)]


def takvim_olaylari(d: Depo, ay: str) -> list[tuple[str, dict]]:
    """Talep takviminin olayları. Açık talep, çözüm süresinin bittiği günde durur.

    Takvim ucu bu işlevi kullanır. Kullanıcının göremediği talep listede olmaz.
    Helpdesk kurulu değilse liste boştur.
    """
    if not kurulu():
        return []
    t = talep_deposu(d)
    olaylar = []
    for s in t.satirlar:
        bitis = s["_bitis"]
        if not s["acik"] or not bitis or not bitis.date().isoformat().startswith(ay):
            continue
        yuklem = "doldu" if bitis < t.simdi else "doluyor"
        olaylar.append(
            (
                bitis.date().isoformat(),
                {
                    "kimlik": s["kod"],
                    "tur": "talep-bitis",
                    "baslik": f"Çözüm süresi saat {ekli_saat(bitis)} {yuklem}.",
                    "kayit_turu": "talep",
                    "kayit_kodu": s["kod"],
                    "kayit_adi": s["konu"],
                },
            )
        )
    return olaylar


# --- Okuma: uçlar --------------------------------------------------------------------


def _siralama(s: dict):
    """Bizden yanıt bekleyen talep önce gelir. Sonra süresi geçen, sonra süresi yaklaşan talep gelir."""
    return (s["bekleyen"] != "biz", SLA_SIRASI[s["sla_durumu"]], -s["_son"].timestamp(), s["kod"])


def talep_listesi(b: Baglam, durum: str | None, kapsam: str | None, oncelik: str | None, ara: str | None) -> dict:
    kurulu_olmali()
    if durum is not None and durum not in TALEP_DURUM_ADLARI:
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
    if kapsam is not None and kapsam not in KAPSAMLAR:
        raise ApiHatasi(400, "kapsam-gecersiz", "Kapsam hepsi, benim ya da atanmamis olmalı.")
    if oncelik is not None and oncelik not in TALEP_ONCELIK_ADLARI:
        raise ApiHatasi(400, "oncelik-gecersiz", "Öncelik listedeki önceliklerden biri olmalı.")
    t = Talepler(Depo(b))
    hepsi = t.satirlar
    aranan = sayfalama.arama_oku(ara)

    def uyar(s: dict) -> bool:
        if kapsam == "benim" and b.kullanici not in s["_atananlar"]:
            return False
        if kapsam == "atanmamis" and s["_atananlar"]:
            return False
        if oncelik and s["oncelik"] != oncelik:
            return False
        # Kural öteki listelerdeki kuraldır: konu, müşteri adı, e-posta, kod ve telefon.
        telefon, adayin_telefonu = s["_telefonlar"]
        return sayfalama.satir_uyar(aranan, "talep", {**s, "telefon": telefon, "iletisim_telefonu": adayin_telefonu})

    secilen = [s for s in hepsi if uyar(s)]
    acik = [s for s in hepsi if s["acik"]]
    gosterilen = sorted((s for s in secilen if not durum or s["durum"] == durum), key=_siralama)
    return {
        "talepler": [acik_alanlar(s) for s in gosterilen],
        "ozet": {
            "acik_sayisi": len(acik),
            "bana_atanan_sayisi": len([s for s in acik if b.kullanici in s["_atananlar"]]),
            "yanit_bekleyen_sayisi": len([s for s in hepsi if s["bekleyen"] == "biz"]),
            "sla_gecen_sayisi": len([s for s in hepsi if s["sla_durumu"] == "gecti"]),
        },
        "durumlar": [
            {"kod": kod, "ad": ad, "sayi": len([s for s in secilen if s["durum"] == kod])}
            for kod, ad in TALEP_DURUM_ADLARI.items()
        ],
        # Toplu atamada seçilen kişiler. Kullanıcının atama yetkisi yoksa liste boştur.
        "sorumlular": t.sorumlular(),
    }


def _akis(t: Talepler, satir: dict) -> list[dict]:
    """Talebin yazışma akışı. Eski satır önce gelir."""
    ad = satir["_ad"]
    b = t.b
    rehber = t.d.kisi_rehberi
    # Mesajlar, notlar ve olaylar talebin parçasıdır. Talep görme kuralından geçti.
    # Helpdesk iç notu yalnız "Agent" rolüne gösterir. Sözleşme talebi gören ekip üyesine de gösterir.
    mesajlar = frappe.get_all(
        "Communication",
        filters={"reference_doctype": TALEP, "reference_name": ad, "communication_type": "Communication"},
        fields=[
            "name", "sent_or_received", "sender", "sender_full_name", "user", "content", "communication_date",
            "creation",
        ],
        order_by="communication_date asc, creation asc, name asc",
        limit=OKUMA_SINIRI,
    )
    # İç not ve olay da talebin parçasıdır. Gerekçe yukarıdaki açıklamadır.
    yorumlar = frappe.get_all(
        "Comment",
        filters={"reference_doctype": TALEP, "reference_name": ad, "comment_type": ("in", ("Comment", "Info"))},
        fields=["name", "comment_type", "comment_email", "subject", "content", "creation"],
        order_by="creation asc, name asc",
        limit=OKUMA_SINIRI,
    )
    eski_notlar = []
    if kurulum.tablo_var("HD Ticket Comment"):
        # Helpdesk 15 bu tabloya yazmaz. tradehub_core süre uyarısını buraya yazar. Eski notlar da buradadır.
        eski_notlar = frappe.get_all(
            "HD Ticket Comment",
            filters={"reference_ticket": ad},
            fields=["name", "commented_by", "content", "creation"],
            order_by="creation asc, name asc",
            limit=OKUMA_SINIRI,
        )
    ekler: dict[str, list[str]] = {}
    kaynaklar = [m.name for m in mesajlar] + [y.name for y in yorumlar]
    if kaynaklar:
        dosyalar = frappe.get_all(
            "File",
            filters={
                "attached_to_doctype": ("in", ("Communication", "Comment")),
                "attached_to_name": ("in", kaynaklar),
            },
            fields=["attached_to_name", "file_name"],
            order_by="creation asc, name asc",
            limit=OKUMA_SINIRI,
        )
        for dosya in dosyalar:
            if dosya.file_name:
                ekler.setdefault(dosya.attached_to_name, []).append(dosya.file_name)

    gonderimler = eposta_sonucu.talebin_gonderimleri(ad, satir["durum"] == "kapali")

    def kisi_satiri(kod: str, tur: str, kullanici: str | None, zaman, metin: str) -> dict:
        return {
            "_zaman": get_datetime(zaman),
            "kod": kod,
            "tur": tur,
            "yazan_adi": rehber.ad(kullanici),
            "siz": bool(kullanici) and kullanici == b.kullanici,
            "zaman": eposta.zaman_metni(zaman),
            "metin": metin,
            "ekler": ekler.get(kod, []),
            # Yanıtın e-postasının gerçek sonucu. E-postası olmayan satırda boştur.
            "gonderim": gonderimler.get(kod),
        }

    akis = []
    for m in mesajlar:
        zaman = m.communication_date or m.creation
        if m.sent_or_received == "Sent":
            satir_ = kisi_satiri(m.name, "yanit", m.user or m.sender, zaman, html_duz_metin(m.content))
            if not m.user:
                satir_["yazan_adi"] = m.sender_full_name or m.sender or "Destek ekibi"
        else:
            satir_ = kisi_satiri(m.name, "musteri", None, zaman, html_duz_metin(m.content))
            satir_["yazan_adi"] = m.sender_full_name or satir["musteri_adi"]
        akis.append(satir_)
    for y in yorumlar:
        if y.comment_type == "Info" and y.subject != OLAY_ISARETI:
            continue
        tur = "olay" if y.comment_type == "Info" else "ic-not"
        satir_ = kisi_satiri(y.name, tur, y.comment_email, y.creation, html_duz_metin(y.content))
        if tur == "olay" and y.comment_email == SISTEM:
            satir_["yazan_adi"] = SISTEM_ADI
        akis.append(satir_)
    for n in eski_notlar:
        metin = html_duz_metin(n.content)
        uyari = bool(SURE_UYARISI.match(metin))
        akis.append(
            kisi_satiri(n.name, "olay" if uyari else "ic-not", n.commented_by, n.creation, SURE_UYARISI.sub("", metin))
        )
    return [acik_alanlar(s) for s in sorted(akis, key=lambda s: (s["_zaman"], s["kod"]))]


def _ayrinti(t: Talepler, satir: dict) -> dict:
    yazabilir = izinler(t.b)["kayit_yazabilir"]
    # Açıklama talebin kendi alanıdır. Talep görme kuralından geçti.
    aciklama = html_duz_metin(frappe.db.get_value(TALEP, satir["_ad"], "description"))
    akis = _akis(t, satir)
    if aciklama and not any(m["tur"] == "musteri" for m in akis):
        # Akış müşterinin ilk mesajıyla başlar. Helpdesk ekranından açılan talebin mesaj kaydı yoktur.
        # O talepte ilk mesaj talebin açıklamasından kurulur.
        akis.insert(
            0,
            {
                "kod": f"{satir['kod']}-ILK",
                "tur": "musteri",
                "yazan_adi": satir["musteri_adi"],
                "siz": False,
                "zaman": satir["acilis_zamani"],
                "metin": aciklama,
                "ekler": [],
                "gonderim": None,
            },
        )
    return {
        "talep": acik_alanlar(satir),
        "aciklama": aciklama,
        "form_degerleri": _form_degerleri(satir),
        "akis": akis,
        "sonraki_durumlar": list(TALEP_GECISLERI[satir["durum"]]) if yazabilir else [],
        # Kapalı talebe yanıt yazılmaz ama iç not yazılır. Bu yüzden form kapalı talepte de açıktır.
        "yanitlanabilir": yazabilir,
        # Sorumlusu olmayan açık talebi, gören ve yazabilen herkes üzerine alır.
        "ustlenilebilir": yazabilir and not satir["_atananlar"] and satir["durum"] != "kapali",
        "sorumlular": t.sorumlular(),
    }


def _yeniden_oku(b: Baglam, kod: str) -> dict:
    t = Talepler(Depo(b))
    return _ayrinti(t, t.bul_ya_da_404(kod))


def talep_getir(b: Baglam, kod: str) -> dict:
    """`GET /crm/destek/talepler/<kod>`. Sırada bekleyen yanıtların sonucu da bu okumada tazelenir."""
    kurulu_olmali()
    t = Talepler(Depo(b))
    satir = t.bul_ya_da_404(kod)
    if eposta.bekleyenleri_isle("talep", satir["_ad"]):
        # Frappe `GET` isteğinin yazdıklarını bu bayrak olmadan geri alır.
        frappe.local.flags.commit = True
        return _yeniden_oku(b, kod)
    return _ayrinti(t, satir)


# --- Yazma: ortak adımlar --------------------------------------------------------------
# Bu adımları çağıran, `sistem_kimligi` bloğunun içindedir. Örnek veri de aynı adımları kullanır.


def olay_yaz(talep_adi: str, kullanici: str | None, cumle: str) -> None:
    """Akışa bir olay satırı ekler. Olay, Frappe'nin "Info" türündeki `Comment` kaydıdır.

    `kullanici` boşsa olayı sistem yazmıştır. Akış o satırda "Sistem" adını gösterir.
    """
    frappe.get_doc(
        {
            "doctype": "Comment",
            "comment_type": "Info",
            "subject": OLAY_ISARETI,
            "reference_doctype": TALEP,
            "reference_name": talep_adi,
            "comment_email": kullanici or SISTEM,
            "content": html.escape(cumle),
        }
    ).insert()


def ic_not_yaz(talep_adi: str, kullanici: str, metin: str) -> str:
    """İç notu yazar. Helpdesk 15 iç notu Frappe'nin `Comment` kaydında tutar."""
    belge = frappe.get_doc(
        {
            "doctype": "Comment",
            "comment_type": "Comment",
            "reference_doctype": TALEP,
            "reference_name": talep_adi,
            "comment_email": kullanici,
            "content": metin_html(metin),
        }
    )
    belge.insert()
    return belge.name


def sorumlu_yaz(talep_adi: str, kullanici: str | None, atayan: str, aciklama: str) -> None:
    """Talebin sorumlusunu değiştirir. Talebin tek sorumlusu olur. `None` sorumluyu kaldırır.

    Atama kaydı doğrudan yazılır. Frappe'nin `assign_to.add` işlevi atanan kişiye İngilizce bildirim
    e-postası kuyruğa alır ve kaydı paylaşır. Bu uç ikisini de istemez.
    `ToDo` kaydı kaydedilince talebin `_assign` alanını kendisi günceller.
    """
    # Sistem işi: talebin kendi atama kayıtları okunur. Talep çağıranda görme kuralından geçti.
    acik = frappe.get_all(
        "ToDo",
        filters={"reference_type": TALEP, "reference_name": talep_adi, "status": "Open"},
        fields=["name", "allocated_to"],
        limit=100,
    )
    for s in acik:
        if s.allocated_to != kullanici:
            atama = frappe.get_doc("ToDo", s.name)
            atama.status = "Cancelled"
            atama.save()
    if kullanici and not any(s.allocated_to == kullanici for s in acik):
        frappe.get_doc(
            {
                "doctype": "ToDo",
                "allocated_to": kullanici,
                "assigned_by": atayan,
                "reference_type": TALEP,
                "reference_name": talep_adi,
                "description": html.escape(aciklama),
            }
        ).insert()


def ilk_mesaji_musteriye_yaz(talep_adi: str, adres: str, ad: str) -> None:
    """Talebin ilk mesajının göndereni müşteri olur.

    Helpdesk ilk mesajı talebi kaydeden oturumun adıyla yazar. Talep müşteri adına açıldı.
    Alan doğrudan yazılır. Mesaj yeniden kaydedilirse Helpdesk talebi yeniden açılmış sayar.
    """
    # Sistem işi: az önce açılan talebin ilk mesajı okunur. Kullanıcıya veri dönmez.
    adlar = frappe.get_all(
        "Communication",
        filters={"reference_doctype": TALEP, "reference_name": talep_adi, "sent_or_received": "Received"},
        pluck="name",
        order_by="creation asc, name asc",
        limit=1,
    )
    if adlar:
        frappe.db.set_value(
            "Communication", adlar[0], {"sender": adres, "sender_full_name": ad}, update_modified=False
        )


def yanit_kaydi_ekle(talep_adi: str, konu: str, metin: str, gonderen: str, alici: str, kullanici: str):
    """Müşteriye yazılan yanıtı talebe `Communication` kaydı olarak ekler. E-posta göndermez.

    Kayıt eklenince Helpdesk ilk yanıt zamanını yazar ve talebi yeniden kaydeder.
    """
    gonderen_adi, gonderen_adresi = frappe.utils.parse_addr(gonderen)
    belge = frappe.get_doc(
        {
            "doctype": "Communication",
            "communication_type": "Communication",
            "communication_medium": "Email",
            "sent_or_received": "Sent",
            "subject": konu,
            "content": metin_html(metin),
            "text_content": metin,
            "sender": gonderen_adresi,
            "sender_full_name": gonderen_adi,
            "user": kullanici,
            "recipients": alici,
            "reference_doctype": TALEP,
            "reference_name": talep_adi,
            "status": "Linked",
        }
    )
    belge.insert()
    return belge


def durumu_yaz(talep_adi: str, durum: str) -> None:
    """Talebin Helpdesk durumunu değiştirir. Çözüm zamanını ve süre alanlarını Helpdesk yazar."""
    belge = frappe.get_doc(TALEP, talep_adi, for_update=True)
    if belge.status != durum:
        belge.status = durum
        belge.save()


def destek_takimi() -> str | None:
    """tradehub_core kuruluysa talebin gideceği genel destek takımı. Takım yoksa `None` döner.

    tradehub_core siparişe bağlı olmayan talebi bu takıma yönlendirir. Destek ekibi talebi bu takımla görür.
    Takımı bu uygulama açmaz. tradehub_core'un takım açan işlevi Helpdesk 15'te hata verir:
    Helpdesk 15 üyesi olmayan takımı kabul etmez. Takımı yönetici Helpdesk ekranından açar.
    """
    if "tradehub_core" not in frappe.get_installed_apps():
        return None
    try:
        from tradehub_core.utils.helpdesk_routing import PLATFORM_SUPPORT_TEAM
    except ImportError:
        return None
    return PLATFORM_SUPPORT_TEAM if frappe.db.exists("HD Team", PLATFORM_SUPPORT_TEAM) else None


def _hareket(d: Depo, satir: dict, ek: str) -> None:
    """Talebin bağlı olduğu CRM kayıtlarının geçmişine olay yazar: talep açıldı ya da çözüldü.

    Olay "destek" türüyle yazılır. Cümlesini `ek` alanı belirler: "acildi" ya da "cozuldu".
    Olay talebin bağlı olduğu her kayda yazılır: kişi, kurum, fırsat ve aday. Özet talebin konusudur.
    Hedef, talebin kendi bağ alanından gelir. Kullanıcı o kaydı göremese de olay yazılır.
    Böylece kaydın sahibi talebin açıldığını ve çözüldüğünü görür.
    """
    # Kilit sırası bütün uçlarda aynıdır: fırsat, aday, kurum, kişi.
    for tur, alan in (("firsat", "_firsat"), ("aday", "_aday"), ("kurum", "_kurum"), ("kisi", "_kisi")):
        # Bağlı kayıt o sırada silindiyse yalnız o kaydın olayı yazılmaz. Talep yine açılır ya da çözülür.
        if satir.get(alan) and kaydi_kilitle(TABLOLAR[tur], satir[alan]):
            hareket_yaz(d, tur, {"_ad": satir[alan]}, {"tur": "destek", "ek": ek, "ozet": satir["konu"]})


# --- Yazma: talep açma -----------------------------------------------------------------


def secenekler(d: Depo) -> dict:
    """`destek-talep` formunun seçim listeleri. Listelerde yalnız kullanıcının gördüğü kayıtlar olur."""
    turler = []
    if kurulu():
        # Tür listesi sabit yönetim verisidir. Satış kullanıcısının bu tabloda izni olmayabilir.
        adlar = frappe.get_all("HD Ticket Type", filters={"disabled": 0}, pluck="name", order_by="name asc", limit=200)
        turler = [{"kod": ad, "ad": TALEP_TURU_ADLARI.get(ad, ad)} for ad in adlar]
    return {
        "talep_turleri": turler,
        "firsatlar": [{"kod": f["kod"], "ad": f["ad"]} for f in d.firsatlar],
        "adaylar": [{"kod": a["kod"], "ad": a["ad"]} for a in d.adaylar],
    }


def _form(d: Depo, form: str, gelen) -> dict:
    from sales_partner_core.crm.kayitlar import secenekler as kayit_secenekleri

    sema = form_semasi(form, {**kayit_secenekleri(d), **secenekler(d)})
    sonuc, mesaj = semayla_dogrula(sema, nesne(gelen))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    return sonuc


def talep_ekle(b: Baglam, govde) -> dict:
    kurulu_olmali()
    yazma_izni(b, "destek")
    d = Depo(b)
    alanlar = _form(d, "destek-talep", nesne(govde).get("alanlar"))
    aciklama = metni_temizle(alanlar["aciklama"])
    konu = metni_temizle(alanlar["konu"]).replace("\n", " ")
    if not aciklama or not konu:
        raise ApiHatasi(400, "alan-gecersiz", "Konuyu ve müşterinin mesajını yazın.")
    # Seçilen kayıtlar formun listesinden geçti. Liste yalnız görünen kayıtları taşır.
    kisi = d.bul("kisi", alanlar.get("kisi_kodu"))
    kurum = d.bul("kurum", alanlar.get("kurum_kodu"))
    firsat = d.bul("firsat", alanlar.get("firsat_kodu"))
    aday = d.bul("aday", alanlar.get("aday_kodu"))
    if firsat and not kisi and firsat["kisi_kodu"]:
        kisi = d.bul("kisi", firsat["kisi_kodu"])
    if not kurum:
        kurum_kodu = (firsat["kurum_kodu"] if firsat else None) or (kisi["kurum_kodu"] if kisi else None)
        kurum = d.bul("kurum", kurum_kodu) if kurum_kodu else None
    adres = alanlar.get("musteri_eposta") or (kisi["eposta"] if kisi else None) or (aday["eposta"] if aday else None)
    if not adres:
        raise ApiHatasi(
            400, "eposta-gerekli", "Müşterinin e-posta adresini yazın ya da e-postası olan bir kişi seçin."
        )
    musteri_adi = (kisi["ad"] if kisi else None) or (aday["ad"] if aday else None) or adres
    with sistem_kimligi():
        belge = frappe.get_doc(
            {
                "doctype": TALEP,
                "subject": konu[:140],
                # Açıklama alanı HTML saklar. Düz metin kaçışlanarak yazılır.
                "description": metin_html(aciklama),
                "raised_by": adres,
                "contact": kisi["_ad"] if kisi else None,
                "priority": HELPDESK_ONCELIKLERI[alanlar.get("oncelik") or "orta"],
                "ticket_type": alanlar.get("tur"),
                "agent_group": destek_takimi(),
                "sp_kategori": alanlar["kategori"],
                "sp_kisi": kisi["_ad"] if kisi else None,
                "sp_kurum": kurum["_ad"] if kurum else None,
                "sp_firsat": firsat["_ad"] if firsat else None,
                "sp_aday": aday["_ad"] if aday else None,
                # Talebin projesi talebi açan kullanıcının projesidir. Öteki projenin ekibi talebi görmez.
                "sp_proje": b.proje,
            }
        )
        # Haber işi talebi açan kişiye bildirim yazmaz. Oturum burada sistem kimliğindedir.
        belge.flags.sp_acan = b.kullanici
        belge.flags.sp_sorumlu_gelecek = b.rol in ("ortak", "ag-lideri")
        belge.insert()
        ad = str(belge.name)
        ilk_mesaji_musteriye_yaz(ad, adres, musteri_adi)
        if b.rol in ("ortak", "ag-lideri"):
            # Ortağın ve ağ liderinin açtığı talebin sorumlusu kendisidir.
            sorumlu_yaz(ad, b.kullanici, b.kullanici, f"Destek talebi {belge.sp_kod}: {konu}")
    t = Talepler(Depo(b))
    satir = t.bul_ya_da_404(belge.sp_kod)
    _hareket(t.d, satir, "acildi")
    denetim.denetim_yaz(b, "kayit-ekleme", f"“{satir['konu']}” adlı destek talebini açtı.", _denetim_kaydi(satir))
    return _ayrinti(t, satir)


# --- Yazma: durum, öncelik ve sorumlu -----------------------------------------------------


def talep_guncelle(b: Baglam, kod: str, govde) -> dict:
    kurulu_olmali()
    yazma_izni(b, "destek")
    _talebi_degistir(Talepler(Depo(b)), kod, govde)
    return _yeniden_oku(b, kod)


# Talebin bağları: kayıt türü, formdaki alan, tablodaki alan, cümledeki adı ve denetimdeki adı.
# Sıra kilit sırasıdır ve fırsatınkiyle aynıdır: fırsat, aday, kurum, kişi.
BAGLAR = (
    ("firsat", "firsat_kodu", "sp_firsat", "fırsatı", "fırsatını"),
    ("aday", "aday_kodu", "sp_aday", "adayı", "adayını"),
    ("kurum", "kurum_kodu", "sp_kurum", "kurumu", "kurumunu"),
    ("kisi", "kisi_kodu", "sp_kisi", "kişiyi", "kişisini"),
)
MUSTERI_YAZDI = "Konuyu ve mesajı müşteri yazdığı için bu bilgiler değişmez."
ADRES_DEGISMEZ = "Yazışma bu adresle eşlendiği için müşterinin e-posta adresi değişmez."
ADRESTEN = "Bu müşterinin e-posta adresi kayıtlı bir {} ait olduğu için alan boş kalamaz."


def _form_degerleri(satir: dict) -> dict:
    """`destek-talep-duzenle` formunun ilk değerleri. Görülmeyen bağın kodu satırda zaten boştur."""
    degerler = {alan: satir[alan] for alan in ("kategori", "oncelik", *(b[1] for b in BAGLAR)) if satir[alan]}
    if _acik_tur(satir["_tur"]):
        degerler["tur"] = satir["_tur"]
    return degerler


def _acik_tur(tur: str | None) -> str | None:
    """Kapatılan tür formun listesinde yoktur. Form o türü taşımaz ve talebin türü yerinde kalır."""
    return tur if tur and frappe.db.get_value("HD Ticket Type", tur, "disabled") == 0 else None


def _talep_alanlari(t: Talepler, satir: dict, gelen) -> dict:
    """`destek-talep-duzenle` formundan yalnız değişen alanlar. Boşaltılan bağ `None` ile gelir."""
    from sales_partner_core.crm.kayitlar import secenekler as kayit_secenekleri

    gelen = nesne(gelen)
    if "aciklama" in gelen:
        aciklama = html_duz_metin(frappe.db.get_value(TALEP, satir["_ad"], "description"))
        if metni_temizle(gelen["aciklama"]) != metni_temizle(aciklama):
            raise ApiHatasi(409, "alan-degismez", MUSTERI_YAZDI)
    for ad, neden in (("konu", MUSTERI_YAZDI), ("musteri_eposta", ADRES_DEGISMEZ)):
        if ad in gelen and (gelen[ad] or None) != (satir[ad] or None):
            raise ApiHatasi(409, "alan-degismez", neden)
    sema = form_semasi("destek-talep-duzenle", {**kayit_secenekleri(t.d), **secenekler(t.d)})
    kodlar = {alan: (satir[alan],) for _, alan, *_ in BAGLAR}
    alanlar = duzenleme_formu(sema, gelen, {**kodlar, "tur": (satir["_tur"], _acik_tur(satir["_tur"]))})
    if "tur" not in gelen:
        # Türü yalnız açık `null` kaldırır. Bu alanı tanımayan eski ekran türü silmez.
        alanlar.pop("tur", None)
    if "kisi_kodu" in alanlar and "kurum_kodu" not in alanlar and satir["kurum_kodu"]:
        # Kurum eski kişiden geliyor olabilir. Kişi değişince formda yazan kurum talebe yazılır ve yerinde kalır.
        kisi = t.d.bul("kisi", alanlar["kisi_kodu"])
        if (kisi["kurum_kodu"] if kisi else None) != satir["kurum_kodu"] and not frappe.db.get_value(TALEP, satir["_ad"], "sp_kurum"):
            alanlar["kurum_kodu"] = satir["kurum_kodu"]
    return {ad: deger for ad, deger in alanlar.items() if ad not in ("kategori", "oncelik") or deger != satir[ad]}


def _baglari_yaz(t: Talepler, satir: dict, belge, yeni: dict[str, dict | None]) -> None:
    """Talebin bağlarını değiştirir. Kullanıcının görmediği bağı bozmaz.

    Boş bağın yerine ekranda başka kayıt görünecekse bağ kaldırılmaz. Kullanıcı o alanı boşaltamaz.
    """
    for tur, _, sutun, *_ in BAGLAR:
        if tur not in yeni:
            continue
        kayit, eski = yeni[tur], belge.get(sutun)
        if eski and (TABLOLAR[tur], eski) not in t._addan:
            raise bag_gorunmuyor()
        if not kayit and tur in ("kisi", "aday") and t._eslesen(tur, satir["musteri_eposta"]):
            raise ApiHatasi(409, "bag-kaldirilamaz", ADRESTEN.format("kişiye" if tur == "kisi" else "adaya"))
        if not kayit and tur == "kurum":
            kisi = yeni["kisi"] if "kisi" in yeni else t.d.bul("kisi", satir["kisi_kodu"])
            if kisi and t.d.bul("kurum", kisi["kurum_kodu"]):
                raise ApiHatasi(409, "bag-kaldirilamaz", "Bağlı kişinin kurumu olduğu için bu alan boş kalamaz.")
        belge.set(sutun, kayit["_ad"] if kayit else None)
        if tur == "kisi":
            # Helpdesk boş kişiyi müşterinin adresinden yeniden bulur.
            belge.contact = kayit["_ad"] if kayit else None


def talebi_ata(b: Baglam, kod: str, sorumlu_kodu: str, surum: str) -> None:
    """Toplu işlemin tek kaydı. Kurallar `talep_guncelle` ile aynıdır. Yalnız o talep okunur ve ayrıntı dönmez."""
    kurulu_olmali()
    yazma_izni(b, "destek")
    ad = frappe.db.get_value(TALEP, {"sp_kod": kod}, "name")
    t = Talepler(Depo(b), [str(ad)] if ad else [])
    if t.bul_ya_da_404(kod)["sorumlu_kodu"] == sorumlu_kodu:
        raise ApiHatasi(409, "sorumlu-ayni", "Talep zaten bu kişide.")
    _talebi_degistir(t, kod, {"sorumlu_kodu": sorumlu_kodu, "surum": surum})


def _talebi_degistir(t: Talepler, kod: str, govde) -> None:
    b = t.b
    govde = nesne(govde)
    satir = t.bul_ya_da_404(kod)
    durum = govde.get("durum")
    oncelik = govde.get("oncelik")
    sorumlu_var = "sorumlu_kodu" in govde
    if durum is None and oncelik is None and not sorumlu_var and govde.get("alanlar") is None:
        raise ApiHatasi(400, "alan-eksik", "Değişecek bilgiyi gönderin.")
    if durum is not None and (not isinstance(durum, str) or durum not in TALEP_DURUM_ADLARI):
        raise ApiHatasi(400, "durum-gecersiz", "Durum listedeki durumlardan biri olmalı.")
    if oncelik is not None and (not isinstance(oncelik, str) or oncelik not in TALEP_ONCELIK_ADLARI):
        raise ApiHatasi(400, "oncelik-gecersiz", "Öncelik listedeki önceliklerden biri olmalı.")
    eski_sorumlu = satir["_atananlar"][0] if satir["_atananlar"] else None
    yeni_sorumlu = eski_sorumlu
    if sorumlu_var:
        # Sorumluyu yalnız işletme sahibi, operasyon, müşteri desteği ve ağ lideri değiştirir.
        if b.rol not in ATAYAN_ROLLER:
            raise yetki_yok()
        sorumlu_kodu = govde["sorumlu_kodu"]
        # Kod, atanabilen kişilerin listesinden çözülür: ortağın kodu ya da `personel:` önekiyle e-posta.
        kodlar = {t.d.kisi_rehberi.kimlik(k): k for k in t.atanabilenler}
        yeni_sorumlu = kodlar.get(sorumlu_kodu) if isinstance(sorumlu_kodu, str) else None
        if sorumlu_kodu is not None and not yeni_sorumlu:
            raise ApiHatasi(400, "sorumlu-gecersiz", "Sorumlu listedeki kişilerden biri olmalı.")
    alanlar = _talep_alanlari(t, satir, govde["alanlar"]) if govde.get("alanlar") is not None else {}
    oncelik = alanlar.get("oncelik", oncelik)
    baglar = {tur: t.d.bul(tur, alanlar[alan]) if alanlar[alan] else None for tur, alan, *_ in BAGLAR if alan in alanlar}
    for tur, bagli in baglar.items():
        if bagli:
            # Bağlanan kayıt bu sırada silinemez.
            ust_kaydi_kilitle(TABLOLAR[tur], bagli["_ad"])
    durum_degisti = bool(durum) and durum != satir["durum"]
    oncelik_degisti = bool(oncelik) and oncelik != satir["oncelik"]
    sorumlu_degisti = yeni_sorumlu != eski_sorumlu
    kayit = _denetim_kaydi(satir)
    konu = satir["konu"]
    # Her değişiklik akışa bir olay satırı, denetim kaydına bir satır yazar.
    # Üçüncü değer denetim satırındaki eski ve yeni değerdir.
    olaylar: list[tuple[str, str, list[dict]]] = []
    basliklar = {ad: tanim["title"] for ad, tanim in form_semasi("destek-talep-duzenle", {})["properties"].items()}
    with sistem_kimligi():
        # Talep görünen taleplerden gelir. Yazma sistem kimliğiyle yapılır.
        # Gerekçe `sistem_kimligi` açıklamasındadır.
        belge = frappe.get_doc(TALEP, satir["_ad"], for_update=True)
        if govde.get("surum") != str(belge.modified):
            raise surum_eski()
        if durum_degisti and durum not in TALEP_GECISLERI[satir["durum"]]:
            raise ApiHatasi(409, "gecis-yok", "Talep bu duruma geçemez.")
        if durum_degisti:
            belge.status = t.helpdesk_durumu(durum)
            olay = f"durumu “{TALEP_DURUM_ADLARI[durum]}” yaptı."
            farklar = fark("Talebin durumu", TALEP_DURUM_ADLARI[satir["durum"]], TALEP_DURUM_ADLARI[durum])
            olaylar.append((f"{b.ad} {olay}", f"“{konu}” adlı destek talebinin {olay}", farklar))
        if oncelik_degisti:
            belge.priority = HELPDESK_ONCELIKLERI[oncelik]
            olay = f"önceliği “{TALEP_ONCELIK_ADLARI[oncelik]}” yaptı."
            farklar = fark(basliklar["oncelik"], TALEP_ONCELIK_ADLARI.get(satir["oncelik"]), TALEP_ONCELIK_ADLARI[oncelik])
            olaylar.append((f"{b.ad} {olay}", f"“{konu}” adlı destek talebinin {olay}", farklar))
        if "kategori" in alanlar:
            belge.sp_kategori = alanlar["kategori"]
            ad = TALEP_KATEGORI_ADLARI[alanlar["kategori"]]
            farklar = fark(basliklar["kategori"], TALEP_KATEGORI_ADLARI.get(satir["kategori"]), ad)
            olaylar.append((f"{b.ad} kategoriyi “{ad}” yaptı.", f"“{konu}” adlı destek talebinin kategorisini “{ad}” yaptı.", farklar))
        eski_tur = belge.ticket_type or None
        if "tur" in alanlar:
            belge.ticket_type = alanlar["tur"]
        _baglari_yaz(t, satir, belge, baglar)
        for tur, alan, _, belirtme, iyelik in BAGLAR:
            if tur in baglar:
                bagli = baglar[tur]
                eski = t.d.bul(tur, satir[alan]) if satir[alan] else None
                # Talebi gören herkes akışı okur. Bağlanan kaydın adı yalnız denetim kaydına yazılır.
                olaylar.append(
                    (
                        f"{b.ad} bağlı {belirtme} {'değiştirdi' if bagli else 'kaldırdı'}.",
                        f"“{konu}” adlı destek talebinin bağlı {iyelik} " + (f"“{bagli['ad']}” yaptı." if bagli else "kaldırdı."),
                        fark(basliklar[alan], eski and eski["ad"], bagli and bagli["ad"]),
                    )
                )
        if durum_degisti or oncelik_degisti or sorumlu_degisti or alanlar:
            # Kayıt yalnız sorumlu değişse de kaydedilir. Böylece sürüm değişir.
            belge.save()
        # Tür boşalırsa Helpdesk varsayılan türü yazar. Olay kaydedilen türü söyler.
        yeni_tur = belge.ticket_type or None
        if yeni_tur != eski_tur:
            olay = f"“{TALEP_TURU_ADLARI.get(yeni_tur, yeni_tur)}” yaptı." if yeni_tur else "kaldırdı."
            farklar = fark(basliklar["tur"], *(TALEP_TURU_ADLARI.get(x, x) for x in (eski_tur, yeni_tur)))
            olaylar.append((f"{b.ad} talebin türünü {olay}", f"“{konu}” adlı destek talebinin türünü {olay}", farklar))
        if sorumlu_degisti:
            sorumlu_yaz(satir["_ad"], yeni_sorumlu, b.kullanici, f"Destek talebi {satir['kod']}: {konu}")
            ad = t.d.kisi_rehberi.ad(yeni_sorumlu) if yeni_sorumlu else None
            olaylar.append(
                (
                    f"{b.ad} talebi {ad} adlı kişiye atadı." if ad else f"{b.ad} talebin sorumlusunu kaldırdı.",
                    f"“{konu}” adlı destek talebini {ad} adlı kişiye atadı."
                    if ad
                    else f"“{konu}” adlı destek talebinin sorumlusunu kaldırdı.",
                    fark("Sorumlu", t.d.kisi_rehberi.ad(eski_sorumlu) if eski_sorumlu else None, ad),
                )
            )
        for cumle, *_ in olaylar:
            olay_yaz(satir["_ad"], b.kullanici, cumle)
    if baglar:
        # Yeni bağlar okunur. Aynı istekte çözülen talebin olayı yeni bağlı kayıtlara yazılır.
        satir = Talepler(Depo(b), [satir["_ad"]]).bul(kod)
        if not satir:
            raise ApiHatasi(
                409, "talep-gorunmez-olur", "Bu bağ değişirse talebi artık göremeyeceğiniz için değişikliği yöneticinizden isteyin."
            )
    for _, ne, farklar in olaylar:
        denetim.denetim_yaz(b, "kayit-degisikligi", ne, kayit, degisiklikler=farklar)
    if sorumlu_degisti and yeni_sorumlu:
        bildirim.bildirim_ekle(b, yeni_sorumlu, "talep", f"{b.ad} “{konu}” talebini size atadı.", "talep", satir["kod"])
    if durum_degisti and durum == "cozuldu":
        _hareket(t.d, satir, "cozuldu")


def talep_ustlen(b: Baglam, kod: str) -> dict:
    """Sorumlusu olmayan talebi oturumdaki kullanıcıya verir. Gövde ve sürüm istemez.

    İki kişi aynı anda basarsa talebin kilidini ilk alan kazanır. İkincisi 409 alır.
    Başkasının talebini almak bu ucun işi değildir. O iş `talep_guncelle` ucundadır ve rol ister.
    """
    kurulu_olmali()
    yazma_izni(b, "destek")
    t = Talepler(Depo(b))
    satir = t.bul_ya_da_404(kod)
    if satir["durum"] == "kapali":
        raise ApiHatasi(409, "talep-kapali", "Bu talep kapalı. Önce talebi yeniden açın.")
    with sistem_kimligi():
        belge = frappe.get_doc(TALEP, satir["_ad"], for_update=True)
        # Kilitten sonra atama yeniden okunur. Kilitli okuma başka isteğin son yazdığını görür.
        atananlar = _atananlar(frappe.db.get_value(TALEP, satir["_ad"], "_assign", for_update=True))
        if atananlar and b.kullanici not in atananlar:
            ad = t.d.kisi_rehberi.ad(atananlar[0])
            raise ApiHatasi(409, "talep-ustlenilmis", f"Bu talebi {ad} üzerine aldı. Sayfayı yenileyin.")
        if not atananlar:
            # Kayıt yalnız sürümü değişsin diye kaydedilir. Açık başka ekran eski sürümle yazamaz.
            belge.save()
            sorumlu_yaz(satir["_ad"], b.kullanici, b.kullanici, f"Destek talebi {satir['kod']}: {satir['konu']}")
            olay_yaz(satir["_ad"], b.kullanici, f"{b.ad} talebi üzerine aldı.")
    if atananlar:
        # Kullanıcı düğmeye iki kez basmıştır. Talep zaten onundur.
        return _yeniden_oku(b, kod)
    ne = f"“{satir['konu']}” adlı destek talebini üzerine aldı."
    denetim.denetim_yaz(b, "kayit-degisikligi", ne, _denetim_kaydi(satir), degisiklikler=fark("Sorumlu", None, b.ad))
    return _yeniden_oku(b, kod)


# --- Yazma: yanıt ve iç not ---------------------------------------------------------------


def _yanit_govdesi(alici_adi: str, metin: str, gonderen: dict, kurum: str) -> tuple[str, str]:
    """Yanıt e-postasının HTML ve düz metin gövdesi: selam, yanıt ve imza."""
    selam = sablon.selam(alici_adi)
    imza = sablon.imza(gonderen, kurum)
    paragraflar = [p for p in metin.split("\n\n") if p.strip()]
    govde_html = (
        f"<p>{html.escape(selam)}</p>"
        + "".join(f"<p>{metin_html(p)}</p>" for p in paragraflar)
        + f"<p>{'<br>'.join(html.escape(s) for s in imza)}</p>"
    )
    duz = "\n\n".join([selam, *paragraflar, "\n".join(imza)]) + "\n"
    return govde_html, duz


def _yaniti_gonder(t: Talepler, satir: dict, metin: str, secilen: list, durum: str) -> None:
    """Yanıtı müşteriye e-postayla gönderir. Yol, gönderen kuralı ve ayarlar CRM e-postasıyla aynıdır.

    `secilen`, yanıta eklenen dosyalardır. `durum`, yanıttan sonra talebin durumudur.
    """
    b = t.b
    if satir["durum"] == "kapali":
        raise ApiHatasi(409, "talep-kapali", "Kapalı talebe yanıt yazılmaz. Önce talebi yeniden açın.")
    if not satir["musteri_eposta"]:
        raise eposta.adres_yok()
    # Yanıt, çağıranın projesinin ayarıyla ve hesabıyla gider.
    ayar = eposta.ayar_belgesi(b.proje)
    if not eposta.hazir_mi(ayar):
        raise eposta.hazir_degil()
    api_yolu = ayar.gonderim_yolu == "mailgun-api"
    hesap = None if api_yolu else eposta.eposta_hesabi(ayar.eposta_hesabi, b.proje)
    if not api_yolu and not hesap:
        raise eposta.hazir_degil()
    gonderen_satiri, yanit_adresi = eposta.gonderen_bilgisi(b, ayar)
    # Konu alanı 140 karakterdir. Uzun konu kısaltılır, talebin kodu konuda kalır.
    kod_eki = f" ({satir['kod']})"
    konu = f"Re: {satir['konu'][: 140 - 4 - len(kod_eki)]}{kod_eki}"
    imza = eposta.imza_bul(b, ayar)
    govde_html, duz_metin = _yanit_govdesi(satir["musteri_adi"], metin, imza, eposta.imza_kurumu(b, ayar))
    kayit = frappe.get_doc(
        {
            "doctype": eposta.GONDERIM_TABLOSU,
            "durum": "kuyrukta",
            "cumle": eposta.KUYRUK_CUMLESI,
            "zaman": now_datetime().replace(microsecond=0),
            "kullanici": b.kullanici,
            "proje": b.proje,
            "tur": "destek",
            "belge_turu": TALEP,
            "belge_adi": satir["_ad"],
            "gonderim_yolu": ayar.gonderim_yolu,
            "alici_adresi": satir["musteri_eposta"],
            "gonderen": gonderen_satiri,
            "yanit_adresi": yanit_adresi,
            "konu": konu,
            "html": govde_html,
            "duz_metin": duz_metin,
        }
    )
    # İç tablo. Hedef talep görünen taleplerden gelir.
    kayit.insert(ignore_permissions=True)
    with sistem_kimligi():
        iletisim = yanit_kaydi_ekle(satir["_ad"], konu, metin, gonderen_satiri, satir["musteri_eposta"], b.kullanici)
        dosyalar = destek_ekleri.yanita_bagla(iletisim.name, secilen)
        durumu_yaz(satir["_ad"], t.helpdesk_durumu(durum))
    kayit.iletisim_kaydi = iletisim.name
    if api_yolu:
        # İç tablo. Kayıt yukarıda bu istekte açıldı.
        kayit.save(ignore_permissions=True)
        # Dış istek kayıt kesinleşince arka planda yapılır. İş kaydı yeniden okur.
        frappe.enqueue(
            "sales_partner_core.crm.eposta.mailgun_ile_gonder",
            queue="short",
            timeout=120,
            enqueue_after_commit=True,
            gonderim=kayit.name,
        )
        return
    onizleme = {
        "alici_adresi": satir["musteri_eposta"],
        "gonderen": gonderen_satiri,
        "konu": konu,
        "duz_metin": duz_metin,
        "yanit_adresi": yanit_adresi,
    }
    eposta._frappe_kuyruguna_al(kayit, {"onizleme": onizleme, "teklif": None}, hesap, iletisim.name, govde_html, dosyalar)
    if kayit.durum == "hata":
        # E-posta kuyruğa girmedi. Örneğin alıcı e-posta almak istemiyor.
        # Hata yönlendiriciye çıkar. Yönlendirici yanıt kaydını ve durum değişikliğini geri alır.
        raise ApiHatasi(409, "eposta-gonderilmedi", kayit.cumle)
    if kayit.mesaj_kimligi:
        # Müşterinin yanıtı bu kimlikle aynı talebe bağlanır. Helpdesk de kimliği doğrudan yazar.
        # Mesaj yeniden kaydedilirse Helpdesk talebi bir kez daha kaydeder.
        frappe.db.set_value("Communication", iletisim.name, "message_id", kayit.mesaj_kimligi, update_modified=False)


def talep_yanitla(b: Baglam, kod: str, govde) -> dict:
    kurulu_olmali()
    yazma_izni(b, "destek")
    t = Talepler(Depo(b))
    satir = t.bul_ya_da_404(kod)
    govde = nesne(govde)
    tur = govde.get("tur")
    if tur not in ("yanit", "ic-not"):
        raise ApiHatasi(400, "tur-gecersiz", "Tür yanit ya da ic-not olmalı.")
    metin = metni_temizle(govde.get("metin"))
    if not metin:
        raise ApiHatasi(400, "metin-bos", "Metni yazın.")
    if len(metin) > TALEP_METNI_EN_UZUN:
        raise ApiHatasi(400, "metin-uzun", f"Metin en çok {TALEP_METNI_EN_UZUN} karakter olabilir.")
    coz = govde.get("coz", False)
    if not isinstance(coz, bool) or (coz and tur == "ic-not"):
        raise ApiHatasi(400, "coz-gecersiz", "Talebi yalnız müşteriye yanıt çözüldü yapar.")
    if govde.get("ekler") and tur == "ic-not":
        raise ApiHatasi(400, "ek-ic-notta-yok", "Dosya yalnız müşteriye yanıta eklenir.")
    kayit = _denetim_kaydi(satir)
    if tur == "ic-not":
        with sistem_kimligi():
            ic_not_yaz(satir["_ad"], b.kullanici, metin)
        denetim.denetim_yaz(b, "kayit-degisikligi", f"“{satir['konu']}” adlı destek talebine iç not yazdı.", kayit)
    else:
        secilen = destek_ekleri.yanit_ekleri(TALEP, satir["_ad"], govde.get("ekler"))
        if coz:
            # Müşteri bu arada yeni mesaj yazmış olabilir. O mesaj okunmadan talep çözüldü yapılmaz.
            surum = frappe.db.get_value(TALEP, satir["_ad"], "modified", for_update=True)
            if govde.get("surum") != str(surum):
                raise surum_eski()
        _yaniti_gonder(t, satir, metin, secilen, "cozuldu" if coz else "yanitlandi")
        with sistem_kimligi():
            # Olay satırı yanıtın gerçekten gönderildiğini söylemez. E-posta kuyruğa girmiştir.
            olay_yaz(satir["_ad"], None, KUYRUK_OLAYI)
            if coz and satir["durum"] != "cozuldu":
                olay_yaz(satir["_ad"], b.kullanici, f"{b.ad} durumu “{TALEP_DURUM_ADLARI['cozuldu']}” yaptı.")
        if coz and satir["durum"] != "cozuldu":
            _hareket(t.d, satir, "cozuldu")
        denetim.denetim_yaz(b, "eposta", f"“{satir['konu']}” adlı destek talebine yazdığı yanıtı gönderim sırasına aldı.", kayit)
    return _yeniden_oku(b, kod)


# --- Hazır yanıtlar ------------------------------------------------------------------------


def _hazir_yanit_deposu() -> dict:
    """Hazır yanıtın durduğu tablo ve alan adları."""
    if tablo_var("Helpdesk Canned Response"):
        return {
            "tablo": "Helpdesk Canned Response",
            "kod": "sp_kod",
            "baslik": "title",
            "icerik": "content",
            "kategori": "sp_kategori",
            # tradehub_core takıma ve kişiye özel yanıt da tutar.
            # Bu uçlar yalnız herkese açık yanıtı kullanır.
            "sabit": {"is_active": 1, "scope": "platform"},
            "html": True,
            # tradehub_core tablosunda kaydın adı başlığıdır.
            # Frappe başlık alanını kaydın adına eşit tutar.
            "ad_basliktir": True,
        }
    # tradehub_core kurulu değilse hazır yanıt Helpdesk'in kendi tablosunda durur: `HD Saved Reply`.
    # Bu uygulama tabloya yalnız iki alan ekler: kod ve kategori. Ayrı bir hazır yanıt tablosu yoktur.
    return {
        "tablo": "HD Saved Reply",
        "kod": "sp_kod",
        "baslik": "title",
        "icerik": "message",
        "kategori": "sp_kategori",
        # Helpdesk takıma ve kişiye özel yanıt da tutar. Bu uçlar yalnız herkese açık yanıtı kullanır.
        "sabit": {"scope": "Global"},
        "html": True,
        # Helpdesk tablosunda da kaydın adı başlığıdır.
        "ad_basliktir": True,
    }


# Hazır yanıtın projesi ve projenin gördüğü başlık. İki alanı `crm/kurulum.py` ekler.
HAZIR_YANIT_PROJESI = "sp_proje"
HAZIR_YANIT_BASLIGI = "sp_baslik"
# Helpdesk tablolarında kaydın adı en çok 140 harftir.
AD_EN_UZUN = 140


def _hazir_yanitlar(proje: str | None) -> list[dict]:
    """Projenin hazır yanıtları. Hazır yanıt projeye aittir. Başka projenin yanıtı listede yoktur.

    Projesi yazılmamış yanıt sitenin varsayılan projesine aittir.
    """
    depo = _hazir_yanit_deposu()
    alanlar = list(
        dict.fromkeys(
            [
                "name",
                "modified",
                HAZIR_YANIT_PROJESI,
                HAZIR_YANIT_BASLIGI,
                *(depo[a] for a in ("kod", "baslik", "icerik", "kategori")),
            ]
        )
    )
    # Sistem işi: hazır yanıt projenin yönetim verisidir. Kullanıcıların bu tabloda Frappe izni yoktur.
    # Rol denetimi çağıran uçtadır. Yanıta yalnız çağıranın projesinin başlığı, metni ve kategorisi çıkar.
    satirlar = frappe.get_all(
        depo["tablo"],
        filters={**depo["sabit"], depo["kod"]: ("is", "set")},
        fields=alanlar,
        order_by="creation asc, name asc",
        limit=500,
    )
    return [
        {
            "_ad": s.name,
            "kod": s.get(depo["kod"]),
            # Kaydın adı sitede tektir ve projenin kodunu taşıyabilir. Projenin gördüğü başlık ayrı alandadır.
            "baslik": s.get(HAZIR_YANIT_BASLIGI) or s.get(depo["baslik"]) or "",
            "icerik": html_duz_metin(s.get(depo["icerik"])) if depo["html"] else (s.get(depo["icerik"]) or ""),
            "kategori": s.get(depo["kategori"]) if s.get(depo["kategori"]) in TALEP_KATEGORI_ADLARI else None,
            "surum": str(s.modified),
        }
        for s in satirlar
        if projesinde(s.get(HAZIR_YANIT_PROJESI), proje)
    ]


def _hazir_yanit_bul(proje: str | None, kod) -> dict:
    """Projenin hazır yanıtı. Başka projenin yanıtı bulunamaz ve 404 döner."""
    satir = next((s for s in _hazir_yanitlar(proje) if s["kod"] == kod), None)
    if not satir:
        raise kayit_yok()
    return satir


def _hazir_yanit_adi(tablo: str, baslik: str, proje: str, haric: str | None = None) -> str:
    """Hazır yanıt kaydının sitede tek olan adı.

    İki tabloda da kaydın adı başlığıdır ve sitede tektir. Başlığı başka bir kayıt almışsa ada projenin kodu eklenir.
    Örnek: "Teşekkür (segika)". Kullanıcı bu adı görmez. Yanıt başlığı `sp_baslik` alanından verir.
    Böylece iki proje aynı başlığı kullanır ve yanıt öteki projenin başlığını ele vermez.
    """
    sira = 0
    while True:
        ek = "" if sira == 0 else f" ({proje})" if sira == 1 else f" ({proje} {sira})"
        ad = f"{baslik[: AD_EN_UZUN - len(ek)]}{ek}"
        mevcut = frappe.db.exists(tablo, ad)
        if not mevcut or mevcut == haric:
            return ad
        sira += 1


def hazir_yanit_listesi(b: Baglam) -> dict:
    kurulu_olmali()
    # Muhasebe yanıt yazamaz. Hazır yanıtları da göremez.
    izin_gerekli(b, "kayit_yazabilir")
    satirlar = _hazir_yanitlar(b.proje)
    return {"hazir_yanitlar": [acik_alanlar(s) for s in sorted(satirlar, key=lambda s: tr_anahtar(s["baslik"]))]}


def _hazir_yanit_alanlari(gelen) -> dict:
    alanlar, mesaj = semayla_dogrula(form_semasi("hazir-yanit", {}), nesne(gelen))
    if mesaj:
        raise ApiHatasi(400, "alan-gecersiz", mesaj)
    alanlar["baslik"] = metni_temizle(alanlar["baslik"]).replace("\n", " ")
    alanlar["icerik"] = metni_temizle(alanlar["icerik"])
    if not alanlar["baslik"] or not alanlar["icerik"]:
        raise ApiHatasi(400, "alan-gecersiz", "Başlığı ve metni yazın.")
    return alanlar


def _hazir_yanit_doldur(belge, depo: dict, alanlar: dict, ad: str | None = None) -> None:
    """Kaydın alanlarını yazar. `ad` kaydın sitede tek olan adıdır. Verilmezse ad başlıktır."""
    belge.set(depo["baslik"], ad or alanlar["baslik"])
    if belge.meta.has_field(HAZIR_YANIT_BASLIGI):
        belge.set(HAZIR_YANIT_BASLIGI, alanlar["baslik"])
    belge.set(depo["icerik"], metin_html(alanlar["icerik"]) if depo["html"] else alanlar["icerik"])
    belge.set(depo["kategori"], alanlar.get("kategori"))


def _baslik_tekil_olmali(proje: str | None, alanlar: dict, haric: str | None = None) -> None:
    """Başlık projenin içinde tektir. Başka projenin başlığı denetime girmez."""
    ayni = [
        s for s in _hazir_yanitlar(proje) if kucuk(s["baslik"]) == kucuk(alanlar["baslik"]) and s["kod"] != haric
    ]
    if ayni:
        # Sözleşmede hazır yanıt ekleme ucunun 409 yanıtı yoktur. Bu yüzden hata 400 ile döner.
        raise ApiHatasi(400, "baslik-var", "Bu başlıkta bir hazır yanıt var. Başka bir başlık yazın.")


def hazir_yanit_ekle(b: Baglam, govde) -> dict:
    kurulu_olmali()
    yazma_izni(b, "hazir-yanit")
    alanlar = _hazir_yanit_alanlari(nesne(govde).get("alanlar"))
    _baslik_tekil_olmali(b.proje, alanlar)
    depo = _hazir_yanit_deposu()
    # Proje oturumdan gelir. İstek gövdesindeki proje değeri okunmaz.
    belge = frappe.get_doc({"doctype": depo["tablo"], **depo["sabit"], HAZIR_YANIT_PROJESI: b.proje})
    _hazir_yanit_doldur(belge, depo, alanlar, _hazir_yanit_adi(depo["tablo"], alanlar["baslik"], b.proje))
    # Yetkiyi yukarıdaki rol denetimi verir. Kullanıcıların bu tabloda Frappe izni yoktur.
    # Yeni kayıt açılır. Hedefi kullanıcı seçmez.
    belge.insert(ignore_permissions=True)
    return acik_alanlar(_hazir_yanit_bul(b.proje, belge.get(depo["kod"]) if depo["kod"] != "name" else belge.name))


def hazir_yanit_guncelle(b: Baglam, kod: str, govde) -> dict:
    kurulu_olmali()
    yazma_izni(b, "hazir-yanit")
    govde = nesne(govde)
    # Kayıt çağıranın projesinin listesinden bulunur. Başka projenin yanıtı 404 döner.
    satir = _hazir_yanit_bul(b.proje, kod)
    alanlar = _hazir_yanit_alanlari(govde.get("alanlar"))
    _baslik_tekil_olmali(b.proje, alanlar, haric=kod)
    depo = _hazir_yanit_deposu()
    belge = frappe.get_doc(depo["tablo"], satir["_ad"], for_update=True)
    if govde.get("surum") != str(belge.modified):
        raise surum_eski()
    hedef_ad = _hazir_yanit_adi(depo["tablo"], alanlar["baslik"], b.proje, haric=belge.name)
    if depo["ad_basliktir"] and belge.name != hedef_ad:
        # Başlık değişince kayıt yeniden adlandırılır. Yetkiyi yukarıdaki rol denetimi verir.
        yeni_ad = rename_doc(
            depo["tablo"],
            belge.name,
            hedef_ad,
            force=True,
            ignore_permissions=True,
            show_alert=False,
            rebuild_search=False,
        )
        belge = frappe.get_doc(depo["tablo"], yeni_ad, for_update=True)
    _hazir_yanit_doldur(belge, depo, alanlar, hedef_ad)
    # Yetkiyi rol denetimi verir. Hazır yanıt projenin yönetim verisidir, kişiye ait kayıt değildir.
    belge.save(ignore_permissions=True)
    return acik_alanlar(_hazir_yanit_bul(b.proje, kod))


def hazir_yanit_sil(b: Baglam, kod: str) -> None:
    kurulu_olmali()
    yazma_izni(b, "hazir-yanit")
    satir = _hazir_yanit_bul(b.proje, kod)
    # Yetkiyi rol denetimi verir. Hazır yanıt projenin yönetim verisidir, kişiye ait kayıt değildir.
    frappe.delete_doc(_hazir_yanit_deposu()["tablo"], satir["_ad"], ignore_permissions=True)


def hazir_yanit_doldur(b: Baglam, kod: str, talep: str | None) -> dict:
    """Hazır yanıtın yer tutucularını talebin bilgisiyle doldurur."""
    kurulu_olmali()
    izin_gerekli(b, "kayit_yazabilir")
    yanit = _hazir_yanit_bul(b.proje, kod)
    satir = Talepler(Depo(b)).bul_ya_da_404(talep)
    degerler = {
        "musteri_adi": satir["musteri_adi"],
        "talep_kodu": satir["kod"],
        # Sorumlusu olmayan talepte yanıtı yazan kişinin adı kullanılır.
        "sorumlu_adi": satir["sorumlu_adi"] or b.ad,
    }
    return {"metin": YER_TUTUCU.sub(lambda e: degerler[e.group(1)], yanit["icerik"])}


# --- Rapor -----------------------------------------------------------------------------------


SORUMLUSU_YOK = "Sorumlusu yok"


# Durumların huni sırası. Beklemedeki talep yanıtlanmış sayılır.
HUNI_SIRASI = {"acik": 0, "yanitlandi": 1, "beklemede": 1, "cozuldu": 2, "kapali": 3}
HUNI_ADIMLARI = (("acik", "Açılan"), ("yanitlandi", "Yanıtlanan"), ("cozuldu", "Çözülen"), ("kapali", "Kapanan"))


def huni(b: Baglam) -> dict:
    """Destek taleplerinin durum hunisi. Bir adıma ulaşan talep, o durumda ya da sonraki durumdadır."""
    kurulu_olmali()
    talepler = Talepler(Depo(b)).satirlar

    def oran(pay: int, payda: int) -> float | None:
        return round(pay / payda, 4) if payda > 0 else None

    adimlar = []
    onceki = None
    for sira, (kod, ad) in enumerate(HUNI_ADIMLARI):
        ulasan = len([s for s in talepler if HUNI_SIRASI[s["durum"]] >= sira])
        adimlar.append({"kod": kod, "ad": ad, "ulasan_sayisi": ulasan, "gecis_orani": None if onceki is None else oran(ulasan, onceki)})
        onceki = ulasan
    cozulen = adimlar[2]["ulasan_sayisi"]
    return {
        "adimlar": adimlar,
        "cozum_orani": oran(cozulen, len(talepler)),
        "cumle": "Henüz destek talebi yok." if not talepler else f"{len(talepler)} talebin {cozulen} tanesi çözüldü.",
    }


def _ortalama(sayilar: list[float]) -> float | None:
    return round(sum(sayilar) / len(sayilar), 1) if sayilar else None


def rapor(b: Baglam) -> dict:
    """Görünen taleplerin sayıları ve süreleri.

    Her talep tek sorumlu satırında ve tek kategori satırında sayılır. Satırların toplamı özetteki sayılara eşittir.
    Sorumlusu olmayan talepler son satırdadır. Bu satırın kodu boştur.
    """
    kurulu_olmali()
    t = Talepler(Depo(b))
    satirlar = t.satirlar
    cozulen = [s for s in satirlar if not s["acik"]]
    ilk_yanitlar = [
        max((s["_ilk_yanit"] - s["_acilis"]).total_seconds(), 0) / 60 for s in satirlar if s["_ilk_yanit"]
    ]
    cozumler = [max((s["_cozum"] - s["_acilis"]).total_seconds(), 0) / 3600 for s in cozulen if s["_cozum"]]
    olculen = [s for s in cozulen if s["_cozum"] and s["_bitis"]]
    zamaninda = [s for s in olculen if s["_cozum"] <= s["_bitis"]]
    rehber = t.d.kisi_rehberi
    sorumlular: dict[str | None, dict] = {}
    for s in satirlar:
        kullanici = s["_atananlar"][0] if s["_atananlar"] else None
        satir = sorumlular.setdefault(
            kullanici,
            {
                "kod": rehber.kod(kullanici) if kullanici else None,
                "ad": rehber.ad(kullanici) if kullanici else SORUMLUSU_YOK,
                "acik_sayisi": 0,
                "cozulen_sayisi": 0,
                "sla_gecen_sayisi": 0,
            },
        )
        satir["acik_sayisi" if s["acik"] else "cozulen_sayisi"] += 1
        if s["sla_durumu"] == "gecti":
            satir["sla_gecen_sayisi"] += 1
    return {
        "acik_sayisi": len(satirlar) - len(cozulen),
        "cozulen_sayisi": len(cozulen),
        "ilk_yanit_dakika": _ortalama(ilk_yanitlar),
        "cozum_saat": _ortalama(cozumler),
        "sla_uyum_orani": round(len(zamaninda) / len(olculen), 4) if olculen else None,
        "kategoriler": [
            {"kod": kod, "ad": ad, "sayi": len([s for s in satirlar if s["kategori"] == kod])}
            for kod, ad in TALEP_KATEGORI_ADLARI.items()
        ],
        "sorumlular": [
            satir
            for kullanici, satir in sorted(
                sorumlular.items(), key=lambda oge: (oge[0] is None, tr_anahtar(oge[1]["ad"]), oge[1]["kod"] or "")
            )
        ],
    }

