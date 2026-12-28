import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SabitAnaEylem } from '../altCubuk/AltEylemCubugu';
import stiller from '../crm.module.css';
import { useIzinler } from '../useIzinler';
import { useGonderimSonucu, type Gonderim } from './useGonderimSonucu';

const ETIKETLER: Record<Gonderim['durum'], EtiketDurumu> = {
  kuyrukta: 'bekliyor',
  gonderildi: 'acik',
  teslim: 'onayli',
  hata: 'iptal',
};

/**
 * Gönderilen e-postanın gerçek sonucu. Sırada, gönderildi, teslim edildi ve hata ayrı yazar.
 * Hatada nedeni, sonraki adımı ve "Yeniden gönderin" düğmesini gösterir.
 */
export function GonderimSonucu({
  gonderim: ilk,
  gecmiste = false,
  anaDugme = false,
}: {
  gonderim: Gonderim;
  /** Geçmişte olayın cümlesi zaten yazar. Biten gönderimin yalnız etiketi görünür. */
  gecmiste?: boolean;
  /** "Yeniden gönderin" sayfanın ana düğmesiyse doğrudur. */
  anaDugme?: boolean;
}) {
  const { t } = useTranslation();
  const { yazabilir } = useIzinler();
  const model = useGonderimSonucu(ilk, gecmiste);
  const { gonderim } = model;
  const ayrintili = !gecmiste || gonderim.durum === 'kuyrukta' || gonderim.durum === 'hata';
  const Dugme = anaDugme ? AnaDugme : IkincilDugme;
  const yeniden = (
    <Dugme loading={model.gonderiliyor} onClick={model.yenidenGonder}>
      {t('crm:eposta.sonuc.yenidenGonder')}
    </Dugme>
  );
  return (
    <div className={stiller.cumleler} data-gonderim={gonderim.durum}>
      <div className={stiller.cumleler} role={gecmiste ? undefined : 'status'}>
        <div className={stiller.etiketler}>
          <DurumEtiketi durum={ETIKETLER[gonderim.durum]} metin={gonderim.durum_adi} />
        </div>
        {gecmiste ? null : <p className={stiller.cumle}>{gonderim.cumle}</p>}
        {ayrintili && gonderim.neden ? <p className={stiller.cumle}>{gonderim.neden}</p> : null}
        {ayrintili && gonderim.sonraki_adim ? (
          <p className={stiller.cumle}>{gonderim.sonraki_adim}</p>
        ) : null}
      </div>
      {model.hata ? (
        <p className={stiller.hataSatiri} role="alert">
          {model.hata}
        </p>
      ) : null}
      {gonderim.yeniden_gonderilebilir && yazabilir ? (
        <EylemSatiri>{anaDugme ? <SabitAnaEylem>{yeniden}</SabitAnaEylem> : yeniden}</EylemSatiri>
      ) : null}
      {model.elleYenilenir ? (
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>{t('crm:eposta.sonuc.gelmedi')}</p>
          <EylemSatiri>
            <IkincilDugme loading={model.yenileniyor} onClick={model.yenile}>
              {t('crm:eposta.sonuc.yenile')}
            </IkincilDugme>
          </EylemSatiri>
        </div>
      ) : null}
    </div>
  );
}
