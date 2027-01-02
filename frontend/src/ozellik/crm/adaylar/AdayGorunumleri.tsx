import { defaultStringifySearch, useNavigate, useSearch } from '@tanstack/react-router';
import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { sayi, yuzde } from '@/uygulama/bicim';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import TakvimGorunumu from '../firsatlar/gorunumler/TakvimGorunumu';
import ZamanGorunumu from '../firsatlar/gorunumler/ZamanGorunumu';
import { akissiz } from '../ortak/adimli/akisSorgusu';
import { Bolunmus } from '../ortak/Bolunmus';
import { adayDuzenleme } from '../ortak/silme/turler';
import stiller from '../ortak/crm.module.css';
import { KayitSayfasiGovdesi } from '../ortak/KayitSayfasi';
import { IsHucresi } from '../ortak/liste/IsHucresi';
import { KayitTablosu, type Hucreler } from '../ortak/liste/KayitTablosu';
import {
  ADAY_ETIKETI,
  adayDurumAdi,
  adayDurumMetni,
  ADIM_ETIKETI,
  epostaBaglantisi,
} from '../ortak/model';
import { KartEylemleri, type KartDegisimi } from '../ortak/kart/KartEylemleri';
import { useKartCekmecesi } from '../ortak/kart/useKartCekmecesi';
import { SatirKartDugmesi } from '../ortak/kartvizit/KartDugmesi';
import { Pano } from '../ortak/Pano';
import { cokSorumluMu, PanoSuzgeci } from '../ortak/PanoSuzgeci';
import { IsBilgisi, KayitKarti } from '../ortak/parcalar';
import { KartListesi, Sayfali } from '../ortak/Sayfali';
import { SAYFA_BOYUTU, type UzakListe } from '../ortak/useSayfalama';
import { SayimGorunumu } from '../ortak/SayimGorunumu';
import type { TopluSecim } from '../ortak/toplu/useTopluSecim';
import { useIzinler } from '../ortak/useIzinler';
import {
  useAdayHunisiSorgusu,
  type Aday,
  type AdayAdimi,
  type AdayHunisi,
  type ListeSuzgeciSorgusu,
} from '../sorgular';
import { AdayIcerigi } from './AdayIcerigi';
import { AdayTelefonKarti } from './AdayTelefonKarti';
import { DurumCekmecesi } from './DurumCekmecesi';
import { gecisIletisi, GecisSonucu, useGecisKorumasi } from './GecisSonucu';
import type { AdayGorunumu } from './gorunumler';
import { izlenenEpostaAdresi, useAday } from './useAday';
import {
  useAdayKartlari,
  type AdayKarti,
  type AdayListesiModeli,
  type AdaySuzgeci,
} from './useAdayListesi';
import { useAdayTasima } from './useAdayTasima';
import { useAdimlar } from './useAdimlar';

/** Bir adayın kartı. Liste, pano ve "Liste ve ayrıntı" görünümü aynı kartı kullanır. */
export function AdayKartiGorunumu({
  kart,
  seviye,
  suruklenir,
  degistir,
  sorumlu = false,
}: {
  kart: AdayKarti;
  seviye?: 3 | 4;
  suruklenir?: boolean;
  /** Durumu karttan değiştiren düğme. */
  degistir?: KartDegisimi;
  /** Birden çok temsilcinin kaydını gören kişi kartta temsilcinin adını da görür. */
  sorumlu?: boolean;
}) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const temsilci = sorumlu ? (
    <p className={stiller.ikincilCumle}>{t('crm:kart.sorumlu', { ad: kart.kayit.sahip_adi })}</p>
  ) : null;
  if (telefonda) {
    return (
      <AdayTelefonKarti
        kart={kart}
        seviye={seviye}
        suruklenir={suruklenir}
        degistir={degistir}
        ek={temsilci}
      />
    );
  }
  return (
    <KayitKarti
      kod={kart.kod}
      adres={kart.adres}
      baslik={kart.ad}
      seviye={seviye}
      suruklenir={suruklenir}
      eylemler={
        <KartEylemleri
          ad={kart.ad}
          telefon={kart.aramaTelefonu}
          degistir={degistir}
          kartvizitler={{ kod: kart.kod, kartlar: kart.kayit.kartvizitler }}
          yonetim={{
            kayit: { tur: 'adaylar', kod: kart.kod, ad: kart.ad, surum: kart.kayit.surum },
            duzenle: adayDuzenleme(t, kart.kayit),
          }}
        />
      }
    >
      {kart.kurumAdi ? <p className={stiller.ikincilCumle}>{kart.kurumAdi}</p> : null}
      <div className={stiller.etiketler}>
        <DurumEtiketi durum={ADIM_ETIKETI[kart.adim]} metin={kart.durumMetni} />
      </div>
      <IsBilgisi is={kart.is} zaman={kart.isZamani} gun={kart.isGunu} />
      {temsilci}
    </KayitKarti>
  );
}

function Tablo({
  model,
  kartlar,
  secim,
}: {
  model: AdayListesiModeli;
  kartlar: readonly AdayKarti[];
  secim: TopluSecim;
}) {
  const { t } = useTranslation();
  const telefonda = useYerlesim() === 'telefon';
  const { yazabilir } = useIzinler();
  const hucreler: Hucreler<Aday> = {
    adim: (aday) => (
      <DurumEtiketi durum={ADIM_ETIKETI[aday.adim]} metin={adayDurumMetni(t, aday)} />
    ),
    durum: (aday) => (
      <DurumEtiketi durum={ADAY_ETIKETI[aday.durum]} metin={adayDurumAdi(t, aday.durum)} />
    ),
    siradaki_is_tarihi: (aday) => <IsHucresi kayit={aday} />,
  };
  return (
    <KayitTablosu
      denetim={model.denetim}
      baslik={t('crm:adaylar.tablo.baslik')}
      satirlar={kartlar}
      hucreler={hucreler}
      bekliyor={model.yenileniyor}
      secim={secim.tabloSecimi(kartlar)}
      islemler={({ kod, kayit }) => ({
        kayit: { tur: 'adaylar', kod, ad: kayit.ad, surum: kayit.surum },
        duzenle: adayDuzenleme(t, kayit),
      })}
      // Telefonda satırın tamamı bağlantıdır. Kartvizit orada "Liste" görünümünden açılır.
      ekSutun={
        !telefonda && kartlar.some((k) => k.kayit.kartvizitler?.length)
          ? {
              anahtar: 'kartvizit',
              baslik: t('kartvizit:sutun'),
              enAzGenislik: 6,
              deger: ({ kod, kayit }) => (
                <SatirKartDugmesi kod={kod} ad={kayit.ad} kartlar={kayit.kartvizitler} />
              ),
            }
          : undefined
      }
      epostaAdresi={(aday) => {
        const adres = izlenenEpostaAdresi(aday, yazabilir);
        return adres === undefined ? epostaBaglantisi(aday.eposta) : adres;
      }}
    />
  );
}

/**
 * Panonun sütunları. Her adımın adayları kendi isteğiyle gelir. Sütunun sayısını sunucu verir.
 * Durum süzgeci seçiliyse yalnız o adımın sütunu istenir ve çizilir.
 */
function useAdaySutunlari({ adim: secili, ara }: AdaySuzgeci, suzgec: ListeSuzgeciSorgusu) {
  const adimlar = useAdimlar();
  const gerekli = (adim: AdayAdimi) => !secili || secili === adim;
  // Kancalar koşula ve döngüye girmez. Adımlar sabittir, bu yüzden her adım açık yazılır.
  const sutunlar = {
    arama: useAdayKartlari('arama', ara, { etkin: gerekli('arama'), suzgec }),
    ilgi: useAdayKartlari('ilgi', ara, { etkin: gerekli('ilgi'), suzgec }),
    tanisma: useAdayKartlari('tanisma', ara, { etkin: gerekli('tanisma'), suzgec }),
    abonelik: useAdayKartlari('abonelik', ara, { etkin: gerekli('abonelik'), suzgec }),
    firsat: useAdayKartlari('firsat', ara, { etkin: gerekli('firsat'), suzgec }),
    kapali: useAdayKartlari('kapali', ara, { etkin: gerekli('kapali'), suzgec }),
  } satisfies Record<AdayAdimi, unknown>;
  return adimlar
    .filter(({ kod }) => gerekli(kod))
    .map(({ kod, ad }) => ({ adim: kod, ad, ...sutunlar[kod] }));
}

function PanoGorunumu({ model }: { model: AdayListesiModeli }) {
  const { t } = useTranslation();
  const sutunlar = useAdaySutunlari(model.suzgec, model.denetim.sorgu);
  const tasima = useAdayTasima();
  const izin = useIzinler();
  const cekmece = useKartCekmecesi();
  const cokSorumlu = cokSorumluMu(model.denetim);
  const bekleyen = sutunlar.find((sutun) => sutun.sorgu.data === undefined);
  if (bekleyen) return <SorguDurumu sorgu={bekleyen.sorgu}>{() => null}</SorguDurumu>;
  return (
    <>
      <PanoSuzgeci denetim={model.denetim} tarihAlani="kayit_tarihi" />
      <Pano
        tur="aday"
        etiket={t('crm:adaylar.pano.etiket')}
        sutunlar={sutunlar.map(({ adim, ad, kartlar, uzak }) => ({
          kod: adim,
          ad,
          cumleler: (
            <p className={stiller.cumle}>
              {t('crm:adaylar.pano.sayi', { sayi: sayi(uzak.toplam) })}
            </p>
          ),
          kartlar,
          uzak,
        }))}
        kartCiz={(kart, suruklenir, degistir) => (
          <AdayKartiGorunumu
            key={kart.kod}
            kart={kart}
            seviye={4}
            suruklenir={suruklenir}
            degistir={degistir}
            sorumlu={cokSorumlu}
          />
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
                dugme: t('crm:kart.durum'),
                ac: cekmece.ac,
              }
            : undefined
        }
      />
      <DurumCekmecesi cekmece={cekmece} />
    </>
  );
}

/** Seçili adayın akışı. Sıradaki aday soldaki listeden gelir, seçim adreste değişir. */
function Ayrinti({ kod, sonraki }: { kod: string; sonraki: AdayKarti | null }) {
  const { t } = useTranslation();
  const model = useAday(kod);
  const gezin = useNavigate();
  const arama: Record<string, unknown> = useSearch({ strict: false });
  useGecisKorumasi(model.aday !== null);
  const secimi = (secili: string) => ({ ...akissiz(arama), gorunum: 'bolunmus', secili });
  const gec = sonraki
    ? (ek: object) =>
        void gezin({
          to: '/crm/adaylar',
          search: secimi(sonraki.kod) as never,
          resetScroll: false,
          ...ek,
        })
    : null;
  return (
    <>
      <GecisSonucu kod={kod} />
      <KayitSayfasiGovdesi
        durum={model.durum}
        hataMesaji={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      >
        {model.aday ? (
          <AdayIcerigi
            model={model}
            aday={model.aday}
            listede
            siradakineGec={
              gec && sonraki
                ? (sonuc) =>
                    gec({
                      state: gecisIletisi(t, sonuc, {
                        hedef: sonraki.kod,
                        ad: model.aday?.ad ?? '',
                        adres: `/crm/adaylar${defaultStringifySearch(secimi(kod))}`,
                      }),
                    })
                : null
            }
            bitis={gec ? { ad: t('crm:akis.siradakiAdaya'), git: () => gec({}) } : null}
          />
        ) : null}
      </KayitSayfasiGovdesi>
    </>
  );
}

/** Adayların "Liste ve ayrıntı" görünümü. Telefonda kart listesi çizilir. */
function BolunmusGorunum({
  kartlar,
  uzak,
  tutulan,
  listeDurumu,
}: {
  kartlar: readonly AdayKarti[];
  uzak: UzakListe;
  tutulan: string | null;
  listeDurumu: ReactNode;
}) {
  const { t } = useTranslation();
  const izin = useIzinler();
  const cekmece = useKartCekmecesi();
  return (
    <>
      <Bolunmus
        adres="/crm/adaylar"
        tur="aday"
        uzak={uzak}
        tutulan={tutulan}
        listeDurumu={listeDurumu}
        ogeler={kartlar.map((kart) => ({
          kod: kart.kod,
          ad: kart.ad,
          alt: kart.kurumAdi,
          etiket: <DurumEtiketi durum={ADIM_ETIKETI[kart.adim]} metin={kart.durumMetni} />,
        }))}
        ayrinti={(kod) => {
          const sira = kartlar.findIndex((kart) => kart.kod === kod);
          const sonraki = sira === -1 ? null : (kartlar[sira + 1] ?? null);
          return <Ayrinti key={kod} kod={kod} sonraki={sonraki} />;
        }}
        telefonListesi={
          <KartListesi
            kartlar={kartlar}
            tur="aday"
            etiket={t('crm:adaylar.bolunmus.liste')}
            uzak={uzak}
          >
            {(kart) => (
              <AdayKartiGorunumu
                key={kart.kod}
                kart={kart}
                degistir={cekmece.degisim(kart.kod, t('crm:kart.durum'), izin.yazabilir)}
              />
            )}
          </KartListesi>
        }
        metinler={{
          liste: t('crm:adaylar.bolunmus.liste'),
          ayrinti: t('crm:adaylar.bolunmus.ayrinti'),
          telefon: t('crm:adaylar.bolunmus.telefon'),
          secin: t('crm:adaylar.bolunmus.secin'),
        }}
      />
      <DurumCekmecesi cekmece={cekmece} />
    </>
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
  model,
  secim,
  tutulan = null,
  listeDurumu = null,
}: {
  gorunum: Exclude<AdayGorunumu, 'liste'>;
  model: AdayListesiModeli;
  secim: TopluSecim;
  /** "Liste ve ayrıntı" görünümünde yarım işi olan aday. */
  tutulan?: string | null;
  /** Aynı görünümde listenin yerinde yazan durum: yükleniyor, boş ya da hata. */
  listeDurumu?: ReactNode;
}) {
  const { t } = useTranslation();
  const { kartlar, uzak } = model;
  switch (gorunum) {
    case 'tablo':
      return (
        <Sayfali satirlar={kartlar} boyut={SAYFA_BOYUTU.tablo} tur="aday" uzak={uzak}>
          {(gorunen) => <Tablo model={model} kartlar={gorunen} secim={secim} />}
        </Sayfali>
      );
    case 'pano':
      return <PanoGorunumu model={model} />;
    case 'bolunmus':
      return (
        <BolunmusGorunum
          kartlar={kartlar}
          uzak={uzak}
          tutulan={tutulan}
          listeDurumu={listeDurumu}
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
