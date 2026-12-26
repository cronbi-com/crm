import { Modal } from 'antd';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import stiller from './TopluOnayPenceresi.module.css';

export interface TopluOnayPenceresiOzellikleri {
  acik: boolean;
  gonderiliyor: boolean;
  sayiCumlesi: string;
  toplamKalibi: string;
  bekleyenToplam: number;
  onayla: () => void;
  vazgec: () => void;
  /** Pencere tamamen kapanınca çağrılır. Odak açan düğmeye burada döner. */
  kapaninca?: () => void;
}

/** Toplu onaydan önce sorulan pencere. Kapanınca odak açan düğmeye döner. */
export function TopluOnayPenceresi({
  acik,
  gonderiliyor,
  sayiCumlesi,
  toplamKalibi,
  bekleyenToplam,
  onayla,
  vazgec,
  kapaninca,
}: TopluOnayPenceresiOzellikleri) {
  const { t } = useTranslation();
  return (
    <Modal
      open={acik}
      title={t('yonetim-odemeler:onay.baslik')}
      onCancel={gonderiliyor ? undefined : vazgec}
      afterClose={kapaninca}
      mask={{ closable: !gonderiliyor }}
      closable={!gonderiliyor}
      keyboard={!gonderiliyor}
      destroyOnHidden
      footer={
        <EylemSatiri>
          <AnaDugme onClick={onayla} loading={gonderiliyor} disabled={gonderiliyor}>
            {t('yonetim-odemeler:onay.onayla')}
          </AnaDugme>
          <IkincilDugme onClick={vazgec} disabled={gonderiliyor}>
            {t('yonetim-odemeler:onay.vazgec')}
          </IkincilDugme>
        </EylemSatiri>
      }
    >
      <div className={stiller.govde}>
        <p className={stiller.cumle}>{sayiCumlesi}</p>
        <p className={stiller.cumle}>
          <TutarCumlesi deger={bekleyenToplam} kalip={toplamKalibi} />
        </p>
        <p className={stiller.cumle}>{t('yonetim-odemeler:onay.geriAlinamaz')}</p>
      </div>
    </Modal>
  );
}
