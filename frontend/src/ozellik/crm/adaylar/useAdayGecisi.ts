/** Listede önceki ve sıradaki adaya geçişin ViewModel kancası. Sırayı sunucu bulur. */
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import { useAdayKomsulari } from '../sorgular';
import { adayAdresi, komsuSorgusu, listeAdresi } from './adayAdresi';
import { adayAdimiCoz } from '../ortak/model';

export function useAdayGecisi(kod: string, etkin: boolean) {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const { data } = useAdayKomsulari(kod, komsuSorgusu(arama), etkin);
  const sutun = adayAdimiCoz(arama.sutun);

  const baglanti = (komsu: { kod: string; ad: string } | null | undefined) =>
    komsu ? { ad: komsu.ad, adres: adayAdresi(komsu.kod, arama, sutun) } : null;
  const sonraki = baglanti(data?.sonraki);

  let yer: string | null = null;
  if (data) {
    yer =
      data.sira === null
        ? t('crm:adayGecisi.listedeDegil')
        : t('crm:adayGecisi.yer', { sira: sayi(data.sira), toplam: sayi(data.toplam) });
  }

  return {
    listeAdresi: listeAdresi(arama),
    onceki: baglanti(data?.onceki),
    sonraki,
    /** Adayın listedeki yeri. Bilgi gelmeden önce boştur. */
    yer,
    sonrakineGec: sonraki ? () => void gezin({ to: sonraki.adres }) : null,
  };
}

export type AdayGecisiModeli = ReturnType<typeof useAdayGecisi>;
