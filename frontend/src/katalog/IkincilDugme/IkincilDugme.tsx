import { Button, type ButtonProps } from 'antd';
import type { Ref } from 'react';
import stiller from './IkincilDugme.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export type IkincilDugmeOzellikleri = Omit<ButtonProps, 'type'> & {
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /** Pencere kapanınca odak bu düğmeye döner. */
  ref?: Ref<HTMLButtonElement | HTMLAnchorElement>;
  /** Yazısız düğme. Kare ve saydamdır. Adını `aria-label` verir. */
  yalnizSimge?: boolean;
};

/** Ana eylem dışındaki eylemler. Yazı fiille biter, örneğin "Tekrar deneyin". */
export function IkincilDugme({
  className,
  ai,
  yalnizSimge = false,
  ...ozellikler
}: IkincilDugmeOzellikleri) {
  return (
    <Button
      {...ozellikler}
      type="default"
      data-yalniz-simge={yalnizSimge || undefined}
      {...aiOznitelikleri('ikincil-dugme', ai, tanim.ai.eylemler)}
      className={[stiller.dugme, className].filter(Boolean).join(' ')}
    />
  );
}
