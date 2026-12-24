import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { AyarSayfasi } from './AyarSayfasi';
import { TelefonTakvimiBolumu } from './TelefonTakvimiBolumu';
import { useBaglantilar, type BaglantiKarti, type BaglantilarModeli } from './useBaglantilar';

/** Kartın eylemleri. Durumun tek eylemi vardır. Bağlı hesap ayrıca şimdi eşitlenebilir. */
function Eylemler({ kart, model }: { kart: BaglantiKarti; model: BaglantilarModeli }) {
  const { t } = useTranslation();
  if (kart.eylem === null) return null;
  const mesgul = model.bekleyen !== null;
  const buKart = model.bekleyen?.tur === kart.tur ? model.bekleyen.is : null;
  return (
    <div className={stiller.eylemler}>
      {kart.eylem === 'kaldir' ? null : (
        <IkincilDugme
          loading={buKart === 'bagla'}
          disabled={mesgul && buKart !== 'bagla'}
          onClick={() => model.bagla(kart.tur)}
        >
          {kart.eylem === 'bagla'
            ? t('crm:baglanti.bagla', { ad: kart.ad })
            : t('crm:baglanti.yenidenBagla', { ad: kart.ad })}
        </IkincilDugme>
      )}
      {kart.esitlenebilir ? (
        <IkincilDugme
          loading={buKart === 'esitle'}
          disabled={mesgul && buKart !== 'esitle'}
          onClick={() => model.esitle(kart.tur)}
        >
          {t('crm:baglanti.esitle', { ad: kart.ad })}
        </IkincilDugme>
      ) : null}
      {kart.eylem === 'kaldir' ? (
        <IkincilDugme disabled={mesgul} onClick={() => model.kaldirmayiSor(kart.tur)}>
          {t('crm:baglanti.kaldir', { ad: kart.ad })}
        </IkincilDugme>
      ) : null}
    </div>
  );
}

function Icerik({ model }: { model: BaglantilarModeli }) {
  const { t } = useTranslation();
  return (
    <>
      {model.ornekVeri ? <BilgiKutusu>{t('crm:baglanti.ornekVeri')}</BilgiKutusu> : null}
      <p className={stiller.cumle}>{t('crm:baglanti.aciklama')}</p>

      <TelefonTakvimiBolumu />

      <Bolum baslik={t('crm:baglanti.listeBasligi')}>
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>{t('crm:baglanti.hesapAciklama')}</p>
          <p className={stiller.cumle}>{t('crm:baglanti.neden')}</p>
          <p className={stiller.cumle}>{t('crm:baglanti.guvenlik')}</p>
        </div>
        <p className={stiller.cumle}>{model.cumle}</p>
        <ul className={stiller.huniAdimlari} aria-label={t('crm:baglanti.liste')}>
          {model.kartlar.map((kart) => (
            <li
              key={kart.tur}
              className={stiller.huniAdimi}
              data-tur={kart.tur}
              data-durum={kart.durum}
            >
              <h3 className={stiller.kartAdi}>{kart.ad}</h3>
              <div className={stiller.etiketler}>
                <DurumEtiketi durum={kart.etiketDurumu} metin={kart.durumAdi} />
              </div>
              <p className={stiller.ikincilCumle}>{kart.isAdi}</p>
              <p className={stiller.cumle}>{kart.cumle}</p>
              {kart.adresCumlesi ? <p className={stiller.cumle}>{kart.adresCumlesi}</p> : null}
              {kart.esitlemeCumlesi ? (
                <p className={stiller.ikincilCumle}>{kart.esitlemeCumlesi}</p>
              ) : null}
              <Eylemler kart={kart} model={model} />
              {model.kaldirilacak === kart.tur ? (
                <UyariKutusu
                  baslik={t('crm:baglanti.kaldirOnayBaslik')}
                  yuzey="yok"
                  eylem={
                    <div className={stiller.eylemler}>
                      <IkincilDugme
                        loading={model.bekleyen?.is === 'kaldir'}
                        onClick={model.kaldir}
                      >
                        {t('crm:baglanti.kaldirOnayla')}
                      </IkincilDugme>
                      <IkincilDugme disabled={model.bekleyen !== null} onClick={model.vazgec}>
                        {t('crm:baglanti.vazgec')}
                      </IkincilDugme>
                    </div>
                  }
                >
                  <p className={stiller.cumle}>
                    {t('crm:baglanti.kaldirOnayAciklama', { ad: kart.ad })}
                  </p>
                </UyariKutusu>
              ) : null}
            </li>
          ))}
        </ul>
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </Bolum>

      {/* Kurulum durumunu sunucu yalnız ayarları yönetebilen kullanıcıya gönderir. */}
      {model.kurulum.length > 0 ? (
        <Bolum baslik={t('crm:baglanti.kurulum.baslik')}>
          <div className={stiller.cumleler}>
            <p className={stiller.cumle}>{t('crm:baglanti.kurulum.aciklama')}</p>
            <p className={stiller.cumle}>{t('crm:baglanti.kurulum.yer')}</p>
          </div>
          <ul className={stiller.huniAdimlari} aria-label={t('crm:baglanti.kurulum.liste')}>
            {model.kurulum.map((satir) => (
              <li key={satir.tur} className={stiller.huniAdimi} data-tur={satir.tur}>
                <h3 className={stiller.kartAdi}>{satir.ad}</h3>
                <div className={stiller.etiketler}>
                  <DurumEtiketi
                    durum={satir.kuruldu ? 'onayli' : 'taslak'}
                    metin={satir.durumAdi}
                  />
                </div>
                <p className={stiller.cumle}>{satir.cumle}</p>
              </li>
            ))}
          </ul>
        </Bolum>
      ) : null}
    </>
  );
}

/**
 * "Hesap bağlantıları" sayfası. Telefon takvimi en üsttedir ve kurulum istemez. Her kullanıcı ayrıca kendi Gmail, Outlook, Google Takvim ve Microsoft
 * Takvim hesabını buradan bağlar ve kaldırır. Bağlantıyı sunucu yürütür. Ekran durumu gösterir.
 * İzin sağlayıcının kendi sayfasında verilir. Bu ekran parola ya da belirteç istemez.
 */
export default function BaglantilarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useBaglantilar();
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
