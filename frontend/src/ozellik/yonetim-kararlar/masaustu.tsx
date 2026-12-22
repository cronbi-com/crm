import { KararlarMasaustu } from './masaustu/KararlarMasaustu';

/** Kararlar özelliğinin masaüstü girişi. Yalnız masaüstü kabuğunda yüklenir. */
export default function YonetimKararlarMasaustu({ adresKimligi }: { adresKimligi: string }) {
  return <KararlarMasaustu adresKimligi={adresKimligi} />;
}
