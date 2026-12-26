import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import type { DisaAktarilanListe, EkrandakiListe } from '../sorgular';
import stiller from './crm.module.css';
import { IslemDurumu } from './GorevListesi';
import { useDisaAktar } from './useDisaAktar';

/**
 * Listeyi dışa aktarma parçası. Kullanıcı önce dosya türünü seçer: Excel dosyası ya da CSV dosyası.
 * Sonra "Listeyi dışa aktarın" düğmesine basar ve görebildiği kayıtları dosya olarak alır.
 * Dosyayı sunucu hazırlar. Düğme ikincil düğmedir. Sonuç cümlesi düğmenin altında yazar.
 */
export function DisaAktar({
  tur,
  ekrandaki,
}: {
  tur: DisaAktarilanListe;
  /** Listenin araması, filtresi ve sırası. Dosya da aynı kayıtları aynı sırayla taşır. */
  ekrandaki?: EkrandakiListe;
}) {
  const { t } = useTranslation();
  const model = useDisaAktar(tur, ekrandaki);
  const suzulu = Boolean(ekrandaki?.kosul || ekrandaki?.ara || ekrandaki?.adim);
  const etiketKimligi = useId();
  return (
    <div className={stiller.disaAktar} data-parca="disa-aktar">
      <span id={etiketKimligi} className={stiller.etiket}>
        {t('crm:aktarim.dosyaTuru.etiket')}
      </span>
      <SekmeGrubu<string>
        aria-labelledby={etiketKimligi}
        blok
        value={model.bicim}
        onChange={(deger) => model.bicimSec(deger)}
        options={model.secenekler}
      />
      <p className={stiller.ikincilCumle}>{model.aciklama}</p>
      {suzulu ? <p className={stiller.cumle}>{t('crm:aktarim.suzulu')}</p> : null}
      <EylemSatiri>
        <IkincilDugme loading={model.bekliyor} onClick={() => void model.indir()}>
          {t('crm:aktarim.disaAktar')}
        </IkincilDugme>
      </EylemSatiri>
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
    </div>
  );
}
