/**
 * CRM'in yönetim verisi: dosya ekleri, özel alanlar, bildirimler, kullanıcılar, denetim kaydı
 * ve abonelik. Bütün ad, e-posta ve tutarlar uydurmadır.
 *
 * Bu dosya yalnız tipleri ve başlangıç verisini tutar. Kuralları işleyiciler uygular.
 * Günler `meta.bugun` (18 Kasım 2026 Çarşamba) gününe göre seçildi.
 */
import type { Proje, Rol, Sema } from './tipler';

type KayitTuru = Sema<'CrmKayitTuru'>;

export type EkKaydi = {
  kod: string;
  kayit_turu: KayitTuru;
  kayit_kodu: string;
  /** Temizlenmiş dosya adı. */
  ad: string;
  /** Sunucunun uzantıdan belirlediği içerik türü. */
  tur: string;
  /** Dosyanın baytları. Örnek sunucu dosyayı bellekte tutar. */
  icerik: Uint8Array;
  /** Dosyayı ekleyen ortağın kodu. */
  ekleyen_kodu: string;
  /** Dosyayı yönetim ekibinden biri eklediyse o kişinin adı ve e-postası. */
  personel_adi?: string;
  personel_eposta?: string;
  tarih: string;
  /** Dosya kartvizit fotoğrafıysa dolu olur. */
  kart?: KartBilgisi;
};

export interface KartBilgisi {
  /** Aynı kartın iki yüzünde aynıdır. */
  kimlik: string;
  yuz: Sema<'CrmKartYuzu'>;
  /** Aynı fotoğrafı gösteren bağlı satırlarda aynıdır. */
  foto: string;
  /** Kart adayın kendi kartıdır. */
  ana: boolean;
  /** Karttaki öteki kişinin kodu. */
  kisi?: string | undefined;
}

const metinDosyasi = (metin: string) => new TextEncoder().encode(metin);

export const EKLER: readonly EkKaydi[] = [
  {
    kod: 'EKL-0001',
    kayit_turu: 'firsat',
    kayit_kodu: 'FRS-0001',
    ad: 'Kesif-notlari.txt',
    tur: 'text/plain',
    icerik: metinDosyasi('Örnek dosya. Keşif notları burada durur.\n'),
    ekleyen_kodu: 'istoc-cozum-05',
    tarih: '2026-11-10',
  },
  {
    kod: 'EKL-0002',
    kayit_turu: 'kurum',
    kayit_kodu: 'KRM-0005',
    ad: 'Urun-listesi.csv',
    tur: 'text/csv',
    icerik: metinDosyasi('Ürün;Adet\r\nKoli;40\r\n'),
    ekleyen_kodu: 'istoc-cozum-03',
    tarih: '2026-11-12',
  },
];

export type OzelAlanTuru = Sema<'CrmOzelAlanTuru'>;

/**
 * Şirketin bir kayıt formuna eklediği alanın tanımı. Gerçek sunucuda bu tanım veritabanındadır.
 * Form, kayıt sayfası ve dışa aktarma bu tanımdan çizilir. Yeni alan için ön yüz kodu değişmez.
 */
export type OzelAlanHedefi = Sema<'CrmOzelAlanHedefi'>;

/** Kayıt türlerinin ekranda yazan adları. Sıra, ayar ekranındaki grupların sırasıdır. */
export const OZEL_ALAN_HEDEF_ADLARI: Readonly<Record<OzelAlanHedefi, string>> = {
  aday: 'Aday',
  firsat: 'Fırsat',
  kurum: 'Kurum',
  kisi: 'Kişi',
};

export type OzelAlanKaydi = {
  /** Alanın eklendiği kayıt türü. Sonradan değişmez. */
  hedef: OzelAlanHedefi;
  /** Alanın sabit adı. Kayıttaki değer bu adla saklanır. Bütün kayıt türlerinde tektir. */
  anahtar: string;
  etiket: string;
  tur: OzelAlanTuru;
  /** Seçim alanının seçenekleri. Kod kayıtta saklanır, ad ekranda yazar. */
  secenekler: { kod: string; ad: string }[];
  zorunlu: boolean;
  /** Kapalı alan formda, kayıt sayfasında ve dışa aktarmada görünmez. Değerleri silinmez. */
  etkin: boolean;
  surum: string;
};

export const OZEL_ALAN_TUR_ADLARI: Readonly<Record<OzelAlanTuru, string>> = {
  metin: 'Metin',
  sayi: 'Sayı',
  secim: 'Seçim',
  tarih: 'Tarih',
  'evet-hayir': 'Evet ya da hayır',
};

const ISTOC_OZEL_ALANLARI: readonly OzelAlanKaydi[] = [
  {
    hedef: 'aday',
    anahtar: 'calisan_sayisi',
    etiket: 'Çalışan sayısı',
    tur: 'sayi',
    secenekler: [],
    zorunlu: false,
    etkin: true,
    surum: '1',
  },
  {
    hedef: 'aday',
    anahtar: 'ilgilendigi_paket',
    etiket: 'İlgilendiği paket',
    tur: 'secim',
    secenekler: [
      { kod: 'baslangic', ad: 'Başlangıç' },
      { kod: 'magaza', ad: 'Mağaza' },
      { kod: 'kurumsal', ad: 'Kurumsal' },
    ],
    zorunlu: false,
    etkin: true,
    surum: '1',
  },
];

/**
 * Her projenin özel alan tanımları ayrıdır. Bir projede eklenen alan öteki projenin formunda,
 * kayıt sayfasında ve dışa aktarmasında görünmez. Sabit ad projenin içinde tektir.
 */
export const PROJE_OZEL_ALANLARI: Record<Proje, readonly OzelAlanKaydi[]> = {
  istoc: ISTOC_OZEL_ALANLARI,
  segika: [
    {
      hedef: 'aday',
      anahtar: 'sgk_isyeri_sayisi',
      etiket: 'SGK işyeri sayısı',
      tur: 'sayi',
      secenekler: [],
      zorunlu: false,
      etkin: true,
      surum: '1',
    },
  ],
  canli: [],
};

export type BildirimKaydi = Pick<
  Sema<'CrmBildirim'>,
  'kod' | 'tur' | 'cumle' | 'kayit_turu' | 'kayit_kodu' | 'tarih' | 'okundu'
> & {
  /** Bildirimi alan kullanıcı: ortağın kodu ya da `personel:` önekiyle yönetim ekibinin e-postası. */
  alici: string;
  /** Aynı olayın ikinci kez bildirilmesini önleyen anahtar. Örnek: `gorev:GRV-0001`. */
  kaynak?: string;
};

const ISTOC_BILDIRIMLERI: readonly BildirimKaydi[] = [
  {
    kod: 'BLD-0001',
    alici: 'istoc-cozum-05',
    tur: 'atama',
    cumle: 'Kerem Polat “Gül Aydın” adlı adayı size atadı.',
    kayit_turu: 'aday',
    kayit_kodu: 'ADY-0005',
    tarih: '2026-11-17',
    okundu: true,
  },
];

/**
 * Her projenin bildirimleri ayrıdır. Yönetim ekibindeki kişi iki projede aynı e-postayı kullanır.
 * Kişi bir projedeki bildirimini öteki projede görmez. Segika'da örnek bildirim yoktur.
 */
export const PROJE_BILDIRIMLERI: Record<Proje, readonly BildirimKaydi[]> = {
  istoc: ISTOC_BILDIRIMLERI,
  segika: [],
  canli: [],
};

export type KullaniciKaydi = {
  kod: string;
  ad: string;
  eposta: string;
  rol: Rol;
  durum: Sema<'CrmKullaniciDurumu'>;
  /** Kullanıcı ortaksa ortağın kodu. Adı ve e-postası ortak kaydından gelir. */
  ortak_kodu: string | null;
  surum: string;
};

export const ROL_ADLARI: Readonly<Record<Rol, string>> = {
  sahip: 'Sahip',
  muhasebe: 'Muhasebe',
  operasyon: 'Operasyon',
  destek: 'Müşteri desteği',
  'ag-lideri': 'Ağ lideri',
  ortak: 'Ortak',
};

const kullaniciKodu = (no: number) => `KLN-${String(no).padStart(4, '0')}`;
const personel = (no: number, ad: string, eposta: string, rol: Rol): KullaniciKaydi => ({
  kod: kullaniciKodu(no),
  ad,
  eposta,
  rol,
  durum: 'etkin',
  ortak_kodu: null,
  surum: '1',
});
const ortakKullanicisi = (
  no: number,
  ortak_kodu: string,
  rol: Rol,
  durum: KullaniciKaydi['durum'] = 'etkin',
): KullaniciKaydi => ({
  kod: kullaniciKodu(no),
  ad: '',
  eposta: '',
  rol,
  durum,
  ortak_kodu,
  surum: '1',
});

/**
 * Her projenin kullanıcıları ayrıdır. Kullanıcı sınırı yalnız kendi projesinin kullanıcılarını sayar.
 * Yönetim ekibindeki dört kişi iki projede de çalışır. Her projede ayrı kullanıcı satırları vardır.
 * Bu yüzden bir projedeki rol değişikliği öteki projeye geçmez.
 * Segika'nın örnek kodları 5001'den başlar. Böylece iki projenin kodları karışmaz.
 */
export const PROJE_KULLANICILARI: Record<Proje, readonly KullaniciKaydi[]> = {
  istoc: [
    personel(1, 'Murat Bey', 'murat@ornek.test', 'sahip'),
    personel(2, 'Elif Aksoy', 'muhasebe@ornek.test', 'muhasebe'),
    personel(3, 'Kerem Polat', 'operasyon@ornek.test', 'operasyon'),
    ortakKullanicisi(4, 'istoc-cozum-01', 'ortak'),
    ortakKullanicisi(5, 'istoc-cozum-02', 'ortak', 'kapali'),
    ortakKullanicisi(6, 'istoc-cozum-03', 'ag-lideri'),
    ortakKullanicisi(7, 'istoc-cozum-05', 'ortak'),
    personel(8, 'Derya Acar', 'destek@ornek.test', 'destek'),
  ],
  segika: [
    personel(5001, 'Murat Bey', 'murat@ornek.test', 'sahip'),
    personel(5002, 'Elif Aksoy', 'muhasebe@ornek.test', 'muhasebe'),
    personel(5003, 'Kerem Polat', 'operasyon@ornek.test', 'operasyon'),
    ortakKullanicisi(5004, 'segika-cozum-03', 'ag-lideri'),
    ortakKullanicisi(5005, 'segika-cozum-05', 'ortak'),
    personel(5006, 'Derya Acar', 'destek@ornek.test', 'destek'),
  ],
  // Üçüncü örnek projede yalnız yönetim ekibi vardır. Kodlar 8001'den başlar.
  canli: [
    personel(8001, 'Murat Bey', 'murat@ornek.test', 'sahip'),
    personel(8002, 'Elif Aksoy', 'muhasebe@ornek.test', 'muhasebe'),
    personel(8003, 'Kerem Polat', 'operasyon@ornek.test', 'operasyon'),
    personel(8004, 'Derya Acar', 'destek@ornek.test', 'destek'),
  ],
};

export type DenetimEylemi = Sema<'CrmDenetimEylemi'>;

/** Denetim kaydının bir satırı: kim, ne zaman, ne yaptı ve hangi kayıtta. */
export type DenetimKaydi = {
  kod: string;
  zaman: string;
  /** İşlemi yapan kullanıcı: ortağın kodu ya da `personel:` önekiyle e-posta. */
  yapan: string;
  yapan_adi: string;
  eylem: DenetimEylemi;
  cumle: string;
  kayit_kodu: string | null;
  kayit_adi: string | null;
  /** Değişen bilgiler. Yoksa sunucu boş liste gönderir. */
  degisiklikler?: readonly DenetimDegisikligi[];
};

export type DenetimDegisikligi = Sema<'CrmDenetimDegisikligi'>;

export const DENETIM_EYLEM_ADLARI: Readonly<Record<DenetimEylemi, string>> = {
  'kayit-ekleme': 'Kayıt ekleme',
  'kayit-degisikligi': 'Kayıt değişikliği',
  birlestirme: 'Kayıt birleştirme',
  silme: 'Silme ve geri alma',
  'ice-aktarma': 'İçe aktarma',
  'disa-aktarma': 'Dışa aktarma',
  eposta: 'E-posta gönderimi',
  dosya: 'Dosya ekleme ve silme',
  ayar: 'Ayar değişikliği',
  kullanici: 'Kullanıcı ve rol değişikliği',
  odeme: 'Ödeme ve abonelik',
};

/**
 * Yönetim ekibinin geçmiş işlemleri. Ortakların geçmiş işlemleri kayıt geçmişinden türetilir.
 * Her projenin denetim kaydı ayrıdır. Sahip yalnız kendi projesinin işlemlerini görür.
 */
export const PROJE_PERSONEL_DENETIMI: Record<Proje, readonly Omit<DenetimKaydi, 'kod'>[]> = {
  istoc: [
    {
      zaman: '2026-11-03T09:15:00+03:00',
      yapan: 'personel:murat@ornek.test',
      yapan_adi: 'Murat Bey',
      eylem: 'ayar',
      cumle: 'Murat Bey e-posta ayarlarını değiştirdi.',
      kayit_kodu: null,
      kayit_adi: null,
    },
    {
      zaman: '2026-11-17T16:40:00+03:00',
      yapan: 'personel:operasyon@ornek.test',
      yapan_adi: 'Kerem Polat',
      eylem: 'kayit-degisikligi',
      cumle: 'Kerem Polat “Gül Aydın” adlı adayı Seda Özdemir adlı sorumluya atadı.',
      kayit_kodu: 'ADY-0005',
      kayit_adi: 'Gül Aydın',
      degisiklikler: [{ alan: 'Satış temsilcisi', eski: 'Zeynep Doğan', yeni: 'Seda Özdemir' }],
    },
  ],
  segika: [
    {
      zaman: '2026-11-05T11:20:00+03:00',
      yapan: 'personel:murat@ornek.test',
      yapan_adi: 'Murat Bey',
      eylem: 'ayar',
      cumle: 'Murat Bey e-posta ayarlarını değiştirdi.',
      kayit_kodu: null,
      kayit_adi: null,
    },
    {
      zaman: '2026-11-16T10:05:00+03:00',
      yapan: 'personel:muhasebe@ornek.test',
      yapan_adi: 'Elif Aksoy',
      eylem: 'odeme',
      cumle: 'Elif Aksoy 8.000 ₺ tutarındaki ödemeyi onayladı.',
      kayit_kodu: null,
      kayit_adi: null,
    },
  ],
  canli: [],
};

/** Abonelik planı. Ödeme elle alınır: havale ya da EFT. Kart bilgisi tutulmaz. */
export type AbonelikKaydi = Pick<
  Sema<'CrmAbonelik'>,
  'plan_adi' | 'kullanici_siniri' | 'donem' | 'donem_tutari' | 'durum' | 'bitis_tarihi'
>;

export type OdemeBildirimiKaydi = Pick<
  Sema<'CrmAbonelikOdemesi'>,
  'kod' | 'odeme_tarihi' | 'tutar' | 'dekont_no' | 'aciklama' | 'durum' | 'surum'
> & {
  bildiren_adi: string;
  /** Kararı veren kişi ve karar günü. Karar yoksa boştur. */
  karar_veren_adi: string | null;
  karar_tarihi: string | null;
};

/** Her projenin aboneliği ayrıdır: planı, kullanıcı sınırı, dönemi ve bitiş günü. */
export const PROJE_ABONELIKLERI: Record<Proje, AbonelikKaydi> = {
  istoc: {
    plan_adi: 'Ekip',
    kullanici_siniri: 10,
    donem: 'aylik',
    donem_tutari: 4500,
    durum: 'etkin',
    bitis_tarihi: '2026-11-30',
  },
  segika: {
    plan_adi: 'Başlangıç',
    kullanici_siniri: 7,
    donem: 'aylik',
    donem_tutari: 8000,
    durum: 'etkin',
    bitis_tarihi: '2026-12-15',
  },
  canli: {
    plan_adi: 'Deneme',
    kullanici_siniri: 5,
    donem: 'aylik',
    donem_tutari: 0,
    durum: 'deneme',
    bitis_tarihi: '2026-12-18',
  },
};

/** Her projenin ödeme bildirimleri ayrıdır. Dekont numarası projenin içinde tektir. */
export const PROJE_ODEME_BILDIRIMLERI: Record<Proje, readonly OdemeBildirimiKaydi[]> = {
  istoc: [
    {
      kod: 'ODM-0001',
      odeme_tarihi: '2026-10-28',
      tutar: 4500,
      dekont_no: '2026-10-0042',
      aciklama: null,
      durum: 'onaylandi',
      surum: '2',
      bildiren_adi: 'Murat Bey',
      karar_veren_adi: 'Elif Aksoy',
      karar_tarihi: '2026-10-29',
    },
  ],
  segika: [
    {
      kod: 'ODM-5001',
      odeme_tarihi: '2026-11-15',
      tutar: 8000,
      dekont_no: '2026-11-0311',
      aciklama: null,
      durum: 'onaylandi',
      surum: '2',
      bildiren_adi: 'Murat Bey',
      karar_veren_adi: 'Elif Aksoy',
      karar_tarihi: '2026-11-16',
    },
  ],
  canli: [],
};
