import { Avatar, Descriptions } from 'antd';
import { Trans, useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { tarihGunu } from '@/uygulama/bicim';
import type { TalepIslemi } from '../model';
import { yalnizBaglam } from '../ai';
import { basHarfler } from '../parcalar/metinler';
import type { TalepSatiri } from '../useOdemeTalepleri';
import stiller from './OdemelerMasaustu.module.css';

const TUTAR_YERI = { tutar: '{{tutar}}' };

export interface TalepAyrintisiOzellikleri {
  talep: TalepSatiri;
  /**
   * Toplu onay düğmesi ekranda varsa doğrudur.
   * O zaman bu paneldeki düğmeler ikincil olur. Böylece ekranda tek ana düğme kalır.
   */
  topluVar: boolean;
  /** Onay adımını açar. */
  isleSec: (talep: TalepSatiri, islem: TalepIslemi, acan: HTMLElement) => void;
}

/**
 * Seçili talebin ayrıntı paneli.
 * Üstte ortak ve sağ üstte AI düğmesi, ortada ödenecek tutar ve vergi dökümü, altta işler durur.
 * Tutar ve etiketler kaydı yalnız bağlam olarak taşır. Panelin düğmesi onları da kapsar.
 */
export function TalepAyrintisi({ talep, topluVar, isleSec }: TalepAyrintisiOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = `talep-ayrinti-${talep.no}`;
  const OnayDugmesi = topluVar ? IkincilDugme : AnaDugme;
  const icerik = yalnizBaglam(talep.ai);

  return (
    <article className={stiller.ayrinti} aria-labelledby={baslikKimligi}>
      <AiBaslikSatiri ai={talep.ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <div className={stiller.kisi}>
          <Avatar size={56} className={stiller.avatar} aria-hidden>
            {basHarfler(talep.ortakAdi)}
          </Avatar>
          <div className={stiller.kisiMetni}>
            <h2 id={baslikKimligi} className={stiller.ayrintiBasligi}>
              {talep.ortakAdi}
            </h2>
            <p className={stiller.ikincil}>{talep.talepNo}</p>
          </div>
        </div>
      </AiBaslikSatiri>

      <div className={stiller.etiketler}>
        <DurumEtiketi durum={talep.durum.durum} metin={talep.durum.metin} ai={icerik} />
        <DurumEtiketi durum={talep.belgeDurumu.durum} metin={talep.belgeDurumu.metin} ai={icerik} />
      </div>

      <div className={stiller.tutarAlani}>
        <p className={stiller.tutar}>
          <TutarCumlesi
            deger={talep.odenecekTutar}
            kalip={t('yonetim-odemeler:telefon.kart.odenecek', TUTAR_YERI)}
            ai={icerik}
          />
        </p>
        <p className={stiller.metin}>{talep.vergiCumlesi}</p>
      </div>

      <Descriptions
        column={1}
        size="small"
        className={stiller.dokum}
        items={[
          {
            key: 'kdvHaric',
            label: t('yonetim-odemeler:liste.kdvHaric'),
            children: talep.kdvHaric,
          },
          { key: 'kdv', label: t('yonetim-odemeler:liste.kdv'), children: talep.kdv },
          { key: 'stopaj', label: t('yonetim-odemeler:liste.stopaj'), children: talep.stopaj },
          {
            key: 'odenecek',
            label: t('yonetim-odemeler:liste.odenecek'),
            children: talep.odenecek,
          },
          { key: 'belge', label: t('yonetim-odemeler:liste.belge'), children: talep.belge },
        ]}
      />

      <p className={stiller.metin}>
        <Trans
          i18nKey="yonetim-odemeler:telefon.kart.odemeGunu"
          values={{ tarih: tarihGunu(talep.odemeTarihi) }}
          components={{ tarih: <time dateTime={talep.odemeTarihi} /> }}
        />
      </p>

      {talep.secenekler.length > 0 ? (
        <EylemSatiri>
          {talep.secenekler.includes('onayla') ? (
            <OnayDugmesi
              aria-describedby={baslikKimligi}
              onClick={(olay) => isleSec(talep, 'onayla', olay.currentTarget)}
            >
              {t('yonetim-odemeler:telefon.kart.onaylayin')}
            </OnayDugmesi>
          ) : null}
          {talep.secenekler.includes('beklet') ? (
            <IkincilDugme
              aria-describedby={baslikKimligi}
              onClick={(olay) => isleSec(talep, 'beklet', olay.currentTarget)}
            >
              {t('yonetim-odemeler:telefon.kart.bekletin')}
            </IkincilDugme>
          ) : null}
        </EylemSatiri>
      ) : (
        <p className={stiller.ikincil}>{t('yonetim-odemeler:masaustu.islemYok')}</p>
      )}
    </article>
  );
}
