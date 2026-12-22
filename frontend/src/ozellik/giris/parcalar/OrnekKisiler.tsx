import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { OrnekKisiSecenegi } from '../useGirisModeli';
import stiller from './parcalar.module.css';

/**
 * Geliştirmede örnek kişiyle giriş. Yayın derlemesinde hiç çizilmez.
 * Sahip, Muhasebe, Operasyon, Ağ lideri ve dört ortak türü listelenir.
 */
export function OrnekKisiler({
  kisiler,
  sec,
  bekleniyor,
}: {
  kisiler: readonly OrnekKisiSecenegi[];
  sec: (kimlik: string) => void;
  bekleniyor: boolean;
}) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.ornekBolum} aria-labelledby={baslikKimligi} data-ornek-kisiler>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {t('giris:ornek.baslik')}
      </h2>
      <BilgiKutusu>{t('giris:ornek.aciklama')}</BilgiKutusu>
      <ul className={stiller.liste}>
        {kisiler.map((kisi) => (
          <li key={kisi.kimlik} className={stiller.oge}>
            <IkincilDugme block disabled={bekleniyor} onClick={() => sec(kisi.kimlik)}>
              {kisi.etiket}
            </IkincilDugme>
            <p className={stiller.ikincilMetin}>{kisi.aciklama}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
