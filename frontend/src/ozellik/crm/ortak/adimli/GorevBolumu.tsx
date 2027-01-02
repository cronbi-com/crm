import { useTranslation } from 'react-i18next';
import type { Gorev } from '../../sorgular';
import crm from '../crm.module.css';
import { GorevListesi, IslemDurumu } from '../GorevListesi';
import { Bolum } from '../parcalar';
import type { GorevIslemi } from '../useGorevIslemi';

/** Kaydın görevleri ve işlemleri. "Gerekirse bakın" altındaki satırda durur. */
export function GorevBolumu({
  model,
  aramaBasladi,
}: {
  model: { gorevler: readonly Gorev[]; gorevIslemi: GorevIslemi };
  aramaBasladi?: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('crm:gorevler.baslik')}>
      {model.gorevler.length === 0 ? (
        <p className={crm.ikincilCumle}>{t('crm:gorevler.bos')}</p>
      ) : (
        <>
          {model.gorevIslemi.yazabilir ? (
            <p className={crm.ikincilCumle}>{t('crm:gorevler.aciklama')}</p>
          ) : null}
          <GorevListesi
            gorevler={model.gorevler}
            islem={model.gorevIslemi}
            etiket={t('crm:gorevler.baslik')}
            aramaBasladi={aramaBasladi}
          />
        </>
      )}
      <IslemDurumu sonuc={model.gorevIslemi.sonuc} hata={model.gorevIslemi.hata} />
    </Bolum>
  );
}
