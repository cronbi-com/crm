import { useParams } from '@tanstack/react-router';
import { teklifAdimiAdresi } from '../firsatlar/firsatAdresi';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { EskiTeklifSecimi } from './EskiTeklifSecimi';
import { TeklifFormu } from './TeklifFormu';
import { useYeniTeklif } from './useYeniTeklif';

function Govde({ firsatKodu, adresKimligi }: { firsatKodu: string; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useYeniTeklif(firsatKodu);
  const baslik = t(`crm:rotalar.${adresKimligi}.baslik`);
  const soru = t(`crm:rotalar.${adresKimligi}.soru`);
  const geri = { adres: teklifAdimiAdresi(firsatKodu), metin: t('crm:geri.firsat') };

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
    <TeklifFormu
      baslik={baslik}
      soru={soru}
      kurumAdi={model.kurumAdi}
      firsatAdi={model.firsatAdi}
      geri={geri}
      model={model}
      gonderEtiketi={t('crm:teklif.kaydet')}
      bilgi={<EskiTeklifSecimi model={model} />}
    />
  );
}

/**
 * Yeni teklif sayfası. Form sunucunun şemasından çizilir: para birimi, geçerlilik günü ve kalemler.
 * İlk kalem satırı hazır gelir. Kullanıcı isterse formu eski bir teklifle doldurur.
 * Kullanıcı ürün seçtikçe sunucu iskontoyu, KDV'yi ve toplamı hesaplar. Hesap formun altında görünür.
 */
export default function YeniTeklifSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.firsatKodu ?? '';
  return <Govde key={kod} firsatKodu={kod} adresKimligi={adresKimligi} />;
}
