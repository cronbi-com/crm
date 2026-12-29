import { Tag } from 'antd';
import { Link } from '@tanstack/react-router';
import { lazy, Suspense, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { CRM_KIPI } from '@/baglanti/kip';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { TUTAR } from '../firsatlar/FirsatPanosu';
import stiller from '../ortak/crm.module.css';
import { ListeSayfasi } from '../ortak/ListeSayfasi';
import { KartEylemleri } from '../ortak/kart/KartEylemleri';
import { KayitKarti } from '../ortak/parcalar';
import { KartListesi } from '../ortak/Sayfali';
import { SecimKutusu } from '../ortak/toplu/TopluAraclar';
import { useTopluSecim } from '../ortak/toplu/useTopluSecim';
import { useGorunum } from '../ortak/useGorunum';
import { useIzinler } from '../ortak/useIzinler';
import { MusteriFarki } from './KurumunMusterileri';
import { KURUM_GORUNUMLERI } from './gorunumler';
import { useKurumListesi, type KurumKarti } from './useKurumlar';

/** Kurumun sayıları ve açık fırsat toplamı. Kartta ve kurum sayfasında aynı görünür. */
export function KurumOzeti({ kart }: { kart: KurumKarti }) {
  const { t } = useTranslation();
  return (
    <>
      <div className={stiller.etiketler}>
        {[...new Set([kart.sektor, kart.sehir])].map((ad) => (
          <Tag key={ad} variant="filled">
            {ad}
          </Tag>
        ))}
      </div>
      <p className={stiller.cumle}>{kart.firsatCumlesi}</p>
      {kart.acikTutar !== null ? (
        <p className={stiller.cumle}>
          <TutarCumlesi
            deger={kart.acikTutar}
            kalip={t('crm:kurumlar.kart.tutar', { tutar: TUTAR })}
          />
        </p>
      ) : null}
      <p className={stiller.ikincilCumle}>{kart.kisiCumlesi}</p>
    </>
  );
}

// Öteki görünümler ayrı parçadır (chunk). Yalnız seçilince indirilir.
const KurumGorunumleri = lazy(() => import('./KurumGorunumleri'));

/**
 * "Kurumlarım" sayfası. Her kurum kendi kartındadır.
 * Liste varsayılan görünümdür. Aynı kurumlar yedi görünümle daha açılır: tablo, pano, liste ve
 * ayrıntı, huni, özet tablo, takvim ve zaman çizelgesi. Görünüm adreste durur.
 */
export default function KurumListesi({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const model = useKurumListesi();
  const izin = useIzinler();
  const gorunum = useGorunum('/crm/kurumlar', KURUM_GORUNUMLERI);
  const kayitlar = useMemo(() => model.kartlar.map((kart) => kart.kayit), [model.kartlar]);
  const secim = useTopluSecim({
    tur: 'kurum',
    denetim: model.denetim,
    gorunum: gorunum.secili,
    kartlar: kayitlar,
    toplam: model.toplam,
  });
  return (
    <ListeSayfasi
      gorunum={{
        etiket: t('crm:kurumlar.gorunum.etiket'),
        secenekler: [
          {
            kod: 'liste',
            ad: t('crm:gorunum.ad.liste'),
            aciklama: t('crm:kurumlar.gorunum.aciklama.liste'),
          },
          {
            kod: 'tablo',
            ad: t('crm:gorunum.ad.tablo'),
          },
          {
            kod: 'pano',
            ad: t('crm:gorunum.ad.pano'),
            aciklama: t('crm:kurumlar.gorunum.aciklama.pano'),
          },
          {
            kod: 'bolunmus',
            ad: t('crm:gorunum.ad.bolunmus'),
            aciklama: t('crm:kurumlar.gorunum.aciklama.bolunmus'),
          },
          {
            kod: 'huni',
            ad: t('crm:gorunum.ad.huni'),
            aciklama: t('crm:kurumlar.gorunum.aciklama.huni'),
          },
          {
            kod: 'pivot',
            ad: t('crm:gorunum.ad.pivot'),
            aciklama: t('crm:kurumlar.gorunum.aciklama.pivot'),
          },
          {
            kod: 'takvim',
            ad: t('crm:gorunum.ad.takvim'),
            aciklama: t('crm:kurumlar.gorunum.aciklama.takvim'),
          },
          {
            kod: 'zaman',
            ad: t('crm:gorunum.ad.zaman'),
            aciklama: t('crm:kurumlar.gorunum.aciklama.zaman'),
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
              <KurumGorunumleri gorunum={gorunum.secili} model={model} secim={secim} />
            </Suspense>
          ),
      }}
      disaAktar="kurum"
      yeniKayit={{ adres: '/crm/kurumlar/yeni', etiket: t('crm:yeniKurum.ekle') }}
      iceAktar={{ adres: '/crm/kurumlar/ice-aktar', etiket: t('crm:aktarim.kurum.iceAktar') }}
      model={model}
      secim={secim}
      bilgi={
        CRM_KIPI ? null : <p className={stiller.ikincilCumle}>{t('crm:kurum.musteri.farkKisa')}</p>
      }
      altBilgi={<MusteriFarki />}
      eylem={
        <Link to="/crm/mukerrerler" className={stiller.kayitBaglantisi}>
          {t('crm:mukerrer.gor')}
        </Link>
      }
      metinler={{
        baslik: t(`crm:rotalar.${adresKimligi}.baslik`),
        soru: t(`crm:rotalar.${adresKimligi}.soru`),
        suzgecBasligi: t('crm:kurumlar.suzgec.baslik'),
        araEtiketi: t('crm:kurumlar.suzgec.araEtiketi'),
        aramadaYok: t('crm:kurumlar.liste.aramadaYok'),
        aramadaYokAciklama: t('crm:kurumlar.liste.aramadaYokAciklama'),
        bosBaslik: t('crm:kurumlar.bos.baslik'),
        bosAciklama: t('crm:kurumlar.bos.aciklama'),
      }}
    >
      <KartListesi kartlar={model.kartlar} tur="kurum" etiket={t('crm:kurumlar.liste.baslik')}>
        {(kart) => (
          <KayitKarti
            key={kart.kod}
            kod={kart.kod}
            adres={kart.adres}
            baslik={kart.ad}
            secim={secim.acik ? <SecimKutusu secim={secim} kayit={kart.kayit} /> : null}
            eylemler={
              <KartEylemleri
                ad={kart.ad}
                telefon={null}
                yonetim={{
                  kayit: { tur: 'kurumlar', kod: kart.kod, ad: kart.ad, surum: kart.kayit.surum },
                }}
              />
            }
          >
            <KurumOzeti kart={kart} />
          </KayitKarti>
        )}
      </KartListesi>
    </ListeSayfasi>
  );
}
