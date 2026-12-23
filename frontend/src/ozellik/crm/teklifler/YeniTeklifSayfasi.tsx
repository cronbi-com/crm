import { ORNEK_VERI_ETKIN } from '@/baglanti/api/ornekVeri';
import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from '../ortak/crm.module.css';
import { FormSayfasi } from '../ortak/FormSayfasi';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { Bolum } from '../ortak/parcalar';
import { hesapAciklamalari } from './hesapAciklamasi';
import { TeklifHesabi } from './TeklifHesabi';
import { useYeniTeklif } from './useYeniTeklif';

function Govde({ firsatKodu, adresKimligi }: { firsatKodu: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useYeniTeklif(firsatKodu);
  const baslik = t(`crm:rotalar.${adresKimligi}.baslik`);
  const soru = t(`crm:rotalar.${adresKimligi}.soru`);
  const geri = { adres: `/crm/firsatlar/${firsatKodu}`, metin: t('crm:geri.firsat') };

  if (model.durum !== 'hazir' || model.firsatKapali) {
    return (
      <KayitSayfasi
        baslik={baslik}
        soru={soru}
        geri={
          model.durum === 'hazir'
            ? geri
            : { adres: '/crm/firsatlar', metin: t('crm:geri.firsatlar') }
        }
        durum={model.durum}
        hataMesaji={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      >
        <BilgiKutusu>{t('crm:teklif.firsatKapali')}</BilgiKutusu>
      </KayitSayfasi>
    );
  }

  return (
    <FormSayfasi
      baslik={baslik}
      soru={soru}
      geri={geri}
      form="teklif"
      gonderEtiketi={t('crm:teklif.kaydet')}
      gonder={model.kaydet}
      onDegis={model.degis}
    >
      <Bolum baslik={t('crm:teklif.onizlemeBasligi')}>
        {/* Ekran okuyucu yalnız toplam cümlesini duyar. Tablo her tuşta yeniden okunmaz. */}
        <p role="status" className={stiller.cumle}>
          {model.toplamCumlesi ?? (model.hesapHatasi ? '' : t('crm:teklif.onizlemeBos'))}
        </p>
        {model.hesapHatasi ? <UyariKutusu>{model.hesapHatasi}</UyariKutusu> : null}
        {model.hesap ? <TeklifHesabi hesap={model.hesap} /> : null}
        {hesapAciklamalari(t, ORNEK_VERI_ETKIN).map((cumle) => (
          <p key={cumle} className={stiller.ikincilCumle}>
            {cumle}
          </p>
        ))}
      </Bolum>
    </FormSayfasi>
  );
}

/**
 * Yeni teklif sayfası. Form sunucunun şemasından çizilir: para birimi, geçerlilik günü ve kalemler.
 * Kullanıcı ürün seçtikçe sunucu iskontoyu, KDV'yi ve toplamı hesaplar. Hesap formun altında görünür.
 */
export default function YeniTeklifSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.firsatKodu ?? '';
  return <Govde key={kod} firsatKodu={kod} adresKimligi={adresKimligi} />;
}
