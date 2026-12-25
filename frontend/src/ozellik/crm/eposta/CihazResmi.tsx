import { DeviceMobileIcon, DeviceTabletIcon, LaptopIcon, type Simge } from '@/tasarim/simge';
import ortak from '../ortak/crm.module.css';
import stiller from './eposta.module.css';
import type { Cihaz, Yon } from './cihazlar';

const RESIMLER: Record<Cihaz, Simge> = {
  telefon: DeviceMobileIcon,
  tablet: DeviceTabletIcon,
  dizustu: LaptopIcon,
};

/**
 * Seçim düğmesinin resmi. Yazısı ekranda görünmez, ekran okuyucu okur.
 * Yön düğmesi seçili cihazı dik ya da yan yatmış gösterir.
 */
export function CihazResmi({ cihaz, yon = 'dikey', ad }: { cihaz: Cihaz; yon?: Yon; ad: string }) {
  const Resim = RESIMLER[cihaz];
  return (
    <>
      <Resim weight="duotone" className={stiller.resim} data-yon={yon} aria-hidden />
      <span className={ortak.gizli}>{ad}</span>
    </>
  );
}
