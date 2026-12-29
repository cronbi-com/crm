import { adresEtkinMi } from '@/baglanti/kip';
import { hakedisGorurMu, type Rol } from '@/baglanti/oturum';
import { ADRESLER, adresBul, type AdresTanimi } from '@/uygulama/adresler';

/**
 * Rolüne göre gezinme verisi: hangi rol hangi ekranı menüde görür?
 *
 * Bu bir kolaylıktır, güvenlik önlemi değildir. Yetkiyi sunucu denetler.
 * Adres her rolde açılır. Sunucu yetkisiz isteğe 403 döner.
 * Kabuk menüsü bu listeyi kullanarak yalnız rolün işine yarayan ekranları gösterir.
 *
 * Açık ekranlar (giriş ve hata ekranları) her rolde görünür.
 * Kimlikler `src/uygulama/adresler.ts` tablosundaki kimliklerdir.
 */

const HAKEDIS = ['hakedis-aylar', 'hakedis-ay', 'hakedis-satir'] as const;
const AG = ['ag', 'ag-ortak'] as const;
const MUSTERI = ['musteriler', 'musteri'] as const;
/** `profil` “Hesabım” sayfasıdır. Her rol kendi adını, telefonunu ve parolasını orada değiştirir. */
const GENEL = ['yardim', 'asistan', 'sohbet', 'profil'] as const;
/** Satış takibi (CRM). Ortak kendi kayıtlarını, yönetim ekibi projenin kayıtlarını görür. */
const CRM = [
  'crm-adaylar',
  'crm-aday-yeni',
  'crm-hizli-kayit',
  'crm-aday-ice-aktar',
  'crm-aday',
  'crm-firsatlar',
  'crm-firsat-yeni',
  'crm-firsat',
  'crm-kisiler',
  'crm-kisi-yeni',
  'crm-kisi-ice-aktar',
  'crm-kisi',
  'crm-kurumlar',
  'crm-kurum-yeni',
  'crm-kurum-ice-aktar',
  'crm-kurum',
  'crm-mukerrerler',
  'crm-teklif-yeni',
  'crm-teklif',
  'crm-teklif-duzenle',
  'crm-teklif-kopyala',
  'crm-raporlar',
  'crm-ara',
  'crm-eposta-aday',
  'crm-eposta-firsat',
  'crm-eposta-teklif',
  'crm-gorevler',
  'crm-bildirimler',
  'crm-destek',
  'crm-destek-yeni',
  'crm-destek-rapor',
  'crm-destek-talep',
  // Her kullanıcı kendi e-posta ve takvim hesabını bağlar.
  'crm-baglantilar',
  'crm-baglanti-ornek-onay',
] as const;

/** Ortağın kendi işleri: kazancı, müşterileri, bağlantıları, ödemeleri ve belgeleri. */
const ORTAK_EKRANLARI = [
  'dashboard',
  'bugun',
  ...HAKEDIS,
  ...MUSTERI,
  'baglantilar',
  'odemeler',
  'belgeler',
  ...CRM,
  ...GENEL,
] as const;

/** Yönetim ekibinin ortak ekranları. Ekip bütün ortakların verisini görür. */
const PERSONEL_EKRANLARI = [
  'dashboard',
  'bugun',
  ...HAKEDIS,
  ...AG,
  ...MUSTERI,
  ...CRM,
  ...GENEL,
] as const;

/**
 * Eski "Özet" adresi. Özet artık Dashboard sayfasındadır.
 * Adres yalnız paylaşılmış bağlantılar için durur ve Dashboard sayfasına yönlenir. Menüde yoktur.
 */
const ESKI_OZET = 'yonetim-ozet';

const YONETIM_ORTAKLAR = ['yonetim-ortaklar', 'yonetim-ortak'] as const;

/**
 * Müşteri desteğinin açmadığı CRM ekranları. Bu rol fırsat ve teklif yazamaz, dosyadan kayıt
 * ekleyemez ve satış raporunu göremez.
 */
const DESTEGE_KAPALI: ReadonlySet<string> = new Set([
  'crm-aday-ice-aktar',
  'crm-kisi-ice-aktar',
  'crm-kurum-ice-aktar',
  'crm-firsat-yeni',
  'crm-teklif-yeni',
  'crm-teklif-duzenle',
  'crm-teklif-kopyala',
  'crm-eposta-teklif',
  'crm-raporlar',
]);

export const ROL_ADRESLERI: Readonly<Record<Rol, readonly string[]>> = {
  sahip: [
    ...PERSONEL_EKRANLARI,
    // CRM ayar ekranlarını yalnız işletme sahibi görür.
    'crm-ayarlar',
    'crm-eposta-ayarlari',
    'crm-teklif-kosullari',
    'crm-otomatik-kurallar',
    'crm-yardim-kisileri',
    'crm-ozel-alanlar',
    'crm-urunler',
    'crm-silinenler',
    'crm-kullanicilar',
    'crm-denetim-kaydi',
    'crm-abonelik',
    'crm-destek-hazir-yanitlar',
    ...ADRESLER.filter((a) => a.bolum === 'yonetim' && a.kimlik !== ESKI_OZET).map((a) => a.kimlik),
  ],
  /** Muhasebe: ödeme, vergi, ay kapanışı ve karlılık. Kural tasarımı Sahip'tedir. */
  muhasebe: [
    ...PERSONEL_EKRANLARI,
    'crm-ayarlar',
    // Muhasebe ödeme bildirimini onaylar ya da reddeder.
    'crm-abonelik',
    'yonetim-kararlar',
    'yonetim-ay-kapanisi',
    'yonetim-odemeler',
    'yonetim-vergi',
    ...YONETIM_ORTAKLAR,
    'yonetim-karlilik',
  ],
  /** Operasyon: ortaklar, ortak türleri ve kural denemeleri. Para işleri muhasebededir. */
  operasyon: [
    ...PERSONEL_EKRANLARI,
    // Hazır yanıtları, ürün kataloğunu ve otomatik kuralları işletme sahibi ve operasyon yönetir.
    'crm-destek-hazir-yanitlar',
    'crm-ayarlar',
    'crm-otomatik-kurallar',
    'crm-urunler',
    'crm-silinenler',
    'yonetim-kararlar',
    ...YONETIM_ORTAKLAR,
    'yonetim-turler',
    'yonetim-tur',
    'yonetim-kural-surumu',
    'yonetim-senaryolar',
    'yonetim-senaryo',
  ],
  /** Müşteri desteği: talepler, müşteriler ve görevler. Hakediş ekranlarının hiçbiri yoktur. */
  destek: [
    'dashboard',
    'bugun',
    ...CRM.filter((kimlik) => !DESTEGE_KAPALI.has(kimlik)),
    // Bu rol "Ayarlar" sayfasında yalnız "Hazır yanıtlar" satırını görür.
    'crm-ayarlar',
    'crm-destek-hazir-yanitlar',
    ...GENEL,
  ],
  /** Ağ lideri ortaktır. Ayrıca altındaki ortakları görür. */
  'ag-lideri': [...ORTAK_EKRANLARI, ...AG],
  /** Ortağın altında ortak yoktur. Bu yüzden "Ağım" ekranı görünmez. */
  ortak: ORTAK_EKRANLARI,
};

/**
 * Rol listesinde olmayan adresler. Bu ekranları rol değil, sunucunun ayrı bir izni açar.
 * Yapay zekâ ayarlarını yalnız sistem yöneticisi açar. Sistem yöneticisi bir rol değildir:
 * işletme sahibi sistem yöneticisi olmayabilir. Menü bu öğeyi sunucunun cevabına göre gösterir.
 */
export const SISTEM_YONETICISI_ADRESLERI: readonly string[] = ['crm-yapay-zeka'];

/**
 * Ortağın kendi hakediş kaydını isteyen ekranlar. Kayıt yoksa sunucu bu ekranlara 403 döner.
 * "Dashboard" ve "Bugün" bu listede yoktur. İkisi de kaydı olmayan satışçıya satış işlerini gösterir.
 */
const ORTAK_KAYDI_ISTEYENLER: ReadonlySet<string> = new Set([
  ...HAKEDIS,
  ...AG,
  'musteriler',
  'musteri',
  'baglantilar',
  'odemeler',
  'belgeler',
]);

/** Kullanıcı yalnız satış yapıyor mu? Ortak rolündedir ama hakediş ortağı kaydı yoktur. */
export function yalnizSatisMi(rol: Rol, ortakKodu: string | null): boolean {
  return ortakKodu === null && (rol === 'ortak' || rol === 'ag-lideri');
}

export function ortakKaydiGerekirMi(kimlik: string): boolean {
  return ORTAK_KAYDI_ISTEYENLER.has(kimlik);
}

/**
 * Bu rol açık ekranı göremiyor mu? Hakediş ve ödeme ekranları müşteri desteğine kapalıdır.
 * Adresi elle yazan kullanıcı bağlantı hatası değil, izin cümlesi okur.
 */
export function hakedisEkraniKapaliMi(rol: Rol, kimlik: string): boolean {
  // Eski "Özet" adresi Dashboard sayfasına yönlenir.
  if (hakedisGorurMu(rol) || kimlik === ESKI_OZET) return false;
  return ortakKaydiGerekirMi(kimlik) || adresBul(kimlik)?.bolum === 'yonetim';
}

export function adresGorunurMu(rol: Rol, kimlik: string, yalnizSatis = false): boolean {
  if (!adresEtkinMi(kimlik)) return false;
  if (yalnizSatis && ortakKaydiGerekirMi(kimlik)) return false;
  const adres = ADRESLER.find((a) => a.kimlik === kimlik);
  if (adres?.acik) return true;
  return ROL_ADRESLERI[rol].includes(kimlik);
}

/** Rolün menüde gördüğü adresler. Sıra adres tablosunun sırasıdır. */
export function gorunurAdresler(rol: Rol): AdresTanimi[] {
  return ADRESLER.filter((a) => !a.acik && adresGorunurMu(rol, a.kimlik));
}
