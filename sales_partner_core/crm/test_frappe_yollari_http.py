"""Frappe'nin kendi adreslerinde proje yalıtımının gerçek HTTP testleri.

Kabul cümlesi: Çok projeli sitede proje kullanıcısı yalnız izinli işlevleri çağırır.
Frappe'nin genel veri adresleri, yönetim ekranları ve izinli listede olmayan bütün işlevler 403 döner.
Kural çerezli oturumda ve API anahtarıyla gelen istekte aynıdır.

Bu testler çalışan sunucuya gerçek istek atar. Oturum, çerez, CSRF ve Frappe'nin yönlendiricisi birlikte denenir.
- Sunucu örnek veriyi taşımalıdır. Örnek veri iki projenin de kayıtlarını yükler.
- Sunucu güncel kodla çalışmalıdır. Kod değişince önce `backend` servisi yeniden başlatılır.
- Parola `SP_ORNEK_PAROLA` ortam değişkeninden okunur. Değişken ya da sunucu yoksa testler atlanır.
  Atlama nedeni çıktıya `ATLANDI:` satırıyla yazılır.
- Adres `SP_TEST_ADRESI` ortam değişkeniyle değişir. Olağan adres `http://127.0.0.1:8000` adresidir.

Testlerin çoğu veriyi değiştirmez. Üç test çalışan sitede geçici kayıt yazar ve sonunda siler:
- API anahtarı testi geçici bir kullanıcı açar ve o kullanıcıya bir anahtar üretir.
- Sistem yöneticisi testi geçici bir kullanıcı açar ve o kullanıcıya `System Manager` rolü verir.
- Dosya testi üç gizli dosya ekler.
Geçici kullanıcının adresi ve geçici dosyanın adı `sp-http-gecici-` ile başlar. Parola her çalışmada rastgele üretilir.
Geçici kayıtla birlikte aynı işlemde bir işaret yazılır. İşaret `sp_http_testi_gecici` adlı site değeridir.
Testi çalıştıran süreç yarıda kesilirse geçici kayıt sitede kalır. Sonraki çalışma o kayıtları başta süpürür.
Örnek kullanıcılara rol ya da anahtar yazılmaz. Örnek kullanıcıda beklenmeyen bir rol ya da anahtar varsa testler kalır.
İzin kancalarının yazma, silme, paylaşma ve atama denemeleri `test_frappe_yollari.py` dosyasındadır.
O testler yazdığını geri alır. Bu dosya izin kancasına hiçbir yazma isteği atmaz.
Tek projeli site durumu da o dosyada denenir. Çalışan sitede proje silmek kalıcı bir değişiklik olurdu.
`TestTekProjeliSite` sınıfı yalnız sitede gerçekten tek proje varsa çalışır. Çok projeli sitede atlanır.
"""

import json
import os
import sys
import time
import unittest

import frappe
import requests
from frappe.tests.utils import FrappeTestCase
from frappe.utils.password import set_encrypted_password, update_password

from sales_partner_core.crm.proje_izni import KAPALI_UC

ADRES = os.environ.get("SP_TEST_ADRESI", "http://127.0.0.1:8000")
SURE = 30
SAHIP = "murat@ornek.test"
ORTAK = "seda.ozdemir.istoc@localhost.test"
SAHIP2 = "sahip.segika@ornek.test"
ORTAK2 = "ortak.segika@ornek.test"
KULLANICILAR = (SAHIP2, ORTAK2, SAHIP, ORTAK)
KENDI_UCU = "/api/method/sales_partner_core.rest.yonlendir"
OLCULEN = "crm.api.session.get_users"
# Tablo -> (birinci projenin örnek kodu, ikinci projenin örnek kodu).
KAYITLAR = {
    "CRM Lead": ("ADY-0001", None),
    "CRM Deal": ("FRS-0001", "FRS-5001"),
    "Contact": ("KSI-0001", "KSI-5001"),
    "CRM Organization": ("KRM-0001", "KRM-5001"),
}
# İzinli listede olmayan işlevlerden örnekler. İlk on yedisi Frappe CRM, Helpdesk ve telefon uygulamasının uçlarıdır.
KAPALI_UC_ORNEKLERI = (
    ("crm.api.dashboard.get_dashboard", {"from_date": "2026-09-01", "to_date": "2026-12-31"}),
    ("crm.api.dashboard.get_chart", {"name": "total_leads", "type": "number_chart"}),
    ("crm.api.session.get_users", {}),
    ("crm.api.user.update_user_role", {"user": ORTAK, "new_role": "Sales Manager"}),
    ("crm.api.user.remove_crm_roles_from_user", {"user": ORTAK}),
    ("crm.api.invite_by_email", {"emails": "deneme@ornek.test", "role": "Sales User"}),
    ("crm.api.session.get_organizations", {}),
    ("crm.api.doc.get_data", {"doctype": "CRM Lead"}),
    ("crm.api.activities.get_activities", {"name": "CRM-LEAD-2026-00001"}),
    ("crm.api.contact.search_emails", {"txt": "ornek"}),
    ("crm.fcrm.doctype.crm_deal.api.get_deal_contacts", {"name": "CRM-DEAL-2026-00001"}),
    ("crm.api.doc.get_linked_docs_of_document", {"doctype": "CRM Lead", "docname": "CRM-LEAD-2026-00001"}),
    ("helpdesk.api.doc.get_list_data", {"doctype": "HD Ticket"}),
    ("helpdesk.helpdesk.doctype.hd_ticket.api.get_one", {"name": "1"}),
    ("helpdesk.api.ticket.assign_ticket_to_agent", {"ticket_id": "1"}),
    ("telephony.api.get_contact_by_phone_number", {"phone_number": "0532"}),
    ("telephony.api.get_call_log", {"name": "yok"}),
    # Frappe'nin genel veri işlevleri. Bunlar izin kancasından geçer ama ad sızdırabilir.
    ("frappe.client.get_list", {"doctype": "CRM Lead"}),
    ("frappe.client.get_count", {"doctype": "CRM Lead"}),
    ("frappe.client.get_value", {"doctype": "CRM Lead", "fieldname": "name"}),
    ("frappe.desk.reportview.get", {"doctype": "CRM Lead", "fields": '["name"]'}),
    ("frappe.desk.reportview.get_count", {"doctype": "CRM Lead", "filters": "[]", "fields": "[]"}),
    ("frappe.desk.search.search_link", {"doctype": "Contact", "txt": ""}),
    ("frappe.desk.form.load.getdoc", {"doctype": "CRM Lead", "name": "yok"}),
    ("frappe.desk.form.load.getdoctype", {"doctype": "CRM Lead"}),
    ("frappe.desk.listview.get_group_by_count", {"doctype": "CRM Lead", "current_filters": "[]", "field": "assigned_to"}),
    ("frappe.utils.global_search.search", {"text": "a"}),
    ("frappe.model.mapper.make_mapped_doc", {"method": "crm.api.dashboard.get_dashboard", "source_name": "2026-01-01"}),
    ("frappe.model.mapper.map_docs", {"method": "crm.api.dashboard.get_dashboard", "source_names": '["2026-01-01"]', "target_doc": "{}"}),
    ("run_doc_method", {"dt": "CRM Lead", "dn": "yok", "method": "get_title"}),
    # `tradehub_core` modüllerinden CRM, destek ve satış ekibi verisi okuyanlar.
    ("tradehub_core.api.v1.sales_team.list_sales_teams", {}),
    ("tradehub_core.api.seller_crm.get_leads", {}),
    ("tradehub_core.api.v1.crm_overrides.get_users", {}),
    ("tradehub_core.api.v1.field_commission.list_rules", {}),
    # Adı hiçbir uygulamada olmayan işlev de kapalıdır. Kural izin listesidir.
    ("olmayan_uygulama.api.deneme", {}),
)
# Frappe'nin genel veri adresleri ve yönetim ekranları.
KAPALI_ADRESLER = (
    "/api/resource/User",
    "/api/resource/CRM Lead",
    "/api/resource/CRM Lead/yok",
    "/api/resource/Contact Phone",
    "/api/resource/SP Proje",
    "/api/v1/resource/CRM Lead",
    "/api/v2/document/CRM Lead",
    "/api/v2/document/CRM Lead/yok",
    "/api/v2/doctype/CRM Lead/count",
    "/api/v2/doctype/CRM Lead/meta",
    "/api/v2/method/CRM Lead/get_title",
    "/api/v2/method/frappe.client.get_list",
    "/api/method",
    "/app",
    "/app/crm-lead",
    "/app/user",
    "/desk",
    "/crm",
    "/crm/leads",
    "/helpdesk",
    "/helpdesk/tickets",
    # Yazdırma sayfası kaydı adıyla açar. Var olan ve olmayan kayıtta yanıtı farklıdır.
    "/printview",
    "/printview/ek",
    "/print",
    "/list",
)
# Bu uygulamanın beş ayrı ucu. İşletme sahibi ve ortak bu uçları çağırır.
KENDI_YOLLARI = ("oturum", "crm/firsatlar", "crm/kisiler", "crm/kurumlar", "crm/urunler")
# İzin listesinde olmayan sayfa adresleri. İlk altısı 23 Aralık 2026 Çarşamba günü ölçülen adreslerdir.
# O gün `/%20app` yönetim ekranını, `/CRM%20Lead` kayıt listesini açıyordu.
KAPALI_SAYFALAR = (
    "/%20app", "/CRM%20Lead", "/crm%20lead/yok", "/APP", "/app/", "/desk",
    "/apps", "/third_party_apps", "/search", "/profile", "/message", "/application", "/update-profile/a@b.test",
    "/Contact/Ad%20Soyad", "/printview", "/list", "/files/../app", "/backups/a.sql.gz",
)  # fmt: skip
ACIK_SAYFALAR = ("/", "/login", "/update-password", "/me", "/assets/frappe/images/frappe-favicon.svg", "/files/olmayan-dosya.png")
# Geçici kayıtların adı bu önekle başlar. İşaret geçici kayıtlarla aynı işlemde yazılır.
GECICI = "sp-http-gecici-"
ISARET = "sp_http_testi_gecici"
# Geçici kayıt eklenmeden önceki kod sayaçları. Temizlik sayaçları bu değerlere geri alır.
SAYAC_ISARETI = "sp_http_testi_sayaclar"
ORNEK_KULLANICI_ROLLERI = {SAHIP: "Sales Manager", ORTAK: "Sales User", SAHIP2: "Sales Manager", ORTAK2: "Sales User"}


def atla(neden: str):
    """Testi atlar. Neden çıktıya da yazılır: bench özet satırı atlama nedenini göstermez."""
    print(f"\nATLANDI: {neden}", file=sys.stderr, flush=True)
    raise unittest.SkipTest(neden)


def iletiler(yanit: requests.Response) -> str:
    """Frappe'nin hata yanıtındaki kullanıcı iletileri. Eski adresler `_server_messages`, v2 adresleri `errors` alanını kullanır."""
    try:
        govde = yanit.json()
        eski = [json.loads(ileti).get("message", "") for ileti in json.loads(govde.get("_server_messages", "[]"))]
        yeni = [str(hata.get("message", "")) for hata in govde.get("errors", []) if isinstance(hata, dict)]
        return " ".join(eski + yeni)
    except (ValueError, AttributeError, TypeError):
        return ""


def isareti_yaz(adlar: list[str]) -> None:
    """Geçici kayıtların adını site değerine yazar. Çağıran aynı işlemi sonra kesinleştirir."""
    onceki = json.loads(frappe.db.get_global(ISARET) or "[]")
    frappe.db.set_global(ISARET, json.dumps(sorted({*onceki, *adlar})))


# Temizliğin geri aldığı kod sayaçları: sayacın öneki, tablosu ve kodu taşıyan alan.
# Yalnız temizliğin satırlarını sildiği tabloların sayaçları geri alınır.
# Öteki uygulamaların günlük tablolarında testin satırları kalır. O sayaçlar geri alınırsa sonraki kod çakışır.
SAYAC_TABLOLARI = {
    "ADY-": ("CRM Lead", "sp_kod"),
    "CRM-LEAD-": ("CRM Lead", "name"),
    "GRV-": ("CRM Task", "sp_kod"),
    "BLD-": ("SP CRM Bildirim", "name"),
    "DNT-": ("SP CRM Denetim", "name"),
    "HRK-": ("SP CRM Hareket", "name"),
    "KLN-": ("SP Kullanici Profili", "kod"),
}


def sayaclari_isaretle() -> None:
    """Kod sayaçlarının şimdiki değerlerini site değerine yazar. Çağıran aynı işlemi sonra kesinleştirir.

    Geçici kullanıcı profil, aday, görev, bildirim ve denetim satırı yazar. Her satır bir kod sayacını ilerletir.
    Sayaç geri alınmazsa örnek verinin sonraki kodları kayar.
    İşaret zaten varsa değişmez: en eski değerler geçerlidir.
    """
    if frappe.db.get_global(SAYAC_ISARETI):
        return
    sayaclar = {ad: deger for ad, deger in frappe.db.sql("select name, current from `tabSeries`") if ad.startswith(tuple(SAYAC_TABLOLARI))}
    frappe.db.set_global(SAYAC_ISARETI, json.dumps(sayaclar))


def en_buyuk_kod(sayac: str) -> int:
    """Sayacın tablosunda duran en büyük kod numarası. Örnek: `ADY-0012` için 12 döner."""
    tablo, alan = SAYAC_TABLOLARI[next(onek for onek in SAYAC_TABLOLARI if sayac.startswith(onek))]
    satir = frappe.db.sql(
        f"select max(cast(substring(`{alan}`, %s) as unsigned)) from `tab{tablo}` where `{alan}` like %s",
        (len(sayac) + 1, f"{sayac}%"),
    )
    return int(satir[0][0] or 0)


def sayaclari_geri_al() -> None:
    """Kod sayaçlarını işaretteki değerlere geri alır ve işareti siler. İşlemi çağıran kesinleştirir.

    Sayaç hiçbir zaman tabloda duran en büyük kodun altına inmez. Örneğin test sürerken başka biri kayıt eklediyse
    sayaç o kaydın kodunda kalır. Böylece sonraki kod var olan bir kodla çakışmaz.
    """
    isaret = frappe.db.get_global(SAYAC_ISARETI)
    if not isaret:
        return
    onceki = json.loads(isaret)
    for ad, simdiki in frappe.db.sql("select name, current from `tabSeries`"):
        if not ad.startswith(tuple(SAYAC_TABLOLARI)):
            continue
        hedef = max(int(onceki.get(ad, 0)), en_buyuk_kod(ad))
        if simdiki > hedef:
            frappe.db.sql("update `tabSeries` set current = %s where name = %s", (hedef, ad))
    frappe.defaults.clear_default(key=SAYAC_ISARETI)


def gecici_crm_kayitlarini_sil() -> None:
    """Geçici kullanıcıların açtığı adayları, görevleri ve onlara bağlı satırları siler. İşlemi çağıran kesinleştirir."""
    onek = f"{GECICI}%"
    adaylar = frappe.get_all("CRM Lead", or_filters={"lead_owner": ("like", onek), "owner": ("like", onek)}, pluck="name")
    gorevler = frappe.get_all("CRM Task", or_filters={"owner": ("like", onek), "assigned_to": ("like", onek)}, pluck="name")
    if adaylar:
        gorevler = sorted({*gorevler, *frappe.get_all("CRM Task", filters={"reference_docname": ("in", adaylar)}, pluck="name")})
    for tablo, adlar in (("CRM Task", gorevler), ("CRM Lead", adaylar)):
        for ad in adlar:
            frappe.delete_doc(tablo, ad, force=True, ignore_permissions=True, delete_permanently=True)
            frappe.db.delete("Comment", {"reference_doctype": tablo, "reference_name": ad})
            frappe.db.delete("Comment", {"comment_type": "Deleted", "subject": f"{tablo} {ad}"})
            frappe.db.delete("Version", {"ref_doctype": tablo, "docname": ad})
            frappe.db.delete("ToDo", {"reference_type": tablo, "reference_name": ad})
            frappe.db.delete("DocShare", {"share_doctype": tablo, "share_name": ad})
            frappe.db.delete("Deleted Document", {"deleted_doctype": tablo, "deleted_name": ad})
            for ek_tablo in ("CRM Notification", "Notification Log"):
                if frappe.db.exists("DocType", ek_tablo):
                    alan = "reference_name" if ek_tablo == "CRM Notification" else "document_name"
                    if frappe.get_meta(ek_tablo).has_field(alan):
                        frappe.db.delete(ek_tablo, {alan: ad})
    # Bu uygulamanın iç tabloları: bildirim, denetim kaydı ve kayıt geçmişi.
    frappe.db.delete("SP CRM Bildirim", {"alici": ("like", onek)})
    frappe.db.delete("SP CRM Denetim", {"kullanici": ("like", onek)})
    for tablo in ("SP CRM Hareket", "SP CRM Bildirim", "SP CRM Denetim", "CRM Status Change Log"):
        if frappe.db.exists("DocType", tablo):
            frappe.db.delete(tablo, {"owner": ("like", onek)})
    for tablo in ("ToDo", "Notification Log", "CRM Notification", "Comment", "Version"):
        if frappe.db.exists("DocType", tablo):
            frappe.db.delete(tablo, {"owner": ("like", onek)})


def gecici_izleri_sil() -> None:
    """Geçici kullanıcıların ve dosyaların geride bıraktığı satırları siler. İşlemi çağıran kesinleştirir.

    Frappe ve öteki uygulamalar kullanıcı açılınca ve silinince başka tablolara satır yazar.
    Bir kısmını arka plan işi yazar ve iş kullanıcı silindikten sonra da çalışabilir. Örnek: kullanıcının kişi kartı.
    Bu yüzden izler tek tek adla değil, `sp-http-gecici-` önekiyle aranır.
    """
    onek = f"{GECICI}%"
    icinde = f"%{GECICI}%"
    for kisi in frappe.get_all("Contact", or_filters={"user": ("like", onek), "email_id": ("like", onek)}, pluck="name"):
        frappe.delete_doc("Contact", kisi, force=True, ignore_permissions=True, delete_permanently=True)
    frappe.db.delete("__Auth", {"doctype": "User", "name": ("like", onek)})
    frappe.db.delete("Has Role", {"parenttype": "User", "parent": ("like", onek)})
    frappe.db.delete("DefaultValue", {"parent": ("like", onek)})
    frappe.db.delete("Version", {"ref_doctype": "User", "docname": ("like", onek)})
    frappe.db.delete("DocShare", {"user": ("like", onek)})
    frappe.db.delete("Sessions", {"user": ("like", onek)})
    frappe.db.delete("Activity Log", {"user": ("like", onek)})
    frappe.db.delete("Notification Settings", {"name": ("like", onek)})
    # Silinen kaydın yorumu kaydın adını `subject` alanında taşır. Dosya eki yorumu dosyanın adını içeriğinde taşır.
    frappe.db.sql(
        "delete from `tabComment` where subject like %s or subject like %s or content like %s or reference_name like %s",
        (icinde, "Contact Geçici Test%", icinde, onek),
    )
    frappe.db.sql("delete from `tabDeleted Document` where deleted_name like %s or data like %s", (onek, icinde))
    # tradehub_core iki günlük tutar: `Role Change Log` ve `Authorization Decision Log`.
    # İkisi de silinmez kayıttır, uygulama silmeyi yasaklar. Test bu yasağı aşmaz: o satırlar sitede kalır.
    # Geçici kullanıcıya rol verilince ve dosya yüklenince bu günlüklere satır yazılır.


def gecici_kullaniciyi_sil(eposta: str) -> None:
    """Geçici kullanıcıyı ve ondan kalan satırları siler. İşlemi çağıran kesinleştirir."""
    if not eposta.startswith(GECICI):
        raise AssertionError(f"{eposta} geçici kullanıcı değil. Test yalnız kendi açtığı kullanıcıyı siler.")
    frappe.db.delete("SP Kullanici Profili", {"kullanici": eposta})
    if frappe.db.exists("User", eposta):
        frappe.delete_doc("User", eposta, force=True, ignore_permissions=True, delete_permanently=True)
    gecici_izleri_sil()
    frappe.clear_cache(user=eposta)


def gecici_kayitlari_supur() -> list[str]:
    """Önceki çalışmadan kalan geçici kullanıcıları, dosyaları ve izlerini siler. Sildiği kullanıcı ve dosya adlarını döner."""
    frappe.db.rollback()
    frappe.set_user("Administrator")
    isaretliler = json.loads(frappe.db.get_global(ISARET) or "[]")
    kullanicilar = {a for a in isaretliler if "@" in a} | set(frappe.get_all("User", filters={"name": ("like", f"{GECICI}%")}, pluck="name"))
    dosyalar = frappe.get_all("File", filters={"file_name": ("like", f"{GECICI}%")}, pluck="name")
    gecici_crm_kayitlarini_sil()
    for eposta in sorted(kullanicilar):
        gecici_kullaniciyi_sil(eposta)
    for dosya in dosyalar:
        frappe.delete_doc("File", dosya, force=True, ignore_permissions=True, delete_permanently=True)
    gecici_izleri_sil()
    sayaclari_geri_al()
    frappe.defaults.clear_default(key=ISARET)
    frappe.db.commit()
    return [*sorted(kullanicilar), *dosyalar]


def kisi_kartini_bekle(eposta: str, sure: int = 20) -> None:
    """Frappe yeni kullanıcının kişi kartını arka plan işiyle açar. İş bitene kadar bekler.

    Beklenmezse iş kullanıcı silindikten sonra çalışabilir ve sitede sahipsiz bir kişi kartı bırakır.
    Süre dolarsa test sürer. Geç gelen kartı sonraki süpürme siler.
    """
    for _ in range(sure * 2):
        frappe.db.rollback()
        if frappe.db.exists("Contact", {"user": eposta}):
            return
        time.sleep(0.5)


def gecici_kullanici(rol: str, *frappe_rolleri: str, proje: str = "segika") -> tuple[str, str]:
    """İkinci projede geçici bir kullanıcı açar. `(adres, parola)` döner. Parola rastgeledir ve hiçbir yere yazılmaz.

    Kullanıcı, profili, sayaç işareti ve kullanıcı işareti aynı işlemde kesinleşir. Süreç bu noktadan sonra kesilirse sonraki çalışma süpürür.
    """
    frappe.db.rollback()
    frappe.set_user("Administrator")
    # Profil bir kod sayacını ilerletir. Sayaçlar önce işaretlenir, temizlik onları geri alır.
    sayaclari_isaretle()
    eposta = f"{GECICI}{frappe.generate_hash(length=8)}@ornek.test"
    gecici_parola = frappe.generate_hash(length=24)
    kullanici = frappe.get_doc(
        {"doctype": "User", "email": eposta, "first_name": "Geçici", "last_name": "Test", "send_welcome_email": 0, "enabled": 1}
    ).insert(ignore_permissions=True)
    kullanici.add_roles(*frappe_rolleri)
    update_password(eposta, gecici_parola)
    frappe.get_doc({"doctype": "SP Kullanici Profili", "kullanici": eposta, "rol": rol, "proje": proje}).insert(ignore_permissions=True)
    isareti_yaz([eposta])
    frappe.db.commit()
    frappe.clear_cache(user=eposta)
    kisi_kartini_bekle(eposta)
    frappe.set_user("Administrator")
    return eposta, gecici_parola


def ornek_kullanicilarin_durumu() -> list[str]:
    """Örnek kullanıcılardaki beklenmeyen durumlar. Liste boşsa her şey yerindedir."""
    sorunlar = []
    for kullanici, beklenen in ORNEK_KULLANICI_ROLLERI.items():
        roller = sorted(frappe.get_all("Has Role", filters={"parenttype": "User", "parent": kullanici}, pluck="role"))
        if roller != [beklenen]:
            sorunlar.append(f"{kullanici} rolleri {roller}. Beklenen yalnız {beklenen}.")
        if frappe.db.get_value("User", kullanici, "api_key"):
            sorunlar.append(f"{kullanici} hesabında bir API anahtarı var.")
        if frappe.db.count("__Auth", {"doctype": "User", "name": kullanici, "fieldname": "api_secret"}):
            sorunlar.append(f"{kullanici} hesabında bir API gizli anahtarı var.")
    return sorunlar


class Oturum:
    """Bir kullanıcının gerçek HTTP oturumu."""

    def __init__(self, kullanici: str, parola: str):
        self.kullanici = kullanici
        self.s = requests.Session()
        self.s.headers["Host"] = frappe.local.site
        giris = self.s.post(f"{ADRES}/api/method/login", json={"usr": kullanici, "pwd": parola}, timeout=SURE)
        if giris.status_code != 200:
            atla(f"{kullanici} giriş yapamadı: {giris.status_code}. Örnek veri ve parola gerekli.")
        oturum = self.s.get(f"{ADRES}{KENDI_UCU}", params={"yol": "oturum"}, timeout=SURE)
        self.csrf = oturum.json().get("csrf_belirteci", "")

    def al(self, adres: str, /, **sorgu) -> requests.Response:
        return self.s.get(f"{ADRES}{adres}", params=sorgu, timeout=SURE, allow_redirects=False)

    def yaz(self, yontem: str, yol: str, govde: dict | None = None, form: dict | None = None, sorgu: dict | None = None) -> requests.Response:
        basliklar = {"X-Frappe-CSRF-Token": self.csrf}
        return self.s.request(
            yontem, f"{ADRES}{yol}", json=govde, data=form, params=sorgu, headers=basliklar, timeout=SURE, allow_redirects=False
        )

    def liste(self, tablo: str) -> list[str]:
        yanit = self.al(f"/api/resource/{tablo}", limit_page_length=1000)
        assert yanit.status_code == 200, f"{self.kullanici} {tablo}: {yanit.status_code}"
        return [str(s["name"]) for s in yanit.json()["data"]]


class KapaliAdresDenetimi:
    def kapali(self, yanit: requests.Response, ad: str):
        """Yanıt kapalı adres yanıtı mı? Durum 403 olmalı ve ileti hep aynı cümle olmalıdır."""
        self.assertEqual(yanit.status_code, 403, f"{ad}: {yanit.status_code} {yanit.text[:160]}")
        if yanit.headers.get("Content-Type", "").startswith("application/json"):
            self.assertIn(KAPALI_UC, iletiler(yanit), ad)

    def kisitli_rol_denemesi(self, rol: str, proje: str):
        """Geçici bir muhasebe ya da destek kullanıcısıyla dosya yüklemeyi ve test modülündeki işlevleri dener."""
        eposta, gecici_parola = gecici_kullanici(rol, "Sales Manager", proje=proje)
        try:
            o = Oturum(eposta, gecici_parola)
            for yol in ("/api/method/upload_file", "/api/v2/method/upload_file"):
                for tablo in ("CRM Deal", "crm deal", "Contact"):
                    baglanti = {"doctype": tablo, "docname": "olmayan-kayit"}
                    for ad, girdi in {"sorgu": {"form": {}, "sorgu": baglanti}, "form": {"form": baglanti}, "JSON": {"govde": baglanti}}.items():
                        yanit = o.yaz("POST", yol, **girdi)
                        if rol == "muhasebe":
                            self.kapali(yanit, f"{rol} {yol} {tablo} {ad}")
                        else:
                            self.assertNotIn(KAPALI_UC, iletiler(yanit), f"{rol} {yol} {tablo} {ad}")
            # Olumlu satır: kayda bağlı olmayan yükleme geçer. Dosyayı temizlik adından bulur ve siler.
            yanit = o.s.post(
                f"{ADRES}/api/method/upload_file",
                data={"is_private": "1"},
                files={"file": (f"{GECICI}{frappe.generate_hash(length=6)}.txt", b"deneme", "text/plain")},
                headers={"X-Frappe-CSRF-Token": o.csrf},
                timeout=SURE,
            )
            self.assertEqual(yanit.status_code, 200, yanit.text[:160])
            # Test modülünün içe aktardığı Frappe işlevleri bu uygulamanın adıyla çağrılamaz.
            for islev, sorgu in (("search_link", {"doctype": "Contact", "txt": ""}), ("getdoc", {"doctype": "CRM Deal", "name": "yok"})):
                uc = f"sales_partner_core.crm.test_frappe_yollari.{islev}"
                self.kapali(o.al(f"/api/method/{uc}", **sorgu), f"{rol} {uc}")
                self.kapali(o.yaz("POST", f"/api/method/{uc}", govde=sorgu), f"{rol} POST {uc}")
                self.kapali(o.al("/", cmd=uc, **sorgu), f"{rol} cmd {uc}")
            self.kapali(o.yaz("PUT", "/api/resource/CRM Deal/olmayan-kayit", govde={"probability": 1}), f"{rol} PUT")
            self.assertEqual(o.al(KENDI_UCU, yol="oturum").status_code, 200)
        finally:
            gecici_kayitlari_supur()
        self.assertFalse(frappe.db.exists("User", eposta))


class HttpTesti(KapaliAdresDenetimi, FrappeTestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.parola = os.environ.get("SP_ORNEK_PAROLA")
        if not cls.parola:
            atla("SP_ORNEK_PAROLA ortam değişkeni yok. Gerçek HTTP testleri çalışmadı.")
        try:
            requests.get(f"{ADRES}/api/method/ping", headers={"Host": frappe.local.site}, timeout=5)
        except requests.RequestException:
            atla(f"Sunucu {ADRES} adresinde yanıt vermiyor. Gerçek HTTP testleri çalışmadı.")
        if frappe.db.count("SP Proje") < 2:
            atla("Sitede tek proje var. İstek kuralı yalnız çok projeli sitede çalışır.")
        # Önceki çalışma yarıda kesildiyse geçici kullanıcı ya da dosya kalmış olabilir. Önce onlar süpürülür.
        supurulen = gecici_kayitlari_supur()
        if supurulen:
            print(f"\nSÜPÜRÜLDÜ: önceki çalışmadan kalan {len(supurulen)} geçici kayıt silindi.", file=sys.stderr, flush=True)
        # Örnek kullanıcıların parolası ortaktır. Onlarda fazladan rol ya da anahtar varsa bu bir sızıntıdır, atlama nedeni değildir.
        sorunlar = ornek_kullanicilarin_durumu()
        if sorunlar:
            raise AssertionError("Örnek kullanıcılarda beklenmeyen durum var. Önce düzeltin: " + " ".join(sorunlar))
        cls.oturumlar = {k: Oturum(k, cls.parola) for k in KULLANICILAR}
        # Kayıtların Frappe adları. Sütun sırası: birinci proje, ikinci proje.
        cls.adlar = {}
        for tablo, kodlar in KAYITLAR.items():
            cls.adlar[tablo] = tuple(
                str(frappe.db.get_value(tablo, {"sp_kod": kod}, "name") or "") if kod else None for kod in kodlar
            )
            if not cls.adlar[tablo][0] or (kodlar[1] and not cls.adlar[tablo][1]):
                atla(f"{tablo} örnek kaydı yok. Önce örnek veriyi yükleyin.")
        cls.birinci_adlar = {}
        for tablo in KAYITLAR:
            satirlar = frappe.get_all(tablo, filters={"sp_kod": ("is", "set")}, fields=["name", "sp_kod"], limit=0)
            cls.birinci_adlar[tablo] = {str(s.name) for s in satirlar if s.sp_kod.split("-")[1].startswith("0")}

    @classmethod
    def tearDownClass(cls):
        # Testler geçici kayıtlarını kendileri siler. Kalan olursa burada süpürülür ve sınıf hata verir.
        kalan = gecici_kayitlari_supur()
        sorunlar = ornek_kullanicilarin_durumu()
        super().tearDownClass()
        if kalan or sorunlar:
            raise AssertionError(f"Test geride {len(kalan)} geçici kayıt bıraktı. {' '.join(sorunlar)}")


class TestTekProjeliSite(KapaliAdresDenetimi, FrappeTestCase):
    """Yalnız sitede tek proje varsa çalışır. Örnek kullanıcı ve ortak parola gerekmez: kullanıcısını kendisi açar ve siler."""

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        projeler = frappe.get_all("SP Proje", pluck="name")
        if len(projeler) != 1:
            atla(f"Sitede {len(projeler)} proje var. Bu testler yalnız tek projeli sitede çalışır.")
        try:
            requests.get(f"{ADRES}/api/method/ping", headers={"Host": frappe.local.site}, timeout=5)
        except requests.RequestException:
            atla(f"Sunucu {ADRES} adresinde yanıt vermiyor. Gerçek HTTP testleri çalışmadı.")
        gecici_kayitlari_supur()
        cls.proje = projeler[0]

    def test_muhasebe_dosya_baglayamaz_ve_test_islevini_cagiramaz(self):
        self.kisitli_rol_denemesi("muhasebe", self.proje)

    def test_destek_dosya_baglar_ama_test_islevini_cagiramaz(self):
        self.kisitli_rol_denemesi("destek", self.proje)


class TestIstekKurali(HttpTesti):
    def test_muhasebe_cok_projeli_sitede_de_dosya_baglayamaz(self):
        self.kisitli_rol_denemesi("muhasebe", "segika")

    def test_olculen_istekler_kapalidir(self):
        """23 Aralık 2026 Çarşamba günü ölçülen açıklar. Her biri o gün 200 dönüyordu."""
        kisi = frappe.db.get_value("Contact", self.adlar["Contact"][0], ["name", "first_name"], as_dict=True)
        roller = sorted(frappe.get_roles(ORTAK))
        for kullanici in KULLANICILAR:
            o = self.oturumlar[kullanici]
            istekler = {
                # Yem adres ve `cmd` alanı: Frappe önce `cmd` alanındaki işlevi çalıştırır.
                "yem + cmd (sorgu)": o.al("/api/method/frappe.ping", cmd=OLCULEN),
                "yem + cmd (form)": o.yaz("POST", "/api/method/frappe.ping", form={"cmd": OLCULEN}),
                "yem + cmd (JSON)": o.yaz("POST", "/api/method/frappe.ping", govde={"cmd": OLCULEN}),
                "kendi ucu + cmd (sorgu)": o.al(KENDI_UCU, yol="oturum", cmd=OLCULEN),
                "kendi ucu + cmd (form)": o.yaz("POST", KENDI_UCU, form={"cmd": OLCULEN}, sorgu={"yol": "oturum"}),
                "kendi ucu + cmd (JSON)": o.yaz("POST", KENDI_UCU, govde={"cmd": OLCULEN}, sorgu={"yol": "oturum"}),
                "sayfa + cmd": o.al("/", cmd=OLCULEN),
                "giriş sayfası + cmd": o.al("/login", cmd=OLCULEN),
                # Başka bir işlevi girdisinden çağıran uçlar.
                "mapper -> pano": o.yaz(
                    "POST", "/api/method/frappe.model.mapper.make_mapped_doc",
                    form={"method": "crm.api.dashboard.get_dashboard", "source_name": "2026-01-01"},
                ),
                "mapper -> rol değiştir": o.yaz(
                    "POST", "/api/method/frappe.model.mapper.map_docs",
                    form={"method": "crm.api.user.update_user_role", "source_names": json.dumps([ORTAK]), "target_doc": "{}"},
                ),
                "upload_file -> kullanıcılar": o.yaz("POST", "/api/method/upload_file", form={"method": OLCULEN}),
                "upload_file -> kullanıcılar (v2)": o.yaz("POST", "/api/v2/method/upload_file", form={"method": OLCULEN}),
                # Genel arama ve sayım uçları.
                "genel arama": o.al("/api/method/frappe.utils.global_search.search", text=kisi.first_name),
                "gruplu sayım": o.al(
                    "/api/method/frappe.desk.listview.get_group_by_count", doctype="CRM Lead", current_filters="[]", field="assigned_to"
                ),
                "kullanıcı listesi": o.al("/api/resource/User", limit_page_length=0),
                "aday listesi": o.al("/api/resource/CRM Lead", limit_page_length=0),
                "bağlantı doğrulama": o.al(
                    "/api/method/frappe.client.validate_link", doctype="Contact", docname=kisi.name, fields=json.dumps(["first_name"])
                ),
                # O gün doğrulanamayan üç yol. Regresyon olarak tutulur.
                "alt tablo parent=": o.al("/api/resource/Contact Phone", parent="Contact", fields=json.dumps(["name", "phone", "parent"])),
                "v2 belge listesi": o.al("/api/v2/document/CRM Lead"),
                "v2 sayım": o.al("/api/v2/doctype/CRM Lead/count"),
            }
            for ad, yanit in istekler.items():
                self.kapali(yanit, f"{kullanici} {ad}")
                self.assertNotIn(kisi.first_name, yanit.text, f"{kullanici} {ad}")
                if kullanici != SAHIP:
                    self.assertNotIn(SAHIP, yanit.text, f"{kullanici} {ad}")
        # Hiçbir rol değişmedi.
        frappe.db.rollback()
        frappe.clear_cache(user=ORTAK)
        self.assertEqual(sorted(frappe.get_roles(ORTAK)), roller)

    def test_izinli_listede_olmayan_islevler_her_cagri_biciminde_kapalidir(self):
        kullanici_sayisi = frappe.db.count("User")
        for kullanici in KULLANICILAR:
            o = self.oturumlar[kullanici]
            for uc, sorgu in KAPALI_UC_ORNEKLERI:
                self.kapali(o.al(f"/api/method/{uc}", **sorgu), f"{kullanici} GET {uc}")
                self.kapali(o.yaz("POST", f"/api/method/{uc}", govde=sorgu), f"{kullanici} POST {uc}")
                self.kapali(o.al(f"/api/v2/method/{uc}", **sorgu), f"{kullanici} v2 {uc}")
                self.kapali(o.al("/", cmd=uc, **sorgu), f"{kullanici} cmd {uc}")
        frappe.db.rollback()
        self.assertEqual(frappe.db.count("User"), kullanici_sayisi)

    def test_genel_veri_adresleri_ve_yonetim_ekranlari_kapalidir(self):
        for kullanici in KULLANICILAR:
            o = self.oturumlar[kullanici]
            for yol in KAPALI_ADRESLER:
                self.kapali(o.al(yol), f"{kullanici} GET {yol}")
            # Yazma isteği de kapalıdır. İstek alanı aynı değerle yazar: kural çalışmasa da veri değişmez.
            aday = self.adlar["CRM Lead"][0]
            deger = frappe.db.get_value("CRM Lead", aday, "sp_ihtiyac")
            self.kapali(o.yaz("PUT", f"/api/resource/CRM Lead/{aday}", govde={"sp_ihtiyac": deger}), f"{kullanici} PUT")
            self.kapali(o.yaz("DELETE", "/api/resource/CRM Lead/yok"), f"{kullanici} DELETE")

    def test_okuma_yaniti_kaydin_var_oldugunu_soylemez(self):
        """Eski durum: yabancı kişide 403, olmayan kişide 404 dönüyordu. Fark kaydın varlığını söylüyordu."""
        kisi = frappe.db.get_value("Contact", self.adlar["Contact"][0], ["name", "first_name"], as_dict=True)
        for kullanici in (SAHIP2, ORTAK2):
            o = self.oturumlar[kullanici]
            var = o.al("/api/method/frappe.client.get", doctype="Contact", filters=json.dumps({"first_name": kisi.first_name}))
            yok = o.al("/api/method/frappe.client.get", doctype="Contact", filters=json.dumps({"first_name": "Hiç Olmayan Ad"}))
            self.kapali(var, f"{kullanici} var")
            self.kapali(yok, f"{kullanici} yok")
            self.assertEqual(iletiler(var), iletiler(yok))
            self.assertEqual(var.json().get("exc_type"), yok.json().get("exc_type"))
            adiyla = o.al(f"/api/resource/Contact/{kisi.name}")
            olmayan = o.al("/api/resource/Contact/Hiç Olmayan Kayıt")
            self.assertEqual([adiyla.status_code, iletiler(adiyla)], [olmayan.status_code, iletiler(olmayan)])
            # Yazdırma sayfası: eski durumda yabancı kayıt 403, olmayan kayıt 404 dönüyordu.
            sayfa_var = o.al("/printview", doctype="Contact", name=kisi.name)
            sayfa_yok = o.al("/printview", doctype="Contact", name="Hiç Olmayan Kayıt")
            self.assertEqual([sayfa_var.status_code, sayfa_yok.status_code], [403, 403], kullanici)
            self.assertNotIn(kisi.first_name, sayfa_var.text.replace(kisi.name, ""), kullanici)

    def test_api_anahtariyla_gelen_istek_ayni_kurala_girer(self):
        """Eski kural `before_request` kancasındaydı. O anda API anahtarı henüz doğrulanmamıştı ve kural çalışmıyordu."""
        eposta, _ = gecici_kullanici("ortak", "Sales User")
        try:
            api_key, api_secret = frappe.generate_hash(length=15), frappe.generate_hash(length=15)
            frappe.db.set_value("User", eposta, "api_key", api_key, update_modified=False)
            set_encrypted_password("User", eposta, api_secret, "api_secret")
            frappe.db.commit()
            basliklar = {"Host": frappe.local.site, "Authorization": f"token {api_key}:{api_secret}"}

            def al(adres: str, /, **sorgu) -> requests.Response:
                return requests.get(f"{ADRES}{adres}", params=sorgu, headers=basliklar, timeout=SURE, allow_redirects=False)

            # Olumlu satır: anahtar geçerlidir ve kullanıcıyı tanıtır.
            kim = al("/api/method/frappe.auth.get_logged_user")
            self.assertEqual([kim.status_code, kim.json().get("message")], [200, eposta])
            self.assertEqual(al(KENDI_UCU, yol="oturum").status_code, 200)
            self.assertEqual(al(KENDI_UCU, yol="crm/firsatlar").status_code, 200)
            for ad, yanit in {
                "kapalı işlev": al(f"/api/method/{OLCULEN}"),
                "yem + cmd": al("/api/method/frappe.ping", cmd=OLCULEN),
                "kendi ucu + cmd": al(KENDI_UCU, yol="oturum", cmd=OLCULEN),
                "kullanıcı listesi": al("/api/resource/User", limit_page_length=0),
                "aday listesi": al("/api/resource/CRM Lead"),
                "v2 belge": al("/api/v2/document/CRM Lead"),
                "yönetim ekranı": al("/app"),
                "kayıt sayfası": al("/CRM%20Lead"),
            }.items():
                self.kapali(yanit, f"API anahtarı {ad}")
                self.assertNotIn(SAHIP, yanit.text, ad)
        finally:
            frappe.db.rollback()
            gecici_kullaniciyi_sil(eposta)
            frappe.defaults.clear_default(key=ISARET)
            frappe.db.commit()
        self.assertFalse(frappe.db.exists("User", eposta))
        self.assertEqual(frappe.db.count("__Auth", {"doctype": "User", "name": eposta}), 0)

    def test_kendi_uclari_ve_oturum_islevleri_acik_kalir(self):
        for kullanici in KULLANICILAR:
            o = self.oturumlar[kullanici]
            for yol in KENDI_YOLLARI:
                yanit = o.al(KENDI_UCU, yol=yol)
                self.assertEqual(yanit.status_code, 200, f"{kullanici} {yol}: {yanit.text[:160]}")
            kim = o.al("/api/method/frappe.auth.get_logged_user")
            self.assertEqual([kim.status_code, kim.json().get("message")], [200, kullanici])
            self.assertEqual(o.al("/api/method/ping").status_code, 200, kullanici)
            self.assertEqual(o.al("/api/v2/method/ping").status_code, 200, kullanici)
            # İzinli sayfalar ve dosya adresleri açıktır. Yanıt kapalı adres yanıtı değildir.
            for yol in ACIK_SAYFALAR:
                self.assertNotEqual(o.al(yol).status_code, 403, f"{kullanici} {yol}")
        # Yazma isteği de kurala takılmaz. Olmayan yol bu uygulamanın kendi 404 yanıtını alır.
        yanit = self.oturumlar[SAHIP2].yaz("POST", KENDI_UCU, govde={}, sorgu={"yol": "crm/olmayan-yol"})
        self.assertEqual(yanit.status_code, 404)
        self.assertNotIn(KAPALI_UC, yanit.text)
        # Çıkış ve yeniden giriş çalışır. Bu oturum ayrı açılır, ortak oturumlar bozulmaz.
        gecici = Oturum(ORTAK2, self.parola)
        self.assertEqual(gecici.yaz("POST", "/api/method/logout").status_code, 200)
        self.assertEqual(gecici.al(KENDI_UCU, yol="crm/firsatlar").status_code, 401)
        self.assertEqual(Oturum(ORTAK2, self.parola).al(KENDI_UCU, yol="crm/firsatlar").status_code, 200)

    def test_hesap_baglama_donusu_acik_kalir(self):
        """Posta kutusu ve takvim bağlanırken sağlayıcı tarayıcıyı Frappe'nin dönüş adresine yollar.

        Adres işlev adından sonra bir parça daha taşır: `Connected App` kaydının adı. Kullanıcı o anda oturumdadır.
        """
        donus = "/api/method/frappe.integrations.doctype.connected_app.connected_app.callback"
        for kullanici in (SAHIP2, ORTAK2, ORTAK):
            o = self.oturumlar[kullanici]
            yanit = o.al(f"{donus}/olmayan-uygulama", code="deneme", state="deneme")
            # İstek işleve ulaşır. İşlev olmayan kaydı kendisi reddeder. Yanıt kapalı adres yanıtı değildir.
            self.assertNotIn(KAPALI_UC, iletiler(yanit), kullanici)
            self.assertNotEqual(yanit.status_code, 403, f"{kullanici}: {yanit.text[:160]}")
            # Aynı adres başka bir işlevi taşıyamaz.
            self.kapali(o.al(f"{donus}/olmayan-uygulama", cmd=OLCULEN), f"{kullanici} dönüş + cmd")
            self.kapali(o.al(f"{donus}/a/b"), f"{kullanici} üç parça")
            self.kapali(o.al("/api/method/frappe.client.get_list/olmayan-uygulama", doctype="User"), f"{kullanici} başka işlev")

    def test_sayfa_adresleri_izin_listesidir(self):
        """Eski kural yasak listesiydi. Ölçüm: `/%20app` 200, `/CRM%20Lead` 200, yabancı kayıt 403, olmayan kayıt 404."""
        aday = self.adlar["CRM Lead"][0]
        for kullanici in (SAHIP2, ORTAK2, ORTAK):
            o = self.oturumlar[kullanici]
            for yol in KAPALI_SAYFALAR:
                self.kapali(o.al(yol), f"{kullanici} GET {yol}")
            # Var olan yabancı kaydın sayfası ile olmayan kaydın sayfası aynı yanıtı alır.
            yanitlar = [o.al(f"/CRM%20Lead/{ad}") for ad in (aday, "yok-boyle-kayit", "CRM-LEAD-2026-99999")]
            self.assertEqual([y.status_code for y in yanitlar], [403, 403, 403], kullanici)
            self.assertEqual(len({y.text for y in yanitlar}), 1, f"{kullanici}: üç yanıtın gövdesi aynı olmalı.")
            self.assertNotIn(aday, yanitlar[0].text, kullanici)
            # Olumlu satır: izinli sayfalar açıktır.
            for yol in ACIK_SAYFALAR:
                self.assertNotEqual(o.al(yol).status_code, 403, f"{kullanici} {yol}")
            self.assertEqual(o.al("/update-password").status_code, 200, kullanici)
            hesap = o.al("/me")
            self.assertEqual(hesap.status_code, 200, kullanici)
            # Hesap sayfası yalnız kullanıcının kendi hesabını gösterir.
            for iz in (set(KULLANICILAR) - {kullanici}) | {"Akın Mobilya", aday}:
                self.assertNotIn(iz, hesap.text, f"{kullanici} /me {iz}")

    def test_misafirken_gelen_yem_istek_reddedilir(self):
        """Öteki uygulamaların kimlik kancaları bu kuraldan sonra çalışır ve misafiri bir kullanıcıya çevirebilir."""
        site = {"Host": frappe.local.site}
        jeton = {**site, "Authorization": "Bearer gecersiz-deneme-jetonu"}

        def al(adres: str, basliklar: dict, **sorgu) -> requests.Response:
            return requests.get(f"{ADRES}{adres}", params=sorgu, headers=basliklar, timeout=SURE, allow_redirects=False)

        katalog = "/api/method/tradehub_core.api.v1.catalog.changes"
        for ad, yanit in {
            "yem + cmd": al("/api/method/frappe.ping", site, cmd=OLCULEN),
            "katalog adresi + cmd + jeton": al(katalog, jeton, cmd=OLCULEN),
            "MCP adresi + cmd + anahtar": al("/api/method/tradehub_core.seo_helper.mcp.api.list_tools", {**site, "X-MCP-Key": "gecersiz"}, cmd=OLCULEN),
            "jetonla kapalı işlev": al(f"/api/method/{OLCULEN}", jeton),
            "jetonla kullanıcı listesi": al("/api/resource/User", jeton),
            "jetonla yönetim ekranı": al("/app", jeton),
        }.items():
            self.kapali(yanit, f"misafir {ad}")
            self.assertNotIn(SAHIP, yanit.text, ad)
        # Olumlu satır: olağan misafir istekleri kurala takılmaz.
        self.assertEqual(al("/api/method/ping", site).status_code, 200)
        self.assertNotIn(KAPALI_UC, iletiler(al(katalog, jeton)))
        self.assertNotIn(KAPALI_UC, iletiler(al(f"/api/method/{OLCULEN}", site)))
        self.assertNotIn(KAPALI_UC, iletiler(al("/api/resource/User", site)))
        # Olumlu satır: giriş çalışır. Giriş isteği adresinde ve gövdesinde aynı adı taşıyabilir.
        giris = requests.post(
            f"{ADRES}/api/method/login", data={"cmd": "login", "usr": ORTAK2, "pwd": self.parola}, headers=site, timeout=SURE
        )
        self.assertEqual(giris.status_code, 200)

    def test_var_olan_gizli_dosya_adresiyle_ya_da_adiyla_ele_gecirilemez(self):
        """Üç adım: dosyayı adresiyle yeniden bağla, indir, dosya sayısına bak. Test dosyalarını kendisi ekler.

        `upload_file` ucu var olan bir dosyayı adresiyle ya da kayıt adıyla yeniden bağlayabilir.
        23 Aralık 2026 Çarşamba günü üç dosya türünde de deneme reddedildi. Reddeden Frappe'nin kendi dosya izniydi.
        İstek kuralı artık bu girdileri baştan kapatır. Yanıttaki cümle kuralın cümlesidir.
        """
        frappe.db.rollback()
        frappe.set_user("Administrator")
        icerik = f"{GECICI}gizli-icerik-{frappe.generate_hash(length=8)}"
        hedefler = {
            "CRM kaydına bağlı": ("CRM Deal", self.adlar["CRM Deal"][0]),
            "bağsız": (None, None),
            "SP kaydına bağlı": ("SP Proje", "istoc"),
        }
        dosyalar = {}
        try:
            for sira, (ad, (tablo, kayit)) in enumerate(hedefler.items()):
                dosyalar[ad] = frappe.get_doc(
                    {"doctype": "File", "file_name": f"{GECICI}{sira}.txt", "content": f"{icerik} {ad}".encode(), "is_private": 1, "attached_to_doctype": tablo, "attached_to_name": kayit}
                ).insert()
            isareti_yaz([d.name for d in dosyalar.values()])
            frappe.db.commit()
            sayi = frappe.db.count("File")
            for kullanici in (SAHIP2, ORTAK2):
                o = self.oturumlar[kullanici]
                for ad, dosya in dosyalar.items():
                    yer = f"{kullanici} {ad}"
                    self.assertEqual(o.al(dosya.file_url).status_code, 403, yer)
                    denemeler = {
                        "adresle": o.yaz("POST", "/api/method/upload_file", form={"file_url": dosya.file_url, "is_private": "1"}),
                        "adresle, kendi kaydına": o.yaz("POST", "/api/method/upload_file", form={"file_url": dosya.file_url, "is_private": "1", "doctype": "CRM Deal", "docname": self.adlar["CRM Deal"][1]}),
                        "adresle, v2": o.yaz("POST", "/api/v2/method/upload_file", form={"file_url": dosya.file_url}),
                        "kayıt adıyla": o.yaz("POST", "/api/method/upload_file", form={"library_file_name": dosya.name}),
                        "adresle, JSON": o.yaz("POST", "/api/method/upload_file", govde={"file_url": dosya.file_url}),
                    }
                    for deneme, yanit in denemeler.items():
                        self.kapali(yanit, f"{yer} {deneme}")
                    indirme = o.al(dosya.file_url)
                    self.assertEqual(indirme.status_code, 403, yer)
                    self.assertNotIn(icerik, indirme.text, yer)
            frappe.db.rollback()
            self.assertEqual(frappe.db.count("File"), sayi)
            # Olumlu satır: birinci projenin sahibi kendi fırsatının dosyasını indirir.
            kendi = self.oturumlar[SAHIP].al(dosyalar["CRM kaydına bağlı"].file_url)
            self.assertEqual(kendi.status_code, 200)
            self.assertIn(icerik, kendi.text)
            # Olumlu satır: içerikle yükleme açıktır. İkinci projenin sahibi kendi fırsatına dosya ekler.
            o = self.oturumlar[SAHIP2]
            yukleme = o.s.post(
                f"{ADRES}/api/method/upload_file",
                data={"is_private": "1", "doctype": "CRM Deal", "docname": self.adlar["CRM Deal"][1]},
                files={"file": (f"{GECICI}yukleme.txt", b"kendi dosyasi", "text/plain")},
                headers={"X-Frappe-CSRF-Token": o.csrf},
                timeout=SURE,
            )
            self.assertEqual(yukleme.status_code, 200, yukleme.text[:200])
            # Olumsuz satır: aynı kullanıcı birinci projenin fırsatına içerikle de dosya ekleyemez. Reddeden izin kancasıdır.
            yabanci = o.s.post(
                f"{ADRES}/api/method/upload_file",
                data={"is_private": "1", "doctype": "CRM Deal", "docname": self.adlar["CRM Deal"][0]},
                files={"file": (f"{GECICI}sizma.txt", b"sizma", "text/plain")},
                headers={"X-Frappe-CSRF-Token": o.csrf},
                timeout=SURE,
            )
            self.assertEqual(yabanci.status_code, 403, yabanci.text[:200])
            frappe.db.rollback()
            self.assertFalse(frappe.db.exists("File", {"file_name": f"{GECICI}sizma.txt"}))
            self.assertEqual(frappe.db.count("File"), sayi + 1)
        finally:
            gecici_kayitlari_supur()
        self.assertEqual(frappe.db.count("File", {"file_name": ("like", f"{GECICI}%")}), 0)

    def test_misafir_istegi_kurala_girmez(self):
        """Açık teklif bağlantısı ve e-posta sağlayıcısının bildirimi oturumsuz gelir. Kural misafire uygulanmaz."""
        basliklar = {"Host": frappe.local.site}

        def al(adres: str, /, **sorgu) -> requests.Response:
            return requests.get(f"{ADRES}{adres}", params=sorgu, headers=basliklar, timeout=SURE, allow_redirects=False)

        self.assertEqual(al("/api/method/ping").status_code, 200)
        teklif = al(KENDI_UCU, yol="teklif-baglantisi/olmayan-belirtec")
        self.assertEqual(teklif.status_code, 404)
        self.assertNotIn(KAPALI_UC, teklif.text)
        # İmzasız bildirim işleve ulaşır ve işlev onu reddeder. Yanıt kapalı adres yanıtı değildir.
        bildirim = requests.post(
            f"{ADRES}/api/method/sales_partner_core.eposta.mailgun_olayi", json={}, headers=basliklar, timeout=SURE
        )
        self.assertNotIn(KAPALI_UC, iletiler(bildirim))
        self.assertNotEqual(al("/login").status_code, 403)
        # Misafiri kural değil, Frappe'nin kendi izni durdurur. Misafir sayfa adreslerinde de kurala girmez.
        self.assertNotIn(KAPALI_UC, iletiler(al("/api/resource/CRM Lead")))
        self.assertNotIn(KAPALI_UC, al("/apps").text)

    def test_sistem_yoneticisi_kapatilmaz_ama_proje_kurali_surer(self):
        """Sistem yöneticisi istek kuralının dışındadır. İzin kancaları profili olan yöneticide de daraltır."""
        eposta, gecici_parola = gecici_kullanici("sahip", "Sales Manager", "System Manager")
        try:
            o = Oturum(eposta, gecici_parola)
            # Genel veri adresi açıktır.
            self.assertEqual(o.al("/api/resource/User", limit_page_length=0).status_code, 200)
            self.assertNotEqual(o.al("/app").status_code, 403)
            # İzin kancası sürer: liste birinci projenin hiçbir satırını vermez, kendi projesinin kaydını verir.
            for tablo in KAYITLAR:
                adlar = set(o.liste(tablo))
                self.assertFalse(adlar & self.birinci_adlar[tablo], f"{tablo}: {sorted(adlar & self.birinci_adlar[tablo])[:3]}")
                self.assertGreater(len(self.birinci_adlar[tablo]), 0, tablo)
                if self.adlar[tablo][1]:
                    self.assertIn(self.adlar[tablo][1], adlar, tablo)
                # Yabancı kayıt adıyla okunamaz. Ret bu kez izin kancasından gelir.
                yanit = o.al(f"/api/resource/{tablo}/{self.adlar[tablo][0]}")
                self.assertEqual(yanit.status_code, 403, tablo)
                self.assertNotIn(KAPALI_UC, iletiler(yanit), tablo)
                durum = o.al("/api/method/frappe.client.get", doctype=tablo, name=self.adlar[tablo][0]).status_code
                self.assertEqual(durum, 403, tablo)
            # Rol geri alınınca aynı kullanıcı kapalı adres yanıtı alır.
            frappe.db.rollback()
            frappe.db.delete("Has Role", {"parenttype": "User", "parent": eposta, "role": "System Manager"})
            frappe.db.commit()
            frappe.clear_cache(user=eposta)
            self.kapali(Oturum(eposta, gecici_parola).al("/api/resource/User"), "rol geri alındı")
        finally:
            frappe.db.rollback()
            gecici_kullaniciyi_sil(eposta)
            frappe.defaults.clear_default(key=ISARET)
            frappe.db.commit()
        self.assertFalse(frappe.db.exists("User", eposta))
        # Örnek kullanıcılara hiç dokunulmadı.
        self.assertEqual(ornek_kullanicilarin_durumu(), [])
