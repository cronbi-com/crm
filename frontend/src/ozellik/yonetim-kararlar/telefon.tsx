import { KararlarTelefon } from './telefon/KararlarTelefon';

/** Kararlar özelliğinin telefon girişi. Yalnız telefon kabuğunda yüklenir. */
export default function YonetimKararlarTelefonu({ adresKimligi }: { adresKimligi: string }) {
  return <KararlarTelefon adresKimligi={adresKimligi} />;
}
