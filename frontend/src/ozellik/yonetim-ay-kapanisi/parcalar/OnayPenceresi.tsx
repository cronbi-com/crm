import { Modal } from 'antd';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { diyalogSozleri, dugmeSozu, type KapanisIslemi } from './sozler';
import stiller from './OnayPenceresi.module.css';

export interface OnayPenceresiOzellikleri {
  islem: KapanisIslemi;
  /** Ekranda okunan ay adı. Örnek: "Ekim 2026". */
  ayAdi: string;
  acik: boolean;
  bekliyor: boolean;
  onayla: () => void;
  vazgec: () => void;
  /** Pencere kapanma hareketi bitince çağrılır. Sayfa odağı buradan yerleştirir. */
  kapandi: () => void;
}

/**
 * Kapanış adımından önce açılan onay penceresi.
 * Odak kapanınca sayfada yerleşir. İstek sürerken pencere kapanmaz.
 */
export function OnayPenceresi({
  islem,
  ayAdi,
  acik,
  bekliyor,
  onayla,
  vazgec,
  kapandi,
}: OnayPenceresiOzellikleri) {
  const { t } = useTranslation();
  const { soru, aciklama } = diyalogSozleri(t, islem, ayAdi);
  return (
    <Modal
      open={acik}
      title={soru}
      onCancel={vazgec}
      maskClosable={!bekliyor}
      closable={!bekliyor}
      keyboard={!bekliyor}
      focusable={{ focusTriggerAfterClose: false }}
      afterClose={kapandi}
      footer={
        <div className={stiller.altlik}>
          <IkincilDugme onClick={vazgec} disabled={bekliyor}>
            {t('yonetim-ay-kapanisi:eylem.vazgec')}
          </IkincilDugme>
          <AnaDugme onClick={onayla} loading={bekliyor} disabled={bekliyor}>
            {dugmeSozu(t, islem)}
          </AnaDugme>
        </div>
      }
    >
      <p className={stiller.metin}>{aciklama}</p>
    </Modal>
  );
}
