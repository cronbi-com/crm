import type { JsonSema } from './sema';

/**
 * Örnek şemalar.
 *
 * Bu şemalar sunucunun göndereceği veriyi taklit eder.
 * Başlıklar ve yardım metinleri sunucu verisidir. Bu yüzden çeviri dosyasında değildir.
 * Gerçek ekranlar şemayı API'den alır.
 */

/** Marka elçisi türünün alanları. */
export const markaElcisiSemasi: JsonSema = {
  type: 'object',
  required: ['sosyal_medya_hesabi', 'uzmanlik'],
  properties: {
    uzmanlik: {
      type: 'string',
      title: 'Uzmanlık alanı',
      enum: ['moda', 'teknoloji', 'yemek', 'seyahat'],
      'x-etiketler': {
        moda: 'Moda',
        teknoloji: 'Teknoloji',
        yemek: 'Yemek',
        seyahat: 'Seyahat',
      },
      'x-sira': 3,
    },
    takipci_sayisi: {
      type: 'integer',
      title: 'Takipçi sayısı',
      description: 'Hesabınızı takip eden kişi sayısını yazın.',
      minimum: 0,
      'x-sira': 2,
    },
    sosyal_medya_hesabi: {
      type: 'string',
      format: 'uri',
      title: 'Sosyal medya hesabı',
      'x-yardim': 'Hesabınızın tam adresini yazın. Örneğin https://instagram.com/adiniz yazın.',
      maxLength: 200,
      'x-sira': 1,
    },
  },
};

/** Kota kural bloğunun ayarları. */
export const kotaAyarSemasi: JsonSema = {
  type: 'object',
  required: ['ciro_tanimi', 'esikler', 'uygulama'],
  properties: {
    ciro_tanimi: {
      type: 'string',
      title: 'Ciro tanımı',
      description: 'Kotaya hangi tutarın sayılacağını seçin.',
      enum: ['butun_tahsilat', 'yeni_satis', 'fatura_tutari'],
      'x-etiketler': {
        butun_tahsilat: 'Bütün tahsilat',
        yeni_satis: 'Yalnız yeni satış',
        fatura_tutari: 'Fatura tutarı',
      },
      'x-sira': 1,
    },
    esikler: {
      type: 'array',
      title: 'Eşikler',
      description: 'Her eşik için aylık ciroyu ve eklenen puanı yazın.',
      minItems: 1,
      maxItems: 10,
      'x-sira': 2,
      items: {
        type: 'object',
        required: ['esik', 'oran'],
        properties: {
          esik: { type: 'number', title: 'Aylık ciro eşiği (₺)', minimum: 0 },
          oran: { type: 'number', title: 'Eklenen puan', minimum: 0, maximum: 100 },
        },
      },
    },
    uygulama: {
      type: 'string',
      title: 'Uygulama biçimi',
      enum: ['butun_ciro', 'dilim'],
      'x-etiketler': {
        butun_ciro: 'Puan bütün ciroya uygulanır',
        dilim: 'Puan yalnız eşiği aşan dilime uygulanır',
      },
      'x-sira': 3,
    },
  },
};
