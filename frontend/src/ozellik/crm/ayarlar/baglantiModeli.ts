/**
 * "Hesap bağlantıları" ekranının saf yardımcıları. Burada ağ isteği ve durum yoktur.
 */
import type { TFunction } from 'i18next';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import type { BaglantiDurumu, BaglantiTuru } from '../sorgular';

/** Bağlantılar ekranının uygulama içindeki yolu. Örnek izin sayfası buraya döner. */
export const BAGLANTILAR_YOLU = '/crm/ayarlar/baglantilar';

/** Kartın tek eylemi. Kurulmamış bağlantıda eylem yoktur. */
export type BaglantiEylemi = 'bagla' | 'yeniden-bagla' | 'kaldir';

export const DURUM_EYLEMI: Readonly<Record<BaglantiDurumu, BaglantiEylemi | null>> = {
  kurulmadi: null,
  'bagli-degil': 'bagla',
  bagli: 'kaldir',
  hata: 'yeniden-bagla',
};

export const DURUM_ETIKETI: Readonly<Record<BaglantiDurumu, EtiketDurumu>> = {
  kurulmadi: 'kurulmadi',
  'bagli-degil': 'bagli-degil',
  bagli: 'onayli',
  hata: 'uyari',
};

export function durumAdi(t: TFunction, durum: BaglantiDurumu): string {
  switch (durum) {
    case 'kurulmadi':
      return t('crm:baglanti.durum.kurulmadi');
    case 'bagli-degil':
      return t('crm:baglanti.durum.bagliDegil');
    case 'bagli':
      return t('crm:baglanti.durum.bagli');
    case 'hata':
      return t('crm:baglanti.durum.hata');
  }
}

/** Bağlantılar ekranda hesabın sahibi olan şirkete göre gruplanır. Kullanıcı kendi hesabını böyle bulur. */
export const SAGLAYICILAR: ReadonlyArray<{
  kimlik: 'google' | 'microsoft';
  ad: string;
  turler: readonly BaglantiTuru[];
}> = [
  { kimlik: 'google', ad: 'Google', turler: ['gmail', 'google-takvim', 'google-kisiler'] },
  {
    kimlik: 'microsoft',
    ad: 'Microsoft',
    turler: ['outlook', 'microsoft-takvim', 'microsoft-kisiler'],
  },
];

/** İzin sayfasından dönüşün sonuçları. Sunucu sonucu adrese yazar. */
const DONUS_SONUCLARI = [
  'tamam',
  'izin-verilmedi',
  'izin-eksik',
  'yonetici-onayi',
  'baglanamadi',
] as const;
export type DonusSonucu = (typeof DONUS_SONUCLARI)[number];

/** Adresteki dönüş sonucunu okur. Tanınmayan değer yok sayılır. */
export function donusuOku(
  arama: Record<string, unknown>,
): { sonuc: DonusSonucu; tur: string } | null {
  const sonuc = DONUS_SONUCLARI.find((x) => x === arama.baglanti_sonucu);
  return sonuc && typeof arama.tur === 'string' ? { sonuc, tur: arama.tur } : null;
}

/** Rehber bu süreden eskiyse kişiler ekranı açılınca yeniden eşitlenir. */
export const REHBER_TAZELIGI = 10 * 60_000;

export type YetkiAdresi =
  { tur: 'ic'; yol: string; arama: Record<string, string> } | { tur: 'dis'; adres: string };

/**
 * Sunucunun verdiği yetki adresini çözer.
 * Tek eğik çizgiyle başlayan adres uygulamanın içindeki sayfadır. Örnek veride böyledir.
 * Öteki adres sağlayıcının sayfasıdır ve yalnız `https:` ile açılır.
 * Yerel geliştirme sunucusu için `http://localhost` da kabul edilir. Başka adres açılmaz.
 */
export function yetkiAdresiniCoz(adres: string): YetkiAdresi | null {
  if (/^\/(?![/\\])/.test(adres)) {
    const cozulen = new URL(adres, 'http://ornek.invalid');
    return {
      tur: 'ic',
      yol: cozulen.pathname,
      arama: Object.fromEntries(cozulen.searchParams),
    };
  }
  let cozulen: URL;
  try {
    cozulen = new URL(adres);
  } catch {
    return null;
  }
  const yerel = cozulen.protocol === 'http:' && cozulen.hostname === 'localhost';
  return cozulen.protocol === 'https:' || yerel ? { tur: 'dis', adres: cozulen.href } : null;
}

/** Süren eşitlemenin sonucu bu aralıkla sorulur. İlk eşitleme uzun sürebilir. */
export const SORMA_ARALIGI = 4000;
export const BEKLEME_SINIRI = 3 * 60_000;
