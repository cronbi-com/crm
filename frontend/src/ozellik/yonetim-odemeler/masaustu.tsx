import { OdemelerMasaustu } from './masaustu/OdemelerMasaustu';

/** Ödeme talepleri özelliğinin masaüstü girişi. Yalnız masaüstü kabuğunda yüklenir. */
export default function YonetimOdemelerMasaustu({ adresKimligi }: { adresKimligi: string }) {
  return <OdemelerMasaustu adresKimligi={adresKimligi} />;
}
