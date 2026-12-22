import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { NumaraliAdimlar } from '@/katalog/NumaraliAdimlar';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { SiradakiBelge } from '../useBelgeler';
import stiller from './FaturaBilgisi.module.css';

/**
 * Faturaya yazılacak tutarları, alıcı şirketi ve adımları gösterir.
 * Her bölümün başlık satırının sağında o bölümün AI düğmesi durur.
 */
export function FaturaBilgisi({ belge }: { belge: SiradakiBelge }) {
  const { t } = useTranslation();
  const faturaBasligi = useId();
  const aliciBasligi = useId();
  return (
    <>
      <section className={stiller.bolum} aria-labelledby={faturaBasligi}>
        <AiBaslikSatiri ai={belge.faturaAi} varsayilanEylemler={UCLU_EYLEMLER}>
          <h2 id={faturaBasligi} className={stiller.baslik}>
            {t('belgeler:fatura.baslik')}
          </h2>
        </AiBaslikSatiri>
        <ul className={stiller.cumleler}>
          {belge.faturaCumleleri.map((cumle) => (
            <li key={cumle.anahtar} className={stiller.cumle} data-anahtar={cumle.anahtar}>
              {cumle.deger === null ? (
                cumle.kalip
              ) : (
                <TutarCumlesi deger={cumle.deger} kalip={cumle.kalip} ai={belge.tutarAi} />
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className={stiller.bolum} aria-labelledby={aliciBasligi}>
        <AiBaslikSatiri ai={belge.aliciAi} varsayilanEylemler={UCLU_EYLEMLER}>
          <h2 id={aliciBasligi} className={stiller.baslik}>
            {t('belgeler:alici.baslik')}
          </h2>
        </AiBaslikSatiri>
        <dl className={stiller.alici}>
          {belge.alici.map((bilgi) => (
            <div key={bilgi.anahtar} className={stiller.ciftler}>
              <dt className={stiller.etiket}>{bilgi.etiket}</dt>
              <dd className={stiller.deger}>{bilgi.deger}</dd>
            </div>
          ))}
        </dl>
      </section>

      <NumaraliAdimlar
        baslik={t('belgeler:adimlar.baslik')}
        adimlar={belge.adimlar}
        ai={belge.ai}
      />
    </>
  );
}
