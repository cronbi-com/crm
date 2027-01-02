import type { Hareket, TakipOnerileri } from '../sorgular';

/** Müşteriyle yapılan işi anlatan olaylar. Kayıt, atama ve dosya olayı bunlardan değildir. */
const ISLEM_TURLERI: ReadonlySet<Hareket['tur']> = new Set([
  'arama',
  'durum',
  'eposta',
  'toplanti',
  'ziyaret',
]);

/** Sunucu planlanan randevuyu da `durum` olayı yazar. Onu yalnız cümlenin sonu ayırır. */
const PLAN_CUMLESI = / planladı(nız)?\.$/;

/** Bugünü sunucu söyler. Öneri gelmediyse cihazın günü kullanılır. */
const bugun = (oneriler: TakipOnerileri | null) =>
  oneriler?.durumlar.find((x) => x.durum === 'gelmedi')?.tarih ??
  new Date().toLocaleDateString('sv-SE');

/** Yapılmış işler, yeniden eskiye. Planlanan randevu ve ileri tarihli toplantı daha yapılmamıştır. */
export function sonIslemler(
  hareketler: readonly Hareket[],
  oneriler: TakipOnerileri | null,
): Hareket[] {
  const sinir = bugun(oneriler);
  return hareketler.filter(
    (h) => ISLEM_TURLERI.has(h.tur) && !PLAN_CUMLESI.test(h.cumle) && h.tarih.slice(0, 10) <= sinir,
  );
}

/** Müşteriyi arama denemeleri. Arama sonucu sunucuda `durum` ya da `arama` olayıdır. */
export const sonDenemeler = (hareketler: readonly Hareket[], oneriler: TakipOnerileri | null) =>
  sonIslemler(hareketler, oneriler).filter((h) => h.tur === 'arama' || h.tur === 'durum');
