import { Modal } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from './OdemelerMasaustu.module.css';

export interface OnayPenceresiOzellikleri {
  acik: boolean;
  baslik: string;
  /** Ana düğmenin yazısı. Fiille biter, örneğin "Talebi onaylayın". */
  onayMetni: string;
  gonderiliyor: boolean;
  /** Sunucu mesajı. Mesaj yoksa boş metindir. Hata yoksa `null` olur. */
  hata: string | null;
  onayla: () => void;
  vazgec: () => void;
  /** Pencere tamamen kapandıktan sonra çalışır. Odağı geri vermek için kullanılır. */
  kapandi: () => void;
  children: ReactNode;
}

/**
 * Masaüstünde para işinin onay adımı. Ortada açılan penceredir.
 * Para işi her zaman iki adımdır. Önce iş seçilir, sonra bu pencerede onaylanır.
 * Gönderim sürerken pencere kapanmaz.
 */
export function OnayPenceresi({
  acik,
  baslik,
  onayMetni,
  gonderiliyor,
  hata,
  onayla,
  vazgec,
  kapandi,
  children,
}: OnayPenceresiOzellikleri) {
  const { t } = useTranslation();
  return (
    <Modal
      open={acik}
      title={baslik}
      onCancel={gonderiliyor ? undefined : vazgec}
      afterClose={kapandi}
      mask={{ closable: !gonderiliyor }}
      closable={!gonderiliyor}
      keyboard={!gonderiliyor}
      width="min(40rem, calc(100vw - 2rem))"
      footer={
        <div className={stiller.pencereAlti}>
          <IkincilDugme onClick={vazgec} disabled={gonderiliyor}>
            {t('yonetim-odemeler:telefon.cekmece.vazgec')}
          </IkincilDugme>
          <AnaDugme onClick={onayla} loading={gonderiliyor} disabled={gonderiliyor}>
            {onayMetni}
          </AnaDugme>
        </div>
      }
    >
      <div className={stiller.pencereGovdesi}>
        {children}
        {hata !== null ? (
          <UyariKutusu yuzey="yok">{hata || t('yonetim-odemeler:telefon.sonuc.hata')}</UyariKutusu>
        ) : null}
      </div>
    </Modal>
  );
}
