import { useTranslation } from 'react-i18next';
import { sayi } from '@/uygulama/bicim';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import { Bolunmus } from '../ortak/Bolunmus';
import { GrupPanosu } from '../ortak/GrupPanosu';
import { IsCizelgesi } from '../ortak/IsCizelgesi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { ListeHunisi } from '../ortak/ListeHunisi';
import { KartEylemleri } from '../ortak/kart/KartEylemleri';
import { KayitKarti } from '../ortak/parcalar';
import { KayitTablosu, type Hucreler } from '../ortak/liste/KayitTablosu';
import { KartListesi, Sayfali } from '../ortak/Sayfali';
import type { Kurum } from '../sorgular';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import type { TopluSecim } from '../ortak/toplu/useTopluSecim';
import type { KurumGorunumu } from './gorunumler';
import { KurumOzeti } from './KurumListesi';
import { KurumIcerigi } from './KurumSayfasi';
import { useKurum, type KurumKarti, type KurumListesiModeli } from './useKurumlar';

function Kart({ kart, seviye }: { kart: KurumKarti; seviye?: 3 | 4 }) {
  return (
    <KayitKarti
      kod={kart.kod}
      adres={kart.adres}
      baslik={kart.ad}
      seviye={seviye}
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
  );
}

const HUCRELER: Hucreler<Kurum> = {};

function Ayrinti({ kod }: { kod: string }) {
  const model = useKurum(kod);
  return (
    <KayitSayfasiGovdesi
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.kart ? <KurumIcerigi model={model} kart={model.kart} /> : null}
    </KayitSayfasiGovdesi>
  );
}

/**
 * Kurum listesinin öteki görünümleri: tablo, pano, "Liste ve ayrıntı", huni, özet tablo, takvim
 * ve zaman çizelgesi. Pano kurumları şehrine göre dizer. Özet tablo sektöre ve şehre göre sayar.
 * Takvim ve zaman çizelgesi kurumun fırsatlarından ve görevlerinden kurulur. Bunu sunucu yapar.
 * Huni kurumun en ileri fırsatından kurulur. Sayıları ve oranları sunucu hesaplar.
 */
export default function KurumGorunumleri({
  gorunum,
  model,
  secim,
}: {
  gorunum: Exclude<KurumGorunumu, 'liste'>;
  model: KurumListesiModeli;
  secim: TopluSecim;
}) {
  const { t } = useTranslation();
  const { kartlar, denetim } = model;
  if (gorunum === 'tablo') {
    return (
      <Sayfali satirlar={kartlar} boyut={SAYFA_BOYUTU.tablo} tur="kurum">
        {(gorunen) => (
          <KayitTablosu
            denetim={denetim}
            baslik={t('crm:kurumlar.tablo.baslik')}
            satirlar={gorunen}
            secim={secim.tabloSecimi(gorunen.map((kart) => kart.kayit))}
            hucreler={HUCRELER}
            islemler={({ kod, kayit }) => ({
              kayit: { tur: 'kurumlar', kod, ad: kayit.ad, surum: kayit.surum },
            })}
            bekliyor={model.yenileniyor}
          />
        )}
      </Sayfali>
    );
  }
  if (gorunum === 'pano') {
    return (
      <GrupPanosu
        liste="kurum"
        etiket={t('crm:kurumlar.pano.etiket')}
        kartlar={kartlar}
        kosul={denetim.sorgu.kosul}
        ara={model.ara}
        sirali={denetim.siralar.length > 0}
        sayiCumlesi={(adet) => t('crm:kurumlar.pano.sayi', { sayi: sayi(adet) })}
        kartCiz={(kart) => <Kart key={kart.kod} kart={kart} seviye={4} />}
      />
    );
  }
  if (gorunum === 'huni') {
    return (
      <ListeHunisi
        liste="kurum"
        metinler={{
          adimlar: t('crm:kurumlar.huni.adimlar'),
          bilgi: t('crm:kurumlar.huni.bilgi'),
        }}
      />
    );
  }
  if (gorunum === 'takvim') {
    return <TakvimGorunumu adres="/crm/kurumlar" kayitTuru="kurum" kapsam="bagli" />;
  }
  if (gorunum === 'zaman') {
    return (
      <IsCizelgesi
        liste="kurum"
        adres="/crm/kurumlar"
        metinler={{
          bolge: t('crm:kurumlar.cizelge.bolge'),
          tablo: t('crm:kurumlar.cizelge.tablo'),
          satir: t('crm:kurumlar.cizelge.satir'),
          liste: t('crm:kurumlar.cizelge.liste'),
          bilgi: t('crm:kurumlar.cizelge.bilgi'),
        }}
      />
    );
  }
  if (gorunum === 'pivot') {
    return (
      <SayimGorunumu
        liste="kurum"
        metinler={{
          bolge: t('crm:kurumlar.sayim.bolge'),
          altBaslik: t('crm:kurumlar.sayim.altBaslik'),
          ozet: (adet) => t('crm:kurumlar.sayim.ozet', { sayi: adet }),
          bos: t('crm:kurumlar.sayim.bos'),
        }}
      />
    );
  }
  return (
    <Bolunmus
      adres="/crm/kurumlar"
      tur="kurum"
      ogeler={kartlar.map((kart) => ({ kod: kart.kod, ad: kart.ad, alt: kart.sehir }))}
      ayrinti={(kod) => <Ayrinti key={kod} kod={kod} />}
      telefonListesi={
        <KartListesi kartlar={kartlar} tur="kurum" etiket={t('crm:kurumlar.bolunmus.liste')}>
          {(kart) => <Kart key={kart.kod} kart={kart} />}
        </KartListesi>
      }
      metinler={{
        liste: t('crm:kurumlar.bolunmus.liste'),
        ayrinti: t('crm:kurumlar.bolunmus.ayrinti'),
        telefon: t('crm:kurumlar.bolunmus.telefon'),
        secin: t('crm:kurumlar.bolunmus.secin'),
      }}
    />
  );
}
