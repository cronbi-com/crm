import { Collapse } from 'antd';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { ay, tarihGunu } from '@/uygulama/bicim';
import { DokumCumlesi } from '../parcalar/DokumCumlesi';
import { yalnizBaglam } from '../parcalar/ai';
import type { OdemeSatiri } from '../useOdemeler';
import stiller from './telefon.module.css';

/**
 * Bekleyen bir ödemenin kartı. Önce tarih ve yatacak tutar görünür.
 * Vergi dökümü açılır bölümde durur. Kart kendi yüzeyiyle ayrılır.
 * AI düğmesi başlık satırının sağında durur. Basınca ödemenin üçlü AI eylemleri açılır.
 */
export function BekleyenKarti({
  odeme,
  personel,
  ai,
}: {
  odeme: OdemeSatiri;
  personel: boolean;
  /** Ödemenin AI bağlamı. Kartın AI düğmesi bu bağlamla açılır. */
  ai?: AiBaglami;
}) {
  const { t } = useTranslation();
  const icAi = ai ? yalnizBaglam(ai) : undefined;
  const baslikKimligi = useId();
  const ayMetni = ay(odeme.ay);
  const dokumVar = odeme.satirlar.length > 1;
  return (
    <article className={stiller.kart} aria-labelledby={baslikKimligi}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <div className={stiller.kartUst}>
          <h3 id={baslikKimligi} className={stiller.kartBasligi}>
            {personel
              ? t('odemeler:bekleyen.blokBaslikOrtak', { ad: odeme.ortakAdi, ay: ayMetni })
              : t('odemeler:bekleyen.blokBaslik', { ay: ayMetni })}
          </h3>
          <DurumEtiketi durum={odeme.etiket} ai={icAi} />
        </div>
      </AiBaslikSatiri>
      <p className={stiller.vurguluCumle}>
        {t('odemeler:bekleyen.tarihYapilacak', { tarih: tarihGunu(odeme.odemeTarihi) })}
      </p>
      <p className={stiller.cumle}>
        <DokumCumlesi satir={odeme.tutarSatiri} personel={personel} ai={icAi} />
      </p>
      {dokumVar ? (
        <Collapse
          ghost
          size="large"
          className={stiller.dokumAcilir}
          items={[
            {
              key: 'dokum',
              label: t('odemeler:telefon.bekleyen.dokum'),
              children: (
                <ol className={stiller.dokum}>
                  {odeme.satirlar.map((satir) => (
                    <li key={satir.tur}>
                      <DokumCumlesi satir={satir} personel={personel} ai={icAi} />
                    </li>
                  ))}
                </ol>
              ),
            },
          ]}
        />
      ) : null}
    </article>
  );
}
