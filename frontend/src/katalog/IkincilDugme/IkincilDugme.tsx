import { Button, type ButtonProps } from 'antd';
import stiller from './IkincilDugme.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export type IkincilDugmeOzellikleri = Omit<ButtonProps, 'type'> & {
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
};

/** Ana eylem dışındaki eylemler. Yazı fiille biter, örneğin "Tekrar deneyin". */
export function IkincilDugme({ className, ai, ...ozellikler }: IkincilDugmeOzellikleri) {
  return (
    <Button
      {...ozellikler}
      type="default"
      {...aiOznitelikleri('ikincil-dugme', ai, tanim.ai.eylemler)}
      className={[stiller.dugme, className].filter(Boolean).join(' ')}
    />
  );
}
