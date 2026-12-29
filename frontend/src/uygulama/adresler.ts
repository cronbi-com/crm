/**
 * Uygulamanın tek adres tablosu.
 *
 * Yeni adres yalnız bu dosyaya eklenir.
 * Bu dosya saf veridir ve başka dosya içe aktarmaz.
 * Denetim betikleri ve Playwright testleri bu dosyayı doğrudan okur.
 *
 * Başlık ve soru metni `src/ceviri/tr/<ozellik>.json` dosyasındadır:
 * `rotalar.<kimlik>.baslik` ve `rotalar.<kimlik>.soru` anahtarları.
 */

export const OZELLIKLER = [
  'bugun',
  'hakedis',
  'ag',
  'musteriler',
  'baglantilar',
  'odemeler',
  'belgeler',
  'profil',
  'yardim',
  'giris',
  'hata',
  'yonetim-ozet',
  'yonetim-kararlar',
  'yonetim-ay-kapanisi',
  'yonetim-odemeler',
  'yonetim-vergi',
  'yonetim-ortaklar',
  'yonetim-turler',
  'yonetim-senaryolar',
  'yonetim-karlilik',
  'asistan',
  'crm',
  'sohbet',
] as const;

export type OzellikAdi = (typeof OZELLIKLER)[number];

export type AdresBolumu = 'ortak' | 'yonetim' | 'genel';

export interface AdresTanimi {
  /** Sabit kimlik. Çeviri anahtarında ve testlerde kullanılır. */
  kimlik: string;
  /** TanStack Router yolu. Parametre `$ad` biçimindedir. */
  yol: string;
  /** Sayfayı çizen özellik klasörü: `src/ozellik/<ozellik>/index.tsx`. */
  ozellik: OzellikAdi;
  bolum: AdresBolumu;
  /** Testlerde açılan örnek adres. */
  ornekYol: string;
  /** Giriş gerektirmeyen adres mi? */
  acik?: boolean;
  /**
   * Masaüstünün üst çubuğundaki ay seçimi bu ekranda neyi değiştirir?
   * - `sayfa`: Adresin kendi ayı vardır. Seçim o ayın sayfasını açar.
   * - `kapsam`: Ekran seçili ayı kendisi okur. Asistan soruları o aya göre cevaplar.
   * Değer yoksa ekran seçili ayı kullanmaz ve üst çubuk ay seçimini çizmez.
   */
  aySecimi?: 'sayfa' | 'kapsam';
}

export const ADRESLER: readonly AdresTanimi[] = [
  // Her rolün iki ana sayfası. Menüde ilk öğe "Dashboard", ikinci öğe "Bugün" olur.
  // İki sayfa aynı özelliktedir: `src/ozellik/bugun`.
  {
    kimlik: 'dashboard',
    yol: '/dashboard',
    ozellik: 'bugun',
    bolum: 'ortak',
    ornekYol: '/dashboard',
  },
  // Ortağın adresleri
  { kimlik: 'bugun', yol: '/', ozellik: 'bugun', bolum: 'ortak', ornekYol: '/' },
  {
    kimlik: 'hakedis-aylar',
    yol: '/hakedis',
    ozellik: 'hakedis',
    bolum: 'ortak',
    ornekYol: '/hakedis',
  },
  {
    kimlik: 'hakedis-ay',
    yol: '/hakedis/$ay',
    ozellik: 'hakedis',
    bolum: 'ortak',
    ornekYol: '/hakedis/2026-11',
    aySecimi: 'sayfa',
  },
  {
    kimlik: 'hakedis-satir',
    yol: '/hakedis/$ay/satir/$no',
    ozellik: 'hakedis',
    bolum: 'ortak',
    ornekYol: '/hakedis/2026-11/satir/1',
  },
  {
    kimlik: 'musteriler',
    yol: '/musteriler',
    ozellik: 'musteriler',
    bolum: 'ortak',
    ornekYol: '/musteriler',
  },
  {
    kimlik: 'musteri',
    yol: '/musteriler/$musteriKodu',
    ozellik: 'musteriler',
    bolum: 'ortak',
    ornekYol: '/musteriler/IST-0001',
  },
  { kimlik: 'ag', yol: '/ag', ozellik: 'ag', bolum: 'ortak', ornekYol: '/ag' },
  {
    kimlik: 'ag-ortak',
    yol: '/ag/$ortakKodu',
    ozellik: 'ag',
    bolum: 'ortak',
    ornekYol: '/ag/istoc-cozum-02',
  },
  {
    kimlik: 'baglantilar',
    yol: '/baglantilar',
    ozellik: 'baglantilar',
    bolum: 'ortak',
    ornekYol: '/baglantilar',
  },
  {
    kimlik: 'odemeler',
    yol: '/odemeler',
    ozellik: 'odemeler',
    bolum: 'ortak',
    ornekYol: '/odemeler',
  },
  {
    kimlik: 'belgeler',
    yol: '/belgeler',
    ozellik: 'belgeler',
    bolum: 'ortak',
    ornekYol: '/belgeler',
  },
  // Satış takibi (CRM) adresleri
  {
    kimlik: 'crm-adaylar',
    yol: '/crm/adaylar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/adaylar',
  },
  {
    kimlik: 'crm-aday-yeni',
    yol: '/crm/adaylar/yeni',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/adaylar/yeni',
  },
  {
    kimlik: 'crm-hizli-kayit',
    yol: '/crm/hizli-kayit',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/hizli-kayit',
  },
  {
    kimlik: 'crm-aday-ice-aktar',
    yol: '/crm/adaylar/ice-aktar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/adaylar/ice-aktar',
  },
  {
    kimlik: 'crm-aday',
    yol: '/crm/adaylar/$adayKodu',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/adaylar/ADY-0001',
  },
  {
    kimlik: 'crm-firsatlar',
    yol: '/crm/firsatlar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/firsatlar',
  },
  {
    kimlik: 'crm-firsat-yeni',
    yol: '/crm/firsatlar/yeni',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/firsatlar/yeni',
  },
  {
    kimlik: 'crm-firsat',
    yol: '/crm/firsatlar/$firsatKodu',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/firsatlar/FRS-0001',
  },
  {
    kimlik: 'crm-kisiler',
    yol: '/crm/kisiler',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/kisiler',
  },
  {
    kimlik: 'crm-kisi-yeni',
    yol: '/crm/kisiler/yeni',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/kisiler/yeni',
  },
  {
    kimlik: 'crm-kisi-ice-aktar',
    yol: '/crm/kisiler/ice-aktar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/kisiler/ice-aktar',
  },
  {
    kimlik: 'crm-kisi',
    yol: '/crm/kisiler/$kisiKodu',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/kisiler/KSI-0001',
  },
  {
    kimlik: 'crm-kurumlar',
    yol: '/crm/kurumlar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/kurumlar',
  },
  {
    kimlik: 'crm-kurum-yeni',
    yol: '/crm/kurumlar/yeni',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/kurumlar/yeni',
  },
  {
    kimlik: 'crm-kurum-ice-aktar',
    yol: '/crm/kurumlar/ice-aktar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/kurumlar/ice-aktar',
  },
  {
    kimlik: 'crm-kurum',
    yol: '/crm/kurumlar/$kurumKodu',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/kurumlar/KRM-0001',
  },
  {
    kimlik: 'crm-mukerrerler',
    yol: '/crm/mukerrerler',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/mukerrerler',
  },
  {
    kimlik: 'crm-teklif-yeni',
    yol: '/crm/firsatlar/$firsatKodu/teklif',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/firsatlar/FRS-0001/teklif',
  },
  {
    kimlik: 'crm-teklif',
    yol: '/crm/teklifler/$teklifKodu',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/teklifler/TKL-0001',
  },
  {
    kimlik: 'crm-teklif-duzenle',
    yol: '/crm/teklifler/$teklifKodu/duzenle',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/teklifler/TKL-0001/duzenle',
  },
  {
    kimlik: 'crm-teklif-kopyala',
    yol: '/crm/teklifler/$teklifKodu/kopyala',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/teklifler/TKL-0001/kopyala',
  },
  {
    kimlik: 'crm-raporlar',
    yol: '/crm/raporlar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/raporlar',
  },
  {
    kimlik: 'crm-eposta-aday',
    yol: '/crm/adaylar/$adayKodu/eposta',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/adaylar/ADY-0001/eposta',
  },
  {
    kimlik: 'crm-eposta-firsat',
    yol: '/crm/firsatlar/$firsatKodu/eposta',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/firsatlar/FRS-0001/eposta',
  },
  {
    kimlik: 'crm-eposta-teklif',
    yol: '/crm/teklifler/$teklifKodu/eposta',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/teklifler/TKL-0001/eposta',
  },
  {
    kimlik: 'crm-eposta-ayarlari',
    yol: '/crm/ayarlar/eposta',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/eposta',
  },
  {
    kimlik: 'crm-teklif-kosullari',
    yol: '/crm/ayarlar/teklif-kosullari',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/teklif-kosullari',
  },
  {
    kimlik: 'crm-otomatik-kurallar',
    yol: '/crm/ayarlar/otomatik-kurallar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/otomatik-kurallar',
  },
  {
    kimlik: 'crm-yardim-kisileri',
    yol: '/crm/ayarlar/yardim-kisileri',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/yardim-kisileri',
  },
  // Bütün CRM ayarlarının tek kapısı. Menüde yalnız bu ayar adresi yer alır.
  {
    kimlik: 'crm-ayarlar',
    yol: '/crm/ayarlar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar',
  },
  {
    kimlik: 'crm-ozel-alanlar',
    yol: '/crm/ayarlar/ozel-alanlar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/ozel-alanlar',
  },
  {
    kimlik: 'crm-urunler',
    yol: '/crm/ayarlar/urunler',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/urunler',
  },
  {
    kimlik: 'crm-kullanicilar',
    yol: '/crm/ayarlar/kullanicilar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/kullanicilar',
  },
  {
    kimlik: 'crm-silinenler',
    yol: '/crm/ayarlar/silinen-kayitlar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/silinen-kayitlar',
  },
  {
    kimlik: 'crm-denetim-kaydi',
    yol: '/crm/ayarlar/denetim-kaydi',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/denetim-kaydi',
  },
  {
    kimlik: 'crm-abonelik',
    yol: '/crm/ayarlar/abonelik',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/abonelik',
  },
  // Her kullanıcının kendi e-posta ve takvim bağlantıları.
  {
    kimlik: 'crm-baglantilar',
    yol: '/crm/ayarlar/baglantilar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/baglantilar',
  },
  // Yapay zekâ sağlayıcıları ve anahtarları. Ekranı yalnız sistem yöneticisi açar.
  {
    kimlik: 'crm-yapay-zeka',
    yol: '/crm/ayarlar/yapay-zeka',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/yapay-zeka',
  },
  // Örnek izin sayfası. Yalnız örnek veride açılır. Gerçek sunucuda sağlayıcının sayfası açılır.
  {
    kimlik: 'crm-baglanti-ornek-onay',
    yol: '/crm/ayarlar/baglantilar/ornek-onay',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/baglantilar/ornek-onay?tur=gmail',
  },
  {
    kimlik: 'crm-ara',
    yol: '/crm/ara',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ara',
  },
  // Destek talepleri. Kimlikler `crm-destek` ile başlar.
  {
    kimlik: 'crm-destek',
    yol: '/crm/destek',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/destek',
  },
  {
    kimlik: 'crm-destek-yeni',
    yol: '/crm/destek/yeni',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/destek/yeni',
  },
  {
    kimlik: 'crm-destek-rapor',
    yol: '/crm/destek/rapor',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/destek/rapor',
  },
  {
    kimlik: 'crm-destek-talep',
    yol: '/crm/destek/$talepKodu',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/destek/TLP-0001',
  },
  {
    kimlik: 'crm-destek-hazir-yanitlar',
    yol: '/crm/ayarlar/hazir-yanitlar',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/ayarlar/hazir-yanitlar',
  },
  {
    kimlik: 'crm-bildirimler',
    yol: '/crm/bildirimler',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/bildirimler',
  },
  {
    kimlik: 'crm-gorevler',
    yol: '/crm/gorevler',
    ozellik: 'crm',
    bolum: 'ortak',
    ornekYol: '/crm/gorevler',
  },
  { kimlik: 'profil', yol: '/profil', ozellik: 'profil', bolum: 'ortak', ornekYol: '/profil' },
  { kimlik: 'yardim', yol: '/yardim', ozellik: 'yardim', bolum: 'genel', ornekYol: '/yardim' },
  {
    kimlik: 'asistan',
    yol: '/asistan',
    ozellik: 'asistan',
    bolum: 'genel',
    ornekYol: '/asistan',
    aySecimi: 'kapsam',
  },
  { kimlik: 'sohbet', yol: '/sohbet', ozellik: 'sohbet', bolum: 'genel', ornekYol: '/sohbet' },

  // Murat Bey'in (Sahip) adresleri
  {
    kimlik: 'yonetim-ozet',
    yol: '/yonetim',
    ozellik: 'yonetim-ozet',
    bolum: 'yonetim',
    ornekYol: '/yonetim',
  },
  {
    kimlik: 'yonetim-kararlar',
    yol: '/yonetim/kararlar',
    ozellik: 'yonetim-kararlar',
    bolum: 'yonetim',
    ornekYol: '/yonetim/kararlar',
  },
  {
    kimlik: 'yonetim-ay-kapanisi',
    yol: '/yonetim/ay-kapanisi/$ay',
    ozellik: 'yonetim-ay-kapanisi',
    bolum: 'yonetim',
    ornekYol: '/yonetim/ay-kapanisi/2026-11',
    aySecimi: 'sayfa',
  },
  {
    kimlik: 'yonetim-ortaklar',
    yol: '/yonetim/ortaklar',
    ozellik: 'yonetim-ortaklar',
    bolum: 'yonetim',
    ornekYol: '/yonetim/ortaklar',
  },
  {
    kimlik: 'yonetim-ortak',
    yol: '/yonetim/ortaklar/$ortakKodu',
    ozellik: 'yonetim-ortaklar',
    bolum: 'yonetim',
    ornekYol: '/yonetim/ortaklar/istoc-cozum-01',
  },
  {
    kimlik: 'yonetim-turler',
    yol: '/yonetim/turler',
    ozellik: 'yonetim-turler',
    bolum: 'yonetim',
    ornekYol: '/yonetim/turler',
  },
  {
    kimlik: 'yonetim-tur',
    yol: '/yonetim/turler/$tur',
    ozellik: 'yonetim-turler',
    bolum: 'yonetim',
    ornekYol: '/yonetim/turler/cozum-ortagi',
  },
  {
    kimlik: 'yonetim-kural-surumu',
    yol: '/yonetim/turler/$tur/kurallar/$surum',
    ozellik: 'yonetim-turler',
    bolum: 'yonetim',
    ornekYol: '/yonetim/turler/cozum-ortagi/kurallar/1',
  },
  {
    kimlik: 'yonetim-senaryolar',
    yol: '/yonetim/senaryolar',
    ozellik: 'yonetim-senaryolar',
    bolum: 'yonetim',
    ornekYol: '/yonetim/senaryolar',
  },
  {
    kimlik: 'yonetim-senaryo',
    yol: '/yonetim/senaryolar/$no',
    ozellik: 'yonetim-senaryolar',
    bolum: 'yonetim',
    ornekYol: '/yonetim/senaryolar/S-0001',
  },
  {
    kimlik: 'yonetim-odemeler',
    yol: '/yonetim/odemeler',
    ozellik: 'yonetim-odemeler',
    bolum: 'yonetim',
    ornekYol: '/yonetim/odemeler',
  },
  {
    kimlik: 'yonetim-karlilik',
    yol: '/yonetim/karlilik',
    ozellik: 'yonetim-karlilik',
    bolum: 'yonetim',
    ornekYol: '/yonetim/karlilik',
  },
  {
    kimlik: 'yonetim-vergi',
    yol: '/yonetim/vergi',
    ozellik: 'yonetim-vergi',
    bolum: 'yonetim',
    ornekYol: '/yonetim/vergi',
  },

  // Genel adresler
  // Müşterinin oturum açmadan gördüğü teklif. Adreste yalnız opak belirteç vardır.
  {
    kimlik: 'crm-teklif-baglantisi',
    yol: '/teklif/$belirtec',
    ozellik: 'crm',
    bolum: 'genel',
    ornekYol: '/teklif/ornek-belirtec-0123456789abcdefghijkl',
    acik: true,
  },
  {
    // Paketli teklifin e-postasındaki düğme bu adresi açar.
    kimlik: 'crm-teklif-secimi',
    yol: '/teklif/$belirtec/onay',
    ozellik: 'crm',
    bolum: 'genel',
    ornekYol: '/teklif/ornek-belirtec-0123456789abcdefghijkl/onay',
    acik: true,
  },
  {
    kimlik: 'giris',
    yol: '/giris',
    ozellik: 'giris',
    bolum: 'genel',
    ornekYol: '/giris',
    acik: true,
  },
  {
    kimlik: 'hata-403',
    yol: '/yetki-yok',
    ozellik: 'hata',
    bolum: 'genel',
    ornekYol: '/yetki-yok',
    acik: true,
  },
  {
    kimlik: 'hata-500',
    yol: '/sorun',
    ozellik: 'hata',
    bolum: 'genel',
    ornekYol: '/sorun',
    acik: true,
  },
  {
    kimlik: 'hata-cevrimdisi',
    yol: '/baglanti-yok',
    ozellik: 'hata',
    bolum: 'genel',
    ornekYol: '/baglanti-yok',
    acik: true,
  },
];

/** Bulunamayan adres (404). Router'ın bulunamadı ekranı bu kimliği kullanır. */
export const BULUNAMADI_KIMLIGI = 'hata-404';
export const BULUNAMADI_ORNEK_YOLU = '/boyle-bir-sayfa-yok';

/** Ay parametresi biçimi: `2026-11`. */
export const AY_BICIMI = /^\d{4}-(0[1-9]|1[0-2])$/;

export function adresBul(kimlik: string): AdresTanimi | undefined {
  return ADRESLER.find((adres) => adres.kimlik === kimlik);
}

/**
 * "Süren işler" şeridi bu ekranda görünür mü? Şerit ay kapanışı, senaryo ve aktarım işlerini gösterir.
 * Bu işler yönetim ve muhasebe sayfalarının işidir. Satış takibi ve ortak sayfalarında şerit yoktur.
 */
export function surenIslerGorunurMu(kimlik: string | null): boolean {
  return kimlik !== null && adresBul(kimlik)?.bolum === 'yonetim';
}
