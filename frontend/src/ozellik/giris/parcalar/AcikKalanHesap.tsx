import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from './parcalar.module.css';

/**
 * Çıkıştan sonra sunucuda bir hesap hâlâ açıksa "Giriş yapın" düğmesinin yerine görünür.
 * O düğme parola sormadan açık hesaba girerdi. Kişi burada ne istediğini açıkça seçer.
 */
export function AcikKalanHesap({
  durum,
  cikisiTamamla,
  tamamlaniyor,
  acikHesaplaGir,
  giriliyor,
}: {
  durum: 'yarim' | 'baska-hesap' | 'izinsiz-hesap';
  cikisiTamamla: () => void;
  tamamlaniyor: boolean;
  acikHesaplaGir: () => void;
  giriliyor: boolean;
}) {
  const { t } = useTranslation();
  const metin = {
    yarim: {
      baslik: t('giris:yarimCikis.baslik'),
      metin: t('giris:yarimCikis.metin'),
      cikin: t('giris:yarimCikis.cikin'),
      girin: t('giris:yarimCikis.girin'),
    },
    'baska-hesap': {
      baslik: t('giris:baskaHesap.baslik'),
      metin: t('giris:baskaHesap.metin'),
      cikin: t('giris:baskaHesap.cikin'),
      girin: t('giris:baskaHesap.girin'),
    },
    'izinsiz-hesap': {
      baslik: t('giris:izinsizHesap.baslik'),
      metin: t('giris:izinsizHesap.metin'),
      cikin: t('giris:izinsizHesap.cikin'),
      // Bu hesapla yeniden girmek aynı yere getirir.
      girin: null,
    },
  }[durum];
  return (
    <>
      <UyariKutusu baslik={metin.baslik}>{metin.metin}</UyariKutusu>
      <div className={stiller.dugmeler}>
        <AnaDugme block loading={tamamlaniyor} disabled={giriliyor} onClick={cikisiTamamla}>
          {metin.cikin}
        </AnaDugme>
        {metin.girin ? (
          <IkincilDugme block loading={giriliyor} disabled={tamamlaniyor} onClick={acikHesaplaGir}>
            {metin.girin}
          </IkincilDugme>
        ) : null}
      </div>
    </>
  );
}
