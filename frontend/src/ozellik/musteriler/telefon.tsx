import { lazy, Suspense } from 'react';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';

const MusteriListesi = lazy(() => import('./telefon/MusteriListesi'));
const MusteriAyrintisi = lazy(() => import('./telefon/MusteriAyrintisi'));

/**
 * Müşteriler özelliğinin telefon girişi. Yalnız telefon kabuğunda yüklenir.
 * - `musteriler`: arama, durum süzgeci ve müşteri kartları,
 * - `musteri`: bir müşterinin bilgisi, getiren ortak ve ödemeleri.
 */
export default function MusterilerTelefon({ adresKimligi }: { adresKimligi: string }) {
  return (
    <Suspense fallback={<YukleniyorDurumu />}>
      {adresKimligi === 'musteri' ? (
        <MusteriAyrintisi adresKimligi={adresKimligi} />
      ) : (
        <MusteriListesi adresKimligi={adresKimligi} />
      )}
    </Suspense>
  );
}
