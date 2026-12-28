import { Link } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { Bolum } from '../ortak/parcalar';
import { Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { AnlikBildirimBolumu } from './AnlikBildirimBolumu';
import { BildirimTercihleri } from './BildirimTercihleri';
import { useBildirimler, type BildirimlerModeli } from './useBildirimler';

type Satir = BildirimlerModeli['okunmamis'][number];

function BildirimListesi({
  bildirimler,
  etiket,
  model,
  okunabilir,
}: {
  bildirimler: readonly Satir[];
  etiket: string;
  model: BildirimlerModeli;
  okunabilir: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Sayfali satirlar={bildirimler} boyut={SAYFA_BOYUTU.kart} tur="bildirim">
      {(gorunen) => (
        <ul className={stiller.huniAdimlari} aria-label={etiket}>
          {gorunen.map((bildirim) => (
            <li key={bildirim.kod} className={stiller.olaySatiri} data-kod={bildirim.kod}>
              <div className={stiller.etiketler}>
                <DurumEtiketi durum={bildirim.etiket} metin={bildirim.turAdi} />
              </div>
              <div className={stiller.cumleler}>
                <p className={stiller.cumle}>{bildirim.cumle}</p>
                <p className={stiller.ikincilCumle}>{bildirim.gun}</p>
              </div>
              <EylemSatiri>
                <Link to={bildirim.adres} className={stiller.kayitBaglantisi}>
                  {t('crm:bildirim.kaydiAc', { ad: bildirim.kayitAdi })}
                </Link>
                {okunabilir ? (
                  <IkincilDugme
                    loading={model.bekleyen === bildirim.kod}
                    disabled={model.bekleyen !== null && model.bekleyen !== bildirim.kod}
                    onClick={() => model.okunduYap(bildirim.kod)}
                  >
                    {t('crm:bildirim.okunduYap')}
                  </IkincilDugme>
                ) : null}
              </EylemSatiri>
            </li>
          ))}
        </ul>
      )}
    </Sayfali>
  );
}

function Icerik({ model }: { model: BildirimlerModeli }) {
  const { t } = useTranslation();
  return (
    <>
      {/* Hiç bildirim yoksa bunu alttaki boş durum söyler. Aynı cümle iki kez yazılmaz. */}
      <p role="status" className={stiller.cumle}>
        {model.bos ? '' : model.cumle}
      </p>
      {model.bos ? (
        <BosDurum baslik={t('crm:bildirim.bosBaslik')} aciklama={t('crm:bildirim.bosAciklama')} />
      ) : null}

      {model.okunmamis.length > 0 ? (
        <Bolum baslik={t('crm:bildirim.okunmamisBasligi')}>
          <BildirimListesi
            bildirimler={model.okunmamis}
            etiket={t('crm:bildirim.okunmamisBasligi')}
            model={model}
            okunabilir
          />
        </Bolum>
      ) : null}
      <IslemDurumu sonuc={model.sonuc} hata={model.hata} />

      {model.okunmus.length > 0 ? (
        <Bolum baslik={t('crm:bildirim.okunmusBasligi')}>
          <BildirimListesi
            bildirimler={model.okunmus}
            etiket={t('crm:bildirim.okunmusBasligi')}
            model={model}
            okunabilir={false}
          />
        </Bolum>
      ) : null}

      <BildirimTercihleri />
      <AnlikBildirimBolumu />
    </>
  );
}

/**
 * "Bildirimler" sayfası. Kullanıcı okunmamış ve okunmuş bildirimlerini ayrı görür.
 * Her bildirim kaydına götürür. Sayfanın tek ana düğmesi "Hepsini okundu yapın" düğmesidir.
 */
export default function BildirimlerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useBildirimler();

  let govde: ReactNode;
  if (model.durum === 'yukleniyor') {
    govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  } else if (model.durum === 'hazir') {
    govde = <Icerik model={model} />;
  } else {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  }

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
        eylem={
          model.durum === 'hazir' && model.okunmamis.length > 0 ? (
            <AnaDugme loading={model.topluBekliyor} onClick={model.tumunuOku}>
              {t('crm:bildirim.tumunuOku')}
            </AnaDugme>
          ) : null
        }
      />
      {govde}
    </div>
  );
}
