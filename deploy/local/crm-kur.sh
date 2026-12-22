#!/bin/bash
# Resmî Frappe CRM uygulamasını yerel kuruluma indirir. Kurulumda bir kez çalışır.
#
# Uygulamanın kodu "crm-uygulamasi" biriminde durur. Bütün Frappe kapsayıcıları aynı kodu görür.
# CRM'in ek Python paketleri "crm-paketleri" biriminde durur.
# Ön yüz dosyaları derlenmez. Bu kurulum CRM'in yalnız sunucu tarafını kullanır.
# Sürüm CRM_SURUMU ortam değişkeninden okunur. Değer GitHub'daki bir sürüm etiketidir.
set -e
BENCH=/home/frappe/frappe-bench
UYGULAMA="$BENCH/apps/crm"
PAKETLER="$BENCH/crm-paketleri"
SURUM="${CRM_SURUMU:?CRM_SURUMU değeri boş. Örneğin v15.1.3 yazın.}"

# Betik root ile çalışır. Klasörün sahibi frappe kullanıcısıdır.
# Git bu yüzden klasörü güvenli saymaz. Aşağıdaki işlev klasörü yalnız bu komutlar için güvenli sayar.
git_calistir() {
  git -c safe.directory="$UYGULAMA" -c advice.detachedHead=false "$@"
}

if [ ! -d "$UYGULAMA/.git" ]; then
  echo "Frappe CRM $SURUM indiriliyor."
  git_calistir clone --quiet --depth 1 --branch "$SURUM" https://github.com/frappe/crm "$UYGULAMA"
elif [ "$(git_calistir -C "$UYGULAMA" describe --tags --exact-match 2>/dev/null)" != "$SURUM" ]; then
  echo "Frappe CRM $SURUM sürümüne geçiliyor."
  git_calistir -C "$UYGULAMA" fetch --depth 1 origin "refs/tags/$SURUM:refs/tags/$SURUM"
  git_calistir -C "$UYGULAMA" checkout --quiet "$SURUM"
else
  echo "Frappe CRM $SURUM zaten indirilmiş."
fi

# Paket listesi CRM'in kendi pyproject.toml dosyasından okunur.
ISARET="$PAKETLER/.kurulan-surum"
if [ "$(cat "$ISARET" 2>/dev/null)" != "$SURUM" ]; then
  "$BENCH/env/bin/python" - "$UYGULAMA/pyproject.toml" > /tmp/crm-paketleri.txt <<'PY'
import sys
import tomllib

with open(sys.argv[1], "rb") as dosya:
    print("\n".join(tomllib.load(dosya)["project"].get("dependencies", [])))
PY
  # Paketler ayrı klasöre kurulur. Python önce Frappe'nin kendi paketlerini bulur.
  # Bu yüzden Frappe'nin sabitlediği sürümler değişmez. pip burada sürüm uyarısı yazabilir.
  "$BENCH/env/bin/pip" install --quiet --target "$PAKETLER" -r /tmp/crm-paketleri.txt
  echo "$SURUM" > "$ISARET"
fi

chown -R "frappe:$(id -gn frappe)" "$UYGULAMA" "$PAKETLER"
echo "Frappe CRM $SURUM hazır."
