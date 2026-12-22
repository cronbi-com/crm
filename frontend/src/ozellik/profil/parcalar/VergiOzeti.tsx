import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { yuzde } from '@/uygulama/bicim';
import { vergiAi } from '../ai';
import stiller from '../profil.module.css';
import type { VergiOzeti as VergiOzetiVerisi } from '../useProfil';
import { belgeCumlesi } from './metinler';

/**
 * Vergi profilini düz cümlelerle anlatır. Oran sunucudan gelir.
 * Başlık satırının sağında vergi profilinin AI düğmesi durur.
 */
export function VergiOzeti({ vergi }: { vergi: VergiOzetiVerisi }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} aria-labelledby="profil-vergi-basligi">
      <AiBaslikSatiri ai={vergiAi(t, vergi.kod, vergi.ad)} varsayilanEylemler={UCLU_EYLEMLER}>
        <h2 id="profil-vergi-basligi" className={stiller.baslik}>
          {t('profil:vergi.baslik')}
        </h2>
      </AiBaslikSatiri>
      <div className={stiller.paragraflar}>
        <p className={stiller.vurgu}>{t('profil:vergi.profil', { ad: vergi.ad })}</p>
        <p className={stiller.metin}>{vergi.aciklama}</p>
        <p className={stiller.metin}>{belgeCumlesi(vergi.belgeTuru, t)}</p>
        <p className={stiller.metin}>{t('profil:vergi.stopajNedir')}</p>
        <p className={stiller.metin}>
          {vergi.stopajOrani === null
            ? t('profil:vergi.stopajBekliyor')
            : t('profil:vergi.stopajOrani', { oran: yuzde(vergi.stopajOrani) })}
        </p>
      </div>
      <Link to="/belgeler" className={stiller.baglanti}>
        {t('profil:vergi.belgelereGidin')}
      </Link>
    </section>
  );
}
