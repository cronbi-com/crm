import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { useGorevFormu } from '../ortak/useGorevFormu';
import { GorevListesi, IslemDurumu } from '../ortak/GorevListesi';
import { ListeDuzeni } from '@/katalog/ListeDuzeni';
import { FiltreBos, FiltreHatasi } from '../ortak/liste/FiltreDurumlari';
import { ListeEkleri, listeIsleri } from '../ortak/liste/ListeEkleri';
import { Bolum } from '../ortak/parcalar';
import { Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { TopluAraclar, topluIsi } from '../ortak/toplu/TopluAraclar';
import { secilenGorev, useTopluSecim } from '../ortak/toplu/useTopluSecim';
import { useGorunum } from '../ortak/useGorunum';
import { GOREV_GORUNUMLERI, type GorevGorunumu } from './gorunumler';
import { useGorevler } from './useGorevler';
import { YeniGorevCekmecesi } from './YeniGorevCekmecesi';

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
  const [formAcik, setFormAcik] = useState(false);
  // Görev listede tamamlanır. Tabloda tamamlama kutusu yoktur.
  const gorunum = useGorunum('/crm/gorevler', GOREV_GORUNUMLERI, false);
  const secilebilen = useMemo(() => model.gorevler.map(secilenGorev), [model.gorevler]);
  // Form listenin dışındadır. Görev başka gruba geçince ya da listeden çıkınca pencere kapanmaz.
  const form = useGorevFormu(model.islem, model.gorevler);
  const toplu = useTopluSecim({
    tur: 'gorev',
    denetim: model.denetim,
    gorunum: gorunum.secili,
    kartlar: secilebilen,
    toplam: model.toplam,
  });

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
  function gorunumAciklamasi(kod: GorevGorunumu): string | undefined {
    switch (kod) {
      case 'liste':
        return t('crm:gorevler.gorunum.aciklama.liste');
      case 'tablo':
        return undefined;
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
  } else if (model.filtredeYok && !kendiVerisiVar) {
    govde = <FiltreBos denetim={model.denetim} />;
  } else if (model.aramadaYok && !kendiVerisiVar) {
    govde = (
      <BosDurum
        baslik={t('crm:gorevler.liste.aramadaYok')}
        aciklama={t('crm:gorevler.liste.aramadaYokAciklama')}
        eylem={<IkincilDugme onClick={model.temizle}>{t('crm:suzgec.temizle')}</IkincilDugme>}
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
              formAc={form.ac}
            />
          )}
        </Sayfali>
      </Bolum>
    ));
  } else {
    govde = (
      <Suspense fallback={<YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />}>
        <GorevGorunumleri
          gorunum={gorunum.secili}
          // Sıralama seçilmediyse gecikenler öne gelir. Seçildiyse sunucunun sırası geçerlidir.
          gorevler={
            model.denetim.siralar.length > 0
              ? model.gorevler
              : model.gruplar.flatMap((grup) => grup.gorevler)
          }
          model={model}
          secim={toplu}
          formAc={form.ac}
        />
      </Suspense>
    );
  }

  const secimGorunur = !model.yukleniyor && !model.yetkiYok && !model.hata;

  return (
    <ListeDuzeni
      baslik={t(`crm:rotalar.${adresKimligi}.baslik`)}
      soru={t(`crm:rotalar.${adresKimligi}.soru`)}
      ozet={{ baslik: model.ozetBasligi, cumleler: model.ozet }}
      anaEylem={
        secimGorunur && model.islem.yazabilir
          ? {
              etiket: t('crm:gorevler.form.yeniDugme'),
              tikla: () => setFormAcik(true),
            }
          : null
      }
      // Yazamayan kullanıcı görevi işaretleyemez. Nedenini tek cümleyle okur.
      bilgi={
        secimGorunur && !model.islem.yazabilir ? (
          <p className={stiller.ikincilCumle}>{t('crm:izin.saltOkurGorev')}</p>
        ) : null
      }
      altBilgi={
        secimGorunur && model.islem.yazabilir ? (
          <p className={stiller.ikincilCumle}>{t('crm:gorevler.aciklama')}</p>
        ) : null
      }
      onSecim={
        secimGorunur ? (
          <SekmeGrubu<string>
            aria-label={t('crm:gorevler.secim.etiket')}
            value={model.secim}
            onChange={(deger) => model.secimDegistir(deger)}
            options={[
              { value: 'acik', label: t('crm:gorevler.secim.acik') },
              { value: 'tamamlandi', label: t('crm:gorevler.secim.tamamlandi') },
            ]}
          />
        ) : null
      }
      suzgec={
        secimGorunur
          ? {
              baslik: t('crm:gorevler.suzgec.baslik'),
              araEtiketi: t('crm:gorevler.suzgec.araEtiketi'),
              ara: model.ara,
              aramaYap: model.aramaYap,
              aramaAyarda: true,
              secili: Boolean(model.ara),
              temizle: model.temizle,
            }
          : null
      }
      sonuc={
        model.aramaSonucu && !model.aramadaYok && !kendiVerisiVar ? (
          <p className={stiller.cumle} aria-live="polite">
            {model.aramaSonucu}
          </p>
        ) : null
      }
      isler={
        secimGorunur
          ? [...listeIsleri(t, model.denetim, gorunum.secili), ...topluIsi(t, toplu)]
          : []
      }
      etkinFiltre={
        secimGorunur ? (
          <>
            <ListeEkleri
              denetim={model.denetim}
              gorunum={gorunum.secili}
              // Pano açık ve tamamlanan görevleri birlikte gösterir. Oradaki sayı bu listeninki değildir.
              toplam={gorunum.secili === 'pano' ? null : model.toplam}
            />
            <TopluAraclar secim={toplu} denetim={model.denetim} />
          </>
        ) : null
      }
      gorunum={
        secimGorunur
          ? {
              etiket: t('crm:gorevler.gorunum.etiket'),
              secenekler: GOREV_GORUNUMLERI.map((kod) => ({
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
    >
      <IslemDurumu sonuc={model.islem.sonuc} hata={model.islem.hata} />
      {govde}
      {form.pencere}
      <YeniGorevCekmecesi
        acik={formAcik}
        kapat={() => setFormAcik(false)}
        eklendi={model.eklendi}
      />
    </ListeDuzeni>
  );
}
