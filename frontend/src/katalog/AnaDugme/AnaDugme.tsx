import { Button, type ButtonProps } from 'antd';
import stiller from './AnaDugme.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { tanim } from './tanim';

export type AnaDugmeOzellikleri = ButtonProps & {
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
};

/**
 * Ekranın tek ana eylemi. Bir ekranda yalnız bir tane olur.
 * Yazı fiille biter, örneğin "Ayı kapatın".
 */
export function AnaDugme({ className, ai, ...ozellikler }: AnaDugmeOzellikleri) {
  return (
    <Button
      {...ozellikler}
      type="primary"
      {...aiOznitelikleri('ana-dugme', ai, tanim.ai.eylemler)}
      className={[stiller.dugme, className].filter(Boolean).join(' ')}
    />
  );
}
