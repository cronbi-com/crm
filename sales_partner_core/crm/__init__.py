"""CRM uçları: adaylar, fırsatlar, kişiler, kurumlar, görevler, notlar, görünümler ve teklifler.

Kayıtlar resmî Frappe CRM uygulamasının tablolarında durur. Bu paket o tablolara bağdaştırıcıdır.
Aday `CRM Lead`, fırsat `CRM Deal`, kişi `Contact`, kurum `CRM Organization` kaydıdır.
Görev `CRM Task`, not `FCRM Note` kaydıdır. Bu paket bu kayıtların ikinci kopyasını tutmaz.

Frappe CRM'de karşılığı olmayan bilgi `SP` önekli tablolarda ve `sp_` önekli alanlarda durur.
Uçların sözleşmesi `sales-partner-web` deposundaki `api/openapi.yaml` dosyasıdır.
"""
