"""`/update-password` sayfası. Frappe'nin aynı adresteki sayfasının yerine geçer.

Davet ve parola e-postasındaki düğme bu sayfayı açar. Parolayı Frappe'nin `update_password` ucu kaydeder.
Parolanın gücüne ve bağlantının süresine de o uç bakar.
"""

import secrets

import frappe

no_cache = 1


def get_context(context):
    oturum_acik = frappe.session.user != "Guest"
    nonce = secrets.token_urlsafe(16)
    context.update(
        {
            "oturum_acik": oturum_acik,
            "csrf": frappe.sessions.get_csrf_token() if oturum_acik else "",
            "bitti": frappe.form_dict.get("durum") == "tamam",
            "nonce": nonce,
        }
    )
    # Adreste parola anahtarı olabilir. Sayfa saklanmaz, başka siteye adresini söylemez, başka sitenin içinde açılmaz.
    frappe.local.response_headers.update(
        {
            "Cache-Control": "no-store",
            "Referrer-Policy": "no-referrer",
            "X-Robots-Tag": "noindex",
            "Content-Security-Policy": (
                f"default-src 'none'; script-src 'nonce-{nonce}'; style-src 'unsafe-inline'; img-src data:; connect-src 'self'; "
                "base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
            ),
        }
    )
    return context
