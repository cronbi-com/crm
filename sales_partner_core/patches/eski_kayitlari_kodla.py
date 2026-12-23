"""Bu uygulamadan önce açılmış kayıtlara kod verir.

Yama, uygulamanın eski sürümü kurulu olan sitede bir kez çalışır. İşi `crm/kurulum.py` dosyasındaki `calistir` yapar.
Aynı işlev her göçün sonunda da çalışır. Böylece sonradan kodsuz kalan kayıt da kod alır.
Yeni kurulumda Frappe yamaları çalıştırmaz, yalnız "çalıştı" diye işaretler. O yüzden iş kurulum kancasına da bağlıdır.

İş parti parti yapılır ve her parti ayrı kesinleşir. Yama yarıda kesilirse sonraki göç kaldığı yerden sürdürür.
Kayıtların `modified` değeri değişmez. E-posta ve bildirim gönderilmez.
"""

from sales_partner_core.crm import kurulum


def execute() -> None:
    kurulum.calistir()
