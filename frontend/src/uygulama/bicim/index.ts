/**
 * Ortak biçimlendiriciler.
 *
 * Bu işlevler yalnız biçim verir. Hesap yapmaz.
 * Tutar, oran ve tarih her zaman sunucudan gelir.
 */

const AY_ADLARI = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
] as const;

const GUN_ADLARI = [
  'Pazar',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
] as const;

const sayiBicimi = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const kurusluSayiBicimi = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export interface TutarSecenekleri {
  /** Kuruşu her zaman iki basamakla gösterir. Varsayılan: yalnız kuruş varsa gösterir. */
  kurusHer?: boolean;
}

/** 12450 → "12.450 ₺", 22068.69 → "22.068,69 ₺". */
export function tutar(deger: number, secenek: TutarSecenekleri = {}): string {
  if (!Number.isFinite(deger)) {
    throw new RangeError('Tutar sayı olmalıdır.');
  }
  const kurusVar = Math.round(Math.abs(deger) * 100) % 100 !== 0;
  const bicim = secenek.kurusHer || kurusVar ? kurusluSayiBicimi : sayiBicimi;
  const metin = bicim.format(Math.abs(deger));
  return `${deger < 0 ? '−' : ''}${metin} ₺`;
}

/** Oran 0 ile 1 arasında gelir. 0.3 → "%30", 0.025 → "%2,5". */
export function yuzde(oran: number): string {
  if (!Number.isFinite(oran)) {
    throw new RangeError('Oran sayı olmalıdır.');
  }
  const deger = Math.round(oran * 10000) / 100;
  return `%${sayiBicimi.format(deger)}`;
}

/** Düz sayı: 132000 → "132.000". */
export function sayi(deger: number): string {
  return sayiBicimi.format(deger);
}

const TARIH_BICIMI = /^(\d{4})-(\d{2})-(\d{2})/;
const AY_BICIMI = /^(\d{4})-(0[1-9]|1[0-2])$/;

function tarihCoz(deger: string | Date): Date {
  if (deger instanceof Date) {
    return deger;
  }
  const eslesme = TARIH_BICIMI.exec(deger);
  if (!eslesme) {
    throw new RangeError(`Tarih YYYY-AA-GG biçiminde olmalıdır: ${deger}`);
  }
  const [, yil, ay, gun] = eslesme;
  return new Date(Number(yil), Number(ay) - 1, Number(gun));
}

/** "2026-11-30" → "30 Kasım 2026 Pazartesi". */
export function tarih(deger: string | Date): string {
  const d = tarihCoz(deger);
  return `${d.getDate()} ${AY_ADLARI[d.getMonth()]} ${d.getFullYear()} ${GUN_ADLARI[d.getDay()]}`;
}

/** "2026-11-30" → "30 Kasım 2026 Pazartesi günü". Cümle içinde kullanılır. */
export function tarihGunu(deger: string | Date): string {
  return `${tarih(deger)} günü`;
}

/** "2026-11" → "Kasım 2026". */
export function ay(deger: string): string {
  const eslesme = AY_BICIMI.exec(deger);
  if (!eslesme) {
    throw new RangeError(`Ay YYYY-AA biçiminde olmalıdır: ${deger}`);
  }
  const [, yil, ayNo] = eslesme;
  return `${AY_ADLARI[Number(ayNo) - 1]} ${yil}`;
}

/** Tarihten adres biçimli ay: 30 Kasım 2026 → "2026-11". */
export function ayAdresi(deger: string | Date): string {
  const d = tarihCoz(deger);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function gecerliAyMi(deger: string): boolean {
  return AY_BICIMI.test(deger);
}

/**
 * Yazılan sayıyı okur. Türkçede nokta binleri, virgül kuruşu ayırır.
 * `50.000` elli bindir. `12.5` gibi üçlü olmayan nokta kuruş ayracı sayılır.
 */
export function sayiyiOku(metin: string | undefined): string {
  const yalin = (metin ?? '').replace(/[^\d.,-]/g, '');
  // `1,234.56` Türkçe yazım değildir. Yanlış sayı okumak yerine geçersiz sayılır.
  if (/,.*\./.test(yalin)) return 'NaN';
  if (yalin.includes(',')) return yalin.replace(/\./g, '').replace(',', '.');
  return /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(yalin) ? yalin.replace(/\./g, '') : yalin;
}

const TELEFON_BICIMI = /^\+?\d{7,15}$/;

/** Telefondan `tel:` bağlantısı kurar. Biçim uymazsa bağlantı kurulmaz. */
export function telefonBaglantisi(telefon: string | null | undefined): string | null {
  if (!telefon) return null;
  const sade = telefon.replace(/[\s().-]/g, '');
  return TELEFON_BICIMI.test(sade) ? `tel:${sade}` : null;
}
