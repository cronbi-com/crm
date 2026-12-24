/**
 * Asistan olaylarının ayrıntılı biçimleri.
 *
 * Bağlantı noktası (`port.ts`) en küçük sözleşmedir. Uyarlayıcılar olaylara ek alan koyar.
 * Ek alanlar isteğe bağlıdır. Bu yüzden her ayrıntılı olay port olayına da uyar.
 * Ekran ek alanı bu dosyadaki koruyucularla okur. Koruyucu tutmazsa ek alan yok sayılır.
 */
import type {
  AsistanAdimOlayi,
  AsistanBittiOlayi,
  AsistanOlayi,
  AsistanSorusu,
  OnerilenSoru,
} from './port';

/** Sorunun kipi. "Ara" kipi asistana gitmez. Ekran sayfaları kendisi arar. */
export type AsistanKipi = 'sor' | 'taslak' | 'islem';

export const ASISTAN_KIPLERI: readonly AsistanKipi[] = ['sor', 'taslak', 'islem'];

/** Kipli soru. Port sorusuna kip ekler. */
export interface KipliSoru extends AsistanSorusu {
  kip: AsistanKipi;
}

/**
 * Kipli öneri. Öneri seçilince kip de seçilir.
 * Sonraki en iyi adım alanları (sözleşme C3) isteğe bağlıdır.
 */
export interface KipliOneri extends OnerilenSoru {
  kip?: AsistanKipi;
  /** Önerinin neden gösterildiğini anlatan tek cümle. */
  neden?: string;
  /** Önerinin sırası. 1 en önemlidir. */
  oncelik?: number;
  /** Öneriyi seçen kuralın kimliği. */
  kaynak?: string;
  /** Varsa öneri bu uygulama içi ekrana gider. Yoksa asistana sorulur. */
  adres?: string;
}

/** Araç çağrısı. Girdisi ve sonucu ekranda listelenir. */
export interface AracAdimiOlayi extends AsistanAdimOlayi {
  sira: number;
  girdi: Readonly<Record<string, string>>;
  sonuc: string;
}

/** Cevabın nasıl üretildiği. `kural` yapay zekâ kullanılmadı demektir. */
export type AsistanUretimi = 'kural' | 'yapay_zeka';

/** Sunucunun üretim adını ekranın adına çevirir. Yeni sunucu `model`, eski sunucu `yapay_zeka` yazar. */
export function uretimAdi(deger: unknown): AsistanUretimi | null {
  if (deger === 'model' || deger === 'yapay_zeka') return 'yapay_zeka';
  return deger === 'kural' ? 'kural' : null;
}

/** Bitti olayı cevabın üretimini ve zamanını taşır. `sonuc` yoksa `tamam` sayılır. */
export interface AyrintiliBittiOlayi extends AsistanBittiOlayi {
  uretim: AsistanUretimi;
  /** `YYYY-AA-GG` biçiminde cevabın veri günü. */
  zaman: string;
}

function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

function metinSozlugu(deger: unknown): deger is Record<string, string> {
  return nesneMi(deger) && Object.values(deger).every((v) => typeof v === 'string');
}

export function kipMi(deger: unknown): deger is AsistanKipi {
  return typeof deger === 'string' && (ASISTAN_KIPLERI as readonly string[]).includes(deger);
}

export function aracAdimiMi(olay: AsistanOlayi): olay is AracAdimiOlayi {
  if (olay.tur !== 'adim') return false;
  const ek = olay as unknown as Record<string, unknown>;
  return typeof ek.sira === 'number' && metinSozlugu(ek.girdi) && typeof ek.sonuc === 'string';
}

export function ayrintiliBittiMi(olay: AsistanOlayi): olay is AyrintiliBittiOlayi {
  if (olay.tur !== 'bitti') return false;
  const ek = olay as unknown as Record<string, unknown>;
  return (ek.uretim === 'kural' || ek.uretim === 'yapay_zeka') && typeof ek.zaman === 'string';
}

export function oneriKipi(oneri: OnerilenSoru): AsistanKipi | undefined {
  const kip = (oneri as KipliOneri).kip;
  return kipMi(kip) ? kip : undefined;
}

export function soruKipi(soru: AsistanSorusu): AsistanKipi {
  const kip = (soru as Partial<KipliSoru>).kip;
  return kipMi(kip) ? kip : 'sor';
}
