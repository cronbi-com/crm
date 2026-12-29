"""ERPNext'in `Appointment` kaydının CRM adayına bağlı hâli.

Bu dosyayı yalnız Frappe yükler: `override_doctype_class`. ERPNext kurulu değilse dosya hiç yüklenmez.
Adaya bağlı olmayan randevuda ERPNext'in davranışı aynen sürer.

Adaya bağlı randevuda ERPNext'in şu işleri yapılmaz:
- ERPNext ikinci bir müşteri adayı (`Lead`) açmaz. Aday zaten `CRM Lead` tablosundadır.
- ERPNext müşteriye İngilizce onay e-postası göndermez.
- ERPNext herkesin gördüğü bir takvim etkinliği açmaz. Takvime CRM görevi yazılır: `baglanti.py`.
- ERPNext başka bir görüşmeci atamaz. Görüşmeyi adayın satış temsilcisi yapar.
- ERPNext müşterinin e-postasını zorunlu tutmaz. Adayın e-postası olmayabilir. Ad, saat ve durum zorunlu kalır.
- Saat ERPNext kurallarıyla sınanmaz. Müşterinin görebildiği saatleri `randevu.py` süzer.
"""

from erpnext.crm.doctype.appointment.appointment import Appointment

from sales_partner_core.crm import erpnext_randevu


class CrmRandevusu(Appointment):
    @property
    def adaya_bagli(self) -> bool:
        return self.appointment_with == erpnext_randevu.ADAY

    def _get_missing_mandatory_fields(self):
        eksikler = super()._get_missing_mandatory_fields()
        return [e for e in eksikler if e[0] != "customer_email"] if self.adaya_bagli else eksikler

    def validate(self):
        if not self.adaya_bagli:
            super().validate()

    def before_insert(self):
        if not self.adaya_bagli:
            super().before_insert()

    def after_insert(self):
        if not self.adaya_bagli:
            super().after_insert()

    def on_update(self):
        if self.adaya_bagli:
            erpnext_randevu.randevu_degisti(self)
        else:
            super().on_update()

    def on_trash(self):
        if self.adaya_bagli:
            erpnext_randevu.randevu_silindi(self)
        else:
            super().on_trash()
