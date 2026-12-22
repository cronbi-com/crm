import { Avatar } from 'antd';
import type { EtiketDurumu } from '@/katalog/DurumEtiketi';
import type { MusteriDurumu } from '../sorgular';
import stiller from './telefon.module.css';

/** Müşteri durumu katalogdaki etiket görünümüne eşlenir. Söz her zaman yazılır. */
export const DURUM_ETIKETLERI: Record<MusteriDurumu, EtiketDurumu> = {
  aktif: 'onayli',
  ayrildi: 'kapandi',
  iade: 'iptal',
};

/** Adın ilk iki kelimesinin baş harfleri. Yalnız görsel bir işarettir. */
export function basHarfler(ad: string): string {
  return ad
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((kelime) => kelime.charAt(0).toLocaleUpperCase('tr'))
    .join('');
}

/** Baş harfli yuvarlak. Ad zaten yanında yazılıdır. Ekran okuyucu bunu atlar. */
export function BasHarf({ ad, buyuk = false }: { ad: string; buyuk?: boolean }) {
  return (
    <Avatar
      aria-hidden="true"
      size={buyuk ? 64 : 48}
      className={[stiller.basHarf, buyuk ? stiller.basHarfBuyuk : ''].filter(Boolean).join(' ')}
    >
      {basHarfler(ad)}
    </Avatar>
  );
}
