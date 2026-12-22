import { CheckCircleFilled } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { ConfigProvider, Timeline, type TimelineProps } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { bosluk } from '@/tasarim';
import { ay, tarihGunu } from '@/uygulama/bicim';
import type { OdemeAyi, OdemeSatiri } from '../useOdemeler';
import { GecmisTutarCumlesi } from '../parcalar/GecmisTutarCumlesi';
import { odemeAi, yalnizBaglam } from '../parcalar/ai';
import stiller from './telefon.module.css';

/** Zaman çizgisindeki işaretin boyutu boşluk ölçeğinden gelir. */
const CIZELGE_TEMASI = { components: { Timeline: { dotSize: bosluk.b5 } } };

function BelgeSatiri({ odeme, personel }: { odeme: OdemeSatiri; personel: boolean }) {
  const { t } = useTranslation();
  if (odeme.belgeDurumu === 'gerekmiyor') {
    return <p className={stiller.ikincil}>{t('odemeler:telefon.gecmis.belgeGerekmiyor')}</p>;
  }
  if (personel) {
    return odeme.belgeDurumu === 'geldi' ? (
      <p className={stiller.ikincil}>{t('odemeler:telefon.gecmis.belgeGeldiPersonel')}</p>
    ) : (
      <p className={stiller.ikincil}>{t('odemeler:telefon.gecmis.belgeBekleniyorPersonel')}</p>
    );
  }
  return (
    <Link to="/belgeler" className={stiller.baglanti}>
      {odeme.belgeDurumu === 'geldi'
        ? t('odemeler:telefon.gecmis.belgeGorun')
        : t('odemeler:telefon.gecmis.belgeYukleyin')}
    </Link>
  );
}

function Odeme({ odeme, personel }: { odeme: OdemeSatiri; personel: boolean }) {
  const { t } = useTranslation();
  const ayMetni = ay(odeme.ay);
  /** Her ödeme kendi kaydıdır. AI düğmesi satırın başlık sırasının sonunda durur. */
  const ai = odemeAi(t, odeme, personel);
  return (
    <div className={stiller.odeme}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <div className={stiller.kartUst}>
          <h4 className={stiller.odemeBasligi}>
            {personel
              ? t('odemeler:bekleyen.blokBaslikOrtak', { ad: odeme.ortakAdi, ay: ayMetni })
              : t('odemeler:bekleyen.blokBaslik', { ay: ayMetni })}
          </h4>
          <DurumEtiketi durum={odeme.etiket} ai={yalnizBaglam(ai)} />
        </div>
      </AiBaslikSatiri>
      <p className={stiller.cumle}>
        {t('odemeler:bekleyen.tarihYapildi', { tarih: tarihGunu(odeme.odemeTarihi) })}
      </p>
      <p className={stiller.cumle}>
        <GecmisTutarCumlesi satir={odeme.tutarSatiri} personel={personel} ai={yalnizBaglam(ai)} />
      </p>
      <BelgeSatiri odeme={odeme} personel={personel} />
    </div>
  );
}

/** Bir ayın kartı. Başlıkta ay ve ödeme sayısı, altında zaman çizgisi durur. */
function AyKarti({ grup, personel }: { grup: OdemeAyi; personel: boolean }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const ogeler: NonNullable<TimelineProps['items']> = grup.odemeler.map((odeme) => ({
    key: odeme.no,
    icon: <CheckCircleFilled aria-hidden="true" className={stiller.isaret} />,
    content: <Odeme odeme={odeme} personel={personel} />,
  }));
  return (
    <section className={stiller.kart} aria-labelledby={baslikKimligi}>
      <header className={stiller.ayBasligi}>
        <h3 id={baslikKimligi} className={stiller.kartBasligi}>
          {ay(grup.ay)}
        </h3>
        <p className={stiller.ikincil}>
          {t('odemeler:telefon.gecmis.aySayisi', { sayi: grup.odemeler.length })}
        </p>
      </header>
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
    </section>
  );
}

export interface OdemeZamanCizelgesiOzellikleri {
  aylar: OdemeAyi[];
  toplam: number;
  gorunen: number;
  personel: boolean;
  dahaFazlaVar: boolean;
  dahaFazlaGoster: () => void;
}

/**
 * Yapılan ödemeler. Her ay kendi kartındadır. Kartın içinde antd Timeline vardır.
 * Yeni ay önce gelir. Ekran hesap yapmaz. Yalnız sunucunun ödemelerini gruplar.
 */
export function OdemeZamanCizelgesi({
  aylar,
  toplam,
  gorunen,
  personel,
  dahaFazlaVar,
  dahaFazlaGoster,
}: OdemeZamanCizelgesiOzellikleri) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi} data-bolum="gecmis">
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('odemeler:yapilan.baslik')}
      </h2>
      {aylar.length === 0 ? (
        <p className={stiller.cumle}>{t('odemeler:yapilan.bos')}</p>
      ) : (
        <>
          {aylar.map((grup) => (
            <AyKarti key={grup.ay} grup={grup} personel={personel} />
          ))}
          <p className={stiller.ikincil} aria-live="polite">
            {t('odemeler:yapilan.sayac', { toplam, gorunen })}
          </p>
          {dahaFazlaVar ? (
            <div>
              <IkincilDugme onClick={dahaFazlaGoster}>
                {t('odemeler:yapilan.dahaFazla')}
              </IkincilDugme>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
