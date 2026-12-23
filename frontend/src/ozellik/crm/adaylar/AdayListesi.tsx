import { useNavigate } from '@tanstack/react-router';
import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { adresEtkinMi } from '@/baglanti/kip';
import { AnaDugme } from '@/katalog/AnaDugme';
import { DahaFazla } from '../ortak/DahaFazla';
import { DisaAktar } from '../ortak/DisaAktar';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { GorunumSecici } from '../ortak/GorunumSecici';
import { useGorunum } from '../ortak/useGorunum';
import { ADAY_GORUNUMLERI, type AdayGorunumu } from './gorunumler';
import { useParcali } from '@/uygulama/hooks/useParcali';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from '../ortak/crm.module.css';
import { ADAY_DURUMLARI, ADAY_ETIKETI, adayDurumAdi } from '../ortak/model';
import { IsBilgisi, KayitKarti } from '../ortak/parcalar';
import { Suzgec } from '../ortak/Suzgec';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { useIzinler } from '../ortak/useIzinler';
import { useAdayListesi, type AdayListesiModeli } from './useAdayListesi';

// Öteki görünümler ayrı parçadır (chunk). Yalnız seçilince indirilir.
const AdayGorunumleri = lazy(() => import('./AdayGorunumleri'));

function Liste({ model }: { model: AdayListesiModeli }) {
  const { t } = useTranslation();
  const parcali = useParcali(model.kartlar);
  if (model.aramadaYok) {
    return (
      <BosDurum
        baslik={t('crm:adaylar.liste.aramadaYok')}
        aciklama={t('crm:adaylar.liste.aramadaYokAciklama')}
        eylem={<IkincilDugme onClick={model.temizle}>{t('crm:suzgec.temizle')}</IkincilDugme>}
      />
    );
  }
  return (
    <section className={stiller.bolum} aria-label={t('crm:adaylar.liste.baslik')}>
      {model.aramaSonucu ? (
        <p className={stiller.cumle} aria-live="polite">
          {model.aramaSonucu}
        </p>
      ) : null}
      <ul className={stiller.liste} aria-label={t('crm:adaylar.liste.baslik')}>
        {parcali.gorunen.map((kart) => (
          <KayitKarti key={kart.kod} kod={kart.kod} adres={kart.adres} baslik={kart.ad}>
            <p className={stiller.ikincilCumle}>{kart.kurumAdi}</p>
            <div className={stiller.etiketler}>
              <DurumEtiketi durum={ADAY_ETIKETI[kart.durum]} metin={kart.durumMetni} />
            </div>
            <IsBilgisi is={kart.is} zaman={kart.isZamani} gun={kart.isGunu} />
          </KayitKarti>
        ))}
      </ul>
      <DahaFazla parcali={parcali} />
    </section>
  );
}

/** "Adaylarım" sayfası. Telefonda kartlar alt alta, geniş ekranda yan yana durur. */
export default function AdayListesi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useAdayListesi();
  const gezin = useNavigate();
  const gorunum = useGorunum('/crm/adaylar', ADAY_GORUNUMLERI);
  const yerlesim = useYerlesim();

  /** Görünümün adı ve cümlesi. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function gorunumAdi(kod: AdayGorunumu): string {
    switch (kod) {
      case 'liste':
        return t('crm:gorunum.ad.liste');
      case 'tablo':
        return t('crm:gorunum.ad.tablo');
      case 'pano':
        return t('crm:gorunum.ad.pano');
      case 'bolunmus':
        return t('crm:gorunum.ad.bolunmus');
      case 'huni':
        return t('crm:gorunum.ad.huni');
      case 'pivot':
        return t('crm:gorunum.ad.pivot');
      case 'takvim':
        return t('crm:gorunum.ad.takvim');
      case 'zaman':
        return t('crm:gorunum.ad.zaman');
    }
  }
  function gorunumAciklamasi(kod: AdayGorunumu): string {
    switch (kod) {
      case 'liste':
        return t('crm:adaylar.gorunum.aciklama.liste');
      case 'tablo':
        return t('crm:adaylar.gorunum.aciklama.tablo');
      case 'pano':
        return t('crm:adaylar.gorunum.aciklama.pano');
      case 'bolunmus':
        return t('crm:adaylar.gorunum.aciklama.bolunmus');
      case 'huni':
        return t('crm:adaylar.gorunum.aciklama.huni');
      case 'pivot':
        return t('crm:adaylar.gorunum.aciklama.pivot');
      case 'takvim':
        return t('crm:adaylar.gorunum.aciklama.takvim');
      case 'zaman':
        return t('crm:adaylar.gorunum.aciklama.zaman');
    }
  }

  let govde: ReactNode;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  } else if (model.yetkiYok) {
    govde = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.hata) {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else if (model.bos) {
    govde = model.suzgec.durum ? (
      <BosDurum
        baslik={t('crm:adaylar.bos.durumBaslik')}
        eylem={
          <IkincilDugme onClick={() => model.durumSec('hepsi')}>
            {t('crm:adaylar.bos.hepsiniGorun')}
          </IkincilDugme>
        }
      />
    ) : (
      <BosDurum baslik={t('crm:adaylar.bos.baslik')} aciklama={t('crm:adaylar.bos.aciklama')} />
    );
  } else {
    govde = (
      <GorunumSecici
        etiket={t('crm:adaylar.gorunum.etiket')}
        baslik={t('crm:adaylar.gorunum.baslik')}
        secenekler={ADAY_GORUNUMLERI.map((kod) => ({
          kod,
          ad: gorunumAdi(kod),
          aciklama: gorunumAciklamasi(kod),
        }))}
        secili={gorunum.secili}
        sec={gorunum.sec}
      >
        {gorunum.secili === 'liste' ? (
          <Liste model={model} />
        ) : (
          <Suspense fallback={<YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />}>
            <AdayGorunumleri gorunum={gorunum.secili} kartlar={model.kartlar} />
          </Suspense>
        )}
      </GorunumSecici>
    );
  }

  const suzgecGorunur = !model.yukleniyor && !model.yetkiYok && !model.hata;
  const izin = useIzinler();

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {model.ozet.length > 0 ? (
        <CevapBolumu baslik={model.ozetBasligi}>
          {model.ozet.map((cumle) => (
            <p key={cumle}>{cumle}</p>
          ))}
        </CevapBolumu>
      ) : null}
      {suzgecGorunur ? <IzinBilgisi izin={izin} tur="liste" /> : null}
      {suzgecGorunur ? (
        <div className={stiller.eylemler}>
          {/* Yazamayan kullanıcı ekleme ve içe aktarma düğmesini görmez. İzni sunucu verir. */}
          {izin.yazabilir ? (
            <>
              {/* Liste ve ayrıntı görünümünde seçili adayın kendi ana düğmesi vardır. */}
              {gorunum.secili === 'bolunmus' && yerlesim === 'masaustu' ? (
                <IkincilDugme onClick={() => void gezin({ to: '/crm/adaylar/yeni' })}>
                  {t('crm:yeniAday.ekle')}
                </IkincilDugme>
              ) : (
                <AnaDugme onClick={() => void gezin({ to: '/crm/adaylar/yeni' })}>
                  {t('crm:yeniAday.ekle')}
                </AnaDugme>
              )}
              {adresEtkinMi('crm-aday-ice-aktar') ? (
                <IkincilDugme onClick={() => void gezin({ to: '/crm/adaylar/ice-aktar' })}>
                  {t('crm:aktarim.iceAktar')}
                </IkincilDugme>
              ) : null}
            </>
          ) : null}
          <DisaAktar tur="aday" />
        </div>
      ) : null}
      {suzgecGorunur ? (
        <Suzgec
          key={model.suzgec.ara ?? ''}
          baslik={t('crm:adaylar.suzgec.baslik')}
          araEtiketi={t('crm:adaylar.suzgec.araEtiketi')}
          ara={model.suzgec.ara}
          aramaYap={model.aramaYap}
          secili={Boolean(model.suzgec.durum || model.suzgec.ara)}
          temizle={model.temizle}
        >
          <MarkaliSecim
            etiket={t('crm:adaylar.suzgec.durumEtiketi')}
            value={model.secimDegeri}
            onChange={(deger) => model.durumSec(deger)}
            options={[
              { value: 'hepsi', label: t('crm:adayDurumu.hepsi') },
              ...ADAY_DURUMLARI.map((durum) => ({ value: durum, label: adayDurumAdi(t, durum) })),
            ]}
          />
        </Suzgec>
      ) : null}
      {govde}
      {model.kartlar.length > 0 ? (
        <BilgiKutusu baslik={t('crm:adaylar.bilgi.baslik')}>
          <p className={stiller.cumle}>{t('crm:adaylar.bilgi.tanim')}</p>
          <p className={stiller.cumle}>{t('crm:adaylar.bilgi.sira')}</p>
        </BilgiKutusu>
      ) : null}
    </div>
  );
}
