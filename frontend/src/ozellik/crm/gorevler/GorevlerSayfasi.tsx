import { lazy, Suspense, useId, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { GorevListesi, IslemDurumu } from '../ortak/GorevListesi';
import { GorunumSecici } from '../ortak/GorunumSecici';
import { Bolum } from '../ortak/parcalar';
import { Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { useGorunum } from '../ortak/useGorunum';
import { GOREV_GORUNUMLERI, type GorevGorunumu } from './gorunumler';
import { useGorevler } from './useGorevler';

const GorevGorunumleri = lazy(() => import('./GorevGorunumleri'));

/**
 * "Görevlerim" sayfası. Açık görevler geciken, bugünkü ve sonraki diye ayrılır.
 * Her görev bağlı olduğu kaydın bağlantısını taşır.
 * Liste varsayılan görünümdür. Aynı görevler yedi görünümle daha açılır: tablo, pano, liste ve
 * ayrıntı, takvim, zaman çizelgesi, özet tablo ve huni. Görünüm adreste durur.
 */
export default function GorevlerSayfasi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useGorevler();
  const secimKimligi = useId();
  const gorunum = useGorunum('/crm/gorevler', GOREV_GORUNUMLERI);

  /** Görünümün adı ve cümlesi. Her anahtar açık yazılır. Çeviri denetimi böyle ister. */
  function gorunumAdi(kod: GorevGorunumu): string {
    switch (kod) {
      case 'liste':
        return t('crm:gorunum.ad.liste');
      case 'tablo':
        return t('crm:gorunum.ad.tablo');
      case 'pano':
        return t('crm:gorunum.ad.pano');
      case 'bolunmus':
        return t('crm:gorunum.ad.bolunmus');
      case 'takvim':
        return t('crm:gorunum.ad.takvim');
      case 'zaman':
        return t('crm:gorunum.ad.zaman');
      case 'pivot':
        return t('crm:gorunum.ad.pivot');
      case 'huni':
        return t('crm:gorunum.ad.huni');
    }
  }
  function gorunumAciklamasi(kod: GorevGorunumu): string {
    switch (kod) {
      case 'liste':
        return t('crm:gorevler.gorunum.aciklama.liste');
      case 'tablo':
        return t('crm:gorevler.gorunum.aciklama.tablo');
      case 'pano':
        return t('crm:gorevler.gorunum.aciklama.pano');
      case 'bolunmus':
        return t('crm:gorevler.gorunum.aciklama.bolunmus');
      case 'takvim':
        return t('crm:gorevler.gorunum.aciklama.takvim');
      case 'zaman':
        return t('crm:gorevler.gorunum.aciklama.zaman');
      case 'pivot':
        return t('crm:gorevler.gorunum.aciklama.pivot');
      case 'huni':
        return t('crm:gorevler.gorunum.aciklama.huni');
    }
  }
  /** Pano, takvim, zaman çizelgesi, özet tablo ve huni veriyi kendisi ister. Liste boşken de çizilir. */
  const kendiVerisiVar =
    gorunum.secili === 'pano' ||
    gorunum.secili === 'takvim' ||
    gorunum.secili === 'zaman' ||
    gorunum.secili === 'pivot' ||
    gorunum.secili === 'huni';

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
  } else if (model.bos && !kendiVerisiVar) {
    govde =
      model.secim === 'acik' ? (
        <BosDurum
          baslik={t('crm:gorevler.sayfaBos.acikBaslik')}
          aciklama={t('crm:gorevler.sayfaBos.acikAciklama')}
        />
      ) : (
        <BosDurum
          baslik={t('crm:gorevler.sayfaBos.tamamlandiBaslik')}
          aciklama={t('crm:gorevler.sayfaBos.tamamlandiAciklama')}
        />
      );
  } else if (gorunum.secili === 'liste') {
    govde = model.gruplar.map((grup) => (
      <Bolum key={grup.kimlik} baslik={grup.baslik}>
        {/* Her grup kendi ilk sayfasını çizer ve kendi düğmesiyle açılır. */}
        <Sayfali satirlar={grup.gorevler} boyut={SAYFA_BOYUTU.kart} tur="gorev">
          {(gorunen) => (
            <GorevListesi
              gorevler={gorunen}
              islem={model.islem}
              etiket={grup.baslik}
              kayitBaglantisi
            />
          )}
        </Sayfali>
      </Bolum>
    ));
  } else {
    govde = (
      <Suspense fallback={<YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />}>
        <GorevGorunumleri
          gorunum={gorunum.secili}
          gorevler={model.gruplar.flatMap((grup) => grup.gorevler)}
          islem={model.islem}
        />
      </Suspense>
    );
  }

  const secimGorunur = !model.yukleniyor && !model.yetkiYok && !model.hata;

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
      {secimGorunur ? (
        <div className={stiller.arama}>
          <span id={secimKimligi} className={stiller.etiket}>
            {t('crm:gorevler.secim.etiket')}
          </span>
          <SekmeGrubu<string>
            aria-labelledby={secimKimligi}
            blok
            value={model.secim}
            onChange={(deger) => model.secimDegistir(deger)}
            options={[
              { value: 'acik', label: t('crm:gorevler.secim.acik') },
              { value: 'tamamlandi', label: t('crm:gorevler.secim.tamamlandi') },
            ]}
          />
          {/* Yazamayan kullanıcı görevi işaretleyemez. Nedenini tek cümleyle okur. */}
          <p className={stiller.ikincilCumle}>
            {model.islem.yazabilir ? t('crm:gorevler.aciklama') : t('crm:izin.saltOkurGorev')}
          </p>
        </div>
      ) : null}
      {secimGorunur ? (
        <GorunumSecici
          etiket={t('crm:gorevler.gorunum.etiket')}
          baslik={t('crm:gorevler.gorunum.baslik')}
          secenekler={GOREV_GORUNUMLERI.map((kod) => ({
            kod,
            ad: gorunumAdi(kod),
            aciklama: gorunumAciklamasi(kod),
          }))}
          secili={gorunum.secili}
          sec={gorunum.sec}
        >
          {govde}
        </GorunumSecici>
      ) : (
        govde
      )}
      <IslemDurumu sonuc={model.islem.sonuc} hata={model.islem.hata} />
    </div>
  );
}
