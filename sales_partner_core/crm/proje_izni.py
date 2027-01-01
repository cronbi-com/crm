"""Frappe'nin kendi yollarında proje yalıtımı: istek kuralı, iki izin kancası ve kayıt kancaları.

Bu uygulamanın uçları (`/api/v1/...`) projeye zaten bakar. Kural `crm/depo.py` ve `crm/yetki.py` dosyalarındadır.
Satış rolleri CRM tablolarını Frappe'nin kendi adreslerinden de okur ve yazar.
Örnek adresler: `/api/resource/CRM Lead`, `frappe.client.get_list`, `frappe.desk.reportview.get`, `/app` ve `/crm`.
Bu dosya aynı proje kuralını o yollara da uygular. Kural iki katmandır.

Birinci katman istek kuralıdır: `istek_denetle`. Çok projeli sitede her proje kullanıcısına uygulanır.
Tek projeli sitede yalnız müşteri desteği ve muhasebe rolüne uygulanır. O sitede yalnız yazan istek kapanır.
- Bu iki rol bazı kayıtları yalnız okur. Hesaplarında ise yazabilen bir Frappe rolü vardır: `Sales Manager`.
  Rolün yasağını bu uygulamanın uçları bilir, Frappe'nin genel adresleri bilmez.
- Tek projeli sitede okumanın açık kaldığı istekler `okuma_istegi` işlevindedir.
- Aynı sitede bu iki rol ayrı adresteki ekrana OAuth ile girer. Açık adresler `OAUTH_GIRIS_YOLLARI` değeridir.
- Proje kullanıcısı yalnız izinli listedeki Frappe işlevlerini çağırır. Liste `IZINLI_UCLAR` ve `IZINLI_ONEKLER` değerleridir.
- Frappe'nin genel veri adresleri proje kullanıcısına kapalıdır: `/api/resource`, `/api/v2/document`, `/api/v2/doctype`.
- Sayfa adresleri de izin listesidir. Liste `IZINLI_SAYFALAR` ve `IZINLI_SAYFA_ONEKLERI` değerleridir.
  Listede olmayan her sayfa kapalıdır. Var olan ve olmayan kayıt aynı yanıtı alır.
- Kural isteğin bütün adlarına bakar: adresteki işlev adı ve `cmd` alanı. `cmd` sorgudan, formdan ya da JSON gövdeden gelir.
- İstek ancak bütün adlar izinliyse geçer. Frappe önce `cmd` alanındaki işlevi çalıştırır.
- Kural `auth_hooks` ile bağlanır. Frappe bu kancayı çerez, API anahtarı ve belirteç doğrulamasından sonra çağırır.
- Öteki uygulamaların kimlik kancaları bu kancadan sonra çalışır. Liste `INCELENEN_KIMLIK_KANCALARI` değeridir.
  Bu yüzden misafirken gelen yem istek de reddedilir. Ayrıntı `istek_denetle` işlevindedir.
- Karar verilirken hata olursa izinli olmayan istek reddedilir.
- Yasak listesi yerine izin listesi kullanılır. Yasak listesi hiçbir zaman tamamlanamaz: Frappe bir işlevi
  başka bir işlevin girdisiyle de çağırır. Örnek: `frappe.model.mapper.make_mapped_doc` ucunun `method` girdisi.

İkinci katman izin kancalarıdır. Her sitede ve süreç içindeki yollarda da çalışır.
- `sorgu_kosulu`: `permission_query_conditions`. Liste sorgusuna projenin koşulunu ekler.
- `kayit_izni`: `has_permission["*"]`. Tek kaydın okunmasını, yazılmasını, silinmesini ve paylaşılmasını denetler.
- `paylasim_denetle`: `DocShare` kaydının `validate` olayı. Paylaşım izin kancalarını aşar. Bu yüzden ayrıca denetlenir.
- `atama_denetle`: `ToDo` kaydının `validate` olayı. Frappe CRM atanan kişiyi kaydın sahibi yapar.
- `yeniden_adlandirma_denetle`: kayıt tablolarının `before_rename` olayı.
- `sahip_yaz`: adayın ve fırsatın `before_insert` olayı. Sahibi boş yeni kayda oturumdaki kullanıcıyı yazar.
- `proje_yaz`: ürünün `before_insert` olayı. Proje kullanıcısının eklediği ürüne projesini yazar.
- `proje_eklendi`: `SP Proje` kaydının `after_insert` olayı. İkinci proje eklenince eski paylaşımları temizler.
- `kosullari_sar`: `before_request` ve `before_job`. Öteki uygulamaların liste koşulunu parantezle sarar.

Proje kullanıcısı kimdir:
- Profili olan kullanıcı. Profil `SP Kullanici Profili` kaydıdır ve projeyi taşır.
- Çok projeli sitede profili olmayan ama CRM ya da saha rolü olan kullanıcı. Roller `CRM_ROLLERI` listesidir.
  Bu kullanıcının projesi sitenin varsayılan projesidir. Kural `/api/v1` uçlarındaki kuralla aynıdır.
  Tek projeli sitede bu kullanıcı proje kullanıcısı değildir. O sitede sızacak başka proje yoktur.
- Sistem yöneticisi profili yoksa proje kullanıcısı değildir. `Administrator`, misafir ve arka plan işi de değildir.
- Proje kullanıcısı olmayan herkeste kancalar görüş bildirmez. Kancalar yalnız daraltır, hiçbir izni genişletmez.
- Kullanıcının projesi istek boyunca bir kez okunur. Kapsam dışındaki tabloda hiç sorgu çalışmaz.

Kanca hata verirse hata isteğe çıkmaz. Hata günlüğe yazılır.
- Kullanıcının projesi okunamadıysa CRM kayıt tablolarında satır görünmez. Bu tablolar yalnız CRM'indir.
- Aynı durumda genel tablolarda yalnız CRM kaydına bağlı satır gizlenir. Koşul yalnız sabitlerden kurulur.
  Genel tablolar yorum, dosya, yapılacak iş, etiket, sürüm ve e-posta tablolarıdır. Bu tablolar bütün sitenindir.
  Bozuk bir okuma pazaryerinin kendi satırlarını gizlememelidir.
- Paylaşım, atama ve yeniden adlandırma kancaları aynı durumda CRM kaydındaki işlemi reddeder.
- Proje kullanıcısında koşul kurulamadıysa kanca kapalı tarafa düşer: satır görünmez.

Kaydın projesi şöyle bulunur. Kural `yetki.Kisiler.projesi` ile aynıdır:
- Aday, fırsat, kişi ve kurum: sahibinin projesi. Sahip alanları `SAHIP_ALANLARI` tablosundadır.
- Ürün: `sp_proje` alanı.
- Görev, not ve arama kaydı: bağlı olduğu adayın, fırsatın, kişinin ya da kurumun projesi.
- Destek talebi: `sp_proje` alanı. Alan boşsa bağlı kayıt, o da yoksa sorumlu.
- Yorum, dosya, yapılacak iş, etiket, sürüm, e-posta ve ERPNext randevusu satırı: bağlı olduğu kaydın projesi.
  Kanca yalnız CRM kaydına bağlı satıra bakar. Öteki satırda görüş bildirmez.
- Sahibi ya da bağı olmayan satır, satırı açan kullanıcının projesindedir.
- Sahibin ya da açanın profili yoksa satır sitenin varsayılan projesindedir.
- Varsayılan proje belirsizse o satırı hiçbir proje kullanıcısı görmez.
- Kurulu olmayan uygulamanın tablosu kurala girmez. Örneğin Helpdesk yoksa destek talebi koşulu kurulmaz.

Öteki uygulamaların liste koşulu neden sarılır:
- Frappe, liste kancalarının koşullarını parantezsiz "and" ile birleştirir. Kaynak: `DatabaseQuery.get_permission_query_conditions`.
- Frappe CRM'in koşulu üst düzeyde "or" taşır ve parantezsiz döner. Örnek: not ve görev koşulu altı "or" parçasıdır.
- SQL'de "and", "or"dan önce işlenir. Bu yüzden proje koşulu yalnız komşu "or" parçasına bağlanırdı.
- Ölçüm: ikinci projenin ortağı birinci projenin kişiye ve kuruma bağlı 2 notunu listeledi.
- `kosullari_sar` kapsamdaki tablolara bağlı öteki uygulama işlevlerini bulur ve yerine bir sarmalayıcı koyar.
- Sarmalayıcı, üst düzeyde "or" taşıyan sonucu `(<sonuç>)` biçiminde döndürür. Boş sonuç boş kalır.
- Üst düzeyde "or" taşımayan sonuç olduğu gibi kalır: o sonuç "and" ile güvenle birleşir.
- Bir ifadenin tamamını parantezlemek anlamını değiştirmez. Öteki uygulamanın dosyası değişmez.
- Sarma web isteğinde ve arka plan işinde ilk sorgudan önce yapılır.
- Sınır: komut satırı sürecinde ilk liste sorgusu, Frappe'nin kendi kancalarını sarmadan önce çağırır.
  Frappe 15.126'nın kapsamdaki tablolara bağlı kendi koşulları üst düzeyde "or" taşımaz. Sonraki sorgular sarılıdır.

`has_permission` kancası `*` anahtarıyla bağlanır. Frappe kayıt kancalarını sırayla çağırır.
İlk görüş bildiren kanca kararı verir. Başka uygulamanın kancası "izin var" derse sıradaki kancaya sorulmaz.
`*` anahtarındaki kanca tabloya özel kancalardan önce çağrılır. Böylece proje kuralı her zaman sorulur.
"""

import functools
import importlib
import json

import frappe

from sales_partner_core.crm.kisa_yol import KISA_KOK, KISA_YOLLAR
from sales_partner_core.crm.tradehub_modulleri import KAPALI_TRADEHUB_MODULLERI
from sales_partner_core.crm.yetki import ROL_ESLEMESI, varsayilan_proje

PROFIL = "SP Kullanici Profili"
PROJE = "SP Proje"
# İstek boyunca saklanan değerler. Hepsi `frappe.local` üstünde durur ve istek bitince silinir.
ONBELLEK = "sp_proje_izni"
COK_PROJE_ONBELLEGI = "sp_cok_projeli"
SARMA_BAYRAGI = "sp_kosullar_sarildi"
MEVCUT_ONBELLEGI = "sp_mevcut_tablolar"
VARSAYILAN_ONBELLEGI = "sp_varsayilan_proje_onbellegi"
# Sarılmış işlevin işareti. İşlev süreçte bir kez sarılır.
SARILI = "_sp_parantezli"
BU_UYGULAMA = "sales_partner_core."
# Profili olmayan kullanıcıyı varsayılan projenin kullanıcısı yapan roller. Liste `yetki.ROL_ESLEMESI` ile aynıdır.
# İki rol listede yoktur: `System Manager` ve `Marketplace Admin`. Bu roller bütün siteyi yönetir.
CRM_ROLLERI = frozenset(
    (
        "CRM Owner", "CRM Operations", "CRM Accountant", "CRM Network Leader", "CRM Partner",
        "Sales Manager", "Sales User", "Saha Ekip Lideri", "Saha Pazarlama",
    )
)  # fmt: skip
# Sahibi bir kullanıcı alanında yazan kayıtlar. İlk dolu alan geçerlidir. Sıra `crm/depo.py` ile aynıdır.
SAHIP_ALANLARI = {
    "CRM Lead": ("lead_owner",),
    "CRM Deal": ("deal_owner",),
    "CRM Organization": ("sp_sahip", "owner"),
    "Contact": ("sp_sahip", "owner"),
}
# Projesi doğrudan alanda yazan kayıtlar.
PROJE_ALANLARI = {"CRM Product": "sp_proje"}
# Bir sahipli kayda bağlı olan satırlar: tablo -> (bağlı tablo alanı, bağlı kayıt alanı).
BAGLI_TABLOLAR = {
    "CRM Task": ("reference_doctype", "reference_docname"),
    "FCRM Note": ("reference_doctype", "reference_docname"),
    "CRM Call Log": ("reference_doctype", "reference_docname"),
}
TALEP = "HD Ticket"
# Destek talebinin CRM kaydına bağları: alan -> tablo.
TALEP_BAGLARI = {"sp_aday": "CRM Lead", "sp_firsat": "CRM Deal", "sp_kisi": "Contact", "sp_kurum": "CRM Organization"}
# Projeye bağlı kayıt tabloları. Genel tablolardaki satırlar bu tabloları gösterir.
KAYIT_TABLOLARI = (*SAHIP_ALANLARI, *PROJE_ALANLARI, *BAGLI_TABLOLAR, TALEP)
# Bütün sitenin kullandığı tablolar. Kanca yalnız CRM kaydına bağlı satırda çalışır.
GENEL_TABLOLAR = {
    "Comment": ("reference_doctype", "reference_name"),
    "Communication": ("reference_doctype", "reference_name"),
    "File": ("attached_to_doctype", "attached_to_name"),
    "ToDo": ("reference_type", "reference_name"),
    "Tag Link": ("document_type", "document_name"),
    "Version": ("ref_doctype", "docname"),
    # ERPNext'in randevusu. ERPNext kurulu değilse tablo kurala girmez.
    "Appointment": ("appointment_with", "party"),
}
KAPSAM = frozenset((*KAYIT_TABLOLARI, *GENEL_TABLOLAR))

# --- İstek kuralı: proje kullanıcısının çağırabildiği Frappe işlevleri -----------------------
# Çok projeli sitede proje kullanıcısı yalnız bu listedeki işlevleri çağırır.
# Tek projeli sitede müşteri desteği ve muhasebe bu listeyi ve `OKUMA_UCLARI` listesini çağırır.
# Her işlevin yanında listede olmasının nedeni yazar. Liste iki ön yüzün çağırdığı işlevlerden çıkarıldı:
# `sales-partner-web/src` ve ekip panelinin `admin-panel/frontend/src` klasörü.
IZINLI_UCLAR = {
    "login": "Giriş yapar.",
    "logout": "Çıkış yapar.",
    "ping": "Sunucunun ayakta olduğunu söyler. Veri taşımaz.",
    "frappe.ping": "Sunucunun ayakta olduğunu söyler. Veri taşımaz.",
    "frappe.auth.get_logged_user": "Oturumdaki kullanıcının kendi adını verir.",
    "frappe.core.doctype.user.user.update_password": "Kullanıcı kendi parolasını belirler. Davet bağlantısı bu işlevi çağırır.",
    "frappe.core.doctype.user.user.test_password_strength": "Parola sayfası yazılan parolanın gücünü sorar.",
    "frappe.core.doctype.user.user.reset_password": "Kullanıcı parola sıfırlama e-postası ister.",
    "frappe.www.third_party_apps.delete_client": "Kullanıcı bir uygulamaya verdiği izni kaldırır. Yalnız kendi iznini siler.",
    "upload_file": "Ekip paneli dosya yükler. Dosyanın bağlandığı kayıt izin kancasından geçer.",
    "web_logout": "Giriş ve parola sayfalarındaki çıkış bağlantısı.",
    "frappe.integrations.doctype.connected_app.connected_app.callback": (
        "Posta kutusu ve takvim bağlanırken sağlayıcı tarayıcıyı bu adrese yollar. İşlev `state` değerini denetler."
    ),
}
# Adresinde işlev adından sonra bir parça daha taşıyabilen işlevler. Parça `Connected App` kaydının adıdır.
# Ek parça yalnız eski adres biçiminde geçer: `/api/method/<işlev>/<kayıt adı>`.
EK_PARCALI_UCLAR = frozenset(("frappe.integrations.doctype.connected_app.connected_app.callback",))
# Bu uygulamada tanımlanan ve dışarıya açılan işlevler izinlidir. Her biri oturumu ve projeyi kendisi denetler.
# Önek tek başına yetmez: bir modülün içe aktardığı Frappe işlevi de o modülün adıyla çağrılabilir. Kural `uc_izinli` işlevidir.
IZINLI_ONEKLER = (BU_UYGULAMA,)
# Ekip paneli `tradehub_core` işlevlerini çağırır. Bu işlevler izinlidir. Aşağıdaki modüller kapalıdır.
TRADEHUB_ONEKI = "tradehub_core."
# CRM, destek, kişi, satış ekibi ya da eski hakediş verisi okuyan ve yazan `tradehub_core` modülleri kapalıdır.
# Liste ve incelenmiş açık modüller `crm/tradehub_modulleri.py` dosyasındadır. Bir test iki listeyi koda karşı denetler.
# Proje kullanıcısının açabildiği sayfa adresleri. Liste izin listesidir: listede olmayan her sayfa kapalıdır.
# Adres önce Frappe'nin yaptığı gibi sadeleşir: baştaki ve sondaki eğik çizgi ile boşluk atılır,
# `.html` ve `.md` eki ile `index` parçası düşer. Sayfa adı küçük harfle karşılaştırılır.
# Eski kural yasak listesiydi. `/ app` adresi yönetim ekranını, `/CRM Lead/<ad>` adresi kaydın sayfasını açıyordu.
IZINLI_SAYFALAR = {
    "": "Sitenin kök adresi.",
    "login": "Giriş sayfası.",
    "update-password": "Parola belirleme sayfası. Davet ve parola sıfırlama e-postası bu sayfaya gelir.",
    "me": "Kullanıcının kendi hesap sayfası. Yalnız kendi adını ve hesap bağlantılarını gösterir.",
    "third_party_apps": "Kullanıcının izin verdiği uygulamalar. Yalnız kendi izinlerini gösterir.",
    "website_script.js": "Giriş ve parola sayfalarının yüklediği site betiği. Veri taşımaz.",
    # E-postadaki kısa yollar. Yol yetki vermez: gittiği işlev bu dosyadaki kurallardan ayrıca geçer.
    **{f"{KISA_KOK.strip('/')}/{ad}": "E-postadaki kısa bağlantı. Veri taşımaz, aynı sitedeki tek bir işleve gider." for ad in KISA_YOLLAR},
}
# Dosya adresleri. Önek harfi harfine karşılaştırılır. Gizli dosyayı Frappe bağlı kaydın iznine göre verir.
IZINLI_SAYFA_ONEKLERI = ("assets/", "files/", "private/files/")
# Ürünün kendi ön yüzü. Ön yüz Frappe'nin içinden bu adreste sunulabilir (`www/panel` sayfası).
# Sayfa veri taşımaz. Veriyi ön yüz bu uygulamanın uçlarından alır ve uçlar kullanıcının projesine bakar.
# Alt adresleri (`/panel/crm/adaylar` gibi) tarayıcıdaki ön yüz çözer. Hepsi aynı sayfayı açar.
URUN_SAYFASI = "panel"
ISLEV_YOLLARI = ("/api/method/", "/api/v1/method/", "/api/v2/method/")
# `upload_file` ucunun var olan bir dosyayı gösteren girdileri. Bu girdilerle gelen istek proje kullanıcısına kapalıdır.
# Bu uygulamanın ekranı dosyayı `crm/ekler` ucundan yükler. Ekip paneli dosyanın içeriğini gönderir.
VAR_OLAN_DOSYA_GIRDILERI = ("file_url", "library_file_name")
# Öteki uygulamaların kimlik kancaları. Frappe `auth_hooks` kancalarını uygulama sırasıyla çağırır.
# Bu uygulamanın kancası önce çalışır. Sonraki kanca kullanıcıyı değiştirebilir.
# Her kanca okundu. Yanında ne yaptığı yazar. Yeni bir kanca eklenirse test kalır ve kanca okunmadan geçmez.
INCELENEN_KIMLIK_KANCALARI = {
    "tradehub_core.api.observability.authenticate_metrics_scrape": (
        "`Authorization: Bearer` başlığındaki ölçüm sırrı doğruysa her adreste sabit bir teknik kullanıcı atar. "
        "O kullanıcının tek rolü vardır ve hiçbir tabloda izni yoktur. `set_user` form sözlüğünü siler."
    ),
    "tradehub_core.api.v1._catalog_auth.authenticate_catalog_bearer": (
        "Yalnız `/api/method/tradehub_core.api.v1.catalog.` adreslerinde `Bearer` jetonuyla mağaza sahibini atar. "
        "Form sözlüğünü korur. Bu yüzden `cmd` alanı da korunur."
    ),
    "tradehub_core.seo_helper.mcp.auth.authenticate_mcp_client": (
        "Yalnız `/api/method/tradehub_core.seo_helper.mcp.api.` adreslerinde `X-MCP-Key` başlığıyla mağaza sahibini "
        "ya da ajan kullanıcısını atar. Form sözlüğünü korur."
    ),
    "tradehub_core.shared_sync.team_lifecycle.begin_access": (
        "Kullanıcıyı değiştirmez. Ekibe bağlı kişinin rollerini bu istek için veritabanından yeniden okur."
    ),
    "helpdesk.auth.authenticate": (
        "Kullanıcıyı değiştirmez. `block_endpoints` ayarı açıksa sistem kullanıcısı olmayanın adreslerini daraltır."
    ),
}
# Yukarıdaki kancaların kimlik okuduğu istek başlıkları.
KIMLIK_BASLIKLARI = ("Authorization", "X-MCP-Key")
# Bazı kayıtları yalnız okuyan roller. İstek kuralı bu rollere tek projeli sitede de uygulanır.
KISITLI_ROLLER = frozenset(("destek", "muhasebe"))
# Tek projeli sitede kısıtlı rolün çağırabildiği okuma işlevleri. Hepsi okundu: hiçbiri CRM kaydını değiştirmez.
# Frappe ekranı bu işlevleri `POST` ile de çağırır. Bu yüzden isteğin yöntemine değil, işlevin adına bakılır.
# Listede olmayan işlev kapalıdır. Örnek: `frappe.client.set_value`, `run_doc_method` ve toplu işlemler.
OKUMA_UCLARI = frozenset(
    (
        "frappe.client.get", "frappe.client.get_list", "frappe.client.get_count", "frappe.client.get_value",
        "frappe.client.get_single_value", "frappe.client.has_permission", "frappe.client.get_doc_permissions",
        "frappe.client.is_document_amended", "frappe.client.validate_link", "frappe.client.validate_link_and_fetch",
        "frappe.desk.reportview.get", "frappe.desk.reportview.get_list", "frappe.desk.reportview.get_count",
        "frappe.desk.reportview.get_stats", "frappe.desk.reportview.get_sidebar_stats",
        "frappe.desk.form.load.getdoc", "frappe.desk.form.load.getdoctype", "frappe.desk.form.load.get_docinfo",
        "frappe.desk.form.load.get_communications", "frappe.desk.search.search_link", "frappe.desk.search.search_widget",
        "frappe.desk.search.get_link_title", "frappe.desk.listview.get_list_settings", "frappe.desk.listview.get_group_by_count",
        "frappe.desk.desktop.get_desktop_page", "frappe.desk.desktop.get_workspace_sidebar_items", "frappe.desk.desktop.get_workspaces",
        "crm.api.doc.get_data", "crm.api.doc.get_fields", "crm.api.doc.get_filterable_fields", "crm.api.doc.get_group_by_fields",
        "crm.api.doc.get_quick_filters", "crm.api.doc.get_assigned_users", "crm.api.doc.sort_options",
        "crm.api.activities.get_activities", "crm.api.views.get_views", "crm.api.session.get_users",
        "crm.api.session.get_organizations", "crm.fcrm.doctype.crm_deal.api.get_deal_contacts",
        "crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_fields_layout",
        "crm.fcrm.doctype.crm_fields_layout.crm_fields_layout.get_sidepanel_sections",
    )
)  # fmt: skip
# Ayrı adresteki ekranın girişi. Tek projeli sitede kısıtlı rol yalnız bu üç adresi açar. Hiçbiri CRM kaydına dokunmaz.
# `authorize` ve `approve` tarayıcıdaki oturumla, `openid_profile` ekranın belirteciyle çağrılır.
# `get_token` ve `revoke_token` listede yoktur: ekran onları çerezsiz ve belirteçsiz çağırır, o istek misafirindir.
OAUTH_GIRIS_YOLLARI = {
    f"/api/method/frappe.integrations.oauth2.{ad}": neden
    for ad, neden in {
        "authorize": "Ekrana dönüş kodu verir. Adresi OAuth istemcisinin kayıtlı dönüş adresleriyle karşılaştırır.",
        "approve": "İzin sayfasındaki onay düğmesi. İstemcide “Skip Authorization” kapalıysa çalışır.",
        "openid_profile": "Belirtecin sahibinin kendi adını ve e-postasını verir.",
    }.items()
}
# Ekip panelinin kapalı modüllerdeki okuma işlevleri adından tanınır. Aynı modüllerin yazan işlevleri kapalı kalır.
TRADEHUB_OKUMA_ADLARI = ("get_", "list_", "search_", "crm_get_", "crm_list_", "crm_search_", "dashboard_kpis", "helpdesk_dashboard_kpis")
# Adı okuma gibi görünen ama kayıt yazan işlev. Mesajı okundu yapar.
# `get_storefront_layout` listede yoktur: mağaza sayfası onu oturumsuz ziyaretçiye de açar.
TRADEHUB_YAZAN_OKUMALAR = frozenset(("tradehub_core.api.seller.get_inquiry",))
# Talep ekranı bu iki tablonun dosyalarını da gösterir. Muhasebe onlara da dosya bağlayamaz.
EK_YASAK_TABLOLAR = frozenset((*KAYIT_TABLOLARI, "Communication", "Comment"))
# Arama uçları `query` girdisindeki işlevi de çalıştırır. O girdiyle gelen arama okuma sayılmaz.
SORGULU_UCLAR = frozenset(("frappe.desk.search.search_link", "frappe.desk.search.search_widget"))
# Frappe'nin genel veri adresleri. `GET` isteği bu adreslerde yalnız okur.
VERI_YOLLARI = ("/api/resource/", "/api/v1/resource/", "/api/v2/document/", "/api/v2/doctype/")
KAPALI_UC = "Bu adres hesabınıza kapalı. Aynı işi uygulamanın kendi ekranından yapın."
OKUMA_IZINLERI = frozenset(("read", "select", "print", "email", "export", "report", "share"))
YASAK = "Bu kayıt başka bir projeye ait. Bu işlem için izniniz yok."


# --- Kullanıcının projesi ----------------------------------------------------------------


def onbellegi_temizle() -> None:
    """İstek önbelleğini boşaltır. Profil değişince ve testlerde çağrılır."""
    for ad in (ONBELLEK, COK_PROJE_ONBELLEGI, SARMA_BAYRAGI, MEVCUT_ONBELLEGI, VARSAYILAN_ONBELLEGI):
        if hasattr(frappe.local, ad):
            delattr(frappe.local, ad)


def _istek_onbellegi(ad: str) -> dict:
    onbellek = getattr(frappe.local, ad, None)
    if onbellek is None:
        onbellek = {}
        setattr(frappe.local, ad, onbellek)
    return onbellek


def cok_projeli_mi() -> bool:
    """Sitede birden çok proje var mı? Sonuç istek boyunca saklanır.

    Tek projeli sitede sızacak başka proje yoktur. O sitede istek kuralı yalnız `KISITLI_ROLLER` için çalışır.
    """
    sonuc = getattr(frappe.local, COK_PROJE_ONBELLEGI, None)
    if sonuc is None:
        # Sistem işi: yalnız proje sayısı okunur.
        sonuc = frappe.db.count(PROJE) > 1
        setattr(frappe.local, COK_PROJE_ONBELLEGI, sonuc)
    return sonuc


def varsayilan() -> str | None:
    """Sitenin varsayılan projesi. Sonuç istek boyunca saklanır."""
    onbellek = _istek_onbellegi(VARSAYILAN_ONBELLEGI)
    if "proje" not in onbellek:
        onbellek["proje"] = varsayilan_proje()
    return onbellek["proje"]


def proje_eklendi(doc=None, method=None) -> None:
    """`SP Proje` kaydının `after_insert` kancası. Site çok projeli olduğu anda eski paylaşımları temizler.

    Tek projeli günlerden kalan bir paylaşım, yeni projenin kullanıcısına kaydı açık bırakırdı.
    Temizlik proje sayısı ikiye çıktığında bir kez çalışır. Sonraki paylaşımı `paylasim_denetle` kancası durdurur.
    Bir paylaşımın projesi belirlenemiyorsa temizlik durur ve proje eklenmez. Yönetici önce varsayılan projeyi yazar.
    """
    onbellegi_temizle()
    if frappe.db.count(PROJE) != 2:
        return
    from sales_partner_core.patches import proje_disi_paylasimlari_sil

    proje_disi_paylasimlari_sil.temizle(sil=True, sonra="sonra projeyi yeniden ekleyin.")


def proje_silindi(doc=None, method=None) -> None:
    """`SP Proje` kaydının `on_trash` kancası. Proje sayısı değişince istek önbelleği boşalır."""
    onbellegi_temizle()


def profil_degisti(doc=None, method=None) -> None:
    """`SP Kullanici Profili` kaydının olay kancası. Profil değişince önbellek boşalır."""
    onbellegi_temizle()


def profil_projesi(kullanici: str | None) -> str | None:
    """Kullanıcının profilindeki proje. Profili olmayan kullanıcıda `None` döner. Sonuç istek boyunca saklanır.

    `frappe.local` her istekte ve her arka plan işinde sıfırdan kurulur. Önbellek bu yüzden istekler arasında taşınmaz.
    """
    if not kullanici or kullanici in ("Administrator", "Guest"):
        return None
    onbellek = _istek_onbellegi(ONBELLEK)
    if kullanici not in onbellek:
        # Sistem işi: profil tablosu iç eşlemedir. Yanıta yalnız kanca kararı çıkar.
        onbellek[kullanici] = frappe.db.get_value(PROFIL, {"kullanici": kullanici}, "proje") or None
    return onbellek[kullanici]


def kapsam(kullanici: str | None) -> tuple[bool, str | None]:
    """Kullanıcı proje kullanıcısı mı ve projesi nedir? `(proje kullanıcısı mı, proje)` döner.

    Profili olan kullanıcının projesi profilindedir.
    Profili olmayan CRM rollü kullanıcı çok projeli sitede varsayılan projenin kullanıcısıdır.
    Varsayılan proje belirsizse o kullanıcı proje kullanıcısıdır ama projesi yoktur: hiçbir CRM kaydını göremez.
    Tek projeli sitede profili olmayan kullanıcı proje kullanıcısı değildir. Kancalar onda görüş bildirmez.
    """
    if not kullanici or kullanici in ("Administrator", "Guest"):
        return False, None
    proje = profil_projesi(kullanici)
    if proje:
        return True, proje
    # Profili olmayan kullanıcı yalnız çok projeli sitede proje kullanıcısıdır.
    # Tek projeli sitede ve hiç projesi olmayan sitede sızacak başka proje yoktur. Orada davranış değişmez.
    if not cok_projeli_mi():
        return False, None
    onbellek = _istek_onbellegi(ONBELLEK)
    anahtar = ("rol", kullanici)
    if anahtar not in onbellek:
        roller = set(frappe.get_roles(kullanici))
        onbellek[anahtar] = bool(roller & CRM_ROLLERI) and "System Manager" not in roller
    return (True, varsayilan()) if onbellek[anahtar] else (False, None)


def _hatayi_yaz(yer: str) -> None:
    """Hatayı günlüğe yazar. Günlük de hata verirse sessiz kalır. Kanca isteği hiçbir zaman durdurmaz."""
    try:
        frappe.logger("sales_partner_core").exception("Proje izin kancası hata verdi: %s", yer)
    except Exception:  # noqa: BLE001, S110 - günlük yazılamasa da istek sürmelidir
        pass


def _e(deger) -> str:
    """Değeri SQL metni için kaçışlar. Yüzde işareti ikilenmez: koşul girdisiz sorguya yazılır."""
    return frappe.db.escape(str(deger), percent=False)


# --- Kurulu tablolar ---------------------------------------------------------------------


def mevcut() -> dict:
    """Sitede kurulu olan ve gereken alanları taşıyan tablolar. Sonuç istek boyunca saklanır.

    Helpdesk ya da Frappe CRM kurulu olmayabilir. Olmayan tabloya alt sorgu yazılırsa bütün liste hata verir.
    """
    onbellek = _istek_onbellegi(MEVCUT_ONBELLEGI)
    if onbellek:
        return onbellek
    # Sistem işi: yalnız tablo tanımlarının adı okunur.
    kurulu = set(frappe.get_all("DocType", filters={"name": ("in", sorted(KAPSAM))}, pluck="name"))

    def alan_var(tablo: str, alan: str) -> bool:
        return alan == "owner" or bool(frappe.get_meta(tablo).has_field(alan))

    sahip = {}
    for tablo, alanlar in SAHIP_ALANLARI.items():
        if tablo in kurulu:
            sahip[tablo] = tuple(a for a in alanlar if alan_var(tablo, a))
    sahip = {t: a for t, a in sahip.items() if a}
    proje = {t: a for t, a in PROJE_ALANLARI.items() if t in kurulu and alan_var(t, a)}
    bagli = {t: a for t, a in BAGLI_TABLOLAR.items() if t in kurulu and all(alan_var(t, x) for x in a)}
    talep_baglari = {}
    if TALEP in kurulu and alan_var(TALEP, "sp_proje"):
        talep_baglari = {a: h for a, h in TALEP_BAGLARI.items() if h in sahip and alan_var(TALEP, a)}
    talep = TALEP in kurulu and alan_var(TALEP, "sp_proje")
    onbellek.update(
        {
            "sahip": sahip,
            "proje": proje,
            "bagli": bagli,
            "talep": talep,
            "talep_baglari": talep_baglari,
            "kayit": (*sahip, *proje, *bagli, *((TALEP,) if talep else ())),
            "genel": {t: a for t, a in GENEL_TABLOLAR.items() if t in kurulu},
        }
    )
    return onbellek


# --- Öteki uygulamaların liste koşulu parantezle sarılır ----------------------------------

_TIRNAKLAR = ("'", '"', "`")
_YORUM_ISARETLERI = ("--", "#", "/*")


def ust_duzey_or_var(kosul: str) -> bool:
    """Koşul parantez dışında "or", "xor" ya da "||" taşıyor mu? Emin olunamayan koşulda `True` döner.

    Metin, tırnak ve ters tırnak içindeki parçalar atlanarak okunur. Parantezler dengesizse koşul şüpheli sayılır.
    Yorum işareti taşıyan koşul da şüphelidir: yorum parantezi gizleyebilir.
    Şüpheli koşul parantezlenir. Fazladan parantez zarar vermez, eksik parantez satır sızdırır.
    """
    if any(isaret in kosul for isaret in _YORUM_ISARETLERI):
        return True
    derinlik = 0
    tirnak = None
    kelime = ""
    sira = 0
    while sira <= len(kosul):
        harf = kosul[sira] if sira < len(kosul) else " "
        if tirnak:
            if harf == "\\":
                sira += 1
            elif harf == tirnak:
                tirnak = None
        elif harf.isalnum() or harf == "_":
            kelime += harf
        else:
            # Kelime burada biter. "or" kelimesinin ardından boşluk, parantez ya da tırnak gelebilir.
            # Sayıya bitişik yazılan "or" da sayılır: `1or b = 2`.
            if derinlik == 0 and kelime.lstrip("0123456789").lower() in ("or", "xor"):
                return True
            kelime = ""
            if harf in _TIRNAKLAR:
                tirnak = harf
            elif harf == "(":
                derinlik += 1
            elif harf == ")":
                derinlik -= 1
                if derinlik < 0:
                    return True
            elif harf == "|" and derinlik == 0 and kosul[sira + 1 : sira + 2] == "|":
                return True
        sira += 1
    return bool(tirnak) or derinlik != 0


def _sar(yol: str) -> None:
    """Noktalı yolu verilen işlevi sarar. Sarmalayıcı, üst düzeyde "or" taşıyan sonucu parantez içinde döndürür.

    Boş sonuç ve üst düzeyde "or" taşımayan sonuç olduğu gibi döner.
    Frappe kancayı her çağrıda `frappe.get_attr` ile yeniden çözer. Bu yüzden modüldeki bağı değiştirmek yeter.
    Sarmalayıcı işlevin adını, modülünü ve imzasını korur. Frappe çağrı girdilerini imzaya göre süzer.
    """
    modul_adi, _, ad = yol.rpartition(".")
    modul = importlib.import_module(modul_adi)
    asil = getattr(modul, ad)
    if getattr(asil, SARILI, False):
        return

    @functools.wraps(asil)
    def sarili(*args, **kwargs):
        sonuc = asil(*args, **kwargs)
        if isinstance(sonuc, str) and sonuc.strip() and ust_duzey_or_var(sonuc):
            return f"({sonuc})"
        return sonuc

    setattr(sarili, SARILI, True)
    setattr(modul, ad, sarili)


def kosullari_sar(**_) -> None:
    """Kapsamdaki tablolara bağlı öteki uygulama liste kancalarını parantezle sarar.

    `before_request` ve `before_job` kancasıdır. Liste ve kayıt kancaları da başta bu işlevi çağırır.
    İstek başına bir bayrak işi bir kez yaptırır. İşlev kendisi hata vermez.
    Bir işlev sarılamazsa hata günlüğe yazılır ve işlev olduğu gibi kalır.
    """
    if getattr(frappe.local, SARMA_BAYRAGI, False):
        return
    setattr(frappe.local, SARMA_BAYRAGI, True)
    try:
        kancalar = frappe.get_hooks("permission_query_conditions") or {}
        yollar = {yol for tablo in (*KAPSAM, "*") for yol in kancalar.get(tablo, [])}
    except Exception:  # noqa: BLE001 - kanca her istekte çalışır, isteği durdurmamalıdır
        _hatayi_yaz("liste kancaları okunamadı")
        return
    for yol in yollar:
        if yol.startswith(BU_UYGULAMA):
            continue
        try:
            _sar(yol)
        except Exception:  # noqa: BLE001 - sarılamayan işlev olduğu gibi kalır
            _hatayi_yaz(f"{yol} sarılamadı")


# --- Liste sorgusu: SQL koşulu -----------------------------------------------------------


def _profilliler(proje: str | None = None) -> str:
    """Profili olan kullanıcıların alt sorgusu. `proje` verilirse yalnız o projenin kullanıcıları."""
    sorgu = f"select `kullanici` from `tab{PROFIL}`"
    return f"{sorgu} where `proje` = {_e(proje)}" if proje else sorgu


def _sahip_ifadesi(tablo: str, alanlar: tuple[str, ...]) -> str:
    """Kaydın sahibini veren SQL ifadesi. İlk dolu alan geçerlidir."""
    parcalar = [f"nullif(`tab{tablo}`.`{alan}`, '')" for alan in alanlar]
    return parcalar[0] if len(parcalar) == 1 else f"coalesce({', '.join(parcalar)})"


def _sahip_kosulu(ifade: str, proje: str, varsayilan_p: str | None) -> str:
    """Sahibi bu projede olan satırın koşulu. Profili olmayan sahibin satırı varsayılan projededir."""
    kosul = f"{ifade} in ({_profilliler(proje)})"
    if varsayilan_p == proje:
        kosul = f"({kosul} or {ifade} is null or {ifade} not in ({_profilliler()}))"
    return kosul


def _sahipli_kosul(tablo: str, proje: str, varsayilan_p: str | None) -> str:
    return _sahip_kosulu(_sahip_ifadesi(tablo, mevcut()["sahip"][tablo]), proje, varsayilan_p)


def _bag_parcalari(tablo: str, alanlar: tuple[str, str], hedefler, proje: str, varsayilan_p: str | None) -> list[str]:
    """Bağlı kaydı bu projede olan satırın koşul parçaları. Her hedef tablo için bir parça döner."""
    tablo_alani, ad_alani = alanlar
    return [
        f"(`tab{tablo}`.`{tablo_alani}` = {_e(hedef)} and `tab{tablo}`.`{ad_alani}` in "
        f"(select `name` from `tab{hedef}` where {_kayit_kosulu(hedef, proje, varsayilan_p)}))"
        for hedef in hedefler
    ]


def _bagli_mi(tablo: str, alanlar: tuple[str, str], hedefler) -> str:
    """Satır hedef tablolardan birine bağlı mı? Bağlı tablosu ya da bağlı kaydı boş olan satır bağlı değildir."""
    tablo_alani, ad_alani = alanlar
    if not hedefler:
        return "(1 = 0)"
    adlar = ", ".join(_e(t) for t in hedefler)
    return f"(`tab{tablo}`.`{tablo_alani}` in ({adlar}) and ifnull(`tab{tablo}`.`{ad_alani}`, '') != '')"


def _talep_kosulu(proje: str, varsayilan_p: str | None) -> str:
    """Destek talebinin koşulu: `sp_proje`, yoksa bağlı kayıt, o da yoksa sorumlu, o da yoksa varsayılan proje."""
    t = f"`tab{TALEP}`"
    baglar_tanimi = mevcut()["talep_baglari"]

    def bos(alan: str) -> str:
        return f"ifnull({t}.`{alan}`, '') = ''"

    baglar = [
        f"{t}.`{alan}` in (select `name` from `tab{hedef}` where {_sahipli_kosul(hedef, proje, varsayilan_p)})"
        for alan, hedef in baglar_tanimi.items()
    ]
    bagsiz = " and ".join(bos(alan) for alan in baglar_tanimi) or "1 = 1"
    atanan = (
        f"{t}.`name` in (select `reference_name` from `tabToDo` where `reference_type` = {_e(TALEP)} "
        f"and `status` = 'Open' and `allocated_to` in ({_profilliler(proje)}))"
    )
    sahipsiz = [atanan]
    if varsayilan_p == proje:
        sahipsiz.append(f"ifnull({t}.`_assign`, '') in ('', '[]')")
    ic_kosul = " or ".join([*baglar, f"({bagsiz} and ({' or '.join(sahipsiz)}))"])
    return f"({t}.`sp_proje` = {_e(proje)} or ({bos('sp_proje')} and ({ic_kosul})))"


def _kayit_kosulu(tablo: str, proje: str, varsayilan_p: str | None) -> str:
    """Kayıt tablosundaki satırın bu projede olma koşulu."""
    m = mevcut()
    if tablo in m["sahip"]:
        return _sahipli_kosul(tablo, proje, varsayilan_p)
    if tablo in m["proje"]:
        alan = f"`tab{tablo}`.`{m['proje'][tablo]}`"
        kosul = f"{alan} = {_e(proje)}"
        return f"({kosul} or ifnull({alan}, '') = '')" if varsayilan_p == proje else kosul
    if tablo == TALEP:
        return _talep_kosulu(proje, varsayilan_p)
    alanlar = m["bagli"][tablo]
    baglar = _bag_parcalari(tablo, alanlar, m["sahip"], proje, varsayilan_p)
    # Bağı olmayan satır, satırı açan kullanıcının projesindedir.
    acan = _sahip_kosulu(f"nullif(`tab{tablo}`.`owner`, '')", proje, varsayilan_p)
    bagsiz = f"(not {_bagli_mi(tablo, alanlar, m['sahip'])} and {acan})"
    return f"({' or '.join([*baglar, bagsiz])})"


def _kosul(tablo: str, proje: str | None, kullanici: str | None = None) -> str:
    """Tablonun liste sorgusuna eklenen koşul. Tablo kurulu değilse boş metin döner.

    Projesi olmayan proje kullanıcısı hiçbir CRM kaydını göremez. Genel tabloda yalnız CRM kaydına bağlı olmayan satırı görür.
    """
    m = mevcut()
    if tablo in m["genel"]:
        alanlar = m["genel"][tablo]
        bagli = _bagli_mi(tablo, alanlar, m["kayit"])
        if not proje:
            return f"not {bagli}"
        baglar = _bag_parcalari(tablo, alanlar, m["kayit"], proje, varsayilan())
        # CRM kaydına bağlı olmayan satırda kanca görüş bildirmez.
        return " or ".join([f"not {bagli}", *baglar])
    if tablo not in m["kayit"]:
        return ""
    if not proje:
        return "1 = 0"
    kosul = _kayit_kosulu(tablo, proje, varsayilan())
    if tablo == "Contact" and kullanici:
        # Kullanıcının kendi kişi kartı CRM kişisi değildir. Frappe bu kartı her hesap için açar.
        # Kartta bir sahip yazıyorsa ayrıcalık geçmez: o kart sahibinin projesindedir.
        sahip_alanlari = [a for a in m["sahip"]["Contact"] if a != "owner"]
        sahipsiz = "".join(f" and nullif(`tabContact`.`{a}`, '') is null" for a in sahip_alanlari)
        kosul = f"{kosul} or (`tabContact`.`user` = {_e(kullanici)}{sahipsiz})"
    return kosul


def sorgu_kosulu(user: str | None = None, doctype: str | None = None) -> str:
    """`permission_query_conditions` kancası. Proje kullanıcısının listesini kendi projesine daraltır."""
    if doctype not in KAPSAM:
        return ""
    kullanici = user or getattr(frappe.session, "user", None)
    if not kullanici or kullanici in ("Administrator", "Guest"):
        return ""
    try:
        kosullari_sar()
        kapsamda, proje = kapsam(kullanici)
    except Exception:  # noqa: BLE001 - kanca her sorguda çalışır, hata isteğe çıkmamalıdır
        _hatayi_yaz("kullanıcının projesi okunamadı")
        # CRM kayıt tabloları kapalı tarafa düşer. Genel tablolarda yalnız CRM kaydına bağlı satır gizlenir.
        if doctype in KAYIT_TABLOLARI:
            return "(1 = 0)"
        return f"(not {_bagli_mi(doctype, GENEL_TABLOLAR[doctype], KAYIT_TABLOLARI)})"
    if not kapsamda:
        return ""
    # Koşul her zaman parantez içinde döner. Frappe koşulları parantezsiz "and" ile birleştirir.
    try:
        kosul = _kosul(doctype, proje, kullanici)
        return f"({kosul})" if kosul else ""
    except Exception:  # noqa: BLE001 - proje kullanıcısında kapalı tarafa düşülür
        _hatayi_yaz(f"{doctype} koşulu kurulamadı")
        return "(1 = 0)"


# --- Tek kayıt: Python denetimi ----------------------------------------------------------


def _sahibin_projesi(sahip: str | None) -> str | None:
    """Kullanıcının projesi. Profili olmayan kullanıcının projesi sitenin varsayılan projesidir."""
    return profil_projesi(sahip) or varsayilan()


def _saklanan_projede(tablo: str, ad, proje: str | None, kullanici: str | None) -> bool:
    """Kaydın veritabanındaki hâli bu projede mi? Koşul liste sorgusundaki koşulun aynısıdır.

    Sorgu girdisiz çalışır. Böylece kaçışlama liste sorgusundakiyle aynı olur.
    """
    kosul = _kosul(tablo, proje, kullanici)
    if not kosul:
        return True
    return bool(frappe.db.sql(f"select 1 from `tab{tablo}` where `name` = {_e(ad)} and ({kosul}) limit 1"))


def _talep_projede(doc, proje: str, kullanici: str | None) -> bool:
    if doc.get("sp_proje"):
        return doc.get("sp_proje") == proje
    baglar = [(hedef, doc.get(alan)) for alan, hedef in mevcut()["talep_baglari"].items() if doc.get(alan)]
    if baglar:
        return any(_saklanan_projede(hedef, ad, proje, kullanici) for hedef, ad in baglar)
    try:
        atananlar = json.loads(doc.get("_assign") or "[]")
    except ValueError:
        atananlar = []
    if atananlar:
        return any(profil_projesi(k) == proje for k in atananlar if isinstance(k, str))
    # Yeni talebi açan kişi oturumdaki kullanıcıdır.
    return True if doc.is_new() else varsayilan() == proje


def _bellekteki_projede(doc, proje: str, kullanici: str | None) -> bool:
    """Belgenin bellekteki hâli bu projede mi? Yeni kayıtta ve yazmada bu hâle bakılır.

    Böylece kullanıcı kaydı öteki projeye taşıyamaz ve öteki projenin kaydına satır bağlayamaz.
    """
    m = mevcut()
    tablo = doc.doctype
    yeni = doc.is_new()
    # Yeni kaydı açan kişi oturumdaki kullanıcıdır.
    acan = (kullanici if yeni else doc.get("owner")) or kullanici
    if tablo in m["sahip"]:
        alanlar = m["sahip"][tablo]
        sahip = next((doc.get(a) for a in alanlar if a != "owner" and doc.get(a)), None)
        if tablo == "Contact" and not sahip and doc.get("user") == kullanici:
            # Kullanıcının kendi kişi kartı. Kartta başka bir sahip yazıyorsa olağan sahip kuralı işler.
            return True
        if not sahip and (yeni or "owner" in alanlar):
            sahip = acan
        return _sahibin_projesi(sahip) == proje
    if tablo in m["proje"]:
        return (doc.get(m["proje"][tablo]) or (proje if yeni else varsayilan())) == proje
    if tablo == TALEP:
        return _talep_projede(doc, proje, kullanici)
    genel = tablo in m["genel"]
    tablo_alani, ad_alani = m["genel"][tablo] if genel else m["bagli"][tablo]
    hedefler = m["kayit"] if genel else m["sahip"]
    if doc.get(tablo_alani) in hedefler and doc.get(ad_alani):
        return _saklanan_projede(doc.get(tablo_alani), doc.get(ad_alani), proje, kullanici)
    # CRM kaydına bağlı olmayan genel satırda kanca görüş bildirmez. Bağsız görev ve not açanın projesindedir.
    return True if genel else _sahibin_projesi(acan) == proje


def _belge_projede(doc, ptype: str | None, proje: str | None, kullanici: str | None) -> bool:
    """Belge kullanıcının projesinde mi?

    Okumada kaydın saklı hâline bakılır. Yazmada hem saklı hâle hem bellekteki hâle bakılır.
    Frappe'nin yazma uçları izni değişmiş belgede dener. Yalnız bellekteki hâle bakılsaydı
    kullanıcı öteki projenin kaydında sahibi kendisi yapıp kaydı ele geçirirdi.
    """
    m = mevcut()
    if doc.doctype not in m["kayit"] and doc.doctype not in m["genel"]:
        return True
    if not proje:
        # Projesi olmayan proje kullanıcısı: CRM kaydı kapalıdır. Genel satır CRM kaydına bağlı değilse açıktır.
        if doc.doctype in m["kayit"]:
            return False
        tablo_alani, ad_alani = m["genel"][doc.doctype]
        return not (doc.get(tablo_alani) in m["kayit"] and doc.get(ad_alani))
    if doc.is_new():
        return _bellekteki_projede(doc, proje, kullanici)
    if not _saklanan_projede(doc.doctype, doc.name, proje, kullanici):
        return False
    return ptype in OKUMA_IZINLERI or _bellekteki_projede(doc, proje, kullanici)


def _crm_kaydina_bagli(doc) -> bool:
    """Genel tablodaki satır bir CRM kayıt tablosuna bağlı mı? Yalnız sabitlere ve belgenin kendi alanlarına bakar."""
    alanlar = GENEL_TABLOLAR.get(getattr(doc, "doctype", None))
    return bool(alanlar and doc.get(alanlar[0]) in KAYIT_TABLOLARI and doc.get(alanlar[1]))


def kayit_izni(doc, ptype: str | None = None, user: str | None = None, **_) -> bool | None:
    """`has_permission["*"]` kancası. Başka projenin kaydında `False` döner. Öteki durumda görüş bildirmez.

    Kanca sitedeki her izin denetiminde çağrılır. Bu yüzden önce tabloya bakar. Kapsam dışındaki tabloda sorgu çalışmaz.
    """
    tablo = getattr(doc, "doctype", None)
    if tablo not in KAPSAM:
        return None
    kullanici = user or getattr(frappe.session, "user", None)
    if not kullanici or kullanici in ("Administrator", "Guest"):
        return None
    try:
        kosullari_sar()
        kapsamda, proje = kapsam(kullanici)
    except Exception:  # noqa: BLE001 - kanca her izin denetiminde çalışır, hata isteğe çıkmamalıdır
        _hatayi_yaz("kullanıcının projesi okunamadı")
        # CRM kayıt tabloları kapalı tarafa düşer. Genel tablolarda yalnız CRM kaydına bağlı satır reddedilir.
        return False if tablo in KAYIT_TABLOLARI or _crm_kaydina_bagli(doc) else None
    if not kapsamda:
        return None
    try:
        return None if _belge_projede(doc, ptype, proje, kullanici) else False
    except Exception:  # noqa: BLE001 - proje kullanıcısında kapalı tarafa düşülür
        _hatayi_yaz(f"{tablo} kaydı denetlenemedi")
        return False


def kayit_izni_kancasi(doc, ptype: str | None = None, user: str | None = None, **_) -> bool | None:
    """`kayit_izni` sonucunu kurulu Frappe sürümünün beklediği biçime çevirir.

    Frappe 15'te `None` "görüş yok" demektir, `True` ise öteki uygulamaların kancalarını atlatır.
    Frappe 16'da `None` ret sayılır, `True` sıradaki kancaya geçer.
    """
    sonuc = kayit_izni(doc, ptype, user)
    if sonuc is None and int(frappe.__version__.split(".")[0]) >= 16:
        return True
    return sonuc


# --- Paylaşım, atama, yeniden adlandırma, sahip ve proje yazma ---------------------------


def _oturumun_kapsami(yer: str) -> tuple[str | None, bool, str | None]:
    """Oturumdaki kullanıcı, proje kullanıcısı olup olmadığı ve projesi. Okunamazsa kullanıcı kapsam dışı sayılır.

    Bu işlevi yalnız sahip ve proje yazan kancalar kullanır. O kancalar hata olunca hiçbir şey yazmaz.
    İşlemi durduran kancalar `_denetim_kapsami` işlevini kullanır.
    """
    try:
        kullanici = frappe.session.user
        kapsamda, proje = kapsam(kullanici)
        return kullanici, kapsamda, proje
    except Exception:  # noqa: BLE001 - ilgisiz kayıt işlemi durmamalıdır
        _hatayi_yaz(yer)
        return None, False, None


def _denetim_kapsami(yer: str) -> tuple[str | None, bool, str | None, bool]:
    """Oturumdaki kullanıcı, proje kullanıcısı olup olmadığı, projesi ve kararın verilip verilemediği.

    Son değer `True` ise karar verilemedi. Çağıran kanca o durumda CRM kaydındaki işlemi reddeder.
    `Administrator` ve misafir için hiçbir okuma yapılmaz. Bu yüzden o iki kullanıcıda hata olmaz.
    """
    kullanici = getattr(frappe.session, "user", None)
    if not kullanici or kullanici in ("Administrator", "Guest"):
        return kullanici, False, None, False
    try:
        kapsamda, proje = kapsam(kullanici)
        return kullanici, kapsamda, proje, False
    except Exception:  # noqa: BLE001 - karar verilemedi, çağıran kapalı tarafa düşer
        _hatayi_yaz(yer)
        return kullanici, False, None, True


def _kayit_tablosu(tablo: str | None) -> bool:
    m = mevcut()
    return tablo in m["kayit"] or tablo in m["genel"]


def _karar_verilemeyen_hedef_crm_mi(tablo: str, ad) -> bool:
    """Karar verilemediğinde hedef bir CRM kaydı mı? Genel tablodaki satırın bağına bakılır.

    Satırın bağı da okunamazsa hedef CRM kaydı sayılır. Bağı kanıtlanamayan satır paylaşılmaz.
    """
    if tablo in KAYIT_TABLOLARI:
        return True
    tablo_alani, ad_alani = GENEL_TABLOLAR[tablo]
    try:
        bag = frappe.db.get_value(tablo, ad, [tablo_alani, ad_alani])
    except Exception:  # noqa: BLE001 - bağı okunamayan satır kapalı tarafa düşer
        _hatayi_yaz(f"{tablo} satırının bağı okunamadı")
        return True
    return bool(bag and bag[0] in KAYIT_TABLOLARI and bag[1])


def paylasim_denetle(doc, method=None) -> None:
    """`DocShare` kaydının `validate` kancası. Proje kullanıcısı kaydı proje dışına paylaşamaz.

    Frappe'de paylaşılan kayıt izin kancalarını aşar. Liste sorgusu paylaşılan kaydı koşulun dışında da verir.
    Bu yüzden proje kuralı paylaşım kaydı yazılırken uygulanır. Atama da kaydı paylaştığı için bu kancadan geçer.
    Kullanıcının projesi okunamazsa CRM kaydının paylaşımı reddedilir.
    """
    if doc.get("share_doctype") not in KAPSAM:
        return
    kullanici, kapsamda, proje, karar_yok = _denetim_kapsami("paylaşım denetlenemedi")
    if karar_yok:
        if _karar_verilemeyen_hedef_crm_mi(doc.share_doctype, doc.get("share_name")):
            frappe.throw(YASAK, frappe.PermissionError)
        return
    if not kapsamda or not _kayit_tablosu(doc.share_doctype):
        return
    hedef_kapsamda, hedefin_projesi = kapsam(doc.get("user")) if doc.get("user") else (False, None)
    # Hedef aynı projenin kullanıcısı olmalıdır. Proje kullanıcısı olmayan hedef de proje dışıdır.
    disari = doc.get("everyone") or not hedef_kapsamda or hedefin_projesi != proje
    if disari or not proje or not _saklanan_projede(doc.share_doctype, doc.share_name, proje, kullanici):
        frappe.throw(YASAK, frappe.PermissionError)


def atama_denetle(doc, method=None) -> None:
    """`ToDo` kaydının `validate` kancası. Proje kullanıcısı kaydı proje dışındaki birine atayamaz.

    Frappe CRM, aday ya da fırsat atanınca kaydın sahibini atanan kişi yapar. Sahip projeyi belirler.
    Bu yüzden proje dışına atama kaydı öteki projeye taşırdı. Atama uçları bu kaydı izin denetimi olmadan ekler.
    Kullanıcının projesi okunamazsa atama reddedilir.
    """
    if doc.get("reference_type") not in KAYIT_TABLOLARI or not doc.get("allocated_to"):
        return
    kullanici, kapsamda, proje, karar_yok = _denetim_kapsami("atama denetlenemedi")
    if karar_yok:
        frappe.throw(YASAK, frappe.PermissionError)
    if not kapsamda or doc.reference_type not in mevcut()["kayit"]:
        return
    if (
        not proje
        or _sahibin_projesi(doc.allocated_to) != proje
        or not _saklanan_projede(doc.reference_type, doc.reference_name, proje, kullanici)
    ):
        frappe.throw(YASAK, frappe.PermissionError)


def yeniden_adlandirma_denetle(doc, method=None, old=None, new=None, merge=False) -> None:
    """Kayıt tablolarının `before_rename` kancası. Öteki projenin kaydı yeniden adlandırılamaz ve birleştirilemez.

    Kullanıcının projesi okunamazsa işlem reddedilir.
    """
    if doc.doctype not in KAYIT_TABLOLARI:
        return
    kullanici, kapsamda, proje, karar_yok = _denetim_kapsami("yeniden adlandırma denetlenemedi")
    if karar_yok:
        frappe.throw(YASAK, frappe.PermissionError)
    if not kapsamda or doc.doctype not in mevcut()["kayit"]:
        return
    adlar = [old or doc.name, *([new] if merge and new else [])]
    if not proje or not all(_saklanan_projede(doc.doctype, ad, proje, kullanici) for ad in adlar):
        frappe.throw(YASAK, frappe.PermissionError)


def sahip_yaz(doc, method=None) -> None:
    """Adayın ve fırsatın `before_insert` kancası. Sahibi boş yeni kayda oturumdaki proje kullanıcısını yazar.

    Proje kullanıcısı kaydı Frappe'nin kendi ekranından ekleyebilir. Sahip boş kalırsa kayıt varsayılan projeye düşerdi.
    Kişi ve kurumda bu kanca gerekmez. O tablolarda boş sahibin yerine kaydı açan kullanıcı (`owner`) geçer.
    Kişinin ve kurumun `sp_sahip` alanını bu uygulamanın kendi uçları yazar. Örnek: aday fırsata dönüşürken
    kişinin sahibi adayın sorumlusu olur. Kanca o alanı doldursaydı sahip yanlış kişi olurdu.
    """
    if frappe.flags.get("sp_segment_plan") and doc.doctype == "CRM Lead" and doc.flags.get("sp_sorumlusuz"):
        return
    alanlar = SAHIP_ALANLARI.get(doc.doctype)
    if not alanlar or "owner" in alanlar or doc.get(alanlar[0]):
        return
    kullanici, kapsamda, proje = _oturumun_kapsami("kaydın sahibi yazılamadı")
    if kapsamda and proje and doc.meta.has_field(alanlar[0]):
        doc.set(alanlar[0], kullanici)


def proje_yaz(doc, method=None) -> None:
    """Ürünün `before_insert` kancası. Proje kullanıcısının Frappe ekranından eklediği ürüne projesini yazar."""
    alan = PROJE_ALANLARI.get(doc.doctype)
    if not alan or doc.get(alan):
        return
    _, kapsamda, proje = _oturumun_kapsami("ürünün projesi yazılamadı")
    if kapsamda and proje and doc.meta.has_field(alan):
        doc.set(alan, proje)


# --- İstek kuralı: izinli işlevler ve kapalı adresler ------------------------------------


def _test_modulunde(ad: str) -> bool:
    """Ad bir test modülünden mi geçiyor? Test modülleri Frappe'nin işlevlerini kendi adlarıyla içe aktarır."""
    return any(parca == "tests" or parca.startswith("test_") for parca in ad.split(".")[:-1])


def _tanim_modulu(ad: str) -> str | None:
    """Adın gösterdiği açık işlevin tanımlandığı modül. İşlev yoksa ya da dışarıya açık değilse `None` döner.

    Bir modülün içe aktardığı işlev o modülün adıyla da çağrılır. Bu yüzden ada değil, işlevin tanımına bakılır.
    Modülü yüklemek yeni bir iş değildir: Frappe aynı modülü işlevi çağırmak için zaten yükler.
    """
    modul, _, islev_adi = ad.rpartition(".")
    try:
        islev = getattr(frappe.get_module(modul), islev_adi)
        return islev.__module__ if islev in frappe.whitelisted else None
    except Exception:  # noqa: BLE001 - çözülemeyen adı Frappe de çağıramaz
        return None


def _kapali_tradehub(ad: str) -> bool:
    return any(ad == m or ad.startswith(f"{m}.") for m in KAPALI_TRADEHUB_MODULLERI)


def uc_izinli(ad: str) -> bool:
    """İşlev adı proje kullanıcısına açık mı?"""
    if ad in IZINLI_UCLAR:
        return True
    if not ad.startswith((*IZINLI_ONEKLER, TRADEHUB_ONEKI)) or _test_modulunde(ad):
        return False
    if ad.startswith(IZINLI_ONEKLER):
        return f"{_tanim_modulu(ad)}.".startswith(IZINLI_ONEKLER)
    if _kapali_tradehub(ad):
        return False
    # Çözülemeyen ad burada kapatılmaz. O isteği Frappe'nin kendisi reddeder.
    tanim = _tanim_modulu(ad)
    return tanim is None or (f"{tanim}.".startswith(TRADEHUB_ONEKI) and not _kapali_tradehub(tanim))


def sayfa_izinli(yol: str) -> bool:
    """Sayfa adresi proje kullanıcısına açık mı? Adres Frappe'nin yaptığı gibi sadeleşir.

    Frappe adresin başındaki ve sonundaki eğik çizgiyi ve boşluğu atar, `.html` ekini düşürür.
    `index` adresi kök adrestir. Kaynak: `frappe/website/path_resolver.py`.
    Üst klasöre çıkan ve ters eğik çizgi taşıyan adres her zaman kapalıdır.
    """
    sade = yol.strip("/ ")
    if "\\" in sade or ".." in sade.split("/"):
        return False
    if sade.startswith(IZINLI_SAYFA_ONEKLERI):
        return True
    for ek in (".html", ".md"):
        if sade.endswith(ek):
            sade = sade[: -len(ek)]
    if sade == "index" or sade.endswith("/index"):
        sade = sade[: -len("index")].rstrip("/")
    if sade == URUN_SAYFASI or sade.startswith(f"{URUN_SAYFASI}/"):
        return True
    return sade.lower() in IZINLI_SAYFALAR


def istegi_coz() -> dict:
    """İsteğin çağırdığı işlev adlarını ve adresin durumunu çıkarır. Hiçbir tablo okumaz.

    Adlar adresin sonundan ve `cmd` alanından toplanır. `cmd` sorgudan, formdan ya da JSON gövdeden gelebilir.
    Frappe önce `cmd` alanındaki işlevi çalıştırır. Bu yüzden bütün adlara bakılır.
    Sonuç şu alanları taşır:
    - `adlar`: isteğin bütün işlev adları,
    - `kapali`: adres ya da girdi kendi başına kapalı mı,
    - `yem`: adresteki işlev adı ile `cmd` alanı birbirinden farklı mı,
    - `kimlik_basligi`: istek öteki uygulamaların kimlik başlıklarından birini taşıyor mu,
    - `ek_tablolari`: `upload_file` isteğinin dosyayı bağladığı tablolar,
    - `gizli_islev`: istek okunamayan bir `cmd`, `run_method` ya da arama ucunun `query` girdisiyle başka bir işlev çalıştırıyor mu.
    """
    istek = getattr(frappe.local, "request", None)
    yol = getattr(istek, "path", "") or ""
    adlar: list[str] = []
    kapali = False
    yol_adi = None
    islev_yolu = next((o for o in ISLEV_YOLLARI if yol.startswith(o)), None)
    if islev_yolu:
        ad = yol[len(islev_yolu) :].strip("/")
        ilk, _, ek = ad.partition("/")
        if ek and "/" not in ek and ilk in EK_PARCALI_UCLAR and islev_yolu != "/api/v2/method/":
            # Hesap bağlama dönüşü: Frappe ilk parçadaki işlevi çağırır, ikinci parça kaydın adıdır.
            yol_adi = ilk
        elif not ad or ek:
            # İki parçalı adres bir belgenin işlevini çağırır: `/api/v2/method/<tablo>/<işlev>`. Bu biçim kapalıdır.
            kapali = True
            yol_adi = ilk or None
        else:
            yol_adi = ad
        if yol_adi:
            adlar.append(yol_adi)
    elif yol == "/api" or yol.startswith("/api/"):
        # Frappe'nin genel veri adresleri: `/api/resource`, `/api/v2/document`, `/api/v2/doctype` ve ötekiler.
        kapali = True
    elif not sayfa_izinli(yol):
        kapali = True
    kaynaklar = [getattr(istek, "args", None), getattr(istek, "form", None), getattr(frappe.local, "form_dict", None)]
    try:
        kaynaklar.append(istek.get_json(silent=True) if istek is not None else None)
    except Exception:  # noqa: BLE001 - okunamayan gövde işlev adı taşımaz
        pass

    def degerler(alan: str) -> list:
        return [k.get(alan) for k in kaynaklar if hasattr(k, "get") and k.get(alan)]

    cmdler = degerler("cmd")
    for deger in cmdler:
        if not isinstance(deger, str):
            kapali = True
        elif deger not in adlar:
            adlar.append(deger)
    if "upload_file" in adlar:
        # `upload_file` ucu `method` girdisindeki işlevi de çalıştırır. O girdi yalnız bu uçta ad sayılır.
        for deger in degerler("method"):
            if not isinstance(deger, str):
                kapali = True
            elif deger not in adlar:
                adlar.append(deger)
        # Var olan bir dosyayı adresiyle ya da kayıt adıyla gösteren yükleme kapalıdır.
        if any(degerler(alan) for alan in VAR_OLAN_DOSYA_GIRDILERI):
            kapali = True
    basliklar = getattr(istek, "headers", None)
    return {
        "ek_tablolari": degerler("doctype") if "upload_file" in adlar else [],
        "adlar": adlar,
        "kapali": kapali,
        "yem": bool(yol_adi and any(deger != yol_adi for deger in cmdler)),
        "kimlik_basligi": bool(basliklar is not None and any(basliklar.get(b) for b in KIMLIK_BASLIKLARI)),
        "gizli_islev": any(not isinstance(deger, str) for deger in cmdler)
        or bool(degerler("run_method") or (SORGULU_UCLAR.intersection(adlar) and degerler("query"))),
    }


def okuma_ucu(ad: str) -> bool:
    """İşlev yalnız okuyor mu? Yalnız tek projeli sitedeki kısıtlı roller için sorulur."""
    if not ad.startswith(TRADEHUB_ONEKI):
        return ad in OKUMA_UCLARI
    if _test_modulunde(ad) or ad in TRADEHUB_YAZAN_OKUMALAR or not ad.rpartition(".")[2].startswith(TRADEHUB_OKUMA_ADLARI):
        return False
    # Modülün içe aktardığı Frappe işlevi okuma sayılmaz. Örnek: `query` girdisini çalıştıran arama işlevi.
    return f"{_tanim_modulu(ad) or ad}.".startswith(TRADEHUB_ONEKI)


def okuma_istegi(cozum: dict) -> bool:
    """İstek yalnız okuyor mu? Tek projeli sitede kısıtlı rolün okuması eskisi gibi açık kalır.

    Emin olunamayan istek okuma sayılmaz. `GET` isteği de belgenin bir işlevini çalıştırabilir: `run_method` girdisi.
    """
    if cozum["yem"] or cozum["gizli_islev"]:
        return False
    if not cozum["kapali"]:
        return all(uc_izinli(ad) or okuma_ucu(ad) for ad in cozum["adlar"])
    istek = getattr(frappe.local, "request", None)
    yol = getattr(istek, "path", "") or ""
    if cozum["adlar"] or getattr(istek, "method", None) not in ("GET", "HEAD"):
        return False
    if yol == "/api" or yol.startswith("/api/"):
        # `/api/v2/document/<tablo>/<ad>/method/<işlev>` belgenin işlevini çalıştırır.
        return yol.startswith(VERI_YOLLARI) and "/method/" not in yol
    return True


def oauth_girisi(cozum: dict) -> bool:
    """İstek ayrı adresteki ekranın giriş adımı mı? Yalnız tek projeli sitedeki kısıtlı roller için sorulur.

    Adres birebir tutmalı ve istek başka hiçbir işlevi anmamalıdır.
    """
    yol = getattr(getattr(frappe.local, "request", None), "path", "") or ""
    if cozum["kapali"] or cozum["yem"] or cozum["gizli_islev"] or yol not in OAUTH_GIRIS_YOLLARI:
        return False
    return cozum["adlar"] == [yol.rpartition("/")[2]]


def _rolu(kullanici: str) -> str | None:
    """Kullanıcının bu uygulamadaki rolü. Kural `yetki.crm_baglami` ile aynıdır."""
    # Sistem işi: profil tablosu iç eşlemedir. Yanıta yalnız kuralın kararı çıkar.
    rol = frappe.db.get_value(PROFIL, {"kullanici": kullanici}, "rol")
    if not rol and varsayilan():
        roller = set(frappe.get_roles(kullanici))
        rol = next((r for frappe_rolleri, r in ROL_ESLEMESI if roller.intersection(frappe_rolleri)), None)
    return rol


def kisitli_rol_mu(kullanici: str) -> bool:
    """Kullanıcının rolü müşteri desteği ya da muhasebe mi?"""
    return _rolu(kullanici) in KISITLI_ROLLER


def _ek_yasak(kullanici: str, tablolar: list) -> bool:
    """Muhasebe CRM kaydına ve destek talebine dosya bağlayamaz. Sistem yöneticisi kuralın dışındadır.

    Tablo adını veritabanı çözer. Büyük ve küçük harf farkı veritabanında aynı tabloyu gösterir: `crm deal`.
    """
    if "System Manager" in frappe.get_roles(kullanici) or _rolu(kullanici) != "muhasebe":
        return False
    return any(not isinstance(t, str) or frappe.db.get_value("DocType", t, "name") in EK_YASAK_TABLOLAR for t in tablolar)


def _kural_disi(kullanici: str, cozum: dict) -> bool:
    """İzinli listede olmayan istek bu kullanıcıda yine de geçer mi?"""
    if "System Manager" in frappe.get_roles(kullanici):
        return True
    if cok_projeli_mi():
        return not kapsam(kullanici)[0]
    return okuma_istegi(cozum) or oauth_girisi(cozum) or not kisitli_rol_mu(kullanici)


def _rol_kararini_unut() -> None:
    """Rolden çıkan kapsam kararını istek önbelleğinden siler.

    `tradehub_core` ekip kapısı bu kancadan sonra çalışır ve kullanıcının rollerini yeniden okur.
    İzin kancaları kararı o güncel rollerle yeniden verir.
    """
    onbellek = getattr(frappe.local, ONBELLEK, None) or {}
    for anahtar in [a for a in onbellek if isinstance(a, tuple)]:
        del onbellek[anahtar]


def istek_denetle() -> None:
    """`auth_hooks` kancası. Çok projeli sitede proje kullanıcısı yalnız izinli işlevleri ve adresleri açar.

    Tek projeli sitede kural yalnız müşteri desteği ve muhasebe rolündedir. O rollerin okuma isteği orada geçer.
    Ayrı adresteki ekranın giriş adımları da geçer. Liste `OAUTH_GIRIS_YOLLARI` değeridir.

    Frappe bu kancayı her istekte, çerez, API anahtarı ve belirteç doğrulamasından sonra çağırır.
    Kanca önce isteğe bakar. İzinli istekte hiçbir sorgu çalışmaz. Tek istisna bir tabloya dosya bağlayan
    `upload_file` isteğidir: muhasebe CRM kaydına dosya bağlayamaz. Bu yasak her sitede geçerlidir. Kural şu durumlarda uygulanmaz:
    tek projeli sitenin öteki rolleri, proje kullanıcısı olmayan kullanıcı, sistem yöneticisi ve `Administrator`.

    Karar verilirken hata olursa istek reddedilir. Proje sayısı, kapsam ya da rol okunamayan istek geçmez.

    Misafir isteği iki durumda reddedilir. Öteki uygulamaların kimlik kancaları bu kancadan sonra çalışır
    ve misafiri bir kullanıcıya çevirebilir. Liste `INCELENEN_KIMLIK_KANCALARI` değeridir.
    - Adresteki işlev adı ile `cmd` alanı farklıysa. Olağan istemci ikisini birlikte göndermez.
    - İzinli olmayan istek bir kimlik başlığı taşıyorsa. Başlıklar `KIMLIK_BASLIKLARI` değeridir.
    """
    cozum = istegi_coz()
    izinli = not cozum["kapali"] and all(uc_izinli(ad) for ad in cozum["adlar"])
    kullanici = getattr(frappe.session, "user", None)
    if kullanici == "Administrator":
        return
    if not kullanici or kullanici == "Guest":
        if not cozum["yem"] and (izinli or not cozum["kimlik_basligi"]):
            return
        try:
            if not cok_projeli_mi():
                return
        except Exception:  # noqa: BLE001 - karar verilemeyen istek kapalı tarafa düşer
            _hatayi_yaz("misafir isteği denetlenemedi")
        frappe.throw(KAPALI_UC, frappe.PermissionError)
    if izinli and not cozum["ek_tablolari"]:
        return
    try:
        kural_disi = not _ek_yasak(kullanici, cozum["ek_tablolari"]) if izinli else _kural_disi(kullanici, cozum)
    except Exception:  # noqa: BLE001 - karar verilemeyen istek kapalı tarafa düşer
        _hatayi_yaz("istek denetlenemedi")
        kural_disi = False
    finally:
        _rol_kararini_unut()
    if kural_disi:
        return
    frappe.throw(KAPALI_UC, frappe.PermissionError)
