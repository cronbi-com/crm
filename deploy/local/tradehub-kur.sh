#!/bin/bash
# tradehub_core'un yerel kalıpta eksik olan Python paketlerini kurar.
#
# Kalıpta olan paketlere dokunulmaz. Paketler ayrı klasöre kurulur.
# Python önce Frappe'nin kendi paketlerini bulur. Bu yüzden kalıptaki sürümler değişmez.
# Liste TRADEHUB_EK_PAKETLER değişkeninden okunur. Değer yoksa aşağıdaki liste kullanılır.
# Bu liste yerel deneme içindir. Gerçek kurulumda paketleri tradehub_core'un kendi kalıbı kurar.
set -e
BENCH=/home/frappe/frappe-bench
PAKETLER="$BENCH/tradehub-paketleri"
LISTE="${TRADEHUB_EK_PAKETLER:-defusedxml>=0.7 jsonschema>=4.21}"
ISARET="$PAKETLER/.kurulan-liste"

if [ "$(cat "$ISARET" 2>/dev/null)" != "$LISTE" ]; then
  echo "tradehub_core için eksik paketler kuruluyor: $LISTE"
  # shellcheck disable=SC2086
  "$BENCH/env/bin/pip" install --quiet --target "$PAKETLER" $LISTE
  echo "$LISTE" > "$ISARET"
fi
chown -R "frappe:$(id -gn frappe)" "$PAKETLER"
echo "tradehub_core paketleri hazır."
