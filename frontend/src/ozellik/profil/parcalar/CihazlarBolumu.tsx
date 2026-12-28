import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../profil.module.css';
import type { IsDurumu } from '../useHesabim';
import { Bolum, IsSonucu } from './Bolum';

/** Öteki telefon ve bilgisayarlardaki oturumları kapatır. Bu ekran açık kalır. */
export function CihazlarBolumu({ kapatma }: { kapatma: IsDurumu<void> }) {
  const { t } = useTranslation();
  return (
    <Bolum baslik={t('profil:cihazlar.baslik')}>
      <p className={stiller.metin}>{t('profil:cihazlar.aciklama')}</p>
      <IsSonucu
        hata={kapatma.suruyor ? null : kapatma.hata}
        basari={kapatma.oldu ? t('profil:cihazlar.cikildi') : null}
      />
      <IkincilDugme
        className={stiller.dugme}
        loading={kapatma.suruyor}
        onClick={() => kapatma.yap()}
      >
        {t('profil:cihazlar.cikin')}
      </IkincilDugme>
    </Bolum>
  );
}
