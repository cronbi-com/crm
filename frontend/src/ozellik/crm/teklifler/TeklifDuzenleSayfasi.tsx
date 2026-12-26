import { useParams } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { KayitSayfasi } from '../ortak/KayitSayfasi';
import { TeklifFormu } from './TeklifFormu';
import { useTeklifDuzenleme, type TeklifKipi } from './useTeklifDuzenleme';

function Govde({ kod, kip, adresKimligi }: { kod: string; kip: TeklifKipi; adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useTeklifDuzenleme(kod, kip);
  const baslik = t(`crm:rotalar.${adresKimligi}.baslik`);
  const soru = t(`crm:rotalar.${adresKimligi}.soru`);
  const geri = { adres: `/crm/teklifler/${kod}`, metin: t('crm:geri.teklif') };

  if (model.durum !== 'hazir' || model.firsatKapali || model.duzenlenemez) {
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
        <BilgiKutusu>
          {model.firsatKapali ? t('crm:teklif.firsatKapali') : t('crm:teklif.duzenlenemez')}
        </BilgiKutusu>
        {model.firsatKapali ? null : (
          <EylemSatiri>
            <IkincilDugme onClick={model.kopyalamayaGit}>{t('crm:teklif.kopyala')}</IkincilDugme>
          </EylemSatiri>
        )}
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
      gonderEtiketi={
        kip === 'kopyala' ? t('crm:teklif.kopyayiKaydet') : t('crm:teklif.degisiklikleriKaydet')
      }
      bilgi={
        <div className={stiller.cumleler}>
          {kip === 'kopyala' ? (
            <p className={stiller.cumle}>{t('crm:teklif.kopyaBilgisi', { kod })}</p>
          ) : null}
          {model.kapananUrunVar ? (
            <p className={stiller.cumle}>{t('crm:teklif.kapananUrun')}</p>
          ) : null}
          <p className={stiller.ikincilCumle}>{t('crm:teklif.guncelFiyat')}</p>
        </div>
      }
    />
  );
}

/** Taslağı düzenleme ve teklifi kopyalama sayfası. Hangi işin yapılacağını adres belirler. */
export default function TeklifDuzenleSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const parametreler: Record<string, string | undefined> = useParams({ strict: false });
  const kod = parametreler.teklifKodu ?? '';
  const kip: TeklifKipi = adresKimligi === 'crm-teklif-kopyala' ? 'kopyala' : 'duzenle';
  return <Govde key={`${kip}-${kod}`} kod={kod} kip={kip} adresKimligi={adresKimligi} />;
}
