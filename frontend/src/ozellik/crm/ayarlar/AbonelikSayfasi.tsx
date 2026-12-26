import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from '../ortak/crm.module.css';
import { IkiSutun } from '../ortak/duzen';
import { FormCekmecesi } from '../ortak/FormCekmecesi';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bilgiler, Bolum } from '../ortak/parcalar';
import { AyarSayfasi } from './AyarSayfasi';
import { useAbonelik, type AbonelikModeli } from './useAbonelik';

function Odemeler({ model }: { model: AbonelikModeli }) {
  const { t } = useTranslation();
  if (model.odemeler.length === 0) {
    return <p className={stiller.ikincilCumle}>{t('crm:abonelik.odemeYok')}</p>;
  }
  return (
    <ul className={stiller.huniAdimlari} aria-label={t('crm:abonelik.odemeler')}>
      {model.odemeler.map((odeme) => (
        <li key={odeme.kod} className={stiller.huniAdimi} data-kod={odeme.kod}>
          <h3 className={stiller.kartAdi}>{odeme.baslik}</h3>
          <div className={stiller.etiketler}>
            <DurumEtiketi durum={odeme.etiketDurumu} metin={odeme.durumAdi} />
          </div>
          <p className={stiller.cumle}>{odeme.cumle}</p>
          {odeme.aciklama ? <p className={stiller.ikincilCumle}>{odeme.aciklama}</p> : null}
          {odeme.kararCumlesi ? <p className={stiller.ikincilCumle}>{odeme.kararCumlesi}</p> : null}
          {odeme.kararVerilebilir ? (
            <EylemSatiri>
              <IkincilDugme
                loading={model.bekleyen?.kod === odeme.kod && model.bekleyen.karar === 'onayla'}
                disabled={model.bekleyen !== null}
                onClick={() => model.kararVer(odeme.kod, 'onayla')}
              >
                {t('crm:abonelik.onayla')}
              </IkincilDugme>
              <IkincilDugme
                loading={model.bekleyen?.kod === odeme.kod && model.bekleyen.karar === 'reddet'}
                disabled={model.bekleyen !== null}
                onClick={() => model.kararVer(odeme.kod, 'reddet')}
              >
                {t('crm:abonelik.reddet')}
              </IkincilDugme>
            </EylemSatiri>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function Icerik({ model }: { model: AbonelikModeli }) {
  const { t } = useTranslation();
  const [bildirimAcik, setBildirimAcik] = useState(false);
  const plan = (
    <Bolum baslik={t('crm:abonelik.planBasligi')}>
      <Bilgiler bilgiler={model.bilgiler} />
    </Bolum>
  );
  return (
    <>
      {/* Sayfanın sorusunun cevabı en üsttedir: abonelik etkin mi, ne zaman bitiyor? */}
      <Bolum baslik={t('crm:abonelik.durumBasligi')} gizliBaslik>
        <div className={stiller.etiketler}>
          <DurumEtiketi durum={model.etiketDurumu} metin={model.durumAdi} />
        </div>
        <div className={stiller.cumleler}>
          {model.cumleler.map((cumle) => (
            <p key={cumle} className={stiller.cumle}>
              {cumle}
            </p>
          ))}
        </div>
      </Bolum>
      <IkiSutun yan={plan}>
        <Bolum baslik={t('crm:abonelik.bildirimBasligi')}>
          {model.bildirebilir ? (
            <>
              <p className={stiller.cumle}>{t('crm:abonelik.bildirimAciklama')}</p>
              <p className={stiller.ikincilCumle}>{t('crm:abonelik.kartYok')}</p>
              <EylemSatiri>
                <AnaDugme onClick={() => setBildirimAcik(true)}>
                  {t('crm:abonelik.bildir')}
                </AnaDugme>
              </EylemSatiri>
            </>
          ) : (
            <p className={stiller.cumle}>{t('crm:abonelik.bildirimYetkisi')}</p>
          )}
        </Bolum>
        <FormCekmecesi
          acik={bildirimAcik}
          kapat={() => setBildirimAcik(false)}
          baslik={t('crm:abonelik.bildirBasligi')}
          aciklama={t('crm:abonelik.bildirAciklama')}
          form="odeme-bildirimi"
          gonderEtiketi={t('crm:abonelik.bildirKaydet')}
          gonder={model.bildir}
        />

        <Bolum baslik={t('crm:abonelik.odemelerBasligi')}>
          <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
          <Odemeler model={model} />
        </Bolum>
      </IkiSutun>
    </>
  );
}

/**
 * "Abonelik" sayfası. İşletme sahibi ve muhasebe görür.
 * Ödeme elle alınır. Sahip havaleyle yaptığı ödemeyi bildirir. Sahip ya da muhasebe onaylar.
 * Ödeme sağlayıcısı yoktur. Bu ekranda kart bilgisi istenmez.
 */
export default function AbonelikSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useAbonelik();
  return (
    <AyarSayfasi
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      <Icerik model={model} />
    </AyarSayfasi>
  );
}
