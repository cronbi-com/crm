/** Listede önceki ve sıradaki adaya geçiş. Davranışı ortak `useKayitGecisi` kancası verir. */
import { useTranslation } from 'react-i18next';
import { useKayitGecisi } from '../ortak/useKayitGecisi';
import { adayKomsulariGetir } from '../sorgular';
import { ADAY_LISTESI } from './adayAdresi';

export function useAdayGecisi(kod: string, etkin: boolean) {
  const { t } = useTranslation();
  return useKayitGecisi(
    {
      liste: ADAY_LISTESI,
      getir: adayKomsulariGetir,
      metinler: {
        etiket: t('crm:adayGecisi.etiket'),
        onceki: t('crm:adayGecisi.onceki'),
        sonraki: t('crm:adayGecisi.sonraki'),
        oncekiAdi: (ad) => t('crm:adayGecisi.oncekiAdi', { ad }),
        sonrakiAdi: (ad) => t('crm:adayGecisi.sonrakiAdi', { ad }),
        yer: (sira, toplam) => t('crm:adayGecisi.yer', { sira, toplam }),
        listedeDegil: t('crm:adayGecisi.listedeDegil'),
      },
    },
    kod,
    etkin,
  );
}
