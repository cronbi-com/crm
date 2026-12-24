/**
 * "Bugün" sayfasının saatli iş örnekleri: görüşme, toplantı ve ziyaret.
 * Bütün ad ve saatler uydurmadır. Örnek verinin bugünü 18 Kasım 2026 Çarşamba günüdür.
 *
 * Görevlerin saati yoktur. Saatli iş, kullanıcının bağlı takviminden gelir.
 * Gerçek sunucu bu satırları takvim bağlantısından okur.
 * Her satır tek kullanıcıya ve tek projeye aittir. Kullanıcı yalnız kendi satırını görür.
 */
import type { Proje, Sema } from './tipler';

export interface GundemKaydi {
  kod: string;
  proje: Proje;
  /** Ortağın kodu ya da `personel:` önekiyle e-posta. */
  kullanici: string;
  /** `10:30` biçiminde saat. */
  saat: string;
  tur_adi: string;
  baslik: string;
  /** İşin nasıl yapılacağını söyleyen cümle. */
  cumle: string;
  kayit_turu: Sema<'CrmKayitTuru'> | null;
  kayit_kodu: string | null;
}

export const GUNDEM: readonly GundemKaydi[] = [
  {
    kod: 'GND-0001',
    proje: 'istoc',
    kullanici: 'istoc-cozum-05',
    saat: '10:30',
    tur_adi: 'Görüşme',
    baslik: 'Teklifi müşteriyle görüşün.',
    cumle: 'Görüntülü görüşme yapacaksınız.',
    kayit_turu: 'firsat',
    kayit_kodu: 'FRS-0001',
  },
  {
    kod: 'GND-0002',
    proje: 'istoc',
    kullanici: 'istoc-cozum-05',
    saat: '14:00',
    tur_adi: 'Ziyaret',
    baslik: 'Mağazayı ziyaret edin.',
    cumle: 'Müşterinin mağazasına gideceksiniz.',
    kayit_turu: 'firsat',
    kayit_kodu: 'FRS-0003',
  },
  {
    kod: 'GND-0003',
    proje: 'istoc',
    kullanici: 'istoc-cozum-03',
    saat: '11:00',
    tur_adi: 'Toplantı',
    baslik: 'Teklifi müşteriye sunun.',
    cumle: 'Müşterinin ofisinde toplanacaksınız.',
    kayit_turu: 'firsat',
    kayit_kodu: 'FRS-0007',
  },
  {
    kod: 'GND-0004',
    proje: 'istoc',
    kullanici: 'personel:murat@ornek.test',
    saat: '15:00',
    tur_adi: 'Toplantı',
    baslik: 'Haftalık satış toplantısına katılın.',
    cumle: 'Ekip toplantı odasında buluşacak.',
    kayit_turu: null,
    kayit_kodu: null,
  },
  {
    kod: 'GND-0005',
    proje: 'istoc',
    kullanici: 'personel:operasyon@ornek.test',
    saat: '15:00',
    tur_adi: 'Toplantı',
    baslik: 'Haftalık satış toplantısına katılın.',
    cumle: 'Ekip toplantı odasında buluşacak.',
    kayit_turu: null,
    kayit_kodu: null,
  },
  {
    kod: 'GND-5001',
    proje: 'segika',
    kullanici: 'segika-cozum-05',
    saat: '11:30',
    tur_adi: 'Görüşme',
    baslik: 'İhtiyaçları müşteriyle görüşün.',
    cumle: 'Telefonla görüşeceksiniz.',
    kayit_turu: 'firsat',
    kayit_kodu: 'FRS-5001',
  },
  {
    kod: 'GND-5002',
    proje: 'segika',
    kullanici: 'personel:murat@ornek.test',
    saat: '16:00',
    tur_adi: 'Toplantı',
    baslik: 'Aylık ortak toplantısına katılın.',
    cumle: 'Görüntülü toplantı yapılacak.',
    kayit_turu: null,
    kayit_kodu: null,
  },
];
