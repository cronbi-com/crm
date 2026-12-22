import { useNavigate, useSearch } from '@tanstack/react-router';
import { lazy, Suspense, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { DisaAktar } from '../ortak/DisaAktar';
import { GorunumSecici } from '../ortak/GorunumSecici';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import stiller from '../ortak/crm.module.css';
import { IzinBilgisi } from '../ortak/IzinBilgisi';
import { useIzinler } from '../ortak/useIzinler';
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

function Gorunumun({ gorunum, model }: { gorunum: Gorunum; model: FirsatPanosuModeli }) {
  switch (gorunum) {
    case 'pano':
      return <PanoGorunumu asamalar={model.asamalar} />;
    case 'tablo':
      return <TabloGorunumu kartlar={model.kartlar} />;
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
 * Masaüstünde görünüm sekmeyle seçilir. Telefonda yedi sekme sığmaz ve taşan sekme menüsü
 * sekme listesinin erişilebilirlik kuralını bozar. Bu yüzden telefonda markalı seçim kutusu vardır.
 */
export default function FirsatlarSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  const gezin = useNavigate();
  const gorunum = gorunumOku(arama.gorunum);
  const model = useFirsatPanosu();
  const yerlesim = useYerlesim();
  const izin = useIzinler();

  /** Görünüm değişince öteki görünümün süzgeçleri adresten silinir. */
  function gorunumSec(secilen: string) {
    const yeni = gorunumOku(secilen);
    void gezin({ to: '/crm/firsatlar', search: yeni === 'pano' ? {} : { gorunum: yeni } });
  }

  const yeniFirsat = () => void gezin({ to: '/crm/firsatlar/yeni' });

  let govde: ReactNode = null;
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
    govde = (
      <BosDurum baslik={t('crm:firsatlar.bos.baslik')} aciklama={t('crm:firsatlar.bos.aciklama')} />
    );
  }
  const hazir = govde === null;
  const ozetVar = hazir && model.ozet.cumleler.length > 0;

  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`crm:rotalar.${adresKimligi}.soru`)}
      />
      {ozetVar ? (
        <CevapBolumu baslik={model.ozetBasligi}>
          {model.ozet.cumleler[0] ? <p>{model.ozet.cumleler[0]}</p> : null}
          {model.ozet.acikTutar !== null ? (
            <p>
              <TutarCumlesi
                deger={model.ozet.acikTutar}
                kalip={t('crm:firsatlar.ozet.acikTutar', { tutar: TUTAR })}
              />
            </p>
          ) : null}
          {model.ozet.cumleler[1] ? <p>{model.ozet.cumleler[1]}</p> : null}
          {model.ozet.kazanilanTutar !== null ? (
            <p>
              <TutarCumlesi
                deger={model.ozet.kazanilanTutar}
                kalip={t('crm:firsatlar.ozet.kazanilanTutar', { tutar: TUTAR })}
              />
            </p>
          ) : null}
        </CevapBolumu>
      ) : null}
      {model.yukleniyor || model.yetkiYok || model.hata ? null : (
        <>
          <IzinBilgisi izin={izin} tur="liste" />
          <div className={stiller.eylemler}>
            {/* Yazamayan kullanıcı ekleme düğmesini görmez. İzni sunucu verir. */}
            {!izin.yazabilir ? null : gorunum === 'bolunmus' && yerlesim === 'masaustu' ? (
              // Liste ve ayrıntı görünümünde seçili fırsatın kendi ana düğmesi vardır.
              <IkincilDugme onClick={yeniFirsat}>{t('crm:yeniFirsat.ekle')}</IkincilDugme>
            ) : (
              <AnaDugme onClick={yeniFirsat}>{t('crm:yeniFirsat.ekle')}</AnaDugme>
            )}
            <DisaAktar tur="firsat" />
          </div>
        </>
      )}
      {hazir ? (
        <GorunumSecici
          etiket={t('crm:gorunum.secim.etiket')}
          baslik={t('crm:gorunum.secim.baslik')}
          secenekler={GORUNUMLER.map((secenek) => ({
            kod: secenek,
            ad: gorunumAdi(t, secenek),
            aciklama: gorunumAciklamasi(t, secenek),
          }))}
          secili={gorunum}
          sec={gorunumSec}
        >
          <Suspense fallback={<YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />}>
            <Gorunumun gorunum={gorunum} model={model} />
          </Suspense>
        </GorunumSecici>
      ) : (
        govde
      )}
      {hazir && gorunum === 'pano' ? (
        <BilgiKutusu baslik={t('crm:firsatlar.bilgi.baslik')}>
          <p className={stiller.cumle}>{t('crm:firsatlar.bilgi.tanim')}</p>
          <p className={stiller.cumle}>{t('crm:firsatlar.bilgi.asamalar')}</p>
        </BilgiKutusu>
      ) : null}
    </div>
  );
}
