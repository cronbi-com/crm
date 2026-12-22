#!/bin/bash
# Uygulama klasörü kapsayıcıya bağlanır. Python bu satırla uygulamayı bulur.
# Bu iş "pip install -e" ile aynıdır. Ağ ve derleme gerekmez.
set -e
SITE_PACKAGES=$(ls -d /home/frappe/frappe-bench/env/lib/python3*/site-packages | head -1)
echo "/home/frappe/frappe-bench/apps/sales_partner_core" > "$SITE_PACKAGES/sales_partner_core.pth"
# Frappe CRM ortak birimde durur. Kodu ve ek paketleri de aynı yolla bulunur.
# Kodu "crm-kur.sh" indirir.
printf '%s\n' "/home/frappe/frappe-bench/apps/crm" "/home/frappe/frappe-bench/crm-paketleri" \
  > "$SITE_PACKAGES/crm.pth"
# Frappe Helpdesk ve Telephony de ortak birimde durur. Kodlarını "uygulama-kur.sh" indirir.
printf '%s\n' "/home/frappe/frappe-bench/apps/helpdesk" "/home/frappe/frappe-bench/apps/telephony" \
  "/home/frappe/frappe-bench/helpdesk-paketleri" > "$SITE_PACKAGES/helpdesk.pth"
# tradehub_core isteğe bağlıdır. Klasörü "compose.tradehub.yml" ile bağlanır.
if [ -f /home/frappe/frappe-bench/apps/tradehub_core/pyproject.toml ]; then
  printf '%s\n' "/home/frappe/frappe-bench/apps/tradehub_core" "/home/frappe/frappe-bench/tradehub-paketleri" \
    > "$SITE_PACKAGES/tradehub_core.pth"
  # Uygulama klasörü salt okunur bağlıdır. Python oraya derlenmiş dosya yazmayı denemesin.
  export PYTHONDONTWRITEBYTECODE=1
fi
exec /usr/local/bin/entrypoint.sh "$@"
