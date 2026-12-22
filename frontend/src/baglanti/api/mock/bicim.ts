/**
 * Örnek API'nin cümle ve tarih yardımcıları.
 *
 * Gerçek sunucu cümleleri kendisi üretir. Örnek API de aynı işi burada yapar.
 * Ekranlar bu dosyayı kullanmaz. Ekranlar `@/uygulama/bicim` kullanır.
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
];

const tutarBicimi = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function tutarMetni(sayi: number): string {
  return `${tutarBicimi.format(sayi)} ₺`;
}

const GUN_ADLARI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const tamTutarBicimi = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });

/** Tutarı kuruşa yuvarlar. */
export function kurus(sayi: number): number {
  return Math.round((sayi + Number.EPSILON) * 100) / 100;
}

/** Tam tutarı kuruşsuz yazar: "30.000 ₺". Kuruşlu tutarı iki haneyle yazar: "3.310,30 ₺". */
export function kurussuzTutarMetni(sayi: number): string {
  const k = kurus(sayi);
  return Number.isInteger(k) ? `${tamTutarBicimi.format(k)} ₺` : tutarMetni(k);
}

/** "2024-05-08" tarihini "8 Mayıs 2024 Çarşamba" biçiminde yazar. */
export function haftaGunluTarih(iso: string): string {
  const [yil = 0, ay = 1, gun = 1] = iso.split('-').map(Number);
  const haftaGunu = new Date(Date.UTC(yil, ay - 1, gun)).getUTCDay();
  return `${gun} ${AY_ADLARI[ay - 1]} ${yil} ${GUN_ADLARI[haftaGunu]}`;
}

export function ayMetni(ay: string): string {
  const [yil, no] = ay.split('-').map(Number);
  return `${AY_ADLARI[(no ?? 1) - 1]} ${yil}`;
}

export function ayEkle(ay: string, n: number): string {
  const [yil = 0, no = 1] = ay.split('-').map(Number);
  const t = yil * 12 + (no - 1) + n;
  return `${String(Math.floor(t / 12)).padStart(4, '0')}-${String((t % 12) + 1).padStart(2, '0')}`;
}

export function ayinSonGunu(ay: string): string {
  const [yil = 0, no = 1] = ay.split('-').map(Number);
  const gun = new Date(Date.UTC(yil, no, 0)).getUTCDate();
  return `${ay}-${String(gun).padStart(2, '0')}`;
}

/** Bir ayın hakedişi sonraki ayın son günü ödenir. */
export function odemeTarihi(ay: string): string {
  return ayinSonGunu(ayEkle(ay, 1));
}

export const AY_DESENI = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
