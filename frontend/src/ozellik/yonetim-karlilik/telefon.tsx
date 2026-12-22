import { KarlilikTelefon } from './telefon/KarlilikTelefon';

/** Karlılık özelliğinin telefon girişi. Yalnız telefon kabuğunda yüklenir. */
export default function YonetimKarlilikTelefonSayfasi({ adresKimligi }: { adresKimligi: string }) {
  return <KarlilikTelefon adresKimligi={adresKimligi} />;
}
