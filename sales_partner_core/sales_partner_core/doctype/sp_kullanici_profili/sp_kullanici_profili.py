from frappe.model.document import Document
from frappe.model.naming import make_autoname

KOD_SERISI = "KLN-.####"


class SPKullaniciProfili(Document):
    def before_insert(self):
        # Sözleşmedeki kullanıcı kodu. Kullanıcılar ekranı kaydı bu kodla bulur.
        if not self.kod:
            self.kod = make_autoname(KOD_SERISI)
