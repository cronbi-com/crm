import { useTranslation } from 'react-i18next';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import type { SenaryoOzeti } from '../sorgular';

type SenaryoDurumuDegeri = SenaryoOzeti['durum'];

const ETIKETLER: Record<SenaryoDurumuDegeri, EtiketDurumu> = {
  sirada: 'bekliyor',
  calisiyor: 'acik',
  tamamlandi: 'onayli',
  hata: 'iptal',
};

/** Senaryonun durumunu ikon ve sözle yazar. */
export function SenaryoDurumu({ durum }: { durum: SenaryoDurumuDegeri }) {
  const { t } = useTranslation();
  const sozler: Record<SenaryoDurumuDegeri, string> = {
    sirada: t('yonetim-senaryolar:durum.sirada'),
    calisiyor: t('yonetim-senaryolar:durum.calisiyor'),
    tamamlandi: t('yonetim-senaryolar:durum.tamamlandi'),
    hata: t('yonetim-senaryolar:durum.hata'),
  };
  return <DurumEtiketi durum={ETIKETLER[durum]} metin={sozler[durum]} />;
}
