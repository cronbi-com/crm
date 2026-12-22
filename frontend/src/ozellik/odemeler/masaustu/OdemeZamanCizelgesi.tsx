import { CheckCircleFilled } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { ConfigProvider, Timeline, type TimelineProps } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { bosluk } from '@/tasarim';
import { ay, tarihGunu } from '@/uygulama/bicim';
import { GecmisTutarCumlesi } from '../parcalar/GecmisTutarCumlesi';
import { odemeAi, yalnizBaglam } from '../parcalar/ai';
import type { OdemeAyi, OdemeSatiri } from '../useOdemeler';
import stiller from './masaustu.module.css';

/** Zaman çizgisindeki işaretin boyutu boşluk ölçeğinden gelir. */
const CIZELGE_TEMASI = { components: { Timeline: { dotSize: bosluk.b5 } } };

function BelgeSatiri({ odeme, personel }: { odeme: OdemeSatiri; personel: boolean }) {
  const { t } = useTranslation();
  if (odeme.belgeDurumu === 'gerekmiyor') {
    return <p className={stiller.ikincil}>{t('odemeler:telefon.gecmis.belgeGerekmiyor')}</p>;
  }
  if (personel) {
    return (
      <p className={stiller.ikincil}>
        {odeme.belgeDurumu === 'geldi'
          ? t('odemeler:telefon.gecmis.belgeGeldiPersonel')
          : t('odemeler:telefon.gecmis.belgeBekleniyorPersonel')}
      </p>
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
  /** Her ödeme kendi kaydıdır. AI düğmesi satırın sonunda durur. Tutar ve durum yalnız bağlamdır. */
  const ai = odemeAi(t, odeme, personel);
  const icAi = yalnizBaglam(ai);
  return (
    <div className={stiller.odeme}>
      <p className={stiller.odemeGunu}>{tarihGunu(odeme.odemeTarihi)}</p>
      <div className={stiller.odemeMetni}>
        <h4 className={stiller.odemeBasligi}>
          {personel
            ? t('odemeler:bekleyen.blokBaslikOrtak', { ad: odeme.ortakAdi, ay: ayMetni })
            : t('odemeler:bekleyen.blokBaslik', { ay: ayMetni })}
        </h4>
        <p className={stiller.cumle}>
          <GecmisTutarCumlesi satir={odeme.tutarSatiri} personel={personel} ai={icAi} />
        </p>
      </div>
      <div className={stiller.odemeYani}>
        <DurumEtiketi durum={odeme.etiket} ai={icAi} />
        <BelgeSatiri odeme={odeme} personel={personel} />
      </div>
      <AiDugmesi ai={ai} yer="satir" className={stiller.odemeAi} />
    </div>
  );
}

/**
 * Bir ayın kartı. Her satırda solda ödeme günü, ortada tutar, sağda durum durur.
 * Masaüstünde gün ayrı bir sütundadır. Bu yüzden göz tarihleri tek hizada tarar.
 */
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
 * Yapılan ödemeler, masaüstü. Her ay kendi kartındadır.
 * Ekran hesap yapmaz. Yalnız sunucunun ödemelerini aylara göre gösterir.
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
    <section className={stiller.anaSutun} aria-labelledby={baslikKimligi} data-bolum="gecmis">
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
          <div className={stiller.altSatir}>
            <p className={stiller.ikincil} aria-live="polite">
              {t('odemeler:yapilan.sayac', { toplam, gorunen })}
            </p>
            {dahaFazlaVar ? (
              <IkincilDugme onClick={dahaFazlaGoster}>
                {t('odemeler:yapilan.dahaFazla')}
              </IkincilDugme>
            ) : null}
          </div>
        </>
      )}
    </section>
  );
}
