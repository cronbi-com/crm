/**
 * Hesap bağlantılarının örnek verisi: Gmail, Outlook, takvimler ve kişi rehberleri.
 *
 * Bütün adresler uydurmadır. Gerçek bir hesaba bağlanılmaz. Parola ve belirteç saklanmaz.
 * Gerçek sunucuda bağlantıyı Frappe'nin `Connected App` ve `Token Cache` kayıtları tutar.
 */
import type { Proje, Sema } from './tipler';

export type BaglantiTuru = Sema<'CrmBaglantiTuru'>;

export interface BaglantiTanimi {
  ad: string;
  is: Sema<'CrmBaglanti'>['is'];
}

/** Bağlantı türleri. Sıra ekrandaki sıradır. */
export const BAGLANTI_TURLERI: Readonly<Record<BaglantiTuru, BaglantiTanimi>> = {
  gmail: { ad: 'Gmail', is: 'posta' },
  outlook: { ad: 'Outlook', is: 'posta' },
  'google-takvim': { ad: 'Google Takvim', is: 'takvim' },
  'microsoft-takvim': { ad: 'Microsoft Takvim', is: 'takvim' },
  'google-kisiler': { ad: 'Google Kişiler', is: 'kisi' },
  'microsoft-kisiler': { ad: 'Microsoft Kişiler', is: 'kisi' },
};

export const BAGLANTI_SIRASI = Object.keys(BAGLANTI_TURLERI) as BaglantiTuru[];

/** Kullanıcının bir bağlantısı. Kayıt yoksa hesap bağlı değildir. */
export interface BaglantiKaydi {
  /** Bağlantının sahibi: ortağın kodu ya da `personel:` önekiyle yönetim ekibinin e-postası. */
  kullanici: string;
  tur: BaglantiTuru;
  /** `hata`: sağlayıcı izni geri çevirdi. Kullanıcı hesabını yeniden bağlamalıdır. */
  durum: 'bagli' | 'hata';
  /** Bağlanan hesabın adresi. */
  adres: string;
  son_esitleme: string | null;
}

/**
 * Yöneticinin sunucuda kurduğu bağlantılar. Örnek veride Microsoft Takvim kurulmamıştır.
 * Böylece ekran "kurulmadı" durumunu da gösterir.
 */
export const BAGLANTI_KURULUMU: Readonly<Record<BaglantiTuru, boolean>> = {
  gmail: true,
  outlook: true,
  'google-takvim': true,
  'microsoft-takvim': false,
  'google-kisiler': true,
  'microsoft-kisiler': false,
};

/**
 * Başlangıçtaki bağlantılar. Her projenin bağlantıları ayrıdır. Aynı kişi her projede hesabını
 * ayrıca bağlar. İstoç'ta operasyon kullanıcısının Gmail bağlantısı hata durumundadır.
 * Segika'da örnek bağlantı yoktur.
 */
export const PROJE_BAGLANTILARI: Record<Proje, readonly BaglantiKaydi[]> = {
  istoc: [
    {
      kullanici: 'personel:operasyon@ornek.test',
      tur: 'gmail',
      durum: 'hata',
      adres: 'operasyon@ornek.test',
      son_esitleme: '2026-11-17T16:05:00+03:00',
    },
  ],
  segika: [],
  canli: [],
};

/** Bağlı kutudan kayda düşen e-postanın bilgisi. Olay kaydında saklanır. */
export interface PostaIletisi {
  yon: Sema<'CrmHareketEpostasi'>['yon'];
  kutu: BaglantiTuru;
  gonderen: string;
  konu: string;
  alinti: string;
}

/** Posta kutusu bağlanınca kayda düşen örnek iletiler. Sıra eşitleme sırasıdır. */
export const ORNEK_ILETILER: ReadonlyArray<Pick<PostaIletisi, 'yon' | 'konu' | 'alinti'>> = [
  {
    yon: 'giden',
    konu: 'Fiyat listemiz',
    alinti: 'Merhaba, konuştuğumuz fiyat listesini ekte bulabilirsiniz.',
  },
  {
    yon: 'gelen',
    konu: 'Ynt: Fiyat listemiz',
    alinti: 'Teşekkür ederim. Listeyi inceledim. Perşembe günü görüşebilir miyiz?',
  },
  {
    yon: 'gelen',
    konu: 'Toplantı günü',
    alinti: 'Perşembe saat 14.00 bana uygun. Görüşmek üzere.',
  },
];

/** Örnek rehberde olup CRM'de olmayan kişiler. Bütün bilgiler uydurmadır. */
export const ORNEK_REHBER: ReadonlyArray<Sema<'CrmRehberKisisi'>> = [
  {
    kimlik: 'ornek-1',
    ad: 'Çiğdem Örnek',
    eposta: 'cigdem@ornek.test',
    telefon: '+90 555 000 01 01',
    unvan: 'Satın alma müdürü',
    kurum: 'Örnek Mobilya',
  },
  {
    kimlik: 'ornek-2',
    ad: 'Kemal Örnek',
    eposta: null,
    telefon: '+90 555 000 01 02',
    unvan: null,
    kurum: null,
  },
  {
    kimlik: 'ornek-3',
    ad: 'Zeynep Örnek',
    eposta: 'zeynep@ornek.test',
    telefon: null,
    unvan: null,
    kurum: 'Örnek Tekstil',
  },
];
