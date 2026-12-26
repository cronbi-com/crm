import { Drawer } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from './OnayCekmecesi.module.css';

export interface OnayCekmecesiOzellikleri {
  acik: boolean;
  baslik: string;
  /** Ana düğmenin yazısı. Fiille biter, örneğin "Talebi onaylayın". */
  onayMetni: string;
  gonderiliyor: boolean;
  /** Sunucu mesajı. Mesaj yoksa boş metindir. Hata yoksa `null` olur. */
  hata: string | null;
  onayla: () => void;
  vazgec: () => void;
  /** Çekmece tamamen kapandıktan sonra çalışır. Odağı geri vermek için kullanılır. */
  kapandi: () => void;
  children: ReactNode;
}

/**
 * Para işinin onay adımı. Alttan açılan çekmecedir.
 * Çekmecenin tek ana düğmesi işi onaylar. Gönderim sürerken çekmece kapanmaz.
 */
export function OnayCekmecesi({
  acik,
  baslik,
  onayMetni,
  gonderiliyor,
  hata,
  onayla,
  vazgec,
  kapandi,
  children,
}: OnayCekmecesiOzellikleri) {
  const { t } = useTranslation();
  return (
    <Drawer
      open={acik}
      placement="bottom"
      size="auto"
      title={baslik}
      onClose={gonderiliyor ? undefined : vazgec}
      closable={!gonderiliyor}
      keyboard={!gonderiliyor}
      mask={{ closable: !gonderiliyor }}
      afterOpenChange={(acildi) => {
        if (!acildi) kapandi();
      }}
      classNames={{ body: stiller.govde, footer: stiller.alt }}
      footer={
        <EylemSatiri>
          <AnaDugme onClick={onayla} loading={gonderiliyor} disabled={gonderiliyor}>
            {onayMetni}
          </AnaDugme>
          <IkincilDugme onClick={vazgec} disabled={gonderiliyor}>
            {t('yonetim-odemeler:telefon.cekmece.vazgec')}
          </IkincilDugme>
        </EylemSatiri>
      }
    >
      {children}
      {hata !== null ? (
        <UyariKutusu yuzey="yok">{hata || t('yonetim-odemeler:telefon.sonuc.hata')}</UyariKutusu>
      ) : null}
    </Drawer>
  );
}
