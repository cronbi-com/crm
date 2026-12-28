import { useNavigate, useSearch } from '@tanstack/react-router';
import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { DisaAktar } from '../ortak/DisaAktar';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { FileArrowUpIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from '../ortak/crm.module.css';
import { FiltreBos, FiltreHatasi } from '../ortak/liste/FiltreDurumlari';
import { filtreUygulanirMi, ListeEkleri, listeIsleri } from '../ortak/liste/ListeEkleri';
import { listeyiKoru } from '../ortak/useGorunum';
import { TopluAraclar, topluIsi } from '../ortak/toplu/TopluAraclar';
import { useTopluSecim, type TopluSecim } from '../ortak/toplu/useTopluSecim';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { useFirsatIzinleri } from '../ortak/useIzinler';
import { TUTAR } from './FirsatPanosu';
import {
  gorunumAciklamasi,
  gorunumAdi,
  gorunumOku,
  GORUNUMLER,
  type Gorunum,
} from './gorunumler/model';
import { useFirsatPanosu, type FirsatPanosuModeli } from './useFirsatPanosu';

// Her görünüm ayrı parçadır (chunk). Yalnız seçilen görünümün kodu indirilir.
const PanoGorunumu = lazy(() => import('./FirsatPanosu'));
const TabloGorunumu = lazy(() => import('./gorunumler/TabloGorunumu'));
const BolunmusGorunum = lazy(() => import('./gorunumler/BolunmusGorunum'));
const HuniGorunumu = lazy(() => import('./gorunumler/HuniGorunumu'));
const PivotGorunumu = lazy(() => import('./gorunumler/PivotGorunumu'));
const TakvimGorunumu = lazy(() => import('./gorunumler/TakvimGorunumu'));
const ZamanGorunumu = lazy(() => import('./gorunumler/ZamanGorunumu'));

function Gorunumun({
  gorunum,
  model,
  secim,
}: {
  gorunum: Gorunum;
  model: FirsatPanosuModeli;
  secim: TopluSecim;
}) {
  switch (gorunum) {
    case 'pano':
      return <PanoGorunumu asamalar={model.asamalar} denetim={model.denetim} />;
    case 'tablo':
      return <TabloGorunumu model={model} secim={secim} />;
    case 'bolunmus':
      return <BolunmusGorunum kartlar={model.kartlar} />;
    case 'huni':
      return <HuniGorunumu personel={model.personel} />;
    case 'pivot':
      return <PivotGorunumu />;
    case 'takvim':
      return <TakvimGorunumu />;
    case 'zaman':
      return <ZamanGorunumu />;
  }
}

/**
 * "Fırsatlarım" sayfası. Aynı fırsatlar yedi görünümle açılır:
 * pano, tablo, liste ve ayrıntı, huni, özet tablo, takvim ve zaman çizelgesi.
 * Görünüm adreste durur. Böylece adres paylaşılır ve geri tuşu önceki görünümü getirir.
 *
 * Arama kutusu araç satırındadır. Telefonda görünüm seçimi ayar düğmesinin altında açılır.
 */
export default function FirsatlarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const gorunum = gorunumOku(arama.gorunum);
  const model = useFirsatPanosu();
  const secim = useTopluSecim({
    tur: 'firsat',
    denetim: model.denetim,
    gorunum,
    kartlar: model.kartlar,
    toplam: model.toplam,
  });
  const yerlesim = useYerlesim();
  const izin = useFirsatIzinleri();

  /** Görünüm değişince öteki görünümün seçimleri adresten silinir. Filtre ve sıralama kalır. */
  function gorunumSec(secilen: string) {
    const yeni = gorunumOku(secilen);
    void gezin({
      to: '/crm/firsatlar',
      search: {
        ...(model.ara ? { ara: model.ara } : {}),
        ...listeyiKoru({ ...arama, gorunum: yeni === 'pano' ? undefined : yeni }),
      },
    });
  }

  const yeniFirsat = () => void gezin({ to: '/crm/firsatlar/yeni' });

  let govde: ReactNode = null;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />;
  } else if (model.yetkiYok) {
    govde = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.filtreHatasi) {
    govde = <FiltreHatasi denetim={model.denetim} mesaj={model.hataMesaji} />;
  } else if (model.hata) {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else if (model.bos) {
    govde = (
      <BosDurum baslik={t('crm:firsatlar.bos.baslik')} aciklama={t('crm:firsatlar.bos.aciklama')} />
    );
  }
  const hazir = govde === null;
  if (hazir && filtreUygulanirMi(gorunum)) {
    if (model.filtredeYok) govde = <FiltreBos denetim={model.denetim} />;
    else if (model.aramadaYok) {
      govde = (
        <BosDurum
          baslik={t('crm:firsatlar.liste.aramadaYok')}
          aciklama={t('crm:firsatlar.liste.aramadaYokAciklama')}
          eylem={<IkincilDugme onClick={model.temizle}>{t('crm:suzgec.temizle')}</IkincilDugme>}
        />
      );
    }
  }
  const ozetVar = hazir && model.ozet.cumleler.length > 0;

  const listeAcik = !model.yukleniyor && !model.yetkiYok && !model.hata;
  // Liste ve ayrıntı görünümünde seçili fırsatın kendi ana düğmesi vardır.
  const eylemIkincil = gorunum === 'bolunmus' && yerlesim === 'masaustu';
  const { cumleler, acikTutar, kazanilanTutar } = model.ozet;

  return (
    <ListeDuzeni
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      ozet={
        ozetVar
          ? {
              baslik: model.ozetBasligi,
              cumleler: [
                cumleler[0],
                acikTutar !== null ? (
                  <TutarCumlesi
                    deger={acikTutar}
                    kalip={t('crm:firsatlar.ozet.acikTutar', { tutar: TUTAR })}
                  />
                ) : null,
                cumleler[1],
                kazanilanTutar !== null ? (
                  <TutarCumlesi
                    deger={kazanilanTutar}
                    kalip={t('crm:firsatlar.ozet.kazanilanTutar', { tutar: TUTAR })}
                  />
                ) : null,
              ].filter(Boolean),
            }
          : null
      }
      // Yazamayan kullanıcı ekleme düğmesini görmez. İzni sunucu verir.
      anaEylem={
        listeAcik && izin.yazabilir
          ? { etiket: t('crm:yeniFirsat.ekle'), tikla: yeniFirsat, ikincil: eylemIkincil }
          : null
      }
      bilgi={listeAcik ? <IzinBilgisi izin={izin} tur="liste" /> : null}
      suzgec={
        hazir
          ? {
              baslik: t('crm:firsatlar.suzgec.baslik'),
              araEtiketi: t('crm:firsatlar.suzgec.araEtiketi'),
              ara: model.ara,
              aramaYap: model.aramaYap,
              aramaAyarda: true,
              secili: Boolean(model.ara),
              temizle: model.temizle,
            }
          : null
      }
      sonuc={
        model.aramaSonucu && !model.aramadaYok && filtreUygulanirMi(gorunum) ? (
          <p className={stiller.cumle} aria-live="polite">
            {model.aramaSonucu}
          </p>
        ) : null
      }
      isler={hazir ? [...listeIsleri(t, model.denetim, gorunum), ...topluIsi(t, secim)] : []}
      etkinFiltre={
        hazir ? (
          <>
            <ListeEkleri denetim={model.denetim} gorunum={gorunum} toplam={model.toplam} />
            <TopluAraclar secim={secim} denetim={model.denetim} />
          </>
        ) : null
      }
      gorunum={
        hazir
          ? {
              etiket: t('crm:gorunum.secim.etiket'),
              secenekler: GORUNUMLER.filter(
                // Huni ve özet tablo satış toplamlarını gösterir.
                (g) => izin.satisRaporuGorebilir || (g !== 'huni' && g !== 'pivot'),
              ).map((secenek) => ({
                kod: secenek,
                ad: gorunumAdi(t, secenek),
                aciklama: gorunumAciklamasi(t, secenek),
              })),
              secili: gorunum,
              sec: gorunumSec,
            }
          : null
      }
      acilanlar={
        listeAcik
          ? [
              {
                kod: 'dosya',
                etiket: t('crm:duzen.dosyaAktar'),
                simge: <FileArrowUpIcon aria-hidden size="1.25em" />,
                icerik: (
                  <DisaAktar
                    tur="firsat"
                    ekrandaki={{ ...model.denetim.sorgu, ...(model.ara ? { ara: model.ara } : {}) }}
                  />
                ),
              },
            ]
          : []
      }
      altBilgi={
        hazir && gorunum === 'pano' ? (
          <BilgiKutusu baslik={t('crm:firsatlar.bilgi.baslik')}>
            <p className={stiller.cumle}>{t('crm:firsatlar.bilgi.tanim')}</p>
            <p className={stiller.cumle}>{t('crm:firsatlar.bilgi.asamalar')}</p>
          </BilgiKutusu>
        ) : null
      }
    >
      {govde === null ? (
        <Suspense fallback={<YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />}>
          <Gorunumun gorunum={gorunum} model={model} secim={secim} />
        </Suspense>
      ) : (
        govde
      )}
    </ListeDuzeni>
  );
}
