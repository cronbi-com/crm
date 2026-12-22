import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  SyncOutlined,
} from '@ant-design/icons';
import { useId, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import type { CalismaIsiDurumu } from '@/baglanti/asistan';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { useCalismaSeridi } from './model/useCalismaSeridi';
import { IcBaglanti } from './parcalar/IcBaglanti';
import stiller from './parcalar/parcalar.module.css';

const IKONLAR: Record<CalismaIsiDurumu, ComponentType<{ 'aria-hidden'?: boolean }>> = {
  sirada: ClockCircleOutlined,
  calisiyor: SyncOutlined,
  tamamlandi: CheckCircleOutlined,
  hata: CloseCircleOutlined,
};

/**
 * Süren işler şeridi. Ay kapanışı, senaryo ve aktarım işlerini durumlarıyla gösterir.
 * Durumu sunucu verir. Her iş kendi ekranında açılır.
 * Her işin AI düğmesi işin adının sağında durur.
 */
export function CalismaSeridi() {
  const { t } = useTranslation();
  const vm = useCalismaSeridi();
  const baslik = useId();
  if (!vm.gorunur) return null;
  return (
    <section aria-labelledby={baslik} className={stiller.serit}>
      <h2 id={baslik} className={stiller.bolumBasligi}>
        {t('asistan:seridi.baslik')}
      </h2>
      <p className={stiller.aciklama}>{t('asistan:seridi.aciklama')}</p>
      {vm.hata ? <p className={stiller.aciklama}>{t('asistan:seridi.hata')}</p> : null}
      <ul className={stiller.isListesi}>
        {vm.ogeler.map((is) => {
          const Ikon = IKONLAR[is.durum];
          return (
            <li key={is.kod} className={stiller.is}>
              <AiBaslikSatiri ai={is.ai} varsayilanEylemler={UCLU_EYLEMLER}>
                <IcBaglanti adres={is.adres} className={stiller.isBaglantisi}>
                  <span className={stiller.isTuru}>{is.turEtiketi}</span>
                  <span className={stiller.isBasligi}>{is.baslik}</span>
                </IcBaglanti>
              </AiBaslikSatiri>
              <p className={stiller.isDurumu} data-durum={is.durum}>
                <Ikon aria-hidden />
                <span>{is.durumEtiketi}</span>
              </p>
              <p className={stiller.isCumlesi}>{is.durumCumlesi}</p>
              {is.tarihler.map((tarih) => (
                <p key={tarih} className={stiller.isCumlesi}>
                  {tarih}
                </p>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
