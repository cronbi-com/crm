import { DownOutlined, UpOutlined } from '@ant-design/icons';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { Acilir } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { degerOzeti, yalnizBoslukDegisti } from './degerOzeti';
import stiller from './DegisenBilgiler.module.css';

type Degisiklik = Sema<'CrmDenetimDegisikligi'>;

/** Bu sayıya kadar bütün değişiklikler görünür. Tek değişiklik için düğme çizilmez. */
const HEPSI_GORUNEN = 3;
/** Değişiklik daha çoksa yalnız ilk ikisi görünür. Kalanını düğme açar. */
const ILK_GORUNEN = 2;

function Deger({ etiket, deger }: { etiket: string; deger: string | null }) {
  const { t } = useTranslation();
  return (
    <div className={stiller.deger}>
      <dt>{etiket}</dt>
      <dd data-bos={deger ? undefined : 'evet'}>{deger || t('crm:denetim.bosDeger')}</dd>
    </div>
  );
}

/** Bir bilginin adı, eski değeri ve yeni değeri. Uzun metnin tamamını bilginin düğmesi açar. */
function Bilgi({ satir, aciklayan }: { satir: Degisiklik; aciklayan: string | undefined }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [acik, acikAyarla] = useState(false);
  const ozet = degerOzeti(satir.eski, satir.yeni);
  const gorunen = ozet && !acik ? ozet : satir;
  return (
    <li className={stiller.bilgi}>
      <div className={stiller.baslik}>
        <p id={`${kimlik}-alan`} className={stiller.alan}>
          {satir.alan}
        </p>
        {ozet ? (
          <IkincilDugme
            className={stiller.dugme}
            aria-expanded={acik}
            aria-controls={kimlik}
            aria-describedby={[`${kimlik}-alan`, aciklayan].filter(Boolean).join(' ')}
            onClick={() => acikAyarla(!acik)}
          >
            {acik ? t('crm:denetim.metniKisaltin') : t('crm:denetim.metniGosterin')}
          </IkincilDugme>
        ) : null}
      </div>
      <dl id={kimlik} className={stiller.degerler}>
        <Deger etiket={t('crm:denetim.eskiDeger')} deger={gorunen.eski} />
        <Deger etiket={t('crm:denetim.yeniDeger')} deger={gorunen.yeni} />
      </dl>
      {yalnizBoslukDegisti(satir.eski, satir.yeni) ? (
        <p className={stiller.not}>{t('crm:denetim.yalnizBosluk')}</p>
      ) : null}
    </li>
  );
}

interface ListeOzellikleri {
  etiket: string;
  satirlar: readonly Degisiklik[];
  aciklayan: string | undefined;
}

function Liste({ etiket, satirlar, aciklayan }: ListeOzellikleri) {
  return (
    <ul className={stiller.liste} aria-label={etiket}>
      {satirlar.map((satir, sira) => (
        // Aynı adlı iki bilgi olabilir. Liste sıralanmaz, bu yüzden sıra anahtar olur.
        <Bilgi key={sira} satir={satir} aciklayan={aciklayan} />
      ))}
    </ul>
  );
}

export interface DegisenBilgilerOzellikleri {
  degisiklikler: readonly Degisiklik[];
  /** İşlemi anlatan cümlenin kimliği. Düğmenin hangi işleme ait olduğunu söyler. */
  aciklayan?: string;
}

/**
 * Bir işlemde değişen bilgiler: bilginin adı, eski değeri ve yeni değeri.
 * İki değeri her zaman yazı ayırır. Düğme yerinde durur, kalan bilgiler altında açılır.
 */
export function DegisenBilgiler({ degisiklikler, aciklayan }: DegisenBilgilerOzellikleri) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [acik, acikAyarla] = useState(false);
  if (degisiklikler.length === 0) return null;
  const hepsi = degisiklikler.length <= HEPSI_GORUNEN;
  const gorunen = hepsi ? degisiklikler : degisiklikler.slice(0, ILK_GORUNEN);
  const kalan = degisiklikler.slice(gorunen.length);
  return (
    <div className={stiller.kap}>
      <Liste etiket={t('crm:denetim.degisenBilgiler')} satirlar={gorunen} aciklayan={aciklayan} />
      {kalan.length > 0 ? (
        <>
          <IkincilDugme
            className={stiller.dugme}
            icon={acik ? <UpOutlined aria-hidden="true" /> : <DownOutlined aria-hidden="true" />}
            aria-expanded={acik}
            aria-controls={kimlik}
            aria-describedby={aciklayan}
            onClick={() => acikAyarla(!acik)}
          >
            {acik
              ? t('crm:denetim.kalaniGizleyin', { sayi: kalan.length })
              : t('crm:denetim.kalaniGosterin', { sayi: kalan.length })}
          </IkincilDugme>
          <div id={kimlik} className={stiller.kalan}>
            <Acilir acik={acik}>
              <Liste
                etiket={t('crm:denetim.kalanBilgiler')}
                satirlar={kalan}
                aciklayan={aciklayan}
              />
            </Acilir>
          </div>
        </>
      ) : null}
    </div>
  );
}
