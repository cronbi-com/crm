import { Segmented, type SegmentedProps } from 'antd';
import stiller from './sekmeTasarimi.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export type SekmeGrubuOzellikleri<D extends string | number> = Omit<
  SegmentedProps<D>,
  'className' | 'block' | 'size' | 'shape'
> & {
  /** Doğruysa grup kabın tam genişliğini kaplar ve düğmeler eşit paylaşır. */
  blok?: boolean;
  className?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
};

/**
 * Ana seçim grubu. Uygulamadaki bütün seçim ve süzgeç grupları bu parçadır.
 * Tasarım `sekmeTasarimi.module.css` dosyasından gelir. Özellikler stil vermez.
 */
export function SekmeGrubu<D extends string | number>({
  blok = false,
  className,
  ai,
  ...ozellikler
}: SekmeGrubuOzellikleri<D>) {
  return (
    <Segmented<D>
      {...ozellikler}
      className={className ? `${stiller.grup} ${className}` : stiller.grup}
      data-blok={blok || undefined}
      {...aiOznitelikleri('sekme-grubu', ai, tanim.ai.eylemler)}
    />
  );
}
