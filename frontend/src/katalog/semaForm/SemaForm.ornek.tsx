import type { JSX } from 'react';
import { useTranslation } from 'react-i18next';
import { SemaForm } from './SemaForm';
import { kotaAyarSemasi, markaElcisiSemasi } from './ornekSemalar';

function gonder(): void {
  // Örnekte veri sunucuya gönderilmez.
}

function MarkaElcisiAlanlari(): JSX.Element {
  const { t } = useTranslation();
  return (
    <SemaForm
      sema={markaElcisiSemasi}
      onGonder={gonder}
      gonderEtiketi={t('form:ornek.bilgileriKaydedin')}
      formKimligi="ornek-marka-elcisi"
    />
  );
}

function KotaAyarlari(): JSX.Element {
  const { t } = useTranslation();
  return (
    <SemaForm
      sema={kotaAyarSemasi}
      baslangic={{
        ciro_tanimi: 'butun_tahsilat',
        uygulama: 'dilim',
        esikler: [{ esik: 100000, oran: 5 }],
      }}
      onGonder={gonder}
      gonderEtiketi={t('form:ornek.ayarlariKaydedin')}
      formKimligi="ornek-kota"
    />
  );
}

export const ornekler: Record<string, () => JSX.Element> = {
  'Marka elçisi alanları': () => <MarkaElcisiAlanlari />,
  'Kota bloğu ayarları': () => <KotaAyarlari />,
};
