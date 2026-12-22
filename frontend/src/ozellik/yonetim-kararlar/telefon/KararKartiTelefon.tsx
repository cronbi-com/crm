import {
  AuditOutlined,
  CalendarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  ControlOutlined,
  RobotOutlined,
  ScheduleOutlined,
  WalletOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Card, Tag } from 'antd';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { aiOznitelikleri, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { tarih, tarihGunu } from '@/uygulama/bicim';
import type { KararKartVerisi } from '../useKararlar';
import { durumAdi, konuAdi, type KartDurumu } from '../parcalar/metinler';
import stiller from './KararKartiTelefon.module.css';

const KONU_SIMGESI: Record<KararKartVerisi['tur'], ReactNode> = {
  odeme_talebi: <WalletOutlined aria-hidden />,
  kural_seti: <ControlOutlined aria-hidden />,
  politika: <AuditOutlined aria-hidden />,
  ay_kapanisi: <ScheduleOutlined aria-hidden />,
};

const DURUM_SIMGESI: Record<KartDurumu, ReactNode> = {
  bekliyor: <ClockCircleOutlined aria-hidden />,
  gecikti: <WarningOutlined aria-hidden />,
  onaylandi: <CheckCircleOutlined aria-hidden />,
  reddedildi: <CloseCircleOutlined aria-hidden />,
};

function kartDurumu(karar: KararKartVerisi): KartDurumu {
  if (karar.eylem === 'onaylandi' || karar.eylem === 'reddedildi') return karar.eylem;
  return karar.gecikti ? 'gecikti' : 'bekliyor';
}

export interface KararKartiTelefonOzellikleri {
  karar: KararKartVerisi;
  /** Karar çekmecesini açar. Yalnız seçim yapılabilen kartta kullanılır. */
  kararVer: (karar: KararKartVerisi, acan: HTMLElement) => void;
  /** Asistan taslağı çekmecesini açar. Verilmezse düğme görünmez. */
  taslakAc?: (karar: KararKartVerisi, acan: HTMLElement) => void;
}

/**
 * Telefonda tek karar kartı.
 * Üstte konu, durum ve AI düğmesi durur. Ortada açıklama, neden, tutar ve son gün vardır.
 * Altta tek eylem durur.
 * Geciken kartta son gün uyarı yüzeyinde, uyarı simgesi ve "Gecikti" sözüyle görünür.
 */
export function KararKartiTelefon({ karar, kararVer, taslakAc }: KararKartiTelefonOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = `karar-${karar.no}`;
  const durum = kartDurumu(karar);
  const bekliyor = karar.kartDurumu === 'bekliyor';

  let eylem: ReactNode;
  if (karar.eylem === 'sec') {
    eylem = (
      <IkincilDugme
        aria-describedby={baslikKimligi}
        onClick={(olay) => kararVer(karar, olay.currentTarget)}
        className={stiller.dugme}
      >
        {t('yonetim-kararlar:telefon.kararVerin')}
      </IkincilDugme>
    );
    if (taslakAc) {
      eylem = (
        <>
          {eylem}
          <IkincilDugme
            icon={<RobotOutlined aria-hidden />}
            aria-describedby={baslikKimligi}
            onClick={(olay) => taslakAc(karar, olay.currentTarget)}
            className={stiller.dugme}
          >
            {t('yonetim-kararlar:taslak.hazirlayin')}
          </IkincilDugme>
        </>
      );
    }
  } else {
    eylem = (
      <Link
        to={karar.baglanti.to}
        search={karar.baglanti.search}
        className={stiller.baglanti}
        aria-describedby={baslikKimligi}
      >
        {karar.eylem === 'kapanis'
          ? t('yonetim-kararlar:kart.kapanisiAc')
          : t('yonetim-kararlar:kart.incele')}
      </Link>
    );
  }

  let not: string | null = null;
  if (karar.eylem === 'kapanis') not = t('yonetim-kararlar:kart.kapanisNotu');
  if (karar.eylem === 'sahipVerir') not = t('yonetim-kararlar:kart.sahipVerir');
  if (karar.eylem === 'onaylandi') not = t('yonetim-kararlar:kart.onaylandi');
  if (karar.eylem === 'reddedildi') not = t('yonetim-kararlar:kart.reddedildi');

  return (
    <article
      className={stiller.kart}
      aria-labelledby={baslikKimligi}
      data-durum={durum}
      {...aiOznitelikleri('karar-karti', karar.ai)}
    >
      <Card variant="borderless" classNames={{ root: stiller.kok, body: stiller.govde }}>
        <AiBaslikSatiri ai={karar.ai} varsayilanEylemler={UCLU_EYLEMLER}>
          <div className={stiller.etiketler}>
            <Tag variant="filled" icon={KONU_SIMGESI[karar.tur]} className={stiller.konu}>
              {konuAdi(t, karar.tur)}
            </Tag>
            <Tag
              variant="filled"
              icon={DURUM_SIMGESI[durum]}
              className={stiller.durum}
              data-durum={durum}
            >
              {durumAdi(t, durum)}
            </Tag>
          </div>
        </AiBaslikSatiri>

        <h2 id={baslikKimligi} className={stiller.baslik}>
          {karar.baslik}
        </h2>
        <p className={stiller.metin}>{karar.aciklama}</p>

        {bekliyor ? (
          <div className={stiller.neden}>
            <h3 className={stiller.nedenBasligi}>{t('yonetim-kararlar:telefon.nedenBasligi')}</h3>
            <p className={stiller.metin}>{karar.neden}</p>
          </div>
        ) : null}

        {karar.etki ? (
          <div className={stiller.ayrinti}>
            <WalletOutlined aria-hidden className={stiller.simge} />
            <p className={stiller.tutar}>
              <TutarCumlesi deger={karar.etki.tutar} kalip={karar.etki.cumle} ai={karar.etkiAi} />
            </p>
          </div>
        ) : null}

        {bekliyor && karar.sonTarih ? (
          karar.gecikti ? (
            <div className={stiller.gecikme} role="note">
              <WarningOutlined aria-hidden className={stiller.gecikmeSimgesi} />
              <div className={stiller.gecikmeMetni}>
                <p className={stiller.gecikmeBasligi}>
                  {t('yonetim-kararlar:telefon.gecikmeBasligi')}
                </p>
                <p className={stiller.metin}>
                  <Trans
                    i18nKey="yonetim-kararlar:telefon.gecikmeCumlesi"
                    values={{ tarih: tarih(karar.sonTarih) }}
                    components={{ tarih: <time dateTime={karar.sonTarih} /> }}
                  />
                </p>
              </div>
            </div>
          ) : (
            <div className={stiller.ayrinti}>
              <CalendarOutlined aria-hidden className={stiller.simge} />
              <p className={stiller.metin}>
                <Trans
                  i18nKey="yonetim-kararlar:telefon.sonGun"
                  values={{ tarih: tarihGunu(karar.sonTarih) }}
                  components={{ tarih: <time dateTime={karar.sonTarih} /> }}
                />
              </p>
            </div>
          )
        ) : null}

        <div className={stiller.eylem}>
          {not ? <p className={stiller.not}>{not}</p> : null}
          {eylem}
        </div>
      </Card>
    </article>
  );
}
