/** Müşterinin yolundaki yerler ve adları. "Demo" ya da "Kurulum" adı projenin listesinden gelir. */
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { ADAY_ADIMLARI } from '../ortak/model';
import { useDurumKatalogu, type AdayAdimi } from '../sorgular';

function sabitAd(t: TFunction, adim: AdayAdimi): string {
  switch (adim) {
    case 'arama':
      return t('crm:durumGrubu.adim.arama');
    case 'ilgi':
      return t('crm:durumGrubu.adim.ilgi');
    case 'tanisma':
      return t('crm:durumGrubu.adim.tanisma');
    case 'abonelik':
      return t('crm:durumGrubu.adim.abonelik');
    case 'firsat':
      return t('crm:durumGrubu.adim.firsat');
    case 'kapali':
      return t('crm:durumGrubu.adim.kapali');
  }
}

export function useAdimlar(): { kod: AdayAdimi; ad: string }[] {
  const { t } = useTranslation();
  const { data } = useDurumKatalogu();
  return ADAY_ADIMLARI.map((kod) => ({
    kod,
    ad: data?.gruplar.find((g) => g.kod === kod)?.ad ?? sabitAd(t, kod),
  }));
}
