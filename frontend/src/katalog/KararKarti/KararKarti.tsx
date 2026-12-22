import { useId, type ReactNode } from 'react';
import {
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  WalletOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Card, Flex, Tag } from 'antd';
import { Trans, useTranslation } from 'react-i18next';
import { tarihGunu } from '@/uygulama/bicim';
import stiller from './KararKarti.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';

export type KararDurumu = 'bekliyor' | 'gecikti' | 'tamamlandi';

export interface KararKartiOzellikleri {
  baslik: string;
  aciklama: string;
  /** Kararın neden beklediğini anlatan yalın cümle. */
  neden?: string;
  /**
   * Başlığın kimliği. Verilmezse kart kendisi üretir.
   * Karttaki düğmeler `aria-describedby` ile bu kimliği gösterir.
   * Böylece tekrar eden düğmeler hangi karta ait olduğunu söyler.
   */
  baslikKimligi?: string;
  /** Tutarı anlatan yalın cümle. Örneğin "Ayşe Demir'e 6.620 ₺ ödenecek." */
  tutarCumlesi?: string;
  /** "YYYY-AA-GG" biçiminde son gün. */
  sonTarih?: string;
  /** Tek ana eylem. Genellikle AnaDugme. */
  eylem?: ReactNode;
  durum?: KararDurumu;
  seviye?: 2 | 3;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /**
   * Yanlışsa kart AI düğmesini çizmez. Varsayılan doğru.
   * Özellik aynı alana kendi AI düğmesini koyduysa bunu kullanır. Böylece alanda tek düğme olur.
   */
  aiDugmesi?: boolean;
}

/** Her durumun kendi simgesi vardır. Durum yalnız renkle verilmez. */
const DURUM_SIMGESI: Record<KararDurumu, ReactNode> = {
  bekliyor: <ClockCircleOutlined aria-hidden />,
  gecikti: <WarningOutlined aria-hidden />,
  tamamlandi: <CheckCircleOutlined aria-hidden />,
};

/**
 * Karar kuyruğundaki tek kararı gösterir.
 * Üstte başlık ve durum, ortada ayrıntılar, altta eylem alanı durur.
 * Kayıt verilirse AI düğmesi başlık satırının sağ üstünde durur.
 * Dar ekranda durum başlığın altına iner. Düğme sağ üstte kalır.
 */
export function KararKarti({
  baslik,
  aciklama,
  neden,
  baslikKimligi,
  tutarCumlesi,
  sonTarih,
  eylem,
  durum,
  seviye = 2,
  ai,
  aiDugmesi = true,
}: KararKartiOzellikleri) {
  const { t } = useTranslation();
  const Baslik = seviye === 3 ? 'h3' : 'h2';
  const uretilen = useId();
  const kimlik = baslikKimligi ?? `karar-${uretilen}`;
  const durumMetni: Record<KararDurumu, string> = {
    bekliyor: t('liste:karar.durum.bekliyor'),
    gecikti: t('liste:karar.durum.gecikti'),
    tamamlandi: t('liste:karar.durum.tamamlandi'),
  };
  const ayrintiVar = Boolean(tutarCumlesi || sonTarih);

  return (
    <article
      className={stiller.kart}
      aria-labelledby={kimlik}
      {...aiOznitelikleri('karar-karti', ai, tanim.ai.eylemler)}
    >
      <Card
        variant="borderless"
        classNames={{
          root: stiller.kok,
          header: stiller.ust,
          title: stiller.ustBaslik,
          body: stiller.govde,
        }}
        title={
          <AiBaslikSatiri ai={ai} varsayilanEylemler={tanim.ai.eylemler} acik={aiDugmesi}>
            <div className={stiller.baslikGrubu}>
              <Baslik id={kimlik} className={stiller.baslik}>
                {baslik}
              </Baslik>
              {durum ? (
                <Tag
                  variant="filled"
                  icon={DURUM_SIMGESI[durum]}
                  className={stiller.durum}
                  data-durum={durum}
                >
                  {durumMetni[durum]}
                </Tag>
              ) : null}
            </div>
          </AiBaslikSatiri>
        }
      >
        <Flex vertical className={stiller.icerik}>
          <p className={stiller.aciklama}>{aciklama}</p>
          {neden ? <p className={stiller.neden}>{neden}</p> : null}
          {ayrintiVar ? (
            <Flex vertical className={stiller.ayrinti}>
              {tutarCumlesi ? (
                <Flex align="flex-start" className={stiller.ayrintiSatiri}>
                  <WalletOutlined aria-hidden className={stiller.simge} />
                  <p className={stiller.tutar}>{tutarCumlesi}</p>
                </Flex>
              ) : null}
              {sonTarih ? (
                <Flex align="flex-start" className={stiller.ayrintiSatiri}>
                  <CalendarOutlined aria-hidden className={stiller.simge} />
                  <p className={stiller.sonTarih}>
                    <Trans
                      i18nKey="liste:karar.sonTarih"
                      values={{ tarih: tarihGunu(sonTarih) }}
                      components={{ tarih: <time dateTime={sonTarih} /> }}
                    />
                  </p>
                </Flex>
              ) : null}
            </Flex>
          ) : null}
        </Flex>
        {eylem ? <div className={stiller.eylem}>{eylem}</div> : null}
      </Card>
    </article>
  );
}
