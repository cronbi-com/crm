"""`tradehub_core` modüllerinin proje kuralındaki yeri: kapalı modüller ve incelenmiş açık modüller.

Çok projeli sitede proje kullanıcısı `tradehub_core` işlevlerini çağırabilir. Ekip paneli bu işlevleri kullanır.
Kapalı modüller bu kuralın dışındadır. Kural `crm/proje_izni.py` dosyasındaki `uc_izinli` işlevidir.

Liste iki taramayla tutulur:
- İlk tarama kelime taramasıydı. Kodunda `CRM `, `HD `, `Contact`, `FCRM`, `Sales Team` ya da `Field Commission`
  geçen modül kapatıldı. Kapalı liste o taramanın sonucudur.
- İkinci tarama `tabloyu_anan_moduller` işlevidir. Açık işlevi olan ve taranan tablolardan birini anan modülü bulur.
  Bulunan her modül ya kapalı listede ya da incelenenler listesinde olmalıdır. Test bunu denetler.

Bir modül incelenenler listesine okunduktan sonra girer. Yanındaki cümle modülün o tabloyla ne yaptığını söyler.
İncelemede her anma satırına ve açık işlevlerin koruma satırlarına bakıldı. Modüllerin tamamı satır satır okunmadı.
"""

import ast
import os

# Taranan tablolar: proje kuralındaki tablolar ve kullanıcı tablosu.
# Kullanıcı tablosu kuralda yoktur. Ama kullanıcı listesi veren bir işlev öteki projenin kullanıcılarını sızdırır.
TARANAN_TABLOLAR = (
    "CRM Lead", "CRM Deal", "CRM Organization", "Contact", "CRM Product", "CRM Task", "FCRM Note", "CRM Call Log",
    "HD Ticket", "Comment", "Communication", "File", "ToDo", "Tag Link", "Version", "User", "Appointment",
)  # fmt: skip

# CRM, destek, kişi, satış ekibi ya da eski hakediş verisi okuyan ve yazan modüller. Proje kullanıcısına kapalıdır.
KAPALI_TRADEHUB_MODULLERI = (
    "tradehub_core.api.canned_response",
    "tradehub_core.api.public",
    "tradehub_core.api.saved_filter",
    "tradehub_core.api.seller",
    "tradehub_core.api.seller_crm",
    "tradehub_core.api.ticket_tag",
    "tradehub_core.api.v1.buyer_team",
    "tradehub_core.api.v1.crm_overrides",
    "tradehub_core.api.v1.field_commission",
    "tradehub_core.api.v1.permission_console",
    "tradehub_core.api.v1.sales_team",
    "tradehub_core.audit.log",
    "tradehub_core.tradehub_core.api.dashboard_engine",
    "tradehub_core.utils.seller_capabilities",
)

# Taranan bir tabloyu anan ama açık kalan modüller. Hiçbiri CRM tablosu anmaz: yalnız kullanıcı, dosya, sürüm ve iş.
INCELENEN_ACIK_TRADEHUB_MODULLERI = {
    "tradehub_core.api.auth": "Yalnız oturumdaki kullanıcının kendi kaydını okur.",
    "tradehub_core.api.buyer": "Kullanıcı tablosunun adı yalnız bir açıklama metninde geçer.",
    "tradehub_core.api.certification": "Kullanıcı tablosu yalnız yöneticilere bildirim gönderen yardımcıda geçer.",
    "tradehub_core.api.chat": "Sohbet için alıcının ve satıcının sohbet kimliğini okur. Kullanıcı listesi vermez.",
    "tradehub_core.api.favorites": "Favori ilanın satıcısının doğrulanmış olup olmadığına bakar. Yalnız rol satırını okur.",
    "tradehub_core.api.invoice": "Fatura dosyasını yalnız platform yöneticisi bağlar.",
    "tradehub_core.api.listing": "İlanın kendi belgelerini okur. Dosyalar ilan kaydına bağlıdır.",
    "tradehub_core.api.media_access": "İmzalı adresi Frappe'nin dosya izni verirse üretir. O izin proje kancasından geçer.",
    "tradehub_core.api.media_admin": "Bütün uçlar medya yöneticisi rolü ister.",
    "tradehub_core.api.media_crop": "Satıcının kendi medya varlığının ölçülerini okur.",
    "tradehub_core.api.media_manifest": "Dosyayı `get_list` ile çözer. Frappe'nin dosya izni ve proje kancası devrededir.",
    "tradehub_core.api.media_preview": "Pazaryeri medya varlığının önizlemesini üretir. Dosyayı varlık kaydından bulur.",
    "tradehub_core.api.media_public": "Herkese açık medya varlığının dosyasını okur.",
    "tradehub_core.api.media_status": "Dosyayı `get_list` ile okur. Frappe'nin dosya izni ve proje kancası devrededir.",
    "tradehub_core.api.mobile_api": "Oturumdaki kullanıcının kendi hesabını okur.",
    "tradehub_core.api.moderation": "Açık uçlar yönetici ister. Görselin sahibini adresinden bulur, liste vermez.",
    "tradehub_core.api.observability": "Ölçüm kullanıcısının var olup olmadığına bakar.",
    "tradehub_core.api.order": "Siparişe dekont dosyası ekler ve siparişteki alıcının adını okur. Sipariş pazaryeri kaydıdır.",
    "tradehub_core.api.payment": "Alıcının kendi işlem dökümünü dosyaya yazar.",
    "tradehub_core.api.qa": "Soru soranın görünen adını okur.",
    "tradehub_core.api.reputation": "Yorumcu davetini yalnız yönetici yapar.",
    "tradehub_core.api.reservation": "Randevunun karşı tarafının adını okur. Randevu pazaryeri kaydıdır.",
    "tradehub_core.api.review": "Kullanıcı tablosu yalnız yöneticilere bildirim gönderen yardımcıda geçer.",
    "tradehub_core.api.rfq": "Teklif isteğinin eklerini ve taraflarının adını okur. Kaydın izni ayrıca denetlenir.",
    "tradehub_core.api.seller_certifications": "Satıcının kendi sertifika belgesini yükler.",
    "tradehub_core.api.seller_media": "Satıcının kendi medya dosyalarını okur. Sahipliği `ownership` modülü denetler.",
    "tradehub_core.api.tailored": "Kullanıcı tablosunun adı yalnız açıklama metinlerinde geçer.",
    "tradehub_core.api.v1.auth": (
        "Oturumdaki kullanıcının kendi hesabını okur ve yazar. "
        "`check_email_exists` ucu misafire de açıktır ve bir adresin kayıtlı olduğunu söyler."
    ),
    "tradehub_core.api.v1.authorization_simulator": "Kullanıcı tablosunun adı yalnız sabit bir tablo listesinde geçer.",
    "tradehub_core.api.v1.catalog": "Ürün aktarım işinin dosyasını yazar.",
    "tradehub_core.api.v1.entitlement_snapshot": "Oturumdaki kullanıcının mağazasını okur.",
    "tradehub_core.api.v1.identity": "Kayıt, parola ve hesap silme akışlarıdır. Her uç çağıranın kendi hesabında çalışır.",
    "tradehub_core.api.v1.invoice_documents": "Fatura belgesindeki alıcının adını okur. Belge pazaryeri kaydıdır.",
    "tradehub_core.api.v1.kyb": "Şirket doğrulama belgesini başvuruya bağlar.",
    "tradehub_core.api.v1.kyc": "Oturumdaki kullanıcının kendi adını ve adresini okur.",
    "tradehub_core.api.v1.logistics_import": "İçe aktarılan dosyayı `check_permission` ile okur.",
    "tradehub_core.api.v1.logistics_ops": "Gönderi kaydının sürüm geçmişini okur. Gönderi pazaryeri kaydıdır.",
    "tradehub_core.api.v1.seller_users": "Mağaza sahibi yalnız kendi mağazasının kullanıcılarını yönetir. Her uç mağazayı denetler.",
    "tradehub_core.api.v1.subscription": "Çağıranın kendi mağazasının aboneliğini okur. Başka mağazayı yalnız yönetici görür.",
    "tradehub_core.api.v1.subscription_payment": "Kullanıcı tablosu yalnız yöneticilere bildirim gönderen yardımcıda geçer.",
    "tradehub_core.bulk_import.api": "İçe aktarma dosyasını yalnız sahibine ya da yöneticiye verir.",
    "tradehub_core.eca.api": "Kural sürümlerini yalnız yönetici okur. İş tablosu yalnız bir eylem türü tanımında geçer.",
    "tradehub_core.media.av": "Açık uç yalnız sistem yöneticisinindir. Öteki işlevler arka plan işidir.",
    "tradehub_core.media.pipeline_bridge": "Açık uç yalnız sistem yöneticisinindir. Öteki işlevler arka plan işidir.",
    "tradehub_core.privacy.web_deletion": "Hesap silme isteği yalnız e-postadaki jetonla onaylanır.",
    "tradehub_core.services.tcmb": "Kullanıcı tablosu yalnız yöneticilere bildirim gönderen yardımcıda geçer.",
    "tradehub_core.shared_sync.accounts": "Oturumdaki kullanıcının kendi hesabının eşitleme kaydını yönetir.",
    "tradehub_core.shared_sync.addressbook": "Kişinin kendi adres defterini eşitler. Her uç kişiyi `_authorize` ile denetler.",
    "tradehub_core.shared_sync.bulk_preview": "Toplu aktarım önizlemesini yalnız yönetici çalıştırır.",
    "tradehub_core.shared_sync.bulk_transfer": "Toplu aktarımı yalnız sistem yöneticisi yürütür.",
    "tradehub_core.shared_sync.catalog": "Kişinin ya da mağazanın kendi profil yansımasını yayımlar. Uçlar satıcı yetkisi ister.",
    "tradehub_core.shared_sync.customer_read": "Kişi yalnız kendi müşteri kaydının paylaşım durumunu okur.",
    "tradehub_core.shared_sync.identity": "Oturumdaki kullanıcının kendi hesap bağını kurar.",
    "tradehub_core.shared_sync.media": "Ürün görselini ilanın kendi dosyasından sıraya alır.",
    "tradehub_core.shared_sync.media_adopt": "Satıcının onay verdiği kendi dosyasını kopyalar.",
    "tradehub_core.shared_sync.product_editor": "İlanı `_authorize` ile denetler ve ilanın kendi dosyasına bakar.",
    "tradehub_core.shared_sync.profile_editor": "Kullanıcının kendi profil alanlarını yazar. Her uç kişiyi `_authorize` ile denetler.",
    "tradehub_core.shared_sync.seller_documents": "Satıcının kendi belge dosyasını okur.",
    "tradehub_core.shared_sync.seller_read": "Mağaza sahibinin hesabının açık olup olmadığına bakar.",
    "tradehub_core.shared_sync.team_api": "Ekip üyesinin adını ve adresini okur. Ekip mağazanın kendi ekibidir.",
    "tradehub_core.shared_sync.team_lifecycle": "Ekibe bağlı kişinin kendi rollerini yeniden okur.",
    "tradehub_core.shared_sync.verification_documents": "Görüntüleyenin hesabının açık olup olmadığına bakar.",
    "tradehub_core.shared_sync.verification_references": "Yalnız çağıranın sahibi olduğu dosyayı kendi kaydına bağlar.",
    "tradehub_core.tradehub_core.utils.tenant": "Tablo adları kiracı kuralının dışında tutulan tabloların listesinde geçer.",
}


def _acik_islev(dugum) -> bool:
    """İşlev `frappe.whitelist` ile dışarıya açılmış mı?"""
    for susleyici in dugum.decorator_list:
        hedef = susleyici.func if isinstance(susleyici, ast.Call) else susleyici
        ad = hedef.attr if isinstance(hedef, ast.Attribute) else getattr(hedef, "id", "")
        if ad == "whitelist":
            return True
    return False


def tabloyu_anan_moduller(kok: str, tablolar: tuple = TARANAN_TABLOLAR) -> dict:
    """Uygulamanın açık işlevi olan ve taranan tablolardan birini anan modülleri bulur.

    `kok` uygulamanın paket klasörüdür. Sonuç modül adından anılan tabloların listesine eşlemedir.
    Tablo, adı tek başına bir metin değeriyse ya da metin `tab<ad>` parçasını taşıyorsa anılmış sayılır.
    Test dosyaları taranmaz. Yalnız dosya okunur, hiçbir modül içe aktarılmaz.
    """
    sonuc = {}
    paket = os.path.basename(os.path.normpath(kok))
    for klasor, alt_klasorler, dosyalar in os.walk(kok):
        alt_klasorler[:] = [k for k in alt_klasorler if k not in ("tests", "node_modules", "__pycache__")]
        for dosya in dosyalar:
            if not dosya.endswith(".py") or dosya.startswith("test_"):
                continue
            yol = os.path.join(klasor, dosya)
            try:
                with open(yol, encoding="utf-8", errors="ignore") as kaynak:
                    agac = ast.parse(kaynak.read())
            except SyntaxError:
                continue
            dugumler = list(ast.walk(agac))
            islevler = (d for d in dugumler if isinstance(d, (ast.FunctionDef, ast.AsyncFunctionDef)))
            if not any(_acik_islev(d) for d in islevler):
                continue
            metinler = [d.value for d in dugumler if isinstance(d, ast.Constant) and isinstance(d.value, str)]
            anilan = sorted({t for t in tablolar for m in metinler if m == t or f"tab{t}" in m})
            if not anilan:
                continue
            modul = f"{paket}." + os.path.relpath(yol, kok)[: -len(".py")].replace(os.sep, ".")
            sonuc[modul.removesuffix(".__init__")] = anilan
    return sonuc
