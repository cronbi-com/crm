import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { ListeSayfasi } from '../ortak/ListeSayfasi';
import { KartEylemleri } from '../ortak/kart/KartEylemleri';
import { KayitKarti } from '../ortak/parcalar';
import { KartListesi } from '../ortak/Sayfali';
import { SecimKutusu } from '../ortak/toplu/TopluAraclar';
import { useTopluSecim } from '../ortak/toplu/useTopluSecim';
import { useGorunum } from '../ortak/useGorunum';
import { useIzinler } from '../ortak/useIzinler';
import { useRehberTazele } from '../ayarlar/useRehberTazele';
import { KISI_GORUNUMLERI } from './gorunumler';
import { useKisiListesi, type KisiKarti } from './useKisiler';

export function KisiKartiGorunumu({ kart, secim }: { kart: KisiKarti; secim?: ReactNode }) {
  return (
    <KayitKarti
      kod={kart.kod}
      adres={kart.adres}
      baslik={kart.ad}
      secim={secim}
      eylemler={
        <KartEylemleri
          ad={kart.ad}
          telefon={kart.kayit.arama_telefonu}
          yonetim={{
            kayit: { tur: 'kisiler', kod: kart.kod, ad: kart.ad, surum: kart.kayit.surum },
          }}
        />
      }
    >
      <p className={stiller.cumle}>{kart.gorevCumlesi}</p>
      <p className={stiller.ikincilCumle}>{kart.firsatCumlesi}</p>
    </KayitKarti>
  );
}

// Öteki görünümler ayrı parçadır (chunk). Yalnız seçilince indirilir.
const KisiGorunumleri = lazy(() => import('./KisiGorunumleri'));

/**
 * "Kişilerim" sayfası. Her kişi kendi kartındadır.
 * Liste varsayılan görünümdür. Aynı kişiler yedi görünümle daha açılır: tablo, pano, liste ve
 * ayrıntı, huni, özet tablo, takvim ve zaman çizelgesi. Görünüm adreste durur.
 */
export default function KisiListesi({ adresKimligi }: { adresKimligi: string }) {
  useRehberTazele();
  const { t } = useTranslation();
  const model = useKisiListesi();
  const izin = useIzinler();
  const gorunum = useGorunum('/crm/kisiler', KISI_GORUNUMLERI);
  const kayitlar = useMemo(() => model.kartlar.map((kart) => kart.kayit), [model.kartlar]);
  const secim = useTopluSecim({
    tur: 'kisi',
    denetim: model.denetim,
    gorunum: gorunum.secili,
    kartlar: kayitlar,
    toplam: model.toplam,
  });
  return (
    <ListeSayfasi
      gorunum={{
        etiket: t('crm:kisiler.gorunum.etiket'),
        secenekler: [
          {
            kod: 'liste',
            ad: t('crm:gorunum.ad.liste'),
            aciklama: t('crm:kisiler.gorunum.aciklama.liste'),
          },
          {
            kod: 'tablo',
            ad: t('crm:gorunum.ad.tablo'),
          },
          {
            kod: 'pano',
            ad: t('crm:gorunum.ad.pano'),
            aciklama: t('crm:kisiler.gorunum.aciklama.pano'),
          },
          {
            kod: 'bolunmus',
            ad: t('crm:gorunum.ad.bolunmus'),
            aciklama: t('crm:kisiler.gorunum.aciklama.bolunmus'),
          },
          {
            kod: 'huni',
            ad: t('crm:gorunum.ad.huni'),
            aciklama: t('crm:kisiler.gorunum.aciklama.huni'),
          },
          {
            kod: 'pivot',
            ad: t('crm:gorunum.ad.pivot'),
            aciklama: t('crm:kisiler.gorunum.aciklama.pivot'),
          },
          {
            kod: 'takvim',
            ad: t('crm:gorunum.ad.takvim'),
            aciklama: t('crm:kisiler.gorunum.aciklama.takvim'),
          },
          {
            kod: 'zaman',
            ad: t('crm:gorunum.ad.zaman'),
            aciklama: t('crm:kisiler.gorunum.aciklama.zaman'),
          },
        ].filter(
          // Huni satışa dönüşme oranını gösterir. Satış raporunu göremeyen kullanıcı bu görünümü görmez.
          (secenek) => secenek.kod !== 'huni' || izin.satisRaporuGorebilir,
        ),
        secili: gorunum.secili,
        varsayilan: gorunum.varsayilan,
        sec: gorunum.sec,
        icerik:
          gorunum.secili === 'liste' ? null : (
            <Suspense
              fallback={<YukleniyorDurumu bicim="liste" metin={t('crm:durum.yukleniyor')} />}
            >
              <KisiGorunumleri gorunum={gorunum.secili} model={model} secim={secim} />
            </Suspense>
          ),
      }}
      disaAktar="kisi"
      yeniKayit={{ adres: '/crm/kisiler/yeni', etiket: t('crm:yeniKisi.ekle') }}
      iceAktar={{ adres: '/crm/kisiler/ice-aktar', etiket: t('crm:aktarim.kisi.iceAktar') }}
      model={model}
      secim={secim}
      eylem={
        <Link to="/crm/mukerrerler" className={stiller.kayitBaglantisi}>
          {t('crm:mukerrer.gor')}
        </Link>
      }
      metinler={{
        baslik: t(`crm:rotalar.${adresKimligi}.baslik`),
        soru: t(`crm:rotalar.${adresKimligi}.soru`),
        suzgecBasligi: t('crm:kisiler.suzgec.baslik'),
        araEtiketi: t('crm:kisiler.suzgec.araEtiketi'),
        aramadaYok: t('crm:kisiler.liste.aramadaYok'),
        aramadaYokAciklama: t('crm:kisiler.liste.aramadaYokAciklama'),
        bosBaslik: t('crm:kisiler.bos.baslik'),
        bosAciklama: t('crm:kisiler.bos.aciklama'),
      }}
    >
      <KartListesi kartlar={model.kartlar} tur="kisi" etiket={t('crm:kisiler.liste.baslik')}>
        {(kart) => (
          <KisiKartiGorunumu
            key={kart.kod}
            kart={kart}
            secim={secim.acik ? <SecimKutusu secim={secim} kayit={kart.kayit} /> : null}
          />
        )}
      </KartListesi>
    </ListeSayfasi>
  );
}
