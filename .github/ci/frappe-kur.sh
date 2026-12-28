#!/usr/bin/env bash
# Boş bir Frappe 16 sitesi kurar ve bu depodaki uygulamayı ona yükler. Yalnız deneme içindir.
# Gereken programlar: git, uv, bench, node, yarn, MariaDB istemcisi. Gereken servisler: MariaDB ve Redis.
# Kullanım: frappe-kur.sh <depo klasörü> <kurulacak klasör>
set -euo pipefail

depo=$(cd "$1" && pwd)
bench_klasoru=$2
db=${DB_HOST:-127.0.0.1}
redis=redis://${REDIS_HOST:-127.0.0.1}:6379
# Site her koşuda yeniden kurulur ve dışarı açılmaz. Bu parola gizli bilgi değildir.
parola=${DB_PAROLASI:-deneme}
site=deneme.localhost

# Sürümler sabittir. Yükseltirken etiketi ve commit'i birlikte değiştirin.
uygulamalar=(
  "frappe 1e59ebb8121933131de8bea83d58e8e6c80ac43b"    # v16.68.0
  "erpnext 21d187302045476f1ceb5d0d86219389ab1e75b8"   # v16.32.1
  "crm 3f710ff8f656032a52e9ba7a582d760d78df0d2a"       # v16.10.0
  "telephony ce3eed5283b4145c4d9fd9e79f3fc24aff0a5896" # develop
  "helpdesk 251c77ee432d943c5bba371a517c7b3c858e8346"  # v16.4.0
)

indir() { # ad, commit, hedef klasör
  git init --quiet "$3"
  git -C "$3" remote add origin "https://github.com/frappe/$1"
  git -C "$3" fetch --quiet --depth 1 origin "$2"
  git -C "$3" checkout --quiet -B surum FETCH_HEAD
}

kaynak=$(mktemp -d)
read -r ad commit <<<"${uygulamalar[0]}"
indir "$ad" "$commit" "$kaynak/frappe"
bench init --skip-assets --skip-redis-config-generation --no-procfile --no-backups \
  --python "$(command -v python3.14)" --frappe-path "$kaynak/frappe" "$bench_klasoru"
cd "$bench_klasoru"

for satir in "${uygulamalar[@]:1}"; do
  read -r ad commit <<<"$satir"
  indir "$ad" "$commit" "apps/$ad"
done
ln -s "$depo" apps/sales_partner_core
# Öteki uygulamaların ekranı derlenmez. Testler yalnız sunucu koduna bakar.
for ad in erpnext crm telephony helpdesk sales_partner_core; do
  uv pip install --quiet --python env/bin/python -e "apps/$ad"
done
printf '%s\n' frappe erpnext crm telephony helpdesk sales_partner_core > sites/apps.txt

bench set-config -g db_host "$db"
for ad in redis_cache redis_queue redis_socketio; do bench set-config -g "$ad" "$redis"; done
# Giriş sayfası Frappe'nin derlenmiş betiğini yükler. Çok bellek isteyen Studio ekranı derlenmez, testler onu kullanmaz.
(cd sites && ../env/bin/python -c 'import frappe; frappe.init(""); from frappe import bundler; bundler.setup(); bundler.make_asset_dirs()')
(cd apps/frappe && node esbuild --production --apps frappe)
bench new-site "$site" --db-root-username root --db-root-password "$parola" --admin-password "$parola" --mariadb-user-host-login-scope='%'
bench --site "$site" set-config allow_tests true
bench --site "$site" install-app erpnext crm telephony helpdesk sales_partner_core
