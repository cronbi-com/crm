import { useTranslation } from 'react-i18next';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import type { AgEkrani } from '../useAgEkrani';

/** Ağın kısa özeti. Sayfa başlığının satırında durur. Veri yoksa hiçbir şey çizilmez. */
export function AgOzeti({ ekran }: { ekran: AgEkrani }) {
  const { t } = useTranslation();
  return (
    <CevapBolumu ai={ekran.cevapAi} yogun>
      <p>{ekran.cevap}</p>
      {ekran.cevapAciklamasi ? <p>{ekran.cevapAciklamasi}</p> : null}
      {ekran.seviyeCumleleri.length > 0 ? (
        <ul aria-label={t('ag:agac.seviyelerBaslik')}>
          {ekran.seviyeCumleleri.map((cumle) => (
            <li key={cumle}>{cumle}</li>
          ))}
        </ul>
      ) : null}
    </CevapBolumu>
  );
}
