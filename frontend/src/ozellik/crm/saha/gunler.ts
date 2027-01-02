/** Randevu ekranının gün kutuları, saatleri ve cümlesi. Bugünü sunucu verir. */
import { tarih, tarihGunu } from '@/uygulama/bicim';

/** Önce bu kadar gün görünür. "Başka gün seçin" iki hafta daha ekler. */
export const ILK_GUN_SAYISI = 6;
export const EK_GUN_SAYISI = 14;

export function gunEkle(gun: string, adet: number): string {
  const an = new Date(`${gun}T00:00:00Z`);
  an.setUTCDate(an.getUTCDate() + adet);
  return an.toISOString().slice(0, 10);
}

/** Gün hafta sonuysa sonraki ilk iş günü. Sunucudaki `ilk_is_gunu` ile aynı kuraldır. */
export function isGunu(gun: string): string {
  const haftaninGunu = new Date(`${gun}T00:00:00Z`).getUTCDay();
  if (haftaninGunu === 6) return gunEkle(gun, 2);
  return haftaninGunu === 0 ? gunEkle(gun, 1) : gun;
}

export interface GunKutusu {
  tarih: string;
  /** Kaç gün sonra. 0 bugün, 1 yarındır. */
  sira: number;
  /** Örnek: "28 Aralık". */
  gun: string;
  /** Örnek: "Pazartesi". */
  gunAdi: string;
}

export function gunKutulari(bugun: string, adet: number): GunKutusu[] {
  return Array.from({ length: adet }, (_, sira) => {
    const gunu = gunEkle(bugun, sira);
    // "28 Aralık 2026 Pazartesi". Kutuda yıl yazmaz, onay cümlesinde yazar.
    const [gun = '', ayAdi = '', , gunAdi = ''] = tarih(gunu).split(' ');
    return { tarih: gunu, sira, gun: `${gun} ${ayAdi}`, gunAdi };
  });
}

export interface TakipGunu extends Omit<GunKutusu, 'sira'> {
  /** `is-gunu`: yarın hafta sonudur. Düğmede "Yarın" yerine günün adı yazar. */
  kimlik: 'yarin' | 'is-gunu' | 'haftaya';
}

/** Tek dokunuşla seçilen iki takip günü. Bugünü ve sonraki iş gününü sunucu verir. */
export function takipGunleri(bugun: string, sonrakiIsGunu: string): TakipGunu[] {
  // Hafta sonunda sayılan hafta da iş gününden başlar. İki düğme aynı günü göstermez.
  const haftaya = gunEkle(isGunu(bugun), 7);
  const yaz = (kimlik: TakipGunu['kimlik'], gunu: string): TakipGunu[] =>
    gunKutulari(gunu, 1).map(({ gun, gunAdi }) => ({ kimlik, tarih: gunu, gun, gunAdi }));
  return [
    ...yaz(sonrakiIsGunu === gunEkle(bugun, 1) ? 'yarin' : 'is-gunu', sonrakiIsGunu),
    ...yaz('haftaya', haftaya),
  ];
}

/** "10:30" → "10.30". Türkçede saat ile dakika nokta ile ayrılır. */
export const saatYaz = (saat: string): string => saat.replace(':', '.');

const BIRLER = ['da', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'];
const ONLAR: Record<number, string> = { 1: 'da', 2: 'de', 3: 'da', 4: 'ta', 5: 'de' };

/** Saatin eki son okunan sayıya uyar: "10.30'da", "13.00'te", "11.00'de". */
export function saatEki(saat: string): string {
  const [saatler = 0, dakika = 0] = saat.split(':').map(Number);
  const okunan = dakika || saatler;
  if (okunan % 10 === 0 && okunan > 0) return ONLAR[okunan / 10] ?? 'da';
  return BIRLER[okunan % 10] ?? 'da';
}

/** "28 Aralık 2026 Pazartesi günü saat 10.30'da ziyaret." */
export function randevuCumlesi(gun: string, saat: string, is: string): string {
  return `${tarihGunu(gun)} saat ${saatYaz(saat)}'${saatEki(saat)} ${is}.`;
}

const dakikasi = (saat: string) => Number(saat.slice(0, 2)) * 60 + Number(saat.slice(3));

/** Dolan saate en yakın boş saatler, saat sırasıyla. */
export function yakinSaatler(saatler: readonly string[], hedef: string, adet = 3): string[] {
  const uzaklik = (s: string) => Math.abs(dakikasi(s) - dakikasi(hedef));
  return [...saatler]
    .sort((x, y) => uzaklik(x) - uzaklik(y))
    .slice(0, adet)
    .sort();
}
