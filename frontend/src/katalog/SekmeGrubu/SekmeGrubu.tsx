import { Segmented, type SegmentedProps } from 'antd';
import { useRef } from 'react';
import stiller from './sekmeTasarimi.module.css';
import { useSarma } from './useSarma';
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
 * Düğmeler kabına sığmazsa alt satıra geçer. Böylece dar ekranda hiçbir seçenek kesilmez.
 */
export function SekmeGrubu<D extends string | number>({
  blok = false,
  className,
  ai,
  ...ozellikler
}: SekmeGrubuOzellikleri<D>) {
  const kok = useRef<HTMLDivElement>(null);
  const sarili = useSarma(() => kok.current, '.ant-segmented-item-label');
  return (
    <Segmented<D>
      {...ozellikler}
      ref={kok}
      className={className ? `${stiller.grup} ${className}` : stiller.grup}
      data-blok={blok || undefined}
      data-sarili={sarili || undefined}
      {...aiOznitelikleri('sekme-grubu', ai, tanim.ai.eylemler)}
    />
  );
}
