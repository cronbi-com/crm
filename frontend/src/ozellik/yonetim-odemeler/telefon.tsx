import { OdemelerTelefon } from './telefon/OdemelerTelefon';

/** Ödeme talepleri özelliğinin telefon girişi. Yalnız telefon kabuğunda yüklenir. */
export default function YonetimOdemelerTelefonu({ adresKimligi }: { adresKimligi: string }) {
  return <OdemelerTelefon adresKimligi={adresKimligi} />;
}
