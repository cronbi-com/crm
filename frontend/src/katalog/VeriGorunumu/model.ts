import type { ReactNode } from 'react';
import type { AiBaglami, AiEylemTuru } from '@/katalog/ai';

/** Sütundaki içeriğin türü. En az genişliği ve hizayı belirler. */
export type SutunTuru = 'metin' | 'tutar' | 'tarih' | 'kimlik' | 'durum' | 'aciklama';

/** Sütunun sıralaması. Sıralamayı liste sahibi yapar. Tablo yalnız durumu gösterir. */
export interface SutunSiralamasi {
  yon: 'artan' | 'azalan' | null;
  /** Düğmeye basınca ne olacağını söyleyen cümle. */
  aciklama: string;
  sec: () => void;
}

export interface VeriSutunu<T> {
  anahtar: string;
  baslik: string;
  deger: (satir: T) => ReactNode;
  tur?: SutunTuru;
  /** rem cinsinden en az genişlik. Verilmezse türe göre seçilir. */
  enAzGenislik?: number;
  /** Verilirse başlık bir sıralama düğmesi olur. Verilmezse başlık düz yazıdır. */
  siralama?: SutunSiralamasi;
  /** Başlığın yanındaki eylem. Örneğin sütunun filtre düğmesi. */
  baslikEylemi?: ReactNode;
  /**
   * Hücrenin kendi bağlantısı. Örneğin `tel:`, `mailto:` ya da uygulamanın bir sayfası. `null` dönerse değer düz yazıdır.
   * Telefon listesinde bağlantı satırın altında ayrı durur. Satırın kendi bağlantısına karışmaz.
   */
  baglanti?: (satir: T) => string | null;
  /** Telefonda satırın başlığı olur. Masaüstünde bağlantı hücresi olur. */
  birincil?: boolean;
}

/** Satırların seçimi. Seçimi liste sahibi tutar. Tablo ve satır listesi yalnız kutuları çizer. */
export interface VeriSecimi<T> {
  seciliMi: (satir: T) => boolean;
  /** Satırın kutusunun adı. Ekran okuyucu okur. */
  etiket: (satir: T) => string;
  degistir: (satir: T, secili: boolean) => void;
  /** Ekrandaki bütün satırları seçen kutu. Masaüstünde tablonun başlığındadır. */
  hepsi: {
    etiket: string;
    durum: 'yok' | 'bazi' | 'hepsi';
    degistir: (secili: boolean) => void;
  };
}

/** Satır listesi ve tablo aynı modeli kullanır. */
export interface VeriModeli<T> {
  sutunlar: VeriSutunu<T>[];
  satirlar: T[];
  satirAnahtari: (satir: T) => string;
  /** Satırın açtığı adres. Adresi olmayan satır bağlantı olmaz. */
  satirBaglantisi?: (satir: T) => string | undefined;
  /**
   * Satırın düğmeleri. Örneğin düzenleme ve silme. Tabloda sağda sabit durur, yana kaysa da görünür.
   * Satır listesinde bağlantının dışındadır. Düğmeye basmak satırın sayfasını açmaz.
   */
  satirEylemleri?: { baslik: string; ciz: (satir: T) => ReactNode } | undefined;
  /** Verilirse her satırın başında bir seçim kutusu durur. */
  secim?: VeriSecimi<T>;
}

/** Her satır ayrı bir kayıttır. Satırın varsayılan AI eylemleri üçlü çubuktur. */
export const SATIR_AI_EYLEMLERI: readonly AiEylemTuru[] = ['acikla', 'sor', 'rapor'];

/** Satırın AI bağlamını veren işlev. Bağlam yoksa satır AI eylemi sunmaz. */
export type SatirAi<T> = (satir: T) => AiBaglami | undefined;

/**
 * İçerik türüne göre okunur en az genişlik (rem).
 * Tarih "30 Kasım 2026 Pazartesi" sığacak kadar geniştir.
 * Açıklama sütunu kalan alanı alır. Bu yüzden yalnız okunur bir alt sınırı vardır.
 */
export const TUR_GENISLIGI: Record<SutunTuru, number> = {
  metin: 10,
  tutar: 9,
  tarih: 14,
  kimlik: 12,
  durum: 8,
  aciklama: 16,
};

export function enAzGenislik<T>(sutun: VeriSutunu<T>): string {
  const rem = sutun.enAzGenislik ?? TUR_GENISLIGI[sutun.tur ?? 'metin'];
  return `${rem}rem`;
}

/** Birincil sütunu bulur. İşaretli sütun yoksa ilk sütunu seçer. */
export function birincilSutun<T>(sutunlar: VeriSutunu<T>[]): VeriSutunu<T> | undefined {
  return sutunlar.find((s) => s.birincil) ?? sutunlar[0];
}
