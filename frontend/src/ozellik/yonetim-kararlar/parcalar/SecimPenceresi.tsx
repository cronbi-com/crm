import { Modal } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { KararSecimi } from '../model';
import stiller from './SecimPenceresi.module.css';

export interface AcikSecim {
  no: string;
  baslik: string;
  secim: KararSecimi;
}

export interface SecimPenceresiOzellikleri {
  /** Açık seçim. `null` ise pencere kapalıdır. */
  acik: AcikSecim | null;
  suruyor: boolean;
  onayla: () => void;
  vazgec: () => void;
  /** Pencere tamamen kapandıktan sonra çalışır. */
  kapandi?: () => void;
}

/** Seçimi onaylatan pencere. Odak kapanınca açan düğmeye döner. */
export function SecimPenceresi({
  acik,
  suruyor,
  onayla,
  vazgec,
  kapandi,
}: SecimPenceresiOzellikleri) {
  const { t } = useTranslation();
  // Kapanma hareketi sürerken son seçim gösterilir. Böylece başlık değişmez.
  const [gosterilen, setGosterilen] = useState<AcikSecim | null>(acik);
  if (acik !== null && acik !== gosterilen) setGosterilen(acik);
  const onayMi = gosterilen?.secim !== 'reddet';
  const dugmeMetni = onayMi ? t('yonetim-kararlar:kart.onayla') : t('yonetim-kararlar:kart.reddet');
  return (
    <Modal
      open={acik !== null}
      title={
        onayMi
          ? t('yonetim-kararlar:pencere.onayBasligi')
          : t('yonetim-kararlar:pencere.retBasligi')
      }
      onCancel={suruyor ? undefined : vazgec}
      afterClose={kapandi}
      mask={{ closable: !suruyor }}
      closable={!suruyor}
      keyboard={!suruyor}
      footer={
        <div className={stiller.alt}>
          <IkincilDugme onClick={vazgec} disabled={suruyor}>
            {t('yonetim-kararlar:pencere.vazgec')}
          </IkincilDugme>
          <AnaDugme onClick={onayla} loading={suruyor} disabled={suruyor}>
            {dugmeMetni}
          </AnaDugme>
        </div>
      }
    >
      <div className={stiller.govde}>
        <p className={stiller.cumle}>
          {t('yonetim-kararlar:pencere.kararAdi', { baslik: gosterilen?.baslik ?? '' })}
        </p>
        <p className={stiller.cumle}>{t('yonetim-kararlar:pencere.geriAlinamaz')}</p>
      </div>
    </Modal>
  );
}
