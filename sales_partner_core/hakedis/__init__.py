"""Hakediş modülü.

Hakediş, ortağın bir müşteri ödemesinden kazandığı paydır.

Paketin düzeni:
- `motor.py`, `ozetler.py`, `kapanis.py`, `vergi.py`: saf hesap. Frappe kullanmaz.
- `depo.py`: verinin okunduğu ve yazıldığı arayüz.
- `bellek.py`: arayüzün bellekteki hâli. Testler bunu kullanır.
- `frappe_depo.py`: arayüzün Frappe tablolarındaki hâli.
- `uclar_*.py`: sözleşmedeki uçların işleri. Depo ve bağlam alır, gövde döner.
- `yollar.py`: uçların yol tablosu. `rest.py` bu tabloyu kendi tablosuna ekler.

Saf dosyalar `frappe` içe aktarmaz. Testler Frappe kurulu olmadan çalışır.
"""
