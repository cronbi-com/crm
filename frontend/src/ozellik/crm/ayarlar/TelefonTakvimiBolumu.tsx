import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import takvimStilleri from './TelefonTakvimi.module.css';
import { useTelefonTakvimi, type TelefonTakvimiModeli } from './useTelefonTakvimi';

/** Bir takvim uygulamasının adımları ve düğmesi. */
function Uygulama({
  ad,
  adimlar,
  sonuc,
  children,
}: {
  ad: string;
  adimlar: readonly string[];
  sonuc?: string;
  children: ReactNode;
}) {
  return (
    <li className={stiller.huniAdimi}>
      <h3 className={stiller.kartAdi}>{ad}</h3>
      {adimlar.length > 1 ? (
        <ol className={takvimStilleri.adimlar}>
          {adimlar.map((adim) => (
            <li key={adim}>{adim}</li>
          ))}
        </ol>
      ) : (
        <p className={stiller.cumle}>{adimlar[0]}</p>
      )}
      {sonuc ? <p className={stiller.ikincilCumle}>{sonuc}</p> : null}
      {children}
    </li>
  );
}

function Soru({ model }: { model: TelefonTakvimiModeli }) {
  const { t } = useTranslation();
  if (model.soru === null) return null;
  const metin =
    model.soru === 'yenile'
      ? {
          baslik: t('crm:telefonTakvimi.yenileSoru.baslik'),
          aciklama: t('crm:telefonTakvimi.yenileSoru.aciklama'),
          onayla: t('crm:telefonTakvimi.yenileSoru.onayla'),
        }
      : {
          baslik: t('crm:telefonTakvimi.kapatSoru.baslik'),
          aciklama: t('crm:telefonTakvimi.kapatSoru.aciklama'),
          onayla: t('crm:telefonTakvimi.kapatSoru.onayla'),
        };
  return (
    <UyariKutusu
      baslik={metin.baslik}
      yuzey="yok"
      eylem={
        <div className={stiller.eylemler}>
          <IkincilDugme loading={model.bekliyor} onClick={model.onayla}>
            {metin.onayla}
          </IkincilDugme>
          <IkincilDugme disabled={model.bekliyor} onClick={model.vazgec}>
            {t('crm:telefonTakvimi.vazgec')}
          </IkincilDugme>
        </div>
      }
    >
      <p className={stiller.cumle}>{metin.aciklama}</p>
    </UyariKutusu>
  );
}

function AcikTakvim({ model }: { model: TelefonTakvimiModeli }) {
  const { t } = useTranslation();
  return (
    <>
      {model.ulasilir ? null : (
        <UyariKutusu baslik={t('crm:telefonTakvimi.ulasilmaz.baslik')}>
          <p className={stiller.cumle}>{t('crm:telefonTakvimi.ulasilmaz.aciklama')}</p>
        </UyariKutusu>
      )}
      <ul className={stiller.huniAdimlari} aria-label={t('crm:telefonTakvimi.secin')}>
        <Uygulama
          ad={t('crm:telefonTakvimi.iphone.ad')}
          adimlar={[
            t('crm:telefonTakvimi.iphone.adim1'),
            t('crm:telefonTakvimi.iphone.adim2'),
            t('crm:telefonTakvimi.iphone.adim3'),
          ]}
        >
          <div className={stiller.eylemler}>
            <IkincilDugme href={model.iphoneAdresi}>
              {t('crm:telefonTakvimi.iphone.dugme')}
            </IkincilDugme>
          </div>
        </Uygulama>
        {/* Google ve Outlook adresi kendi sunucusundan okur. İnternette olmayan adres eklenemez. */}
        {model.ulasilir ? (
          <>
            <Uygulama
              ad={t('crm:telefonTakvimi.google.ad')}
              adimlar={[
                t('crm:telefonTakvimi.google.adim1'),
                t('crm:telefonTakvimi.google.adim2'),
                t('crm:telefonTakvimi.google.adim3'),
              ]}
              sonuc={t('crm:telefonTakvimi.google.sonuc')}
            >
              <div className={stiller.eylemler}>
                <IkincilDugme href={model.googleAdresi} target="_blank" rel="noreferrer noopener">
                  {t('crm:telefonTakvimi.google.dugme')}
                </IkincilDugme>
              </div>
            </Uygulama>
            <Uygulama
              ad={t('crm:telefonTakvimi.outlook.ad')}
              adimlar={[
                t('crm:telefonTakvimi.outlook.adim1'),
                t('crm:telefonTakvimi.outlook.adim2'),
              ]}
            >
              <div className={stiller.eylemler}>
                <IkincilDugme href={model.outlookAdresi} target="_blank" rel="noreferrer noopener">
                  {t('crm:telefonTakvimi.outlook.dugme')}
                </IkincilDugme>
              </div>
            </Uygulama>
          </>
        ) : null}
        <Uygulama
          ad={t('crm:telefonTakvimi.baska.ad')}
          adimlar={[t('crm:telefonTakvimi.baska.aciklama')]}
        >
          <p className={stiller.ikincilCumle}>{t('crm:telefonTakvimi.baska.adres')}</p>
          <p className={stiller.ucAdresi}>{model.adres}</p>
          <div className={stiller.eylemler}>
            <IkincilDugme onClick={model.kopyala}>
              {t('crm:telefonTakvimi.baska.kopyala')}
            </IkincilDugme>
          </div>
        </Uygulama>
      </ul>
      <BilgiKutusu>{t('crm:telefonTakvimi.gizli')}</BilgiKutusu>
      <div className={stiller.eylemler}>
        <IkincilDugme disabled={model.bekliyor} onClick={() => model.sor('yenile')}>
          {t('crm:telefonTakvimi.yenile')}
        </IkincilDugme>
        <IkincilDugme disabled={model.bekliyor} onClick={() => model.sor('kapat')}>
          {t('crm:telefonTakvimi.kapat')}
        </IkincilDugme>
      </div>
      <Soru model={model} />
    </>
  );
}

/**
 * Telefon takvimi. Her kullanıcı görevlerini kendi takvim uygulamasında görür.
 * Yöneticinin kurulum yapması gerekmez. Adres gizlidir ve yalnız sahibine gösterilir.
 */
export function TelefonTakvimiBolumu() {
  const { t } = useTranslation();
  const model = useTelefonTakvimi();
  let govde: ReactNode;
  if (model.durum === 'yukleniyor') {
    govde = <YukleniyorDurumu bicim="satirlar" metin={t('crm:durum.yukleniyor')} />;
  } else if (model.durum !== 'hazir') {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else {
    govde = (
      <>
        <div className={stiller.etiketler}>
          <DurumEtiketi durum={model.etiket.durum} metin={model.etiket.metin} />
        </div>
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>{model.cumle}</p>
          {model.sonOkumaCumlesi ? <p className={stiller.cumle}>{model.sonOkumaCumlesi}</p> : null}
        </div>
        {model.acik ? (
          <AcikTakvim model={model} />
        ) : (
          <div className={stiller.eylemler}>
            <AnaDugme loading={model.bekliyor} onClick={model.ac}>
              {t('crm:telefonTakvimi.ac')}
            </AnaDugme>
          </div>
        )}
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </>
    );
  }
  return (
    <Bolum baslik={t('crm:telefonTakvimi.baslik')}>
      <div className={stiller.cumleler}>
        <p className={stiller.cumle}>{t('crm:telefonTakvimi.ne')}</p>
        <p className={stiller.cumle}>{t('crm:telefonTakvimi.uygulamalar')}</p>
        <p className={stiller.ikincilCumle}>{t('crm:telefonTakvimi.yon')}</p>
      </div>
      {govde}
    </Bolum>
  );
}
