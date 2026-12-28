"""`/login` sayfası. Ayarları ve yönlendirmeyi Frappe'nin kendi giriş sayfası hesaplar. Burada yalnız metin ve görünüm değişir."""

import frappe
from frappe.www import login as frappe_girisi

from sales_partner_core.crm import sayfa_kabugu

no_cache = 1


def get_context(context):
    # Oturum açıksa Frappe bu çağrıda dönüş adresine yönlendirir. Dönüş adresini de o denetler.
    frappe_girisi.get_context(context)
    alanlar = ["E-posta adresiniz"]
    if frappe.utils.cint(frappe.get_system_settings("allow_login_using_mobile_number")):
        alanlar.append("telefon numaranız")
    if frappe.utils.cint(frappe.get_system_settings("allow_login_using_user_name")):
        alanlar.append("kullanıcı adınız")
    context.update(
        {
            # Frappe'nin giriş betiği metinlerini bu işlevle yazar.
            "_": sayfa_kabugu.giris_metni,
            "kimlik_etiketi": " ya da ".join([", ".join(alanlar[:-1]), alanlar[-1]] if len(alanlar) > 1 else alanlar),
            "splash_image": sayfa_kabugu.sp_sayfa_bilgisi()["logo_resmi"],
            "sunucu_kaliplari": sayfa_kabugu.sunucu_kaliplari(),
            # Kayıt formunu başka bir uygulama değiştirdiyse onun formu kalır.
            "ozel_kayit_formu": context.get("signup_form_template") if frappe.get_hooks("signup_form_template") else None,
        }
    )
    return context
