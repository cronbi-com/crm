/**
 * Tasarım sisteminin karar kuralları. Her kural üç parçadır: olay, koşul ve karar.
 * Bileşen biçimini kendisi seçmez. Durumunu buraya verir, ilk uyan kuralın kararını uygular.
 * Kuralların okunur hâli `docs/tasarim/SISTEM.md` dosyasındadır. İki liste bir testle eşlenir.
 */
export interface Kural<Durum, Karar> {
  /** Kuralın kısa adı. Belgede ve testte aynı ad geçer. */
  kimlik: string;
  kosul: (durum: Durum) => boolean;
  karar: Karar;
}

/** İlk uyan kuralın kararı. Her listenin son kuralı koşulsuzdur, bu yüzden karar hep vardır. */
export function kararVer<Durum, Karar>(
  kurallar: readonly Kural<Durum, Karar>[],
  durum: Durum,
): Karar {
  const kural = kurallar.find((aday) => aday.kosul(durum));
  if (!kural) throw new Error('Kural listesinin son kuralı koşulsuz olmalı.');
  return kural.karar;
}

/* Eylem satırı: yan yana duran düğmeler. */

export interface EylemDurumu {
  sayi: number;
  telefonda: boolean;
  /** Bütün adlar kısa mı? Kısa adlı üç düğme telefonda tek satıra sığar. */
  kisa: boolean;
  /** "kayit": kaydın üst kartı. "satir": listedeki kart, görev satırı ya da bölüm. */
  yer: 'kayit' | 'satir';
}

/**
 * - "karo": simge üstte, kısa ad altta. Eşit genişliktedir. Yazı büyüyünce alt satıra iner.
 * - "uclu": kısa adlı üç düğme tek satırdadır.
 * - "esit": düğmeler satırı eşit paylaşır, satırda iki düğme durur.
 * - "dogal": düğme yazısı kadar yer tutar.
 */
export type EylemBicimi = 'yok' | 'karo' | 'uclu' | 'esit' | 'dogal';

export const EYLEM_KURALLARI: readonly Kural<EylemDurumu, EylemBicimi>[] = [
  { kimlik: 'eylem-1', kosul: (d) => d.sayi === 0, karar: 'yok' },
  {
    kimlik: 'eylem-2',
    kosul: (d) => d.telefonda && d.yer === 'kayit' && d.sayi > 1,
    karar: 'karo',
  },
  { kimlik: 'eylem-3', kosul: (d) => d.telefonda && d.sayi === 3 && d.kisa, karar: 'uclu' },
  { kimlik: 'eylem-4', kosul: (d) => d.telefonda, karar: 'esit' },
  { kimlik: 'eylem-5', kosul: () => true, karar: 'dogal' },
];

/* Alt çubuk: sayfanın ana düğmesi ve dönüş yolu. */

export interface CubukDurumu {
  telefonda: boolean;
  /** Sayfanın verisi geldi mi? Bulunamayan kayıtta ana iş yoktur. */
  hazir: boolean;
  /** Sayfanın ana düğmesi var mı? Tek başına duran dönüş düğmesi için çubuk çizilmez. */
  anaVar: boolean;
}

export const CUBUK_KURALLARI: readonly Kural<CubukDurumu, 'goster' | 'yok'>[] = [
  { kimlik: 'cubuk-1', kosul: (d) => !d.telefonda, karar: 'yok' },
  { kimlik: 'cubuk-2', kosul: (d) => !d.hazir, karar: 'yok' },
  { kimlik: 'cubuk-3', kosul: (d) => !d.anaVar, karar: 'yok' },
  { kimlik: 'cubuk-4', kosul: () => true, karar: 'goster' },
];

/* Seçim: kullanıcının listeden bir değer seçmesi. */

export interface SecimDurumu {
  /** Sayısı bilinmeyen liste `null` olur. */
  secenekSayisi: number | null;
}

export const SECIM_KURALLARI: readonly Kural<SecimDurumu, 'aramali' | 'liste'>[] = [
  { kimlik: 'secim-1', kosul: (d) => (d.secenekSayisi ?? 0) > 10, karar: 'aramali' },
  { kimlik: 'secim-2', kosul: () => true, karar: 'liste' },
];

/* Liste araçları: listenin üstündeki seçim ve düğmeler. */

export interface AracDurumu {
  telefonda: boolean;
  /** Arama kutusu dışında satırda duran seçim ve düğme sayısı. */
  sayi: number;
}

export const ARAC_KURALLARI: readonly Kural<AracDurumu, 'karo' | 'dogal'>[] = [
  { kimlik: 'arac-1', kosul: (d) => d.telefonda && d.sayi > 2, karar: 'karo' },
  { kimlik: 'arac-2', kosul: () => true, karar: 'dogal' },
];

/* Alan: formdaki giriş kutusunun genişliği. Genişlik, beklenen yazının boyunu söyler. */

export interface AlanDurumu {
  telefonda: boolean;
  tur: 'sayi' | 'tarih' | 'metin' | 'uzun';
}

export const ALAN_KURALLARI: readonly Kural<AlanDurumu, 'tam' | 'dar' | 'orta'>[] = [
  { kimlik: 'alan-1', kosul: (d) => d.telefonda || d.tur === 'uzun', karar: 'tam' },
  { kimlik: 'alan-2', kosul: (d) => d.tur === 'sayi' || d.tur === 'tarih', karar: 'dar' },
  { kimlik: 'alan-3', kosul: () => true, karar: 'orta' },
];
