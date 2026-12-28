import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import type { EpostaGonderimModeli } from './useEpostaGonderimi';
import { useRandevuEki } from './useRandevuEki';

/** Randevu bağlantısı e-postaya tek düğmeyle eklenir. Aynı düğme bağlantıyı çıkarır. */
export function RandevuEki({ adayKodu, model }: { adayKodu: string; model: EpostaGonderimModeli }) {
  const { t } = useTranslation();
  const ek = useRandevuEki(adayKodu, model);
  if (!ek.gorunur) return null;
  return (
    <Bolum baslik={t('crm:eposta.randevu.baslik')}>
      <p className={stiller.cumle} role="status">
        {ek.var ? t('crm:eposta.randevu.eklendi') : t('crm:eposta.randevu.aciklama')}
      </p>
      {ek.hata ? (
        <p className={stiller.hataSatiri} role="alert">
          {ek.hata}
        </p>
      ) : null}
      {model.kilitli ? null : (
        <EylemSatiri>
          <IkincilDugme
            loading={ek.bekliyor}
            disabled={model.bekliyor}
            onClick={() => void ek.degistir()}
          >
            {ek.var ? t('crm:eposta.randevu.cikar') : t('crm:eposta.randevu.ekle')}
          </IkincilDugme>
        </EylemSatiri>
      )}
    </Bolum>
  );
}
