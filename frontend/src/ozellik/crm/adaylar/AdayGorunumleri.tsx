import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { sayi, yuzde } from '@/uygulama/bicim';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import ZamanGorunumu from '../firsatlar/gorunumler/ZamanGorunumu';
import { Bolunmus } from '../ortak/Bolunmus';
import stiller from '../ortak/crm.module.css';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { ADAY_DURUMLARI, ADAY_ETIKETI, adayDurumAdi } from '../ortak/model';
import { Pano } from '../ortak/Pano';
import { IsBilgisi, KayitKarti } from '../ortak/parcalar';
import { KartListesi, Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU, type UzakListe } from '../ortak/useSayfalama';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import { useIzinler } from '../ortak/useIzinler';
import { useAdayHunisiSorgusu, type AdayDurumu, type AdayHunisi } from '../sorgular';
import { AdayIcerigi } from './AdaySayfasi';
import type { AdayGorunumu } from './gorunumler';
import { useAday } from './useAday';
import { useAdayKartlari, type AdayKarti, type AdaySuzgeci } from './useAdayListesi';
import { useAdayTasima } from './useAdayTasima';

/** Bir adayın kartı. Liste, pano ve "Liste ve ayrıntı" görünümü aynı kartı kullanır. */
export function AdayKartiGorunumu({
  kart,
  seviye,
  suruklenir,
}: {
  kart: AdayKarti;
  seviye?: 3 | 4;
  suruklenir?: boolean;
}) {
  return (
    <KayitKarti
      kod={kart.kod}
      adres={kart.adres}
      baslik={kart.ad}
      seviye={seviye}
      suruklenir={suruklenir}
    >
      <p className={stiller.ikincilCumle}>{kart.kurumAdi}</p>
      <div className={stiller.etiketler}>
        <DurumEtiketi durum={ADAY_ETIKETI[kart.durum]} metin={kart.durumMetni} />
      </div>
      <IsBilgisi is={kart.is} zaman={kart.isZamani} gun={kart.isGunu} />
    </KayitKarti>
  );
}

function Tablo({ kartlar }: { kartlar: readonly AdayKarti[] }) {
  const { t } = useTranslation();
  const model = useMemo<VeriModeli<AdayKarti>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'ad',
          baslik: t('crm:adaylar.tablo.aday'),
          deger: (s) => s.ad,
          tur: 'metin',
          birincil: true,
        },
        { anahtar: 'kurum', baslik: t('crm:adaylar.tablo.kurum'), deger: (s) => s.kurumAdi },
        {
          anahtar: 'durum',
          baslik: t('crm:adaylar.tablo.durum'),
          deger: (s) => <DurumEtiketi durum={ADAY_ETIKETI[s.durum]} metin={s.durumMetni} />,
          tur: 'durum',
        },
        {
          anahtar: 'is',
          baslik: t('crm:adaylar.tablo.is'),
          deger: (s) => s.is ?? t('crm:adaylar.tablo.isYok'),
          tur: 'aciklama',
        },
      ],
      satirlar: [...kartlar],
      satirAnahtari: (s) => s.kod,
      satirBaglantisi: (s) => s.adres,
    }),
    [kartlar, t],
  );
  return <VeriGorunumu model={model} baslik={t('crm:adaylar.tablo.baslik')} aiDugmesi={false} />;
}

/**
 * Panonun sütunları. Her durumun adayları kendi isteğiyle gelir. Sütunun sayısını sunucu verir.
 * Durum süzgeci seçiliyse yalnız o durumun sütunu istenir ve çizilir.
 */
function useAdaySutunlari({ durum: secili, ara }: AdaySuzgeci) {
  const gerekli = (durum: AdayDurumu) => !secili || secili === durum;
  // Kancalar koşula ve döngüye girmez. Durumlar sabittir, bu yüzden her durum açık yazılır.
  const sutunlar = {
    yeni: useAdayKartlari('yeni', ara, { etkin: gerekli('yeni') }),
    gorusuluyor: useAdayKartlari('gorusuluyor', ara, { etkin: gerekli('gorusuluyor') }),
    uygun: useAdayKartlari('uygun', ara, { etkin: gerekli('uygun') }),
    donustu: useAdayKartlari('donustu', ara, { etkin: gerekli('donustu') }),
    kayip: useAdayKartlari('kayip', ara, { etkin: gerekli('kayip') }),
  } satisfies Record<AdayDurumu, unknown>;
  return ADAY_DURUMLARI.filter(gerekli).map((durum) => ({ durum, ...sutunlar[durum] }));
}

function PanoGorunumu({ suzgec }: { suzgec: AdaySuzgeci }) {
  const { t } = useTranslation();
  const sutunlar = useAdaySutunlari(suzgec);
  const tasima = useAdayTasima();
  const izin = useIzinler();
  const bekleyen = sutunlar.find((sutun) => sutun.sorgu.data === undefined);
  if (bekleyen) return <SorguDurumu sorgu={bekleyen.sorgu}>{() => null}</SorguDurumu>;
  return (
    <Pano
      tur="aday"
      etiket={t('crm:adaylar.pano.etiket')}
      sutunlar={sutunlar.map(({ durum, kartlar, uzak }) => ({
        kod: durum,
        ad: adayDurumAdi(t, durum),
        cumleler: (
          <p className={stiller.cumle}>{t('crm:adaylar.pano.sayi', { sayi: sayi(uzak.toplam) })}</p>
        ),
        kartlar,
        uzak,
      }))}
      kartCiz={(kart, suruklenir) => (
        <AdayKartiGorunumu key={kart.kod} kart={kart} seviye={4} suruklenir={suruklenir} />
      )}
      // Yazamayan kullanıcı kartı sürükleyemez. Pano yalnız okunur.
      tasima={
        izin.yazabilir
          ? {
              tasi: (kartKodu, kaynak, hedef) => {
                const kart = sutunlar
                  .flatMap((sutun) => sutun.kartlar)
                  .find((k) => k.kod === kartKodu);
                if (kart) tasima.tasi(kart, kaynak, hedef);
              },
              bekliyor: tasima.bekliyor,
              sonuc: tasima.sonuc,
              hata: tasima.hata,
              ipucu: t('crm:adaylar.pano.surukle'),
            }
          : undefined
      }
    />
  );
}

function Ayrinti({ kod }: { kod: string }) {
  const model = useAday(kod);
  return (
    <KayitSayfasiGovdesi
      durum={model.durum}
      hataMesaji={model.hataMesaji}
      tekrarDene={model.tekrarDene}
    >
      {model.aday ? <AdayIcerigi model={model} aday={model.aday} /> : null}
    </KayitSayfasiGovdesi>
  );
}

/** Aday hunisi. Sayıları ve oranları sunucu verir. Grafiğin yanında her adım cümleyle yazar. */
function Huni({ huni }: { huni: AdayHunisi }) {
  const { t } = useTranslation();
  const ilk = huni.adimlar[0]?.ulasan_sayisi ?? 0;
  const son = huni.adimlar.at(-1)?.ulasan_sayisi ?? 0;
  /** Genişlik aday sayısıyla orantılıdır. Grafik sayı yazmaz. Sayılar yandaki cümlelerdedir. */
  const secenek: GrafikSecenegi = useMemo(
    () => ({
      tooltip: { show: false },
      legend: { show: false },
      xAxis: { show: false },
      yAxis: { show: false },
      series: [
        {
          type: 'funnel',
          sort: 'none',
          left: 0,
          right: 0,
          top: 8,
          bottom: 8,
          min: 0,
          max: Math.max(...huni.adimlar.map((adim) => adim.ulasan_sayisi), 1),
          minSize: '0%',
          maxSize: '100%',
          gap: 4,
          label: { show: false },
          labelLine: { show: false },
          emphasis: { disabled: true },
          data: huni.adimlar.map((adim) => ({ name: adim.ad, value: adim.ulasan_sayisi })),
        },
      ],
    }),
    [huni.adimlar],
  );
  if (ilk === 0) return <BosDurum baslik={t('crm:adaylar.huni.bos')} />;
  return (
    <div className={stiller.huni}>
      <Grafik
        ozet={t('crm:adaylar.huni.grafikOzeti', { ilkSayi: sayi(ilk), sonSayi: sayi(son) })}
        secenek={secenek}
        yukseklik={220}
        aiDugmesi={false}
      />
      <div className={stiller.bolum}>
        <ol className={stiller.huniAdimlari} aria-label={t('crm:adaylar.huni.adimlar')}>
          {huni.adimlar.map((adim) => (
            <li key={adim.kod} className={stiller.huniAdimi} data-adim={adim.kod}>
              <h3 className={stiller.kartAdi}>{adim.ad}</h3>
              <p className={stiller.cumle}>
                {t('crm:adaylar.huni.ulasan', { sayi: sayi(adim.ulasan_sayisi) })}
              </p>
              {adim.gecis_orani !== null ? (
                <p className={stiller.cumle}>
                  {t('crm:adaylar.huni.gecis', { oran: yuzde(adim.gecis_orani) })}
                </p>
              ) : null}
            </li>
          ))}
        </ol>
        {huni.donusum_orani !== null ? (
          <p className={stiller.cumle}>
            {t('crm:adaylar.huni.donusum', { oran: yuzde(huni.donusum_orani) })}
          </p>
        ) : null}
        <p className={stiller.cumle}>
          {huni.kayip_sayisi > 0
            ? t('crm:adaylar.huni.kayip', { sayi: sayi(huni.kayip_sayisi) })
            : t('crm:adaylar.huni.kayipYok')}
        </p>
        <BilgiKutusu>{t('crm:adaylar.huni.bilgi')}</BilgiKutusu>
      </div>
    </div>
  );
}

function HuniGorunumu() {
  const sorgu = useAdayHunisiSorgusu();
  return <SorguDurumu sorgu={sorgu}>{(huni) => <Huni huni={huni} />}</SorguDurumu>;
}

/**
 * Aday listesinin öteki görünümleri: tablo, pano, liste ve ayrıntı, huni, özet tablo, takvim ve
 * zaman çizelgesi. Bu dosya ayrı parçadır (chunk). Yalnız "Liste" dışında bir görünüm seçilince
 * indirilir. Zaman çizelgesi adaylara harcanan süreyi gösterir.
 */
export default function AdayGorunumleri({
  gorunum,
  kartlar,
  uzak,
  suzgec,
}: {
  gorunum: Exclude<AdayGorunumu, 'liste'>;
  kartlar: readonly AdayKarti[];
  uzak: UzakListe;
  suzgec: AdaySuzgeci;
}) {
  const { t } = useTranslation();
  switch (gorunum) {
    case 'tablo':
      return (
        <Sayfali satirlar={kartlar} boyut={SAYFA_BOYUTU.tablo} tur="aday" uzak={uzak}>
          {(gorunen) => <Tablo kartlar={gorunen} />}
        </Sayfali>
      );
    case 'pano':
      return <PanoGorunumu suzgec={suzgec} />;
    case 'bolunmus':
      return (
        <Bolunmus
          adres="/crm/adaylar"
          tur="aday"
          uzak={uzak}
          ogeler={kartlar.map((kart) => ({
            kod: kart.kod,
            ad: kart.ad,
            alt: kart.kurumAdi,
            etiket: <DurumEtiketi durum={ADAY_ETIKETI[kart.durum]} metin={kart.durumMetni} />,
          }))}
          ayrinti={(kod) => <Ayrinti key={kod} kod={kod} />}
          telefonListesi={
            <KartListesi
              kartlar={kartlar}
              tur="aday"
              etiket={t('crm:adaylar.bolunmus.liste')}
              uzak={uzak}
            >
              {(kart) => <AdayKartiGorunumu key={kart.kod} kart={kart} />}
            </KartListesi>
          }
          metinler={{
            liste: t('crm:adaylar.bolunmus.liste'),
            ayrinti: t('crm:adaylar.bolunmus.ayrinti'),
            telefon: t('crm:adaylar.bolunmus.telefon'),
            secin: t('crm:adaylar.bolunmus.secin'),
          }}
        />
      );
    case 'huni':
      return <HuniGorunumu />;
    case 'pivot':
      return (
        <SayimGorunumu
          liste="aday"
          metinler={{
            bolge: t('crm:adaylar.sayim.bolge'),
            altBaslik: t('crm:adaylar.sayim.altBaslik'),
            ozet: (adet) => t('crm:adaylar.sayim.ozet', { sayi: adet }),
            bos: t('crm:adaylar.sayim.bos'),
          }}
        />
      );
    case 'takvim':
      return <TakvimGorunumu adres="/crm/adaylar" kayitTuru="aday" />;
    case 'zaman':
      return <ZamanGorunumu adres="/crm/adaylar" kayitTuru="aday" />;
  }
}
