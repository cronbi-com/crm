import { useTranslation } from 'react-i18next';
import type { AiBaglami } from '@/katalog/ai';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import { ayDurumuSozu, type AyDurumu, type OdemeBicimi } from './sozler';

/**
 * Ayın dört durumunu ayrı görünen etiketlerle gösterir.
 * Her etiketin kendi sözü ve ikonu vardır. Etiket yalnız renge dayanmaz.
 */
const GORUNUM: Record<AyDurumu, EtiketDurumu> = {
  acik: 'acik',
  on_kapanis: 'on-kapanis',
  onayli: 'onayli',
  odendi: 'odendi',
};

export interface AyDurumuEtiketiOzellikleri {
  durum: AyDurumu;
  /** Ücretsiz kullanımda "Ödendi" yerine "Hesaba geçti" yazılır. */
  odemeBicimi?: OdemeBicimi;
  /** Ayın AI bağlamı. Etiket bir alanın içindeyse eylemleri alanın AI düğmesi sunar. */
  ai?: AiBaglami;
}

export function AyDurumuEtiketi({ durum, odemeBicimi, ai }: AyDurumuEtiketiOzellikleri) {
  const { t } = useTranslation();
  return (
    <span data-ay-durumu={durum}>
      <DurumEtiketi durum={GORUNUM[durum]} metin={ayDurumuSozu(t, durum, odemeBicimi)} ai={ai} />
    </span>
  );
}
