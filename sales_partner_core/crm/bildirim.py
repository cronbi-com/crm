"""CRM bildirimleri: uygulama içi bildirim ve görev hatırlatması.

Kural ön yüzün örnek API'sindeki kuraldır. Kaynak: `crmBildirim.ts` ve `crm.ts`.
- Kullanıcı yalnız kendi bildirimlerini görür. Başkasının bildirimi 404 döner.
- Günü gelen ve geçen açık görev, kaydın sorumlusuna hatırlatılır. Her görev bir kez hatırlatılır.
- Öteki bildirimleri olayın ucu yazar: aday atama, teklif sonucu, dosya ekleme ve destek talebi.
- Müşterinin e-posta yanıtını `gelen_eposta.py` bildirir. Bildirimin türü `musteri-yaniti` olur.
- Olayı yapan kişi alıcının kendisiyse bildirim yazılmaz.
- Her bildirim bu uçlarda görünür. Kullanıcı isterse aynı bildirim e-postayla ve anlık bildirimle de gider.
  İki yol da kapalı başlar. Tercihi `bildirim_tercihi.py` tutar, dağıtımı yalnız `_kanallara_dagit` yapar.

Hatırlatma üç yerde üretilir: alıcının bildirimleri okunurken, alıcıya yeni bildirim yazılırken ve sabah işinde.
Sabah işi CRM'i hiç açmayan kişiye de haber verir: `sabah_isi.py`. Hatırlatma kuralı tektir: `hatirlatmalari_uret`.

Okuma isteği bir `GET` isteğidir. Frappe `GET` isteğinin yazdıklarını istek bitince geri alır.
Bu yüzden okuma uçları hatırlatma yazdığında Frappe'ye yazıyı kesinleştirmesini söyler: `frappe.local.flags.commit`.
Bayrak yalnız gerçekten bir hatırlatma yazıldıysa ve istek başarılıysa kalkar. Hiçbir şey yazmayan okuma kesinleştirmez.
Eski kod bayrağı kaldırmıyordu. Hatırlatma her okumada yeniden üretiliyor ve hiç kaydedilmiyordu.

İki istek aynı anda gelirse ikisi de aynı hatırlatmayı yazmayı dener. `kaynak` alanı veritabanında tekildir.
İkinci yazı reddedilir. Uç bu reddi yutar ve isteği sürdürür. Hatırlatma bir kez yazılmış olur.

Bildirimler `SP CRM Bildirim` tablosunda durur. Tablo iç tablodur, kullanıcıların tabloda izni yoktur.
Uçlar kaydı sistem kimliğiyle okur ve yazar. Kapsamı alıcı alanı kurar: alıcı oturumdaki kullanıcıdır.
"""

from contextlib import contextmanager

import frappe
from frappe.utils import add_days
from pypika.functions import Coalesce, NullIf

from sales_partner_core.baglam import ApiHatasi, Baglam, kayit_yok
from sales_partner_core.crm.depo import bugun, gun
from sales_partner_core.crm.sabitler import OKUMA_SINIRI, TABLOLAR
from sales_partner_core.crm.yetki import kullanicinin_projesi

TABLO = "SP CRM Bildirim"
# Kaydın sorumlusunu taşıyan alanlar. Kişide ve kurumda sorumlu yoksa kaydı açan kişi sorumludur.
SAHIP_ALANLARI = {
    "CRM Lead": ("lead_owner",),
    "CRM Deal": ("deal_owner",),
    "Contact": ("sp_sahip", "owner"),
    "CRM Organization": ("sp_sahip", "owner"),
}
AD_ALANLARI = {
    "CRM Lead": ("lead_name",),
    "CRM Deal": ("sp_ad", "organization", "lead_name", "sp_kod"),
    "Contact": ("full_name", "name"),
    "CRM Organization": ("organization_name", "name"),
}
ALANLAR = ["name", "tur", "cumle", "kayit_turu", "kayit_kodu", "tarih", "okundu", "creation"]


def hatirlatmalari_uret(kullanici: str) -> tuple[int, int]:
    """Kullanıcının kayıtlarındaki günü gelen ve geçen açık görevleri hatırlatır.

    Her görev bir kez hatırlatılır. Tekrarı `kaynak` alanı önler. Örnek: `gorev:GRV-0001`.
    Kaybedilen kaydın ve “Aramayın” diyen müşterinin görevi hatırlatılmaz. Proje kuralı kapattıysa hiçbiri yazılmaz.
    `yalniz_yeniler` açıkken kuraldan eski görev atlanır: ne günü ne açılışı kuralın başladığı günden sonradır.
    `(yazılan hatırlatma sayısı, başka bir isteğin az önce yazdığı hatırlatma sayısı)` döner.
    """
    from sales_partner_core.crm import kural_ayari, kural_kaynaklari

    gorevler = _gunu_gelen_gorevler(kullanici)
    if not gorevler:
        return 0, 0
    var_olan = set(
        frappe.get_all(
            TABLO, filters={"kaynak": ("in", [f"gorev:{g.sp_kod}" for g in gorevler])}, pluck="kaynak", limit=OKUMA_SINIRI
        )
    )
    gorevler = [g for g in gorevler if f"gorev:{g.sp_kod}" not in var_olan]
    if not gorevler or not kural_ayari.acik(kullanicinin_projesi(kullanici), "gorev-gunu"):
        return 0, 0
    atlanan = kural_kaynaklari.atlanan_kayitlar([(g.tablo, g.belge) for g in gorevler])
    turler = {tablo: tur for tur, tablo in TABLOLAR.items()}
    yazilan = yutulan = 0
    # Birlikte yazılan hatırlatmalar telefona tek özetle gider.
    with tek_ozet():
        for g in gorevler:
            if (g.tablo, g.belge) in atlanan:
                continue
            gunu = gun(g.due_date) or gun(g.creation)
            durum = "bugün" if gunu == bugun() else "geçti"
            eklendi = _ekle(
                kullanici,
                "hatirlatma",
                f"“{g.title or ''}” görevinin günü {durum}.",
                turler[g.tablo],
                g.kod,
                tarih=gunu,
                kaynak=f"gorev:{g.sp_kod}",
            )
            yazilan += eklendi
            yutulan += not eklendi
    return yazilan, yutulan


BASLANGIC = "sp_hatirlatma_baslangici"


@contextmanager
def yalniz_yeniler(baslangic: str | None):
    """Sabah işi ve yeni bildirim bu blokta çalışır. Kural başlamadan önce günü geçmiş eski görev için hatırlatma yazılmaz.

    Eski görev ekranda durur. Hatırlatması, kullanıcı bildirimlerini açınca üretilir.
    Günü geçmiş olarak yeni açılan görev eski sayılmaz, hatırlatılır.
    """
    onceki = getattr(frappe.local, BASLANGIC, None)
    setattr(frappe.local, BASLANGIC, baslangic)
    try:
        yield
    finally:
        setattr(frappe.local, BASLANGIC, onceki)


def _gunu_gelen_gorevler(kullanici: str) -> list:
    """Kullanıcının sorumlu olduğu kayıtların günü gelen ve geçen açık görevleri. Eski görev önce gelir."""
    g = frappe.qb.DocType("CRM Task")
    # Süzgeç sorgudadır. Böylece eski görevler okuma sınırını doldurup yeni görevi dışarıda bırakmaz.
    baslangic = getattr(frappe.local, BASLANGIC, None)
    yeni = (g.due_date >= baslangic) | (g.creation >= baslangic) if baslangic else g.name.isnotnull()
    ertesi = add_days(bugun(), 1)
    satirlar = []
    for tablo, alanlar in SAHIP_ALANLARI.items():
        k = frappe.qb.DocType(tablo)
        sahipler = [NullIf(k[alan], "") for alan in alanlar]
        # Sistem işi: hatırlatma kaydın sorumlusuna yazılır. Kapsamı sorumlu koşulu kurar.
        satirlar += (
            frappe.qb.from_(g)
            .join(k)
            .on(k.name == g.reference_docname)
            .select(g.name, g.sp_kod, g.title, g.due_date, g.creation, k.name.as_("belge"), k.sp_kod.as_("kod"))
            .where((g.reference_doctype == tablo) & (g.sp_hatirlatma == 1) & g.status.notin(("Done", "Canceled")))
            .where((g.sp_kod != "") & (k.sp_kod != ""))
            .where((sahipler[0] if len(sahipler) == 1 else Coalesce(*sahipler)) == kullanici)
            .where((g.due_date < ertesi) | (g.due_date.isnull() & (g.creation < ertesi)))
            .where(yeni)
            .orderby(g.creation)
            .limit(OKUMA_SINIRI)
            .run(as_dict=True, update={"tablo": tablo})
        )
    return sorted(satirlar, key=lambda s: (s.creation, s.name))


YAZMA_NOKTASI = "sp_bildirim_yaz"


def _ekle(
    alici: str,
    tur: str,
    cumle: str,
    kayit_turu: str,
    kayit_kodu: str,
    tarih: str | None = None,
    kaynak: str | None = None,
) -> bool:
    """Bildirimi yazar. Yazdıysa `True` döner.

    `kaynak` veritabanında tekildir. Aynı kaynak daha önce yazıldıysa yazı reddedilir ve işlev `False` döner.
    Bu durum iki istek aynı anda geldiğinde olur: öteki istek satırı az önce yazmıştır.
    Reddedilen yazı kayıt noktasına geri alınır. Böylece kod sayacı da ilerlemez.
    """
    belge = frappe.get_doc(
        {
            "doctype": TABLO,
            "alici": alici,
            "tur": tur,
            "cumle": cumle,
            "kayit_turu": kayit_turu,
            "kayit_kodu": kayit_kodu,
            "tarih": tarih or bugun(),
            "okundu": 0,
            "kaynak": kaynak,
        }
    )
    if not kaynak:
        # `SP CRM Bildirim` iç tablodur. Alıcıyı sunucu belirler, istek belirlemez.
        belge.insert(ignore_permissions=True)
        _kanallara_dagit(belge)
        return True
    frappe.db.savepoint(YAZMA_NOKTASI)
    try:
        belge.insert(ignore_permissions=True)
    except frappe.UniqueValidationError:
        # Yalnız tekil alanın reddi yutulur: `kaynak`. Başka bir hata, örneğin kod çakışması, olduğu gibi yükselir.
        frappe.db.rollback(save_point=YAZMA_NOKTASI)
        # Frappe reddi ileti kutusuna da yazar. İstek sürer, kutu boşaltılır.
        frappe.clear_messages()
        return False
    _kanallara_dagit(belge)
    return True


DAGITIM_NOKTASI = "sp_bildirim_dagit"


def _kanallara_dagit(belge) -> None:
    """Yazılan bildirimi alıcının açtığı kanallara verir. Dağıtımın tek yeri burasıdır.

    Kanal hata verirse hata günlüğe yazılır ve iş sürer. Örneğin atama, e-posta gitmese de yapılır.
    Yarım kalan yazı kayıt noktasına geri alınır.
    """
    from sales_partner_core.crm import bildirim_tercihi

    toplanan = getattr(frappe.local, OZET, None)
    if toplanan is not None:
        toplanan["satir"] += 1
    for kanal, sirala in (("eposta", _epostaya_ver), ("anlik", _anliga_ver)):
        if not bildirim_tercihi.kanal_acik(belge.alici, belge.tur, kanal):
            continue
        frappe.db.savepoint(DAGITIM_NOKTASI)
        try:
            sirala(belge)
        except Exception:  # noqa: BLE001 - kanalın hatası bildirimi yazan işi durdurmamalıdır
            frappe.db.rollback(save_point=DAGITIM_NOKTASI)
            frappe.log_error(title=f"Bildirim gönderilemedi: {kanal}", message=frappe.get_traceback(with_context=False))


def _epostaya_ver(belge) -> None:
    from sales_partner_core.crm import bildirim_eposta

    bildirim_eposta.sirala(belge.name, belge.alici)


def _anliga_ver(belge) -> None:
    from sales_partner_core.crm import anlik_bildirim

    toplanan = getattr(frappe.local, OZET, None)
    if toplanan is None:
        anlik_bildirim.sirala(belge.name)
    else:
        toplanan["anlik"].setdefault(belge.alici, []).append(belge)


OZET = "sp_bildirim_ozeti"


@contextmanager
def tek_ozet():
    """İçinde yazılan bildirimler telefona kişi başına tek bildirimle gider. Uygulamada her biri ayrı satırdır.

    Tek bildirim yazıldıysa o bildirim olduğu gibi gider ve kaydı açar. İç içe kullanımda en dıştaki geçerlidir.
    İçeride hata olursa telefona hiçbir şey gitmez. Değer, yazılan satırları sayar: `{"satir": 0, "anlik": {}}`.
    """
    disaridaki = getattr(frappe.local, OZET, None)
    if disaridaki is not None:
        yield disaridaki
        return
    toplanan: dict = {"satir": 0, "anlik": {}}
    setattr(frappe.local, OZET, toplanan)
    try:
        yield toplanan
    finally:
        setattr(frappe.local, OZET, None)
    from sales_partner_core.crm import anlik_bildirim

    for alici, belgeler in toplanan["anlik"].items():
        try:
            if len(belgeler) == 1:
                anlik_bildirim.sirala(belgeler[0].name)
            else:
                anlik_bildirim.ozet_sirala(alici, ozet_cumlesi(belgeler))
        except Exception:  # noqa: BLE001 - telefonun hatası bildirimi yazan işi durdurmamalıdır
            frappe.log_error(title="Bildirim gönderilemedi: anlik", message=frappe.get_traceback(with_context=False))


def ozet_cumlesi(belgeler: list) -> str:
    """Telefondaki tek özet. Örnek: “Bugün 3 göreviniz var. 2 göreviniz gecikti.”"""
    gorevler = [b for b in belgeler if (b.kaynak or "").startswith("gorev:")]
    bugunku = sum(gun(b.tarih) == bugun() for b in gorevler)
    sayilar = (
        (bugunku, "Bugün {} göreviniz var."),
        (len(gorevler) - bugunku, "{} göreviniz gecikti."),
        (len(belgeler) - len(gorevler), "{} yeni bildiriminiz var."),
    )
    return " ".join(cumle.format(adet) for adet, cumle in sayilar if adet)


def bildirim_yaz(
    alici: str | None, tur: str, cumle: str, kayit_turu: str, kayit_kodu: str, kaynak: str | None = None
) -> None:
    """Bildirimi yazar. Olayı oturumdaki kişi yapmadıysa kullanılır. Örneğin müşteri e-posta yazdıysa.

    Önce alıcının bekleyen hatırlatmaları üretilir. Böylece yeni bildirim listede en üstte durur.
    `kaynak` verilirse aynı kaynaktan ikinci bildirim yazılmaz. Örnek: `eposta:<kayıt adı>:<alıcı>`.
    """
    if not alici:
        return
    if kaynak and frappe.db.exists(TABLO, {"kaynak": kaynak}):
        return
    from sales_partner_core.crm import kural_ayari

    # Yeni bir olay, kuraldan eski görevleri toplu hatırlatmaz. Onları bildirim ekranı üretir.
    # Ayarı henüz yazılmamış projede kural bugün başlamış sayılır. Sabah işi de eksik ayara bugünü yazar.
    with yalniz_yeniler(kural_ayari.baslangic(kullanicinin_projesi(alici), "gorev-gunu") or bugun()):
        hatirlatmalari_uret(alici)
    # Aynı kaynak başka bir istekte az önce yazıldıysa yazı reddedilir. İkinci bildirim yazılmaz.
    _ekle(alici, tur, cumle, kayit_turu, kayit_kodu, kaynak=kaynak)


def bildirim_ekle(b: Baglam, alici: str | None, tur: str, cumle: str, kayit_turu: str, kayit_kodu: str) -> None:
    """Bir kullanıcıya bildirim yazar. Olayı yapan kişi alıcının kendisiyse bildirim yazılmaz."""
    # Toplu işlem kayıt başına bildirim yazmaz. İş bitince tek bildirim yazar: `toplu_islem.py`.
    if alici and alici != b.kullanici and not frappe.flags.sp_toplu_islem:
        bildirim_yaz(alici, tur, cumle, kayit_turu, kayit_kodu)


def gorev_hatirlatmasini_kapat(gorev_kodu: str) -> None:
    """Tamamlanan görevin hatırlatması okundu olur."""
    for ad in frappe.get_all(TABLO, filters={"kaynak": f"gorev:{gorev_kodu}", "okundu": 0}, pluck="name"):
        frappe.db.set_value(TABLO, ad, "okundu", 1)


def gorev_hatirlatmasini_yenile(gorev_kodu: str) -> None:
    """Günü değişen görevin eski hatırlatması okundu olur. Görev yeni gününde yeniden hatırlatılır.

    Hatırlatmanın tekrarını `kaynak` alanı önler. Eski satırın kaynağına kendi kodu eklenir ve kaynak boşalır.
    """
    for ad in frappe.get_all(TABLO, filters={"kaynak": f"gorev:{gorev_kodu}"}, pluck="name"):
        frappe.db.set_value(TABLO, ad, {"okundu": 1, "kaynak": f"gorev:{gorev_kodu}:{ad}"})


# --- Okuma -------------------------------------------------------------------------


def _kayit_adlari(satirlar: list) -> dict[tuple[str, str], str]:
    """Bildirimlerin bağlı kayıtlarının adı. `(kayıt türü, kod) -> ad` döner.

    Bildirim alıcıya zaten yazılmıştır. Ad, alıcının o an haber aldığı kaydın adıdır.
    Kayıt sonradan başkasına atansa da bildirim kaydın adını taşır.
    """
    sonuc: dict[tuple[str, str], str] = {}
    for tur, tablo in TABLOLAR.items():
        kodlar = list({s.kayit_kodu for s in satirlar if s.kayit_turu == tur})
        if not kodlar:
            continue
        ad_alanlari = AD_ALANLARI[tablo]
        # Sistem işi: yalnız kaydın adı okunur. Bildirim bu kullanıcıya yazılmıştır.
        for s in frappe.get_all(
            tablo, filters={"sp_kod": ("in", kodlar)}, fields=["sp_kod", *ad_alanlari], limit=OKUMA_SINIRI
        ):
            sonuc[(tur, s.sp_kod)] = next((s.get(alan) for alan in ad_alanlari if s.get(alan)), s.sp_kod)
    talepler = list({s.kayit_kodu for s in satirlar if s.kayit_turu == "talep"})
    if talepler and frappe.db.exists("DocType", "HD Ticket"):
        for s in frappe.get_all(
            "HD Ticket", filters={"sp_kod": ("in", talepler)}, fields=["sp_kod", "subject"], limit=OKUMA_SINIRI
        ):
            sonuc[("talep", s.sp_kod)] = s.subject or s.sp_kod
    return sonuc


def bildirim_satiri(s, adlar: dict[tuple[str, str], str]) -> dict:
    if s.kayit_turu == "teklif":
        kayit_adi = f"{s.kayit_kodu} numaralı teklif"
    else:
        kayit_adi = adlar.get((s.kayit_turu, s.kayit_kodu), s.kayit_kodu)
    return {
        "kod": s.name,
        "tur": s.tur,
        "cumle": s.cumle,
        "kayit_turu": s.kayit_turu,
        "kayit_kodu": s.kayit_kodu,
        "kayit_adi": kayit_adi,
        "tarih": gun(s.tarih),
        "okundu": bool(s.okundu),
    }


def _satirlar(kullanici: str, guncel: bool) -> list:
    """Kullanıcının bildirim satırları. Yeni bildirim önce gelir.

    `guncel` doğruysa satırlar kilitli okumayla gelir. Kilitli okuma başka bir isteğin az önce kesinleştirdiği
    satırı da görür. Olağan okuma isteğin başladığı andaki durumu görür.
    """
    if not guncel:
        return frappe.get_all(
            TABLO,
            filters={"alici": kullanici},
            fields=ALANLAR,
            order_by="tarih desc, creation desc, name desc",
            limit=OKUMA_SINIRI,
        )
    alanlar = ", ".join(f"`{alan}`" for alan in ALANLAR)
    # Sistem işi: bildirim tablosu iç tablodur. Süzgeç alıcıdır, alıcı oturumdan gelir.
    return frappe.db.sql(
        f"select {alanlar} from `tab{TABLO}` where `alici` = %s "
        f"order by `tarih` desc, `creation` desc, `name` desc limit {int(OKUMA_SINIRI)} lock in share mode",
        (kullanici,),
        as_dict=True,
    )


def _liste(b: Baglam) -> dict:
    """Kullanıcının bildirimleri. Yeni bildirim önce gelir.

    Hatırlatma yazıldıysa ya da e-postanın sonucu işlendiyse işlev Frappe'ye yazıyı kesinleştirmesini söyler. Okuma isteği bir `GET` isteğidir.
    Frappe `GET` isteğinin yazdıklarını geri alır. Bayrak en sonda, bütün okumalar bittikten sonra kalkar.
    """
    from sales_partner_core.crm import eposta

    yazilan, yutulan = hatirlatmalari_uret(b.kullanici)
    # Frappe kuyruğu e-postanın sonucunu bu uygulamaya bildirmez. Menü bu ucu sık okur, sonuç burada işlenir.
    islenen = eposta.kuyrugu_isle(b.kullanici)
    # Başka bir istek aynı hatırlatmayı az önce yazdıysa o satır olağan okumada görünmez. Kilitli okuma görür.
    satirlar = _satirlar(b.kullanici, guncel=yutulan > 0)
    adlar = _kayit_adlari(satirlar)
    okunmamis = [bildirim_satiri(s, adlar) for s in satirlar if not s.okundu]
    if yazilan or islenen:
        frappe.local.flags.commit = True
    return {
        "okunmamis": okunmamis,
        "okunmus": [bildirim_satiri(s, adlar) for s in satirlar if s.okundu],
        "okunmamis_sayisi": len(okunmamis),
        "cumle": "Okunmamış bildiriminiz yok."
        if not okunmamis
        else f"{len(okunmamis)} okunmamış bildiriminiz var.",
    }


def bildirim_listesi(b: Baglam) -> dict:
    return _liste(b)


def bildirim_sayisi(b: Baglam) -> dict:
    """Menünün gösterdiği sayı. Liste gövdesi dönmez."""
    liste = _liste(b)
    return {"okunmamis_sayisi": liste["okunmamis_sayisi"], "cumle": liste["cumle"]}


def hepsini_okundu_yap(b: Baglam) -> dict:
    hatirlatmalari_uret(b.kullanici)
    for ad in frappe.get_all(TABLO, filters={"alici": b.kullanici, "okundu": 0}, pluck="name", limit=OKUMA_SINIRI):
        frappe.db.set_value(TABLO, ad, "okundu", 1)
    return _liste(b)


def bildirim_guncelle(b: Baglam, kod: str, govde) -> dict:
    # Alıcı oturumdan gelir. Başkasının bildirimi bulunamadı sayılır.
    ad = frappe.db.get_value(TABLO, {"name": kod, "alici": b.kullanici}, "name")
    if not ad:
        raise kayit_yok()
    okundu = govde.get("okundu") if isinstance(govde, dict) else None
    if not isinstance(okundu, bool):
        raise ApiHatasi(400, "alan-eksik", "Bildirimin okunup okunmadığını gönderin.")
    frappe.db.set_value(TABLO, ad, "okundu", 1 if okundu else 0)
    s = frappe.get_all(TABLO, filters={"name": ad}, fields=ALANLAR)[0]
    return bildirim_satiri(s, _kayit_adlari([s]))
