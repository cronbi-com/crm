import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { sayi } from '@/uygulama/bicim';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import { Bolunmus } from '../ortak/Bolunmus';
import { GrupPanosu } from '../ortak/GrupPanosu';
import { IsCizelgesi } from '../ortak/IsCizelgesi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { ListeHunisi } from '../ortak/ListeHunisi';
import { KayitKarti } from '../ortak/parcalar';
import { KartListesi, Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import type { KurumGorunumu } from './gorunumler';
import { KurumOzeti } from './KurumListesi';
import { KurumIcerigi } from './KurumSayfasi';
import { useKurum, type KurumKarti } from './useKurumlar';

function Kart({ kart, seviye }: { kart: KurumKarti; seviye?: 3 | 4 }) {
  return (
    <KayitKarti kod={kart.kod} adres={kart.adres} baslik={kart.ad} seviye={seviye}>
      <KurumOzeti kart={kart} />
    </KayitKarti>
  );
}

function Tablo({ kartlar }: { kartlar: readonly KurumKarti[] }) {
  const { t } = useTranslation();
  const model = useMemo<VeriModeli<KurumKarti>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'ad',
          baslik: t('crm:kurumlar.tablo.kurum'),
          deger: (s) => s.ad,
          tur: 'metin',
          birincil: true,
        },
        { anahtar: 'sektor', baslik: t('crm:kurumlar.tablo.sektor'), deger: (s) => s.sektor },
        { anahtar: 'sehir', baslik: t('crm:kurumlar.tablo.sehir'), deger: (s) => s.sehir },
        {
          anahtar: 'firsat',
          baslik: t('crm:kurumlar.tablo.firsat'),
          deger: (s) => s.firsatCumlesi,
          tur: 'aciklama',
        },
        {
          anahtar: 'kisi',
          baslik: t('crm:kurumlar.tablo.kisi'),
          deger: (s) => s.kisiCumlesi,
          tur: 'aciklama',
        },
      ],
      satirlar: [...kartlar],
      satirAnahtari: (s) => s.kod,
      satirBaglantisi: (s) => s.adres,
    }),
    [kartlar, t],
  );
  return <VeriGorunumu model={model} baslik={t('crm:kurumlar.tablo.baslik')} aiDugmesi={false} />;
}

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
  kartlar,
}: {
  gorunum: Exclude<KurumGorunumu, 'liste'>;
  kartlar: readonly KurumKarti[];
}) {
  const { t } = useTranslation();
  if (gorunum === 'tablo') {
    return (
      <Sayfali satirlar={kartlar} boyut={SAYFA_BOYUTU.tablo} tur="kurum">
        {(gorunen) => <Tablo kartlar={gorunen} />}
      </Sayfali>
    );
  }
  if (gorunum === 'pano') {
    return (
      <GrupPanosu
        liste="kurum"
        etiket={t('crm:kurumlar.pano.etiket')}
        kartlar={kartlar}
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
