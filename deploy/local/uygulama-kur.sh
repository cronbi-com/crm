#!/bin/bash
# Resmî bir Frappe uygulamasını yerel kuruluma indirir. Ön yüz dosyalarını derlemez.
#
# Kullanım: uygulama-kur.sh <uygulama adı> <depo adresi> <sürüm etiketi ya da dal> <paket klasörü>
# Uygulamanın kodu kendi biriminde durur. Bütün Frappe kapsayıcıları aynı kodu görür.
# Ek Python paketleri paket klasörüne kurulur. Python önce Frappe'nin kendi paketlerini bulur.
# Bu yüzden Frappe'nin sabitlediği sürümler değişmez. pip burada sürüm uyarısı yazabilir.
set -e
AD="${1:?uygulama adı gerekli}"
DEPO="${2:?depo adresi gerekli}"
SURUM="${3:?sürüm gerekli}"
BENCH=/home/frappe/frappe-bench
UYGULAMA="$BENCH/apps/$AD"
PAKETLER="$BENCH/${4:?paket klasörü gerekli}"

# Betik root ile çalışır. Klasörün sahibi frappe kullanıcısıdır. Git klasörü yalnız bu komutlar için güvenli sayar.
git_calistir() {
  git -c safe.directory="$UYGULAMA" -c advice.detachedHead=false "$@"
}

if [ ! -d "$UYGULAMA/.git" ]; then
  echo "$AD $SURUM indiriliyor."
  git_calistir clone --quiet --depth 1 --branch "$SURUM" "$DEPO" "$UYGULAMA"
else
  echo "$AD zaten indirilmiş."
fi
echo "$AD sürümü: $(git_calistir -C "$UYGULAMA" rev-parse --short HEAD)"

ISARET="$PAKETLER/.kurulan-$AD"
if [ "$(cat "$ISARET" 2>/dev/null)" != "$SURUM" ]; then
  "$BENCH/env/bin/python" - "$UYGULAMA/pyproject.toml" > "/tmp/$AD-paketleri.txt" <<'PY'
import sys
import tomllib

with open(sys.argv[1], "rb") as dosya:
    print("\n".join(tomllib.load(dosya)["project"].get("dependencies", [])))
PY
  if [ -s "/tmp/$AD-paketleri.txt" ]; then
    "$BENCH/env/bin/pip" install --quiet --target "$PAKETLER" -r "/tmp/$AD-paketleri.txt"
  fi
  mkdir -p "$PAKETLER" && echo "$SURUM" > "$ISARET"
fi
chown -R "frappe:$(id -gn frappe)" "$UYGULAMA" "$PAKETLER"
echo "$AD hazır."
