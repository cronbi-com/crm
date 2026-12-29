import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import { Bolunmus } from '../ortak/Bolunmus';
import stiller from '../ortak/crm.module.css';
import { GrupPanosu } from '../ortak/GrupPanosu';
import { IsCizelgesi } from '../ortak/IsCizelgesi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { ListeHunisi } from '../ortak/ListeHunisi';
import { KartEylemleri } from '../ortak/kart/KartEylemleri';
import { KayitKarti } from '../ortak/parcalar';
import { KayitTablosu, type Hucreler } from '../ortak/liste/KayitTablosu';
import { KartListesi, Sayfali } from '../ortak/Sayfali';
import type { Kisi } from '../sorgular';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import type { TopluSecim } from '../ortak/toplu/useTopluSecim';
import type { KisiGorunumu } from './gorunumler';
import { KisiIcerigi } from './KisiSayfasi';
import { useKisi, type KisiKarti, type KisiListesiModeli } from './useKisiler';

function Kart({ kart, seviye }: { kart: KisiKarti; seviye?: 3 | 4 }) {
  return (
    <KayitKarti
      kod={kart.kod}
      adres={kart.adres}
      baslik={kart.ad}
      seviye={seviye}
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

const HUCRELER: Hucreler<Kisi> = {};

function Ayrinti({ kod }: { kod: string }) {
  const model = useKisi(kod);
  return (
    <KayitSayfasiGovdesi
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.kisi ? <KisiIcerigi model={model} kisi={model.kisi} /> : null}
    </KayitSayfasiGovdesi>
  );
}

/**
 * Kişi listesinin öteki görünümleri: tablo, pano, "Liste ve ayrıntı", huni, özet tablo, takvim
 * ve zaman çizelgesi. Bu dosya ayrı parçadır (chunk). Yalnız "Liste" dışında bir görünüm seçilince iner.
 * Pano kişileri kurumuna göre dizer. Kişi sürüklenmez. Kişinin kurumu kendi sayfasında değişir.
 * Huni kişinin fırsatlarından, zaman çizelgesi kişiyle yapılan görüşmelerden kurulur.
 * Grupları, sayıları, oranları ve çizelge hücrelerini sunucu hesaplar.
 */
export default function KisiGorunumleri({
  gorunum,
  model,
  secim,
}: {
  gorunum: Exclude<KisiGorunumu, 'liste'>;
  model: KisiListesiModeli;
  secim: TopluSecim;
}) {
  const { t } = useTranslation();
  const { kartlar, denetim } = model;
  if (gorunum === 'tablo') {
    return (
      <Sayfali satirlar={kartlar} boyut={SAYFA_BOYUTU.tablo} tur="kisi">
        {(gorunen) => (
          <KayitTablosu
            denetim={denetim}
            baslik={t('crm:kisiler.tablo.baslik')}
            satirlar={gorunen}
            secim={secim.tabloSecimi(gorunen.map((kart) => kart.kayit))}
            hucreler={HUCRELER}
            islemler={({ kod, kayit }) => ({
              kayit: { tur: 'kisiler', kod, ad: kayit.ad, surum: kayit.surum },
            })}
            bekliyor={model.yenileniyor}
          />
        )}
      </Sayfali>
    );
  }
  // Takvim kişinin görevlerinden kurulur. Hangi görevin hangi kişiye ait olduğunu sunucu söyler.
  if (gorunum === 'takvim') {
    return <TakvimGorunumu adres="/crm/kisiler" kayitTuru="kisi" kapsam="bagli" />;
  }
  if (gorunum === 'huni') {
    return (
      <ListeHunisi
        liste="kisi"
        metinler={{
          adimlar: t('crm:kisiler.huni.adimlar'),
          bilgi: t('crm:kisiler.huni.bilgi'),
        }}
      />
    );
  }
  if (gorunum === 'pivot') {
    return (
      <SayimGorunumu
        liste="kisi"
        metinler={{
          bolge: t('crm:kisiler.sayim.bolge'),
          altBaslik: t('crm:kisiler.sayim.altBaslik'),
          ozet: (adet) => t('crm:kisiler.sayim.ozet', { sayi: adet }),
          bos: t('crm:kisiler.sayim.bos'),
        }}
      />
    );
  }
  if (gorunum === 'zaman') {
    return (
      <IsCizelgesi
        liste="kisi"
        adres="/crm/kisiler"
        metinler={{
          bolge: t('crm:kisiler.cizelge.bolge'),
          tablo: t('crm:kisiler.cizelge.tablo'),
          satir: t('crm:kisiler.cizelge.satir'),
          liste: t('crm:kisiler.cizelge.liste'),
          bilgi: t('crm:kisiler.cizelge.bilgi'),
        }}
      />
    );
  }
  if (gorunum === 'pano') {
    return (
      <GrupPanosu
        liste="kisi"
        etiket={t('crm:kisiler.pano.etiket')}
        kartlar={kartlar}
        kosul={denetim.sorgu.kosul}
        ara={model.ara}
        sirali={denetim.siralar.length > 0}
        sayiCumlesi={(adet) => t('crm:kisiler.pano.sayi', { sayi: sayi(adet) })}
        kartCiz={(kart) => <Kart key={kart.kod} kart={kart} seviye={4} />}
      />
    );
  }
  return (
    <Bolunmus
      adres="/crm/kisiler"
      tur="kisi"
      ogeler={kartlar.map((kart) => ({ kod: kart.kod, ad: kart.ad, alt: kart.gorevCumlesi }))}
      ayrinti={(kod) => <Ayrinti key={kod} kod={kod} />}
      telefonListesi={
        <KartListesi kartlar={kartlar} tur="kisi" etiket={t('crm:kisiler.bolunmus.liste')}>
          {(kart) => <Kart key={kart.kod} kart={kart} />}
        </KartListesi>
      }
      metinler={{
        liste: t('crm:kisiler.bolunmus.liste'),
        ayrinti: t('crm:kisiler.bolunmus.ayrinti'),
        telefon: t('crm:kisiler.bolunmus.telefon'),
        secin: t('crm:kisiler.bolunmus.secin'),
      }}
    />
  );
}
