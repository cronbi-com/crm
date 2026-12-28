"""Otomatik kuralların sabah işi. Bu uygulamanın tek zamanlanmış işi budur: her gün saat 09.00.

- `sabah_isi` işini Frappe'nin zamanlayıcısı başlatır. İş her proje için `long` kuyruğuna bir iş koyar.
- `proje_isi` kayıtları parça parça okur ve sonucu kişi kişi yazar. Her kişinin yazısı ayrı kesinleşir.
  Bir kişinin, bir kuralın ya da bir projenin hatası ötekileri durdurmaz.
- Aynı olay bir kez bildirilir. Bildirimin `kaynak` alanı veritabanında tekildir. İş iki kez çalışırsa sonuç değişmez.
- İş geç çalışırsa kaçan olaylar yine bildirilir. En çok `otomatik_kurallar.GERIYE_BAKIS` gün geriye bakılır.
- Kişinin telefonuna tek özet gider. Uygulamada her bildirim ayrı satırdır.

Saat: Frappe cron saatini sitenin kendi saat dilimiyle hesaplar. Sunucunun saat dilimine bakmaz.
Sitenin saat dilimi İstanbul değilse `saati_ayarla` işin saatini İstanbul'un 09.00'ına çevirir.
"""

import datetime
from collections import defaultdict
from contextlib import contextmanager
from zoneinfo import ZoneInfo

import frappe
from frappe.query_builder.functions import Count

from sales_partner_core.baglam import Baglam, ayni_anda_yazmaya_izin_ver, varsayilan_proje
from sales_partner_core.crm import bildirim, eposta, kural_ayari
from sales_partner_core.crm.depo import Depo, bugun, simdi
from sales_partner_core.crm.kural_kaynaklari import ARAMA_GOREVI, KAPALI_GOREVLER, Kayit, kapali_hesaplar, kisa_iz
from sales_partner_core.crm.otomatik_kurallar import KURALLAR, Kural, Ortam, hafta_sonu_mu, uyar
from sales_partner_core.crm.yetki import ROL_ESLEMESI

SAAT = 9
BOLGE = "Europe/Istanbul"
CRON = f"0 {SAAT} * * *"
# Bir kural bir kişiye bir günde en çok bu kadar bildirim yazar. Kalanlar sonraki iş gününde yazılır.
EN_COK_SATIR = 50
SURE = 3600
YONETIM_ROLLERI = ("sahip", "operasyon")
# Bu rol yalnız destek talebinin haberini alır. Adayın ve görevin haberini almaz.
DESTEK_ROLU = "destek"
KISI_NOKTASI = "sp_kural_kisi"
IS_NOKTASI = "sp_kural_is"
# Büyük tablolarda kuralların kullandığı dizinler.
DIZINLER = (
    ("CRM Lead", ["status", "creation"]),
    ("CRM Lead", ["lead_owner", "creation"]),
    ("CRM Task", ["due_date", "status"]),
)


# --- Kurulum -----------------------------------------------------------------------


def kur() -> None:
    """Dizinleri, projelerin kural ayarlarını ve işin saatini hazırlar. Göç ve kurulum çağırır. Tekrarı zararsızdır."""
    for tablo, alanlar in DIZINLER:
        frappe.db.add_index(tablo, alanlar)
    for proje in frappe.get_all("SP Proje", pluck="name", limit=0):
        kural_ayari.eksikleri_ac(proje)
    saati_ayarla()


def site_saati(bolge: str, gun: str) -> str:
    """İstanbul'da saat 09.00 iken sitenin saat dilimindeki cron yazısı."""
    istanbul = datetime.datetime.combine(datetime.date.fromisoformat(gun), datetime.time(SAAT), ZoneInfo(BOLGE))
    an = istanbul.astimezone(ZoneInfo(bolge))
    return f"{an.minute} {an.hour} * * *"


def saati_ayarla() -> None:
    """Zamanlanmış işin saatini İstanbul'un 09.00'ına ayarlar.

    Göç önce işi `hooks.py` içindeki saatle yazar, sonra bu işlevi çağırır. İstanbul'da saat bütün yıl aynıdır.
    Sitenin saat dilimi yaz saati kullanıyorsa saat bir sonraki göçte düzelir.
    """
    cron = site_saati(frappe.utils.get_system_timezone(), bugun())
    for ad in frappe.get_all("Scheduled Job Type", filters={"method": ("like", "%.sabah_isi"), "cron_format": ("!=", cron)}, pluck="name"):
        # Sistem işi. Yalnız bu uygulamanın tek işinin saati değişir.
        frappe.db.set_value("Scheduled Job Type", ad, "cron_format", cron)


# --- İşin kendisi ------------------------------------------------------------------


def sabah_isi() -> None:
    """Zamanlayıcının çağırdığı işlev. Kendisi okuma yapmaz, her proje için uzun kuyruğa bir iş koyar."""
    for proje in frappe.get_all("SP Proje", pluck="name", limit=0):
        try:
            frappe.enqueue(
                "sales_partner_core.crm.sabah_isi.proje_isi",
                queue="long",
                timeout=SURE,
                job_id=f"sp-otomatik-kurallar-{proje}",
                deduplicate=True,
                proje=proje,
            )
        except Exception:  # noqa: BLE001 - bir projenin hatası öteki projeleri durdurmamalıdır
            frappe.log_error(title=f"Otomatik kurallar başlatılamadı: {proje}", message=frappe.get_traceback(with_context=False))


def _kesinlestir() -> None:
    if not frappe.flags.in_test:
        frappe.db.commit()


def _geri_al() -> None:
    """Yalnız sıradaki kişinin yazısını geri alır. Önceki kişilerin yazısı zaten kesinleşmiştir.

    Bütün işlem geri alınır, çünkü veritabanı kilitlenmesi kayıt noktasını da siler.
    Test hiçbir şeyi kesinleştirmez. Bu yüzden testte kayıt noktasına dönülür.
    """
    if frappe.flags.in_test:
        frappe.db.rollback(save_point=KISI_NOKTASI)
    else:
        frappe.db.rollback()


def proje_isi(proje: str) -> dict:
    """Bir projenin sabah işi. `{"bildirim", "gorev", "hata"}` sayılarını döner."""
    ayni_anda_yazmaya_izin_ver()
    kayit = frappe.new_doc(kural_ayari.CALISMA)
    kayit.update({"proje": proje, "basladi": simdi()})
    # İç tablo. Kaydı sistem yazar.
    kayit.insert(ignore_permissions=True)
    ayarlar = kural_ayari.eksikleri_ac(proje)
    _kesinlestir()
    sayac = {"bildirim": 0, "gorev": 0, "hata": 0}
    kisiler = proje_kisileri(proje)
    destek = [ad for ad, rol in kisiler.items() if rol == DESTEK_ROLU]
    isler = _isleri_topla(proje, ayarlar, yoneticiler(proje, kisiler), destek, sayac)
    # İlk sabah eski görevler toplu hatırlatılmaz. Kural öteki kurallarla aynıdır: başladığı günden önceki işe bakmaz.
    with bildirim.yalniz_yeniler(str(ayarlar["gorev-gunu"].baslangic)):
        for kisi in sorted({*kisiler, *isler}):
            _kisiye_yaz(kisi, isler.get(kisi, []), sayac)
            _kesinlestir()
    kayit.update({"bitti": simdi(), **sayac})
    kayit.save(ignore_permissions=True)
    _kesinlestir()
    return sayac


def proje_kisileri(proje: str) -> dict[str, str]:
    """Projenin hesabı açık kullanıcıları: `kullanıcı -> rol`. Varsayılan projede profili olmayan CRM kullanıcıları da vardır."""
    # Sistem işi: profil tablosu iç eşlemedir. Yalnız kullanıcı ve rol okunur.
    profiller = frappe.get_all("SP Kullanici Profili", fields=["kullanici", "rol", "proje"], limit=0)
    kisiler = {p.kullanici: p.rol for p in profiller if p.proje == proje}
    if varsayilan_proje() == proje:
        profilli = {p.kullanici for p in profiller}
        for roller, rol in reversed(ROL_ESLEMESI):
            for ad in frappe.get_all("Has Role", filters={"role": ("in", roller), "parenttype": "User"}, pluck="parent", limit=0):
                if ad not in profilli and ad not in ("Administrator", "Guest"):
                    kisiler[ad] = rol
    kapali = kapali_hesaplar(kisiler)
    return {ad: rol for ad, rol in kisiler.items() if ad not in kapali}


def yoneticiler(proje: str, kisiler: dict[str, str]) -> list[str]:
    """Projenin işletme sahipleri ve operasyon ekibi. Profili olan yönetici varsa yalnız profilliler haber alır.

    Böylece sitenin teknik yöneticisi satış bildirimi almaz.
    """
    yonetim = [ad for ad, rol in kisiler.items() if rol in YONETIM_ROLLERI]
    profilli = set(frappe.get_all("SP Kullanici Profili", filters={"proje": proje, "kullanici": ("in", yonetim)}, pluck="kullanici", limit=0))
    return [ad for ad in yonetim if ad in profilli] or yonetim


def _alicilar(k: Kural, kayit: Kayit, yonetim: list[str], destek: list[str]) -> list[str]:
    if kayit.tur == "talep":
        yonetim = [*yonetim, *destek]
    if k.alici == "yonetim":
        # Yönetici kendi kaydından sorumluysa haberi görev hatırlatmasıyla zaten alır.
        return [ad for ad in yonetim if ad != kayit.sorumlu]
    if kayit.sorumlu and kayit.sorumlu_acik:
        return [kayit.sorumlu]
    return yonetim if k.alici == "sorumlu-ya-da-yonetim" else []


def _isleri_topla(proje: str, ayarlar: dict, yonetim: list[str], destek: list[str], sayac: dict) -> dict[str, list]:
    """Kuralları sırayla çalıştırır. `alıcı -> [(kural, kayıt, ortam, kaynak)]` döner. Burada hiçbir şey yazılmaz."""
    d = Depo(Baglam(kullanici="Administrator", ad="CRM", rol="sahip", proje=proje, ortak_kodu=None))
    isler: dict[str, list] = defaultdict(list)
    for k in KURALLAR:
        ayar = ayarlar[k.kod]
        if k.olay != "sabah" or not k.oku or not ayar.acik or (hafta_sonu_mu(bugun()) and not k.hafta_sonu):
            continue
        ortam = Ortam(bugun=bugun(), baslangic=str(ayar.baslangic), gun=int(ayar.gun or k.gun or 0), is_gunu=k.is_gunu)
        try:
            for kisi, satirlar in _kuralin_isleri(k, d, ortam, yonetim, destek).items():
                isler[kisi] += satirlar
        except Exception:  # noqa: BLE001 - bir kuralın hatası öteki kuralları durdurmamalıdır
            sayac["hata"] += 1
            frappe.log_error(title=f"Otomatik kural çalışmadı: {k.kod}", message=frappe.get_traceback(with_context=False))
    return isler


def _kuralin_isleri(k: Kural, d: Depo, ortam: Ortam, yonetim: list[str], destek: list[str]) -> dict[str, list]:
    isler: dict[str, list] = defaultdict(list)
    # Bugün yazılmış satırlar da sınıra sayılır. Böylece iş aynı gün ikinci kez çalışınca yeni satır eklenmez.
    bugunku = _bugun_yazilanlar(k)
    # Teklif görevi yalnız süresi o gün dolan teklifler için açılır. Sayısı azdır, sınır gerekmez.
    sinir = EN_COK_SATIR if k.eylem == "bildir" else float("inf")

    def yer_var(kisi: str) -> bool:
        return bugunku.get(kisi, 0) + len(isler[kisi]) < sinir

    for parca in k.oku(d, ortam):
        adaylar = [
            (kisi, kayit, f"{k.kod}:{kayit.iz}:{kisa_iz(kisi)}")
            for kayit in parca
            if uyar(k, kayit, ortam)
            for kisi in _alicilar(k, kayit, yonetim, destek)
            if yer_var(kisi)
        ]
        if not adaylar:
            continue
        # Bildirilmiş olay burada elenir. Elenmese sınır her sabah aynı kayıtlarla dolardı.
        yazili = set(
            frappe.get_all(bildirim.TABLO, filters={"kaynak": ("in", [a[2] for a in adaylar])}, pluck="kaynak", limit=0)
        )
        for kisi, kayit, kaynak in adaylar:
            if kaynak not in yazili and yer_var(kisi):
                isler[kisi].append((k, kayit, ortam, kaynak))
    return isler


def _bugun_yazilanlar(k: Kural) -> dict[str, int]:
    t = frappe.qb.DocType(bildirim.TABLO)
    # İç tablo. Yalnız sayı okunur.
    satirlar = frappe.qb.from_(t).select(t.alici, Count(t.name)).where(t.kaynak.like(f"{k.kod}:%") & (t.tarih == bugun())).groupby(t.alici).run()
    return dict(satirlar)


@contextmanager
def _ayri_is(k: Kural, sayac: dict):
    """Tek görevi ya da tek bildirimi yazar. Hata olursa yalnız o iş geri alınır, kişinin öteki işleri sürer.

    Veritabanı kilitlenmesi kayıt noktasını da siler. O zaman geri alma da hata verir ve hata `_kisiye_yaz` işlevine çıkar.
    """
    frappe.db.savepoint(IS_NOKTASI)
    try:
        yield
    except Exception:  # noqa: BLE001 - bir işin hatası kişinin öteki işlerini durdurmamalıdır
        frappe.db.rollback(save_point=IS_NOKTASI)
        frappe.clear_messages()
        sayac["hata"] += 1
        frappe.log_error(title=f"Otomatik kuralın işi yazılamadı: {k.kod}", message=frappe.get_traceback(with_context=False))


def _kisiye_yaz(kisi: str, isler: list, sayac: dict) -> None:
    """Kişinin görevlerini ve bildirimlerini yazar. Hata olursa yalnız bu kişinin yazısı geri alınır."""
    frappe.db.savepoint(KISI_NOKTASI)
    gorev = 0
    try:
        with bildirim.tek_ozet() as ozet:
            # Frappe kuyruğu gitmeyen e-postayı haber vermez. Sonuç burada da okunur ve kural çalışır.
            eposta.kuyrugu_isle(kisi)
            for k, kayit, ortam, _ in isler:
                if k.eylem == "gorev-ac":
                    with _ayri_is(k, sayac):
                        gorev += _gorev_ac(kayit, k.metin(kayit, ortam))
            # Az önce açılan görev de burada hatırlatılır. Görev için ikinci bir bildirim yazılmaz.
            bildirim.hatirlatmalari_uret(kisi)
            for k, kayit, ortam, kaynak in isler:
                if k.eylem == "bildir":
                    with _ayri_is(k, sayac):
                        bildirim._ekle(kisi, k.tur, k.metin(kayit, ortam), kayit.tur, kayit.kod, kaynak=kaynak)
    except Exception:  # noqa: BLE001 - bir kişinin hatası ötekileri durdurmamalıdır
        _geri_al()
        frappe.clear_messages()
        sayac["hata"] += 1
        frappe.log_error(title="Otomatik kurallar bir kişiye yazılamadı", message=frappe.get_traceback(with_context=False))
        return
    sayac["bildirim"] += ozet["satir"]
    sayac["gorev"] += gorev


def _gorev_ac(kayit: Kayit, baslik: str) -> bool:
    """Teklifin takip görevini açar. Teklif kilitlenir ve işaretlenir. Bu yüzden ikinci görev açılmaz."""
    from sales_partner_core.crm.ozet_sorgulari import GOREV, TEKLIF

    durum, takip = frappe.db.get_value(TEKLIF, kayit.kod, ["durum", "takip_gorevi"], for_update=True)
    if durum != "gonderildi" or takip:
        return False
    # Aynı görev zaten açıksa yenisi açılmaz. Teklif o görevle işaretlenir.
    acik = frappe.db.get_value(
        GOREV,
        {
            "reference_doctype": kayit.tablo,
            "reference_docname": kayit.belge,
            "title": ("like", f"{ARAMA_GOREVI}%"),
            "status": ("not in", KAPALI_GOREVLER),
        },
        "sp_kod",
    )
    if not acik:
        belge = frappe.get_doc(
            {
                "doctype": GOREV,
                "title": baslik,
                "due_date": f"{bugun()} 00:00:00",
                "status": "Todo",
                "reference_doctype": kayit.tablo,
                "reference_docname": kayit.belge,
                "sp_hatirlatma": 1,
            }
        ).insert(ignore_permissions=True)
    # Yalnız iç işaret yazılır. Açık teklif formu bu yüzden eskimez.
    frappe.db.set_value(TEKLIF, kayit.kod, "takip_gorevi", acik or belge.sp_kod, update_modified=False)
    return not acik
