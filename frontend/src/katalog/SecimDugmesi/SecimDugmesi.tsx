import { Button, type ButtonProps } from 'antd';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { CaretDownIcon } from '@/tasarim/simge';
import stiller from './SecimDugmesi.module.css';
import { tanim } from './tanim';

export type SecimDugmesiOzellikleri = Omit<
  ButtonProps,
  'type' | 'icon' | 'iconPlacement' | 'href'
> & {
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
};

/**
 * Seçenek listesini açan düğme. Sondaki aşağı ok, dokununca liste açılacağını gösterir.
 * Liste düğmenin altında değil, kendi penceresinde açılıyorsa `MarkaliSecim` yerine bu kullanılır.
 */
export function SecimDugmesi({ className, ai, ...ozellikler }: SecimDugmesiOzellikleri) {
  return (
    <Button
      aria-haspopup="dialog"
      {...ozellikler}
      type="default"
      icon={<CaretDownIcon aria-hidden size="1em" className={stiller.ok} />}
      iconPlacement="end"
      {...aiOznitelikleri('secim-dugmesi', ai, tanim.ai.eylemler)}
      className={[stiller.dugme, className].filter(Boolean).join(' ')}
    />
  );
}
