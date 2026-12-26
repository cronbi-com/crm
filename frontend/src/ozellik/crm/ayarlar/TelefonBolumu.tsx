import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import baglantiStilleri from './Baglantilar.module.css';
import takvimStilleri from './TelefonTakvimi.module.css';
import { useKisiKarti } from './useKisiKarti';

function Telefon({ ad, adimlar }: { ad: string; adimlar: readonly string[] }) {
  return (
    <li className={baglantiStilleri.telefon}>
      <h3 className={stiller.kartAdi}>{ad}</h3>
      <ol className={takvimStilleri.adimlar}>
        {adimlar.map((adim) => (
          <li key={adim}>{adim}</li>
        ))}
      </ol>
    </li>
  );
}

/**
 * Telefonun rehberi ve takvimi. Kullanıcı CRM'e bağladığı hesabı telefonuna da ekler.
 * Hesap bağlamak istemeyen kullanıcı kişilerini dosya olarak indirir.
 */
export function TelefonBolumu() {
  const { t } = useTranslation();
  const kart = useKisiKarti();
  return (
    <Bolum baslik={t('crm:baglanti.telefon.baslik')}>
      <p className={stiller.cumle}>{t('crm:baglanti.telefon.aciklama')}</p>
      <ul className={baglantiStilleri.telefonlar}>
        <Telefon
          ad={t('crm:baglanti.telefon.iphone.ad')}
          adimlar={[
            t('crm:baglanti.telefon.iphone.adim1'),
            t('crm:baglanti.telefon.iphone.adim2'),
            t('crm:baglanti.telefon.iphone.adim3'),
            t('crm:baglanti.telefon.iphone.adim4'),
            t('crm:baglanti.telefon.iphone.adim5'),
          ]}
        />
        <Telefon
          ad={t('crm:baglanti.telefon.android.ad')}
          adimlar={[
            t('crm:baglanti.telefon.android.adim1'),
            t('crm:baglanti.telefon.android.adim2'),
            t('crm:baglanti.telefon.android.adim3'),
            t('crm:baglanti.telefon.android.adim4'),
          ]}
        />
      </ul>
      <div className={stiller.cumleler}>
        <h3 className={stiller.kartAdi}>{t('crm:baglanti.telefon.kart.ad')}</h3>
        <p className={stiller.cumle}>{t('crm:baglanti.telefon.kart.aciklama')}</p>
      </div>
      <EylemSatiri>
        <IkincilDugme loading={kart.bekliyor} onClick={() => void kart.indir()}>
          {t('crm:baglanti.telefon.kart.indir')}
        </IkincilDugme>
      </EylemSatiri>
      <IslemDurumu sonuc={kart.sonuc} hata={kart.hata} />
    </Bolum>
  );
}
