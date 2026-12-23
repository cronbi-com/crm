import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { sayi } from '@/uygulama/bicim';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import { Bolunmus } from '../ortak/Bolunmus';
import stiller from '../ortak/crm.module.css';
import { GrupPanosu } from '../ortak/GrupPanosu';
import { IsCizelgesi } from '../ortak/IsCizelgesi';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { ListeHunisi } from '../ortak/ListeHunisi';
import { KayitKarti } from '../ortak/parcalar';
import { KartListesi, Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU } from '../ortak/useSayfalama';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import type { KisiGorunumu } from './gorunumler';
import { KisiIcerigi } from './KisiSayfasi';
import { useKisi, type KisiKarti } from './useKisiler';

function Kart({ kart, seviye }: { kart: KisiKarti; seviye?: 3 | 4 }) {
  return (
    <KayitKarti kod={kart.kod} adres={kart.adres} baslik={kart.ad} seviye={seviye}>
      <p className={stiller.cumle}>{kart.gorevCumlesi}</p>
      <p className={stiller.ikincilCumle}>{kart.firsatCumlesi}</p>
    </KayitKarti>
  );
}

function Tablo({ kartlar }: { kartlar: readonly KisiKarti[] }) {
  const { t } = useTranslation();
  const model = useMemo<VeriModeli<KisiKarti>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'ad',
          baslik: t('crm:kisiler.tablo.kisi'),
          deger: (s) => s.ad,
          tur: 'metin',
          birincil: true,
        },
        {
          anahtar: 'gorev',
          baslik: t('crm:kisiler.tablo.gorev'),
          deger: (s) => s.gorevCumlesi,
          tur: 'aciklama',
        },
        {
          anahtar: 'firsat',
          baslik: t('crm:kisiler.tablo.firsat'),
          deger: (s) => s.firsatCumlesi,
          tur: 'aciklama',
        },
      ],
      satirlar: [...kartlar],
      satirAnahtari: (s) => s.kod,
      satirBaglantisi: (s) => s.adres,
    }),
    [kartlar, t],
  );
  return <VeriGorunumu model={model} baslik={t('crm:kisiler.tablo.baslik')} aiDugmesi={false} />;
}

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
  kartlar,
}: {
  gorunum: Exclude<KisiGorunumu, 'liste'>;
  kartlar: readonly KisiKarti[];
}) {
  const { t } = useTranslation();
  if (gorunum === 'tablo') {
    return (
      <Sayfali satirlar={kartlar} boyut={SAYFA_BOYUTU.tablo} tur="kisi">
        {(gorunen) => <Tablo kartlar={gorunen} />}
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
