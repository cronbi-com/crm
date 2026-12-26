import { CalendarOutlined } from '@ant-design/icons';
import { Avatar, Card } from 'antd';
import { Trans, useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { tarihGunu } from '@/uygulama/bicim';
import type { TalepIslemi } from '../model';
import type { TalepSatiri } from '../useOdemeTalepleri';
import { yalnizBaglam } from '../ai';
import { basHarfler } from '../parcalar/metinler';
import stiller from './TalepKarti.module.css';

/** Çeviride korunan tutar yeri. */
const TUTAR_YERI = { tutar: '{{tutar}}' };

export interface TalepKartiOzellikleri {
  talep: TalepSatiri;
  /** Onay adımını açar. */
  isleSec: (talep: TalepSatiri, islem: TalepIslemi, acan: HTMLElement) => void;
}

/**
 * Telefonda tek ödeme talebi kartı.
 * Üstte ortağın avatarı ve adı, sağ üstte AI düğmesi durur.
 * Ortada ödenecek tutar ve vergi dökümü, altta işler durur.
 * Tutar ve etiketler kaydı yalnız bağlam olarak taşır. Kartın düğmesi onları da kapsar.
 */
export function TalepKarti({ talep, isleSec }: TalepKartiOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = `talep-${talep.no}`;
  const icerik = yalnizBaglam(talep.ai);
  return (
    <article className={stiller.kart} aria-labelledby={baslikKimligi}>
      <Card variant="borderless" classNames={{ root: stiller.kok, body: stiller.govde }}>
        <AiBaslikSatiri ai={talep.ai} varsayilanEylemler={UCLU_EYLEMLER}>
          <div className={stiller.kisi}>
            <Avatar size={48} className={stiller.avatar} aria-hidden>
              {basHarfler(talep.ortakAdi)}
            </Avatar>
            <div className={stiller.kisiMetni}>
              <h3 id={baslikKimligi} className={stiller.ad}>
                {talep.ortakAdi}
              </h3>
              <p className={stiller.no}>{talep.talepNo}</p>
            </div>
          </div>
        </AiBaslikSatiri>

        <div className={stiller.etiketler}>
          <DurumEtiketi durum={talep.durum.durum} metin={talep.durum.metin} ai={icerik} />
          <DurumEtiketi
            durum={talep.belgeDurumu.durum}
            metin={talep.belgeDurumu.metin}
            ai={icerik}
          />
        </div>

        <p className={stiller.tutar}>
          <TutarCumlesi
            deger={talep.odenecekTutar}
            kalip={t('yonetim-odemeler:telefon.kart.odenecek', TUTAR_YERI)}
            ai={icerik}
          />
        </p>

        <p className={stiller.vergi}>{talep.vergiCumlesi}</p>

        <p className={stiller.gun}>
          <CalendarOutlined aria-hidden className={stiller.simge} />
          <span>
            <Trans
              i18nKey="yonetim-odemeler:telefon.kart.odemeGunu"
              values={{ tarih: tarihGunu(talep.odemeTarihi) }}
              components={{ tarih: <time dateTime={talep.odemeTarihi} /> }}
            />
          </span>
        </p>

        {talep.secenekler.length > 0 ? (
          <EylemSatiri>
            {talep.secenekler.includes('onayla') ? (
              <IkincilDugme
                aria-describedby={baslikKimligi}
                onClick={(olay) => isleSec(talep, 'onayla', olay.currentTarget)}
              >
                {t('yonetim-odemeler:telefon.kart.onaylayin')}
              </IkincilDugme>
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
        ) : null}
      </Card>
    </article>
  );
}
