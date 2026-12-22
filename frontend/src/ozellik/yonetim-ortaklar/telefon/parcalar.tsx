import { Avatar, Badge } from 'antd';
import { useTranslation } from 'react-i18next';
import type { OrtakDurumu } from '../sorgular';
import stiller from './telefon.module.css';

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

/** Etkin ya da pasif. Renk tek başına anlam taşımaz, söz her zaman yazılır. */
export function OrtakDurumRozeti({ durum }: { durum: OrtakDurumu }) {
  const { t } = useTranslation();
  return (
    <Badge
      className={stiller.durumMetni}
      status={durum === 'etkin' ? 'success' : 'default'}
      text={
        durum === 'etkin' ? t('yonetim-ortaklar:durum.etkin') : t('yonetim-ortaklar:durum.pasif')
      }
    />
  );
}
