"""Sitenin ortak ayarlarını projeye taşır. Her ayar artık bir projeye aittir.

Taşınan ayarlar şunlardır:
- e-posta ayarları (`SP Eposta Ayarlari`) ve abonelik (`SP CRM Abonelik`): tek kayıt, projenin kaydı olur,
- ürün kataloğu (`CRM Product`), hazır yanıtlar ve gönderim hesabı (`Email Account`): `sp_proje` alanı dolar,
- çözüm süresi kuralı (`SP Destek SLA`) ve kur (`SP CRM Kur`): `proje` alanı dolar, kaydın adı projeyi taşır,
- ödeme bildirimi (`SP CRM Odeme Bildirimi`) ve e-posta gönderimi (`SP Eposta Gonderimi`): `proje` alanı dolar,
- sonradan eklenmiş ortak türü (`SP HK Ortak Turu`): `proje` alanı dolar. Kurulumla gelen hazır türler ortak kalır.

Hiç `SP Proje` kaydı olmayan sitede yama hiçbir şey yapmaz. O site bu uygulamanın projelerini kullanmaz.

Eski kayıtların projesi sitenin varsayılan projesidir. Varsayılan proje `sp_varsayilan_proje` site ayarıdır.
Ayar yoksa ve sitede tek proje varsa o proje kullanılır. Proje belirlenemiyorsa yama durur ve nedenini söyler.
Yama tahmin yürütmez. O durumda yönetici ayarı yazar ve `bench migrate` komutunu yeniden çalıştırır.

Yama yeniden çalışınca zarar vermez. Projesi yazılmış kayda dokunmaz. Taşınacak kayıt yoksa proje aramaz.
Yama hiçbir zaman değer taşıyan eski kaydı silmez. Projenin kaydı zaten varsa ve eski kayıt hâlâ değer taşıyorsa
yama durur ve kaydın adını söyler. Hangi değerin geçerli olduğuna yönetici karar verir.
Gizli anahtarlar şifreli taşınır. Yama anahtarı günlüğe ve çıktıya yazmaz.
"""

import frappe
from frappe.model.rename_doc import rename_doc
from frappe.utils.password import delete_all_passwords_for, get_decrypted_password

# Eskiden tek kayıt olan tablolar ve şifreli alanları.
TEK_KAYITLAR = {
    "SP Eposta Ayarlari": ("api_anahtari", "webhook_anahtari"),
    "SP CRM Abonelik": (),
}
# Projesi kullanıcıdan bulunan kayıtlar: tablo -> kullanıcı alanı.
KULLANICIDAN = {"SP CRM Odeme Bildirimi": "bildiren", "SP Eposta Gonderimi": "kullanici"}
# Adı projeyi taşıyan kayıtlar: tablo -> adın ikinci parçası olan alan.
ADI_DEGISENLER = {"SP Destek SLA": "oncelik", "SP CRM Kur": "para_birimi"}
PROJE_YOK = (
    "Sitenin ortak ayarları projeye taşınacak. Hangi projeye taşınacağı belirlenemedi. "
    "Önce `sp_varsayilan_proje` site ayarını yazın, sonra `bench migrate` komutunu yeniden çalıştırın."
)
CAKISMA = (
    "{tablo} tablosunda iki kayıt çakışıyor. Eski kayıt hâlâ değer taşıyor: {eski}. Projenin kaydı da var: {yeni}. "
    "Yama hangisinin geçerli olduğunu bilemez. Bu yüzden durdu ve hiçbir kaydı silmedi. "
    "İki kaydı karşılaştırın. Geçersiz olanı siz silin, sonra `bench migrate` komutunu yeniden çalıştırın."
)
_FRAPPE_ALANLARI = ("name", "owner", "creation", "modified", "modified_by", "docstatus", "idx", "doctype")


class _Hedef:
    """Varsayılan projeyi ilk gerektiğinde bulur. Taşınacak kayıt yoksa proje hiç aranmaz."""

    def __init__(self):
        self._proje = None

    @property
    def proje(self) -> str:
        if not self._proje:
            from sales_partner_core.crm.yetki import varsayilan_proje

            self._proje = varsayilan_proje()
            if not self._proje:
                frappe.throw(PROJE_YOK)
        return self._proje


def execute() -> None:
    from sales_partner_core.crm import kurulum

    # Hiç projesi olmayan site bu uygulamanın projelerini kullanmaz. Örnek: yalnız pazaryeri olan site.
    # O sitede taşınacak proje yoktur. Yama hiçbir şeye dokunmadan biter.
    if not frappe.db.count("SP Proje"):
        return
    # `sp_proje` alanlarını bu adım açar. Frappe CRM kurulu değilse alan açılmaz ve o tablolar atlanır.
    kurulum.calistir()
    hedef = _Hedef()
    for tablo, gizli in TEK_KAYITLAR.items():
        _tek_kaydi_tasi(tablo, gizli, hedef)
    for tablo, alan in KULLANICIDAN.items():
        _kullanicidan_yaz(tablo, alan, hedef)
    for tablo, alan in ADI_DEGISENLER.items():
        _adi_degistir(tablo, alan, hedef)
    for tablo in ("CRM Product", "Helpdesk Canned Response", "HD Saved Reply"):
        _ozel_alani_yaz(tablo, hedef)
    _eklenen_turleri_tasi(hedef)


def _tek_degerler(tablo: str) -> dict:
    """Eski tek kaydın `tabSingles` tablosundaki değerleri. Frappe'nin kendi alanları sonuca girmez."""
    satirlar = frappe.db.sql("select field, value from `tabSingles` where doctype = %s", tablo)
    return {alan: deger for alan, deger in satirlar if alan not in _FRAPPE_ALANLARI}


def _tek_kaydi_tasi(tablo: str, gizli: tuple, hedef: _Hedef) -> None:
    """Eski tek kaydı varsayılan projenin kaydı yapar. Sonra taşınan eski değerleri siler.

    Eski kayıt boşsa yalnız kalıntısı silinir. Projenin kaydı zaten varsa ve eski kayıt doluysa yama durur.
    Yeni tabloda karşılığı olmayan eski değer taşınamaz. O değer silinmez, eski yerinde kalır ve sayısı yazılır.
    Gizli değerler adında `secret` geçen değişkenlerde tutulur. Frappe hata günlüğünde bu adları maskeler.
    """
    degerler = _tek_degerler(tablo)
    eski_secret = {alan: get_decrypted_password(tablo, tablo, alan, raise_exception=False) for alan in gizli}
    dolu = {a: d for a, d in degerler.items() if d not in (None, "") and a not in gizli}
    meta = frappe.get_meta(tablo)
    tasinacak = {a: d for a, d in dolu.items() if meta.has_field(a) and a != "proje"}
    kalan = sorted(a for a in dolu if not meta.has_field(a))
    if kalan:
        # Yalnız sayı yazılır. Değerin kendisi çıktıya çıkmaz.
        print(f"{tablo}: {len(kalan)} eski değer yeni tabloda karşılık bulmadı. Değerler `tabSingles` tablosunda bırakıldı.")
    if not tasinacak and not any(eski_secret.values()):
        _eski_tek_kaydi_sil(tablo, kalan)
        return
    proje = hedef.proje
    if frappe.db.exists(tablo, proje):
        # Projenin kaydı var ve eski tek kayıt hâlâ değer ya da gizli anahtar taşıyor. Yama seçim yapmaz.
        frappe.throw(CAKISMA.format(tablo=tablo, eski=f"eski tek kayıt (`tabSingles`, doctype = {tablo})", yeni=proje))
    belge = frappe.get_doc({"doctype": tablo, **tasinacak, "proje": proje})
    for alan in gizli:
        if eski_secret.get(alan):
            # Frappe değeri kayıt eklenirken yeniden şifreler.
            belge.set(alan, eski_secret[alan])
    belge.insert(ignore_permissions=True)
    if tablo == "SP Eposta Ayarlari":
        _hesaba_proje_yaz(belge.eposta_hesabi, proje)
    _eski_tek_kaydi_sil(tablo, kalan)


def _eski_tek_kaydi_sil(tablo: str, kalan: list) -> None:
    """Taşınan eski değerleri siler. `kalan` listesindeki alanlar eski yerinde bırakılır."""
    suzgec = {"doctype": tablo}
    if kalan:
        suzgec["field"] = ("not in", kalan)
    frappe.db.delete("Singles", suzgec)
    # Eski tek kaydın adı tablonun adıdır. Şifreli değerler yeni kayda yukarıda taşındı.
    delete_all_passwords_for(tablo, tablo)


def _hesaba_proje_yaz(hesap: str | None, proje: str) -> None:
    """Ayarda adı yazan gönderim hesabını projeye bağlar. Projesi yazılmış hesaba dokunmaz."""
    if not hesap or not frappe.get_meta("Email Account").has_field("sp_proje"):
        return
    if frappe.db.exists("Email Account", hesap) and not frappe.db.get_value("Email Account", hesap, "sp_proje"):
        frappe.db.set_value("Email Account", hesap, "sp_proje", proje, update_modified=False)


def _kullanicidan_yaz(tablo: str, alan: str, hedef: _Hedef) -> None:
    """Kaydın projesini kaydı yazan kullanıcının profilinden bulur. Profil yoksa varsayılan projeyi yazar."""
    satirlar = frappe.get_all(tablo, filters={"proje": ("is", "not set")}, fields=["name", alan], limit=0)
    if not satirlar:
        return
    profiller = dict(frappe.get_all("SP Kullanici Profili", fields=["kullanici", "proje"], as_list=True, limit=0))
    for s in satirlar:
        proje = profiller.get(s.get(alan)) or hedef.proje
        frappe.db.set_value(tablo, s.name, "proje", proje, update_modified=False)


def _adi_degistir(tablo: str, alan: str, hedef: _Hedef) -> None:
    """Projesi olmayan kayda varsayılan projeyi yazar ve kaydın adına projeyi ekler. Örnek: `istoc-USD`."""
    satirlar = frappe.get_all(tablo, filters={"proje": ("is", "not set")}, fields=["name", alan], limit=0)
    for s in satirlar:
        proje = hedef.proje
        yeni_ad = f"{proje}-{s.get(alan)}"
        if frappe.db.exists(tablo, yeni_ad):
            # Projenin bu satırı zaten var. Eski satır başka bir değer taşıyor olabilir. Yama seçim yapmaz.
            frappe.throw(CAKISMA.format(tablo=tablo, eski=s.name, yeni=yeni_ad))
        frappe.db.set_value(tablo, s.name, "proje", proje, update_modified=False)
        rename_doc(tablo, s.name, yeni_ad, force=True, ignore_permissions=True, show_alert=False, rebuild_search=False)


def _ozel_alani_yaz(tablo: str, hedef: _Hedef) -> None:
    """Stok tablodaki projesiz kayda varsayılan projeyi yazar. Tablo ya da alan yoksa hiçbir şey yapmaz."""
    if not frappe.db.exists("DocType", tablo) or not frappe.get_meta(tablo).has_field("sp_proje"):
        return
    suzgec = {"sp_proje": ("is", "not set")}
    if tablo != "CRM Product":
        # Yalnız bu uçların yazdığı hazır yanıt taşınır. Kodu olmayan yanıt bu uçlarda zaten görünmez.
        suzgec["sp_kod"] = ("is", "set")
    for ad in frappe.get_all(tablo, filters=suzgec, pluck="name", limit=0):
        # Yalnız proje yazılır. Kaydın `modified` değeri değişmez. Böylece açık formlar eskimez.
        frappe.db.set_value(tablo, ad, "sp_proje", hedef.proje, update_modified=False)


def _eklenen_turleri_tasi(hedef: _Hedef) -> None:
    """Uçtan eklenmiş projesiz ortak türünü varsayılan projeye yazar. Kurulumla gelen hazır türler ortak kalır.

    Tür artık onu ekleyen projeye aittir. Eski türü hangi projenin eklediği kayıtlı değildir.
    Kaydın adı değişmez. Böylece türe bağlı ortaklar ve kural setleri bozulmaz.
    """
    from sales_partner_core.hakedis import ornek

    hazir = {t["kod"] for t in ornek.dosya("turler")}
    suzgec = {"proje": ("is", "not set"), "name": ("not in", sorted(hazir))}
    for ad in frappe.get_all("SP HK Ortak Turu", filters=suzgec, pluck="name", limit=0):
        frappe.db.set_value("SP HK Ortak Turu", ad, "proje", hedef.proje, update_modified=False)
