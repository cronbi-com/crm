import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { GeriBaglantisi } from '../ortak/parcalar';
import { AyarSayfasi } from './AyarSayfasi';
import { useOrnekBaglantiOnayi } from './useOrnekBaglantiOnayi';

/**
 * Örnek izin sayfası. Yalnız örnek veride çalışır.
 * Gerçek kullanımda bu sayfanın yerinde Google ya da Microsoft izin sayfası açılır.
 * Sayfa şifre istemez. Kullanıcı yalnız örnek hesabı bağlamayı onaylar ya da geri döner.
 */
export default function OrnekBaglantiOnaySayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useOrnekBaglantiOnayi();
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.ornekVeri ? <BilgiKutusu>{t('crm:baglanti.ornekOnay.aciklama')}</BilgiKutusu> : null}
      {model.gecerli && model.ad !== null ? (
        <>
          <p className={stiller.cumle}>{t('crm:baglanti.ornekOnay.soru', { ad: model.ad })}</p>
          <EylemSatiri>
            <AnaDugme loading={model.bekliyor} onClick={() => void model.onayla()}>
              {t('crm:baglanti.ornekOnay.onayla')}
            </AnaDugme>
          </EylemSatiri>
          <IslemDurumu sonuc={null} hata={model.hata} />
        </>
      ) : (
        <p className={stiller.cumle}>{t('crm:baglanti.ornekOnay.gecersiz')}</p>
      )}
      <GeriBaglantisi adres={model.geriYolu} metin={t('crm:baglanti.ornekOnay.geri')} />
    </AyarSayfasi>
  );
}
