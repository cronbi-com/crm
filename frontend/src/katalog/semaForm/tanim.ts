import type { KatalogTanimi } from '@/katalog/katalog';

export const tanim: KatalogTanimi = {
  kimlik: 'sema-form',
  ad: 'SemaForm',
  amac: 'Sunucunun gönderdiği şemadan form çizer. Yeni alan için ön yüz kodu yazılmaz.',
  ozellikler: {
    sema: 'JSON Schema nesnesi. Alanlar properties içindedir.',
    baslangic: 'Formun ilk değerleri. İsteğe bağlıdır.',
    onGonder: 'Form geçerliyse temiz veriyle çağrılır.',
    onDegis: 'Her değişiklikte formun canlı değerini verir.',
    gonderEtiketi: 'Gönder düğmesinin metni. Fiille biter.',
    devreDisi: 'Doğruysa alanlar düzenlenemez.',
    gonderiliyor: 'Kayıt sürüyor. Düğme bekleme gösterir, odak düğmede kalır.',
    sonuc: 'Gönder düğmesinin hemen üstünde duran sonuç alanı.',
    formKimligi:
      'Alan kimliklerinin ön eki ve form öğesinin kimliği. Sayfada birden çok form varsa verilir.',
    gonderYeri:
      'Gönder düğmesinin yeri. "disari" verilirse düğmeyi formu saran katman sabit alt alanında çizer.',
    oneriler: 'Metin alanında önerilen adlar. Kaynağın adı şemadaki x-oneri değeridir.',
    ikinciGonder: 'İkinci gönder düğmesinin metni ve işi. İsteğe bağlıdır.',
    ai: 'AI bağlamı: kayıt, konu, üretim, veri zamanı ve izin verilen eylemler.',
  },
  telefon:
    'Tek sütun görünür. Etiket alanın üstündedir. Kontroller tam genişliktedir. Alt sayfadaki formda gönder düğmesi sayfanın sabit alt alanındadır ve kaydırmadan görünür.',
  masaustu: 'Yine tek sütun görünür. Gönder düğmesi kendi genişliğindedir.',
  erisilebilirlik: [
    'Her alanın görünür bir etiketi vardır. Etiket alana bağlıdır.',
    'Zorunlu alanın etiketinde "(zorunlu)" kelimesi yazar.',
    'Yardım metni alana aria-describedby ile bağlıdır.',
    'Hata mesajı alanın altında çıkar ve ekran okuyucuya duyurulur.',
    'Seçim kutusu markalıdır. İşletim sisteminin açılır menüsü kullanılmaz.',
    'İç içe alanlar fieldset ve legend ile gruplanır.',
    'Liste satırlarının silme düğmesi satır numarasını söyler.',
  ],
  ai: {
    anlam: 'Sunucunun şemasından çizilen form.',
    eylemler: ['sor'],
    uretilebilir: false,
    veriSemasi: {},
    akis: false,
    dugme: 'yok',
  },
};
