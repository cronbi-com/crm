import { Link, useNavigate } from '@tanstack/react-router';
import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { adresEtkinMi } from '@/baglanti/kip';
import { DisaAktar } from '../ortak/DisaAktar';
import { adayDuzenleme } from '../ortak/silme/turler';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { useGorunum } from '../ortak/useGorunum';
import { useTutulanKayit, YarimIsBaglami } from '../ortak/yarimIs';
import { ADAY_GORUNUMLERI, type AdayGorunumu } from './gorunumler';
import { FileArrowUpIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from '../ortak/crm.module.css';
import { ADIM_ETIKETI } from '../ortak/model';
import { IsBilgisi, KayitKarti } from '../ortak/parcalar';
import { KartEylemleri } from '../ortak/kart/KartEylemleri';
import { useKartCekmecesi } from '../ortak/kart/useKartCekmecesi';
import { KartListesi } from '../ortak/Sayfali';
import { FiltreBos, FiltreHatasi } from '../ortak/liste/FiltreDurumlari';
import { filtreUygulanirMi, ListeEkleri, listeIsleri } from '../ortak/liste/ListeEkleri';
import { TopluAraclar, SecimKutusu, topluIsi } from '../ortak/toplu/TopluAraclar';
import { useTopluSecim, type TopluSecim } from '../ortak/toplu/useTopluSecim';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { useIzinler } from '../ortak/useIzinler';
import { AdayTelefonKarti } from './AdayTelefonKarti';
import { DurumCekmecesi } from './DurumCekmecesi';
import { useAdimlar } from './useAdimlar';
import { useAdayListesi, type AdayListesiModeli } from './useAdayListesi';

// Öteki görünümler ayrı parçadır (chunk). Yalnız seçilince indirilir.
const AdayGorunumleri = lazy(() => import('./AdayGorunumleri'));

function AramadaYok({ temizle }: { temizle: () => void }) {
  const { t } = useTranslation();
  return (
    <BosDurum
      baslik={t('crm:adaylar.liste.aramadaYok')}
      aciklama={t('crm:adaylar.liste.aramadaYokAciklama')}
      eylem={<IkincilDugme onClick={temizle}>{t('crm:suzgec.temizle')}</IkincilDugme>}
    />
  );
}

function Liste({ model, secim }: { model: AdayListesiModeli; secim: TopluSecim }) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const telefonda = useYerlesim() === 'telefon';
  const cekmece = useKartCekmecesi();
  if (model.aramadaYok) {
    return <AramadaYok temizle={model.temizle} />;
  }
  return (
    <section className={stiller.bolum} aria-label={t('crm:adaylar.liste.baslik')}>
      {model.aramaSonucu ? (
        <p className={stiller.cumle} aria-live="polite">
          {model.aramaSonucu}
        </p>
      ) : null}
      <KartListesi
        kartlar={model.kartlar}
        tur="aday"
        etiket={t('crm:adaylar.liste.baslik')}
        uzak={model.uzak}
      >
        {(kart) => {
          const kutu = secim.acik ? <SecimKutusu secim={secim} kayit={kart} /> : null;
          if (telefonda) {
            return (
              <AdayTelefonKarti
                key={kart.kod}
                kart={kart}
                secim={kutu}
                degistir={cekmece.degisim(kart.kod, t('crm:kart.durum'), izin.yazabilir)}
              />
            );
          }
          return (
            <KayitKarti
              key={kart.kod}
              kod={kart.kod}
              adres={kart.adres}
              baslik={kart.ad}
              secim={kutu}
              eylemler={
                <KartEylemleri
                  ad={kart.ad}
                  telefon={null}
                  yonetim={{
                    kayit: { tur: 'adaylar', kod: kart.kod, ad: kart.ad, surum: kart.kayit.surum },
                    duzenle: adayDuzenleme(t, kart.kayit),
                  }}
                />
              }
            >
              <p className={stiller.ikincilCumle}>{kart.kurumAdi}</p>
              <div className={stiller.etiketler}>
                <DurumEtiketi durum={ADIM_ETIKETI[kart.adim]} metin={kart.durumMetni} />
              </div>
              <IsBilgisi is={kart.is} zaman={kart.isZamani} gun={kart.isGunu} />
            </KayitKarti>
          );
        }}
      </KartListesi>
      <DurumCekmecesi cekmece={cekmece} />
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
  const adimlar = useAdimlar();
  const secim = useTopluSecim({
    tur: 'aday',
    denetim: model.denetim,
    gorunum: gorunum.secili,
    kartlar: model.kartlar,
    toplam: model.toplam,
  });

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
  function gorunumAciklamasi(kod: AdayGorunumu): string | undefined {
    switch (kod) {
      case 'liste':
        return t('crm:adaylar.gorunum.aciklama.liste');
      case 'tablo':
        return undefined;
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

  // Yarım notu olan aday, liste süzülürken ekranda kalır. Not sorulmadan silinmez.
  const bolunmus = gorunum.secili === 'bolunmus' && yerlesim === 'masaustu';
  const { tutulan, yuzey } = useTutulanKayit(bolunmus);

  /** Liste çizilemiyorsa yerine yazan parça: yükleniyor, yetki yok, hata ya da boş. */
  let durum: ReactNode = null;
  // Tablo eski satırlarını tutar. Böylece sütun başlığındaki odak kaybolmaz.
  if (model.yukleniyor || (model.yenileniyor && gorunum.secili !== 'tablo')) {
    durum = <YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />;
  } else if (model.yetkiYok) {
    durum = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.filtreHatasi) {
    durum = <FiltreHatasi denetim={model.denetim} mesaj={model.hataMesaji} />;
  } else if (model.hata) {
    durum = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else if (model.filtredeYok && filtreUygulanirMi(gorunum.secili)) {
    durum = <FiltreBos denetim={model.denetim} />;
  } else if (model.bos) {
    durum = model.suzgec.adim ? (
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
  } else if (tutulan !== null && model.aramadaYok) {
    durum = <AramadaYok temizle={model.temizle} />;
  }

  let govde: ReactNode;
  if (durum !== null && tutulan === null) {
    govde = durum;
  } else if (gorunum.secili === 'liste') {
    govde = <Liste model={model} secim={secim} />;
  } else {
    govde = (
      <YarimIsBaglami value={yuzey}>
        <Suspense fallback={<YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />}>
          <AdayGorunumleri
            gorunum={gorunum.secili}
            model={model}
            secim={secim}
            tutulan={tutulan}
            listeDurumu={durum}
          />
        </Suspense>
      </YarimIsBaglami>
    );
  }

  const suzgecGorunur = !model.yukleniyor && !model.yetkiYok && !model.hata;
  const izin = useIzinler();

  // Liste ve ayrıntı görünümünde seçili adayın kendi ana düğmesi vardır.
  const eylemIkincil = bolunmus;

  return (
    <ListeDuzeni
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      ozet={{ baslik: model.ozetBasligi, cumleler: model.ozet }}
      // Yazamayan kullanıcı ekleme ve içe aktarma düğmesini görmez. İzni sunucu verir.
      anaEylem={
        suzgecGorunur && izin.yazabilir
          ? {
              etiket: t('crm:yeniAday.ekle'),
              tikla: () => void gezin({ to: CRM_KIPI ? '/crm/adaylar/yeni' : '/crm/hizli-kayit' }),
              ikincil: eylemIkincil,
            }
          : null
      }
      bilgi={suzgecGorunur ? <IzinBilgisi izin={izin} tur="liste" /> : null}
      suzgec={
        suzgecGorunur
          ? {
              baslik: t('crm:adaylar.suzgec.baslik'),
              araEtiketi: t('crm:adaylar.suzgec.araEtiketi'),
              ara: model.suzgec.ara,
              aramaYap: model.aramaYap,
              secili: Boolean(model.suzgec.adim || model.suzgec.ara),
              temizle: model.temizle,
              etkinSecimler: model.suzgec.adim
                ? [
                    t('crm:duzen.etkinSecim', {
                      ad: t('crm:adaylar.suzgec.durumEtiketi'),
                      deger: adimlar.find((a) => a.kod === model.suzgec.adim)?.ad ?? '',
                    }),
                  ]
                : [],
              secimler: [
                {
                  kod: 'durum',
                  etiket: t('crm:adaylar.suzgec.durumEtiketi'),
                  kisaEtiket: t('crm:duzen.durum'),
                  deger: model.secimDegeri,
                  sec: (deger) => model.durumSec(deger),
                  secenekler: [
                    { value: 'hepsi', label: t('crm:adayDurumu.hepsi') },
                    ...adimlar.map(({ kod, ad }) => ({ value: kod, label: ad })),
                  ],
                },
              ],
            }
          : null
      }
      isler={
        suzgecGorunur
          ? [...listeIsleri(t, model.denetim, gorunum.secili), ...topluIsi(t, secim)]
          : []
      }
      etkinFiltre={
        suzgecGorunur ? (
          <>
            <ListeEkleri denetim={model.denetim} gorunum={gorunum.secili} toplam={model.toplam} />
            <TopluAraclar secim={secim} denetim={model.denetim} />
          </>
        ) : null
      }
      gorunum={
        suzgecGorunur && !model.bos
          ? {
              etiket: t('crm:adaylar.gorunum.etiket'),
              secenekler: ADAY_GORUNUMLERI.map((kod) => ({
                kod,
                ad: gorunumAdi(kod),
                aciklama: gorunumAciklamasi(kod),
              })),
              secili: gorunum.secili,
              varsayilan: gorunum.varsayilan,
              sec: gorunum.sec,
            }
          : null
      }
      acilanlar={
        suzgecGorunur
          ? [
              {
                kod: 'dosya',
                etiket: t('crm:duzen.dosyaAktar'),
                simge: <FileArrowUpIcon aria-hidden size="1.25em" />,
                icerik: (
                  <div className={stiller.dosyaIsleri}>
                    {izin.iceAktarabilir && adresEtkinMi('crm-aday-ice-aktar') ? (
                      <IkincilDugme onClick={() => void gezin({ to: '/crm/adaylar/ice-aktar' })}>
                        {t('crm:aktarim.iceAktar')}
                      </IkincilDugme>
                    ) : null}
                    <DisaAktar tur="aday" ekrandaki={{ ...model.suzgec, ...model.denetim.sorgu }} />
                  </div>
                ),
              },
            ]
          : []
      }
      baglanti={
        suzgecGorunur && adresEtkinMi('crm-mukerrerler') ? (
          <Link to="/crm/mukerrerler" className={stiller.kayitBaglantisi}>
            {t('crm:mukerrer.gor')}
          </Link>
        ) : null
      }
      altBilgi={
        model.kartlar.length > 0 ? (
          <BilgiKutusu baslik={t('crm:adaylar.bilgi.baslik')}>
            <p className={stiller.cumle}>{t('crm:adaylar.bilgi.tanim')}</p>
            <p className={stiller.cumle}>{t('crm:adaylar.bilgi.sira')}</p>
          </BilgiKutusu>
        ) : null
      }
    >
      {govde}
    </ListeDuzeni>
  );
}
