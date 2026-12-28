import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from './parcalar.module.css';

/**
 * Çıkıştan sonra sunucuda bir hesap hâlâ açıksa "Giriş yapın" düğmesinin yerine görünür.
 * Durumu üstteki `CikisSonucu` anlatır.
 * O düğme parola sormadan açık hesaba girerdi. Kişi burada ne istediğini açıkça seçer.
 */
export function AcikKalanHesap({
  durum,
  cikisiTamamla,
  tamamlaniyor,
  hata,
  acikHesaplaGir,
  giriliyor,
}: {
  durum: 'yarim' | 'baska-hesap' | 'acik-hesap' | 'izinsiz-hesap';
  cikisiTamamla: () => void;
  tamamlaniyor: boolean;
  hata: string | null;
  acikHesaplaGir: () => void;
  giriliyor: boolean;
}) {
  const { t } = useTranslation();
  const metin = {
    yarim: {
      cikin: t('giris:yarimCikis.cikin'),
      girin: t('giris:yarimCikis.girin'),
    },
    'baska-hesap': {
      cikin: t('giris:baskaHesap.cikin'),
      girin: t('giris:baskaHesap.girin'),
    },
    'acik-hesap': {
      cikin: t('giris:acikHesap.cikin'),
      girin: t('giris:acikHesap.girin'),
    },
    'izinsiz-hesap': {
      cikin: t('giris:izinsizHesap.cikin'),
      // Bu hesapla yeniden girmek aynı yere getirir.
      girin: null,
    },
  }[durum];
  return (
    <>
      {/* Bölge baştan sayfadadır. Ekran okuyucu ancak o zaman sonradan gelen hatayı okur. */}
      <div aria-live="polite" className={stiller.sonuc}>
        {hata ? <UyariKutusu duyurulur={false}>{hata}</UyariKutusu> : null}
      </div>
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
