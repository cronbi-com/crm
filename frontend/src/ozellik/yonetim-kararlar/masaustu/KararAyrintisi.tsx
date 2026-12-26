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
import { Tag } from 'antd';
import type { ReactNode } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { aiOznitelikleri, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { tarih, tarihGunu } from '@/uygulama/bicim';
import type { KararSecimi } from '../model';
import { durumAdi, konuAdi, type KartDurumu } from '../parcalar/metinler';
import type { KararKartVerisi } from '../useKararlar';
import stiller from './KararlarMasaustu.module.css';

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

/** Kararın görünen durumu. Son günü geçen bekleyen karar "gecikti" olur. */
export function kartDurumu(karar: KararKartVerisi): KartDurumu {
  if (karar.eylem === 'onaylandi' || karar.eylem === 'reddedildi') return karar.eylem;
  return karar.gecikti ? 'gecikti' : 'bekliyor';
}

export interface KararAyrintisiOzellikleri {
  karar: KararKartVerisi;
  /** Seçimi onaylatan pencereyi açar. Para ve karar işi her zaman iki adımdır. */
  secimiAc: (karar: KararKartVerisi, secim: KararSecimi, acan: HTMLElement) => void;
  /** Asistan taslağı çekmecesini açar. Verilmezse düğme görünmez. */
  taslakAc?: (karar: KararKartVerisi, acan: HTMLElement) => void;
}

/**
 * Seçili kararın ayrıntı paneli.
 * Üstte konu, durum ve AI düğmesi durur. Ortada açıklama, neden, tutar ve son gün vardır.
 * Altta eylemler durur.
 * Ekranın tek ana düğmesi bu paneldeki "Onaylayın" düğmesidir.
 */
export function KararAyrintisi({ karar, secimiAc, taslakAc }: KararAyrintisiOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = `karar-ayrinti-${karar.no}`;
  const durum = kartDurumu(karar);
  const bekliyor = karar.kartDurumu === 'bekliyor';

  let not: string | null = null;
  if (karar.eylem === 'kapanis') not = t('yonetim-kararlar:kart.kapanisNotu');
  if (karar.eylem === 'sahipVerir') not = t('yonetim-kararlar:kart.sahipVerir');
  if (karar.eylem === 'onaylandi') not = t('yonetim-kararlar:kart.onaylandi');
  if (karar.eylem === 'reddedildi') not = t('yonetim-kararlar:kart.reddedildi');

  return (
    <article
      className={stiller.ayrinti}
      aria-labelledby={baslikKimligi}
      {...aiOznitelikleri('karar-ayrintisi', karar.ai)}
    >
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

      <h2 id={baslikKimligi} className={stiller.ayrintiBasligi}>
        {karar.baslik}
      </h2>
      <p className={stiller.metin}>{karar.aciklama}</p>

      {bekliyor && karar.sonTarih && karar.gecikti ? (
        <div className={stiller.gecikme} role="note">
          <WarningOutlined aria-hidden className={stiller.gecikmeSimgesi} />
          <div className={stiller.gecikmeMetni}>
            <p className={stiller.gecikmeBasligi}>{t('yonetim-kararlar:telefon.gecikmeBasligi')}</p>
            <p className={stiller.metin}>
              <Trans
                i18nKey="yonetim-kararlar:telefon.gecikmeCumlesi"
                values={{ tarih: tarih(karar.sonTarih) }}
                components={{ tarih: <time dateTime={karar.sonTarih} /> }}
              />
            </p>
          </div>
        </div>
      ) : null}

      <div className={stiller.bilgiler}>
        {bekliyor ? (
          <section className={stiller.bilgi} aria-labelledby={`${baslikKimligi}-neden`}>
            <h3 id={`${baslikKimligi}-neden`} className={stiller.bilgiBasligi}>
              {t('yonetim-kararlar:telefon.nedenBasligi')}
            </h3>
            <p className={stiller.metin}>{karar.neden}</p>
          </section>
        ) : null}

        {karar.etki ? (
          <section className={stiller.bilgi} aria-labelledby={`${baslikKimligi}-etki`}>
            <h3 id={`${baslikKimligi}-etki`} className={stiller.bilgiBasligi}>
              <WalletOutlined aria-hidden /> {t('yonetim-kararlar:masaustu.etkiBasligi')}
            </h3>
            <p className={stiller.tutar}>
              <TutarCumlesi deger={karar.etki.tutar} kalip={karar.etki.cumle} ai={karar.etkiAi} />
            </p>
          </section>
        ) : null}

        {bekliyor && karar.sonTarih && !karar.gecikti ? (
          <section className={stiller.bilgi} aria-labelledby={`${baslikKimligi}-gun`}>
            <h3 id={`${baslikKimligi}-gun`} className={stiller.bilgiBasligi}>
              <CalendarOutlined aria-hidden /> {t('yonetim-kararlar:masaustu.sonGunBasligi')}
            </h3>
            <p className={stiller.metin}>
              <Trans
                i18nKey="yonetim-kararlar:telefon.sonGun"
                values={{ tarih: tarihGunu(karar.sonTarih) }}
                components={{ tarih: <time dateTime={karar.sonTarih} /> }}
              />
            </p>
          </section>
        ) : null}
      </div>

      <div className={stiller.eylem}>
        {not ? <p className={stiller.not}>{not}</p> : null}
        {karar.eylem === 'sec' ? (
          <>
            <p className={stiller.metin}>{t('yonetim-kararlar:masaustu.secimNotu')}</p>
            <EylemSatiri>
              <AnaDugme
                aria-describedby={baslikKimligi}
                onClick={(olay) => secimiAc(karar, 'onayla', olay.currentTarget)}
              >
                {t('yonetim-kararlar:kart.onayla')}
              </AnaDugme>
              <IkincilDugme
                aria-describedby={baslikKimligi}
                onClick={(olay) => secimiAc(karar, 'reddet', olay.currentTarget)}
              >
                {t('yonetim-kararlar:kart.reddet')}
              </IkincilDugme>
              {taslakAc ? (
                <IkincilDugme
                  icon={<RobotOutlined aria-hidden />}
                  aria-describedby={baslikKimligi}
                  onClick={(olay) => taslakAc(karar, olay.currentTarget)}
                >
                  {t('yonetim-kararlar:taslak.hazirlayin')}
                </IkincilDugme>
              ) : null}
            </EylemSatiri>
          </>
        ) : (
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
        )}
      </div>
    </article>
  );
}
