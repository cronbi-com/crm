import { CheckCircleOutlined } from '@ant-design/icons';
import { ConfigProvider, Timeline } from 'antd';
import type { TimelineProps } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { bosluk } from '@/tasarim';
import stiller from './NumaraliAdimlar.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { aiAlani, kapSinifi } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';

export type AdimDurumu = 'yapildi' | 'siradaki' | 'bekliyor';

export interface Adim {
  /** Tek bir iş. Fiille biten tam cümle. */
  metin: string;
  durum?: AdimDurumu;
}

export interface NumaraliAdimlarOzellikleri {
  adimlar: readonly Adim[];
  baslik?: string;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /**
   * Yanlışsa parça AI düğmesini çizmez. Varsayılan doğru.
   * Özellik aynı alana kendi AI düğmesini koyduysa bunu kullanır. Böylece alanda tek düğme olur.
   */
  aiDugmesi?: boolean;
}

/** Adım dairesinin boyutu boşluk ölçeğinden gelir. */
const ADIM_TEMASI = { components: { Timeline: { dotSize: bosluk.b6 } } };

/**
 * Sıralı işleri dikey, numaralı adımlar olarak gösterir.
 * antd Timeline kullanılır. Timeline, antd Steps üzerine kuruludur ve ol ile li çizer.
 * Böylece ekran okuyucu sırayı okur. Steps tek başına div çizer.
 * Her adımda bir iş olur. Numara her durumda görünür metindir.
 * Kayıt verilirse AI düğmesi başlık satırının sağında durur.
 * Başlık yoksa düğme listenin üstünde, kendi satırında sağda durur. Adımlar tam genişlikte kalır.
 */
export function NumaraliAdimlar({
  adimlar,
  baslik,
  ai,
  aiDugmesi = true,
}: NumaraliAdimlarOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const aiAlan = aiAlani(ai, tanim.ai.eylemler, aiDugmesi);

  const ogeler: NonNullable<TimelineProps['items']> = adimlar.map((adim, sira) => {
    const durum = adim.durum ?? 'bekliyor';
    return {
      key: `${sira}-${adim.metin}`,
      className: stiller[durum],
      icon: <span className={stiller.numaraMetni}>{sira + 1}</span>,
      content: (
        <span className={stiller.govde}>
          <span className={stiller.metin}>{adim.metin}</span>
          {durum === 'yapildi' ? (
            <span className={stiller.durum}>
              <CheckCircleOutlined aria-hidden="true" data-ikon="yapildi" />
              {t('katalog:adimlar.durum.yapildi')}
            </span>
          ) : null}
          {durum === 'siradaki' ? (
            <span className={stiller.durum}>{t('katalog:adimlar.durum.siradaki')}</span>
          ) : null}
        </span>
      ),
    };
  });

  return (
    <div
      className={kapSinifi(stiller.kok, aiAlan)}
      {...aiOznitelikleri('numarali-adimlar', ai, tanim.ai.eylemler)}
    >
      {baslik ? (
        <h2 id={baslikKimligi} className={stiller.baslik}>
          {baslik}
        </h2>
      ) : null}
      {aiAlan.dugme}
      <ConfigProvider theme={ADIM_TEMASI}>
        <Timeline
          className={stiller.liste}
          classNames={{ item: stiller.adim, itemIcon: stiller.numara, itemContent: stiller.icerik }}
          items={ogeler}
          aria-labelledby={baslik ? baslikKimligi : undefined}
        />
      </ConfigProvider>
    </div>
  );
}
