"""`/panel` sayfası. Ön yüzü sunar. Girişi ve yetkiyi ön yüz ile API denetler.

`panel.html` depoda yoktur. `bench build` sırasında `npm run build:frappe` üretir.
"""

# Sayfa her derlemede değişen dosya adlarını taşır. Önbellekte kalırsa eski dosyalar aranır.
no_cache = 1
