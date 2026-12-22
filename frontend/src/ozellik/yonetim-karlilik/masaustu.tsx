import { KarlilikMasaustu } from './masaustu/KarlilikMasaustu';

/** Karlılık özelliğinin masaüstü girişi. Yalnız masaüstü kabuğunda yüklenir. */
export default function YonetimKarlilikMasaustuSayfasi({ adresKimligi }: { adresKimligi: string }) {
  return <KarlilikMasaustu adresKimligi={adresKimligi} />;
}
