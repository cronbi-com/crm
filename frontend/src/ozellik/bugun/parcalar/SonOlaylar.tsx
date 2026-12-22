import { BankOutlined, RiseOutlined, UserAddOutlined, WalletOutlined } from '@ant-design/icons';
import { ConfigProvider, Skeleton, Timeline, type TimelineProps } from 'antd';
import type { ComponentType } from 'react';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TarihMetni } from '@/katalog/TarihMetni';
import { bosluk } from '@/tasarim';
import { Cumleler } from './Cumleler';
import { useSonOlaylar, type Olay, type OlayTuru } from '../useSonOlaylar';
import stiller from './SonOlaylar.module.css';

/** İşaret dairesinin boyutu boşluk ölçeğinden gelir. */
const CIZELGE_TEMASI = { components: { Timeline: { dotSize: bosluk.b6 } } };

/** Her olay türünün kendi simgesi ve rengi vardır. Türler birbirine karışmaz. */
const ISARETLER: Record<
  OlayTuru,
  ComponentType<{ 'aria-hidden'?: boolean | 'true'; className?: string }>
> = {
  yeni_musteri: UserAddOutlined,
  tahsilat: WalletOutlined,
  seviye: RiseOutlined,
  odeme: BankOutlined,
};

/**
 * Olayın içeriği. Olayın asıl kaydı varsa AI bağlamı taşır.
 * AI düğmesi satırın sonunda durur. Asıl kaydı olmayan olayda düğme yoktur.
 */
function OlayIcerigi({ olay }: { olay: Olay }) {
  return (
    <div className={stiller.olay} {...aiOznitelikleri('son-olay', olay.ai)}>
      <div className={stiller.olayGovdesi}>
        <p className={stiller.olayUst}>
          <span className={stiller.olayBasligi}>{olay.baslik}</span>
          <span className={stiller.olayTarihi}>
            <TarihMetni deger={olay.tarih} />
          </span>
        </p>
        <Cumleler cumleler={olay.cumleler} className={stiller.olayCumlesi} />
      </div>
      {olay.ai ? <AiDugmesi ai={olay.ai} yer="satir" /> : null}
    </div>
  );
}

function Liste({ olaylar }: { olaylar: Olay[] }) {
  const ogeler: NonNullable<TimelineProps['items']> = olaylar.map((olay) => {
    const Isaret = ISARETLER[olay.tur];
    return {
      key: olay.anahtar,
      icon: (
        <span className={stiller.isaret} data-tur={olay.tur}>
          <Isaret aria-hidden="true" />
        </span>
      ),
      content: <OlayIcerigi olay={olay} />,
    };
  });
  return (
    <ConfigProvider theme={CIZELGE_TEMASI}>
      <Timeline
        className={stiller.cizelge}
        classNames={{
          item: stiller.cizelgeOgesi,
          itemIcon: stiller.cizelgeIsareti,
          itemContent: stiller.cizelgeIcerigi,
        }}
        items={ogeler}
      />
    </ConfigProvider>
  );
}

/**
 * Son olaylar: yeni müşteri, müşteri ödemesi, yeni seviye ve yapılan ödeme.
 * Kısa bir antd Timeline olarak kendi yüzeyinde durur.
 */
export function SonOlaylar() {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const durum = useSonOlaylar();
  return (
    <section className={stiller.kart} data-bolum="son-olaylar" aria-labelledby={baslikKimligi}>
      <header className={stiller.kartBasi}>
        <h2 id={baslikKimligi} className={stiller.kartBasligi}>
          {t('bugun:olaylar.baslik')}
        </h2>
        <p className={stiller.ikincil}>{t('bugun:olaylar.aciklama')}</p>
      </header>
      {durum.durum === 'yukleniyor' ? (
        <div role="status" aria-label={t('bugun:olaylar.yukleniyor')}>
          <Skeleton active avatar paragraph={{ rows: 2 }} />
        </div>
      ) : null}
      {durum.durum === 'hata' ? (
        <div className={stiller.hata}>
          <p className={stiller.cumle}>{t('bugun:olaylar.hata')}</p>
          <div>
            <IkincilDugme onClick={durum.tekrarDene}>{t('bugun:olaylar.tekrar')}</IkincilDugme>
          </div>
        </div>
      ) : null}
      {durum.durum === 'hazir' && durum.olaylar.length === 0 ? (
        <p className={stiller.cumle}>{t('bugun:olaylar.bos')}</p>
      ) : null}
      {durum.durum === 'hazir' && durum.olaylar.length > 0 ? (
        <Liste olaylar={durum.olaylar} />
      ) : null}
    </section>
  );
}
