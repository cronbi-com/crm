import type { TFunction } from 'i18next';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { VeriGorunumu, type VeriModeli, type VeriSutunu } from '@/katalog/VeriGorunumu';
import { ay, tarih, tutar } from '@/uygulama/bicim';
import type { HucreDegeri, OdemeSatiri } from '../useOdemeler';
import { odemeAi } from './ai';
import stiller from './YapilanOdemeler.module.css';

/** Hücre değerini okunur yazıya çevirir. Boş değer söz olarak yazılır. */
function hucreMetni(t: TFunction, deger: HucreDegeri): string {
  if (typeof deger === 'number') return tutar(deger);
  switch (deger) {
    case 'yok':
      return t('odemeler:hucre.yok');
    case 'belliDegil':
      return t('odemeler:hucre.belliDegil');
    case 'bordro':
      return t('odemeler:hucre.bordro');
    case 'ucretsiz':
      return t('odemeler:hucre.ucretsiz');
  }
}

export interface YapilanOdemelerOzellikleri {
  satirlar: OdemeSatiri[];
  toplam: number;
  cokOrtakli: boolean;
  dahaFazlaVar: boolean;
  dahaFazlaGoster: () => void;
}

/** Yapılan ödemeler. Telefonda satır listesi, masaüstünde tablo olur. */
export function YapilanOdemeler({
  satirlar,
  toplam,
  cokOrtakli,
  dahaFazlaVar,
  dahaFazlaGoster,
}: YapilanOdemelerOzellikleri) {
  const { t } = useTranslation();
  const baslik = t('odemeler:yapilan.baslik');
  const baslikKimligi = useId();

  const sutunlar: VeriSutunu<OdemeSatiri>[] = [
    { anahtar: 'ay', baslik: t('odemeler:sutun.ay'), deger: (s) => ay(s.ay), birincil: true },
    ...(cokOrtakli
      ? [
          {
            anahtar: 'ortak',
            baslik: t('odemeler:sutun.ortak'),
            deger: (s: OdemeSatiri) => s.ortakAdi,
          },
        ]
      : []),
    {
      anahtar: 'odemeGunu',
      baslik: t('odemeler:sutun.odemeGunu'),
      deger: (s) => tarih(s.odemeTarihi),
      tur: 'tarih',
    },
    {
      anahtar: 'kdvHaric',
      baslik: t('odemeler:sutun.kdvHaric'),
      deger: (s) => hucreMetni(t, s.hucreler.kdvHaric),
      tur: 'tutar',
    },
    {
      anahtar: 'kdv',
      baslik: t('odemeler:sutun.kdv'),
      deger: (s) => hucreMetni(t, s.hucreler.kdv),
      tur: 'tutar',
    },
    {
      anahtar: 'stopaj',
      baslik: t('odemeler:sutun.stopaj'),
      deger: (s) => hucreMetni(t, s.hucreler.stopaj),
      tur: 'tutar',
    },
    {
      anahtar: 'odenecek',
      baslik: cokOrtakli ? t('odemeler:sutun.odenecekPersonel') : t('odemeler:sutun.odenecek'),
      deger: (s) => hucreMetni(t, s.hucreler.odenecek),
      tur: 'tutar',
    },
    {
      anahtar: 'durum',
      baslik: t('odemeler:sutun.durum'),
      deger: (s) => <DurumEtiketi durum={s.etiket} />,
      tur: 'durum',
    },
  ];

  const model: VeriModeli<OdemeSatiri> = {
    sutunlar,
    satirlar,
    satirAnahtari: (s) => s.no,
  };

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {baslik}
      </h2>
      {satirlar.length === 0 ? (
        <p className={stiller.metin}>{t('odemeler:yapilan.bos')}</p>
      ) : (
        <>
          <VeriGorunumu model={model} baslik={baslik} satirAi={(s) => odemeAi(t, s, cokOrtakli)} />
          <p className={stiller.metin} aria-live="polite">
            {t('odemeler:yapilan.sayac', { toplam, gorunen: satirlar.length })}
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
