/** Listede önceki ve sıradaki fırsata geçiş. Davranışı ortak `useKayitGecisi` kancası verir. */
import { useTranslation } from 'react-i18next';
import { useKayitGecisi } from '../ortak/useKayitGecisi';
import { firsatKomsulariGetir } from '../sorgular';
import { FIRSAT_LISTESI } from './firsatAdresi';

export function useFirsatGecisi(kod: string, etkin: boolean) {
  const { t } = useTranslation();
  return useKayitGecisi(
    {
      liste: FIRSAT_LISTESI,
      // Fırsatın adımı panodaki aşamasıdır.
      getir: (firsat, { adim, ...sorgu }) =>
        firsatKomsulariGetir(firsat, { ...sorgu, ...(adim ? { asama: adim } : {}) }),
      metinler: {
        etiket: t('crm:firsatGecisi.etiket'),
        onceki: t('crm:firsatGecisi.onceki'),
        sonraki: t('crm:firsatGecisi.sonraki'),
        oncekiAdi: (ad) => t('crm:firsatGecisi.oncekiAdi', { ad }),
        sonrakiAdi: (ad) => t('crm:firsatGecisi.sonrakiAdi', { ad }),
        yer: (sira, toplam) => t('crm:firsatGecisi.yer', { sira, toplam }),
        listedeDegil: t('crm:firsatGecisi.listedeDegil'),
      },
    },
    kod,
    etkin,
  );
}
