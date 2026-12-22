import { Link } from '@tanstack/react-router';
import { Card, Collapse } from 'antd';
import { useId, useMemo, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { CevapBolumu } from '@/katalog/CevapBolumu';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { VeriModeli, VeriSutunu } from '@/katalog/VeriGorunumu';
import { VeriTablosu } from '@/katalog/VeriTablosu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { yazi } from '@/tasarim/tokenlar';
import { ay, sayi, tutar } from '@/uygulama/bicim';
import type { KarlilikSatiri, OrtakKarliligi } from '../sorgular';
import {
  ILK_ORTAK_SAYISI,
  useKarlilikSayfasi,
  type AylikCizgiNoktasi,
  type KarlilikGorunumu,
  type KarlilikSayfasiModeli,
} from '../useKarlilikSayfasi';
import { karlilikAi, karlilikAyiAi, karlilikGrafigiAi, ortakKarlilikAi } from '../parcalar/ai';
import stiller from './KarlilikMasaustu.module.css';

const BUTUN_TURLER = 'butun-turler';
/** TutarCumlesi tutarın yerini bu yer tutucuyla bulur. */
const TUTAR_YERI = '{{tutar}}';
/** Eksen yazısı kısa olur. Örneğin "3,8 Mn". Değer sunucunun tutarıdır. */
const KISA_SAYI = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });

/** Kart görünümü. Beyaz yüzey, büyük köşe, yumuşak gölge. Kenar çizgisi yoktur. */
const KART_STILI: { root: CSSProperties; body: CSSProperties } = {
  root: {
    background: 'var(--sp-renk-yuzey)',
    borderRadius: 'var(--sp-yaricap-buyuk)',
    boxShadow: 'var(--sp-golge-yuzey)',
    minInlineSize: 0,
    blockSize: '100%',
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--sp-bosluk-b3)',
    padding: 'var(--sp-bosluk-b6)',
  },
};

type Rakamli = {
  musteri_sayisi: number;
  ciro: number;
  ortak_maliyeti: number;
  sirkete_kalan: number;
};

function Bolum({
  baslik,
  aciklama,
  children,
}: {
  baslik: string;
  aciklama?: string;
  children: ReactNode;
}) {
  const kimlik = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <h2 id={kimlik} className={stiller.bolumBasligi}>
        {baslik}
      </h2>
      {aciklama ? <p className={stiller.metin}>{aciklama}</p> : null}
      {children}
    </section>
  );
}

/** Katkı payı hücresi. Eksi tutar hata rengiyle yazılır. */
function KatkiPayi({ deger }: { deger: number }) {
  return (
    <span className={stiller.katki} data-negatif={deger < 0 || undefined}>
      {tutar(deger)}
    </span>
  );
}

/**
 * Tür ve ortak tablolarının ortak rakam sütunları. Değerler sunucudan gelir.
 * Katkı payı adın hemen yanında durur. Dar ekranda tablo kayınca bile görünür.
 */
function useRakamSutunlari<T extends Rakamli>(musteriBasligi: string): VeriSutunu<T>[] {
  const { t } = useTranslation();
  return [
    {
      anahtar: 'kalan',
      baslik: t('yonetim-karlilik:sutun.katkiPayi'),
      deger: (s) => <KatkiPayi deger={s.sirkete_kalan} />,
      tur: 'tutar',
      enAzGenislik: 11,
    },
    {
      anahtar: 'ciro',
      baslik: t('yonetim-karlilik:sutun.ciro'),
      deger: (s) => tutar(s.ciro),
      tur: 'tutar',
      enAzGenislik: 11,
    },
    {
      anahtar: 'maliyet',
      baslik: t('yonetim-karlilik:sutun.ortaklaraOdenen'),
      deger: (s) => tutar(s.ortak_maliyeti),
      tur: 'tutar',
      enAzGenislik: 11,
    },
    {
      anahtar: 'musteri',
      baslik: musteriBasligi,
      deger: (s) => sayi(s.musteri_sayisi),
      tur: 'tutar',
      enAzGenislik: 8,
    },
  ];
}

/** Dönemin toplamı. Koyu bölümün AI düğmesi toplam kârlılığın eylemlerini açar. */
function Cevap({ gorunum }: { gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const { ozet } = gorunum;
  const donem = t('yonetim-karlilik:cevap.donem', {
    baslangic: ay(ozet.donemBaslangic),
    bitis: ay(ozet.donemBitis),
  });
  return (
    <CevapBolumu baslik={t('yonetim-karlilik:cevap.baslik')} ai={karlilikAi(t, 'toplam', null)}>
      <p>
        <TutarCumlesi
          deger={ozet.ciro}
          kalip={t('yonetim-karlilik:cevap.ciro', {
            proje: ozet.projeAdi,
            donem,
            tutar: TUTAR_YERI,
          })}
        />
      </p>
      <p>
        <TutarCumlesi
          deger={ozet.ortakMaliyeti}
          kalip={t('yonetim-karlilik:cevap.maliyet', { tutar: TUTAR_YERI })}
        />
      </p>
      <p>
        <TutarCumlesi
          deger={ozet.sirketeKalan}
          kalip={t('yonetim-karlilik:cevap.kalan', { tutar: TUTAR_YERI })}
        />
      </p>
    </CevapBolumu>
  );
}

/** Katkı payının tanımı. Cevap bölümünün yanında açık durur. */
function Formul() {
  const { t } = useTranslation();
  const kimlik = useId();
  return (
    <section aria-labelledby={kimlik} className={stiller.alan}>
      <Card variant="borderless" styles={KART_STILI}>
        <h2 id={kimlik} className={stiller.kartBasligi}>
          {t('yonetim-karlilik:formul.baslik')}
        </h2>
        <div className={stiller.metinler}>
          <p>{t('yonetim-karlilik:formul.tanim')}</p>
          <p>{t('yonetim-karlilik:formul.cumle')}</p>
          <p>{t('yonetim-karlilik:formul.kapsamGiris')}</p>
          <ul className={stiller.kapsam}>
            <li>{t('yonetim-karlilik:formul.hakedis')}</li>
            <li>{t('yonetim-karlilik:formul.maas')}</li>
            <li>{t('yonetim-karlilik:formul.ucretsiz')}</li>
          </ul>
        </div>
      </Card>
    </section>
  );
}

/** Tasarım tokenını CSS değişkeninden okur. Böylece çizgi rengi tek kaynaktan gelir. */
function tokenOku(ad: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(ad).trim();
}

/** İki çizgili geniş grafiğin ECharts seçeneği. Renkler tokenlardan gelir. */
function cizgiSecenegi(
  noktalar: AylikCizgiNoktasi[],
  ciroAdi: string,
  maliyetAdi: string,
): GrafikSecenegi {
  const eksenYazisi = { fontSize: yazi.boyut.taban };
  // Sarı vurgu rengi beyaz yüzeyde zayıf kalır. İkinci çizgi bilgi rengini alır.
  const ikinciRenk = tokenOku('--sp-durum-bilgi-ikon');
  return {
    legend: { show: true, top: 0, right: 0, itemGap: 24 },
    grid: { left: 8, right: 16, top: 48, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      valueFormatter: (v: unknown) => (typeof v === 'number' ? tutar(v) : ''),
    },
    xAxis: {
      type: 'category',
      boundaryGap: false,
      data: noktalar.map((n) => ay(n.ay)),
      axisTick: { show: false },
      axisLabel: { ...eksenYazisi, hideOverlap: true },
    },
    yAxis: {
      type: 'value',
      axisLabel: { ...eksenYazisi, formatter: (v: number) => KISA_SAYI.format(v) },
    },
    series: [
      {
        type: 'line',
        name: ciroAdi,
        data: noktalar.map((n) => n.ciro),
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 3 },
      },
      {
        type: 'line',
        name: maliyetAdi,
        data: noktalar.map((n) => n.ortakMaliyeti),
        symbol: 'rect',
        symbolSize: 8,
        itemStyle: { color: ikinciRenk },
        lineStyle: { width: 3, type: 'dashed', color: ikinciRenk },
      },
    ],
  };
}

function AylikGrafik({ noktalar }: { noktalar: AylikCizgiNoktasi[] }) {
  const { t } = useTranslation();
  const ciroAdi = t('yonetim-karlilik:masaustu.grafik.ciroAdi');
  const maliyetAdi = t('yonetim-karlilik:masaustu.grafik.maliyetAdi');
  const secenek = useMemo(
    () => cizgiSecenegi(noktalar, ciroAdi, maliyetAdi),
    [noktalar, ciroAdi, maliyetAdi],
  );
  const ozet = t('yonetim-karlilik:masaustu.grafik.ozet', { sayi: sayi(noktalar.length) });
  const tabloBasligi = t('yonetim-karlilik:masaustu.grafik.tabloBasligi');
  // Grafiğin metin hali. Yeni ay önce yazılır.
  const model: VeriModeli<AylikCizgiNoktasi> = {
    sutunlar: [
      {
        anahtar: 'ay',
        baslik: t('yonetim-karlilik:sutun.ay'),
        deger: (n) => ay(n.ay),
        birincil: true,
      },
      {
        anahtar: 'ciro',
        baslik: ciroAdi,
        deger: (n) => tutar(n.ciro),
        tur: 'tutar',
        enAzGenislik: 11,
      },
      {
        anahtar: 'maliyet',
        baslik: maliyetAdi,
        deger: (n) => tutar(n.ortakMaliyeti),
        tur: 'tutar',
        enAzGenislik: 11,
      },
      {
        anahtar: 'kalan',
        baslik: t('yonetim-karlilik:sutun.katkiPayi'),
        deger: (n) => <KatkiPayi deger={n.sirketeKalan} />,
        tur: 'tutar',
        enAzGenislik: 11,
      },
    ],
    satirlar: [...noktalar].reverse(),
    satirAnahtari: (n) => n.ay,
  };
  return (
    <Bolum baslik={t('yonetim-karlilik:masaustu.grafik.baslik')}>
      <Grafik ozet={ozet} secenek={secenek} yukseklik={380} ai={karlilikGrafigiAi(t)}>
        <Collapse
          ghost
          items={[
            {
              key: 'aylar',
              label: t('yonetim-karlilik:masaustu.grafik.rakamlariGorun'),
              children: (
                <VeriTablosu
                  model={model}
                  baslik={tabloBasligi}
                  yuzey="yok"
                  satirAi={(n) => karlilikAyiAi(t, n.ay)}
                />
              ),
            },
          ]}
        />
      </Grafik>
    </Bolum>
  );
}

/** Her satır bir türün kaydıdır. Tablo her satırın sonunda AI düğmesini çizer. */
function Turler({ gorunum }: { gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const rakamlar = useRakamSutunlari<KarlilikSatiri>(t('yonetim-karlilik:sutun.musteriSayisi'));
  const model: VeriModeli<KarlilikSatiri> = {
    sutunlar: [
      {
        anahtar: 'tur',
        baslik: t('yonetim-karlilik:sutun.tur'),
        deger: (s) => s.tur_adi,
        birincil: true,
        enAzGenislik: 12,
      },
      ...rakamlar,
    ],
    satirlar: gorunum.turSatirlari,
    satirAnahtari: (s) => s.tur,
  };
  return (
    <Bolum
      baslik={t('yonetim-karlilik:turler.baslik')}
      aciklama={t('yonetim-karlilik:masaustu.turler.aciklama')}
    >
      {gorunum.turSatirlari.length === 0 ? (
        <BosDurum baslik={t('yonetim-karlilik:turler.bos')} />
      ) : (
        <>
          {gorunum.enCokKalanTur ? (
            <p className={stiller.cikarim}>
              {t('yonetim-karlilik:turler.cikarim', { tur: gorunum.enCokKalanTur.tur_adi })}
            </p>
          ) : null}
          <VeriTablosu
            model={model}
            baslik={t('yonetim-karlilik:turler.tabloBasligi')}
            satirAi={(s) => karlilikAi(t, s.tur, s.tur_adi)}
          />
        </>
      )}
    </Bolum>
  );
}

function Ortaklar({ vm, gorunum }: { vm: KarlilikSayfasiModeli; gorunum: KarlilikGorunumu }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const rakamlar = useRakamSutunlari<OrtakKarliligi>(t('yonetim-karlilik:sutun.musteri'));
  const model: VeriModeli<OrtakKarliligi> = {
    sutunlar: [
      {
        anahtar: 'ortak',
        baslik: t('yonetim-karlilik:sutun.ortak'),
        deger: (o) => (
          <Link
            to="/yonetim/ortaklar/$ortakKodu"
            params={{ ortakKodu: o.ortak_kodu }}
            className={stiller.ortakBaglantisi}
          >
            {o.ad}
          </Link>
        ),
        birincil: true,
        enAzGenislik: 14,
      },
      {
        anahtar: 'tur',
        baslik: t('yonetim-karlilik:sutun.tur'),
        deger: (o) => o.tur_adi,
        enAzGenislik: 10,
      },
      ...rakamlar,
    ],
    satirlar: gorunum.ortakSatirlari,
    satirAnahtari: (o) => o.ortak_kodu,
  };
  const secenekler = [
    { value: BUTUN_TURLER, label: t('yonetim-karlilik:ortaklar.butunTurler') },
    ...vm.turSecenekleri.map((s) => ({ value: s.tur, label: s.tur_adi })),
  ];
  const sayiCumlesi = gorunum.dahaFazlaOrtakVar
    ? t('yonetim-karlilik:ortaklar.ilkOn', {
        sayi: sayi(gorunum.ortakSayisi),
        gorunen: sayi(gorunum.ortakSatirlari.length),
      })
    : t('yonetim-karlilik:ortaklar.hepsi', { sayi: sayi(gorunum.ortakSayisi) });
  return (
    <section className={stiller.bolum} aria-labelledby={kimlik}>
      <div className={stiller.suzgecCubugu}>
        <div className={stiller.suzgecBasligi}>
          <h2 id={kimlik} className={stiller.bolumBasligi}>
            {t('yonetim-karlilik:ortaklar.baslik')}
          </h2>
          <p className={stiller.metin} aria-live="polite">
            {gorunum.ortakSayisi === 0 ? t('yonetim-karlilik:ortaklar.bos') : sayiCumlesi}
          </p>
        </div>
        <div className={stiller.secim}>
          <MarkaliSecim
            etiket={t('yonetim-karlilik:ortaklar.secimEtiketi')}
            options={secenekler}
            value={vm.seciliTur ?? BUTUN_TURLER}
            onChange={(deger) => vm.turSec(deger === BUTUN_TURLER ? null : deger)}
          />
        </div>
      </div>
      <p className={stiller.metin}>{t('yonetim-karlilik:masaustu.ortaklar.aciklama')}</p>
      {gorunum.ortakSayisi === 0 ? (
        <BosDurum
          baslik={t('yonetim-karlilik:ortaklar.bos')}
          aciklama={t('yonetim-karlilik:ortaklar.bosAciklama')}
        />
      ) : (
        <>
          <VeriTablosu
            model={model}
            baslik={t('yonetim-karlilik:ortaklar.tabloBasligi')}
            satirAi={(o) => ortakKarlilikAi(t, o)}
          />
          {gorunum.dahaFazlaOrtakVar ? (
            <div className={stiller.eylem}>
              <IkincilDugme onClick={vm.hepsiniGoster}>
                {t('yonetim-karlilik:ortaklar.hepsiniGorun')}
              </IkincilDugme>
            </div>
          ) : vm.hepsiGorunuyor && gorunum.ortakSayisi > ILK_ORTAK_SAYISI ? (
            <div className={stiller.eylem}>
              <IkincilDugme onClick={vm.ilkOnuGoster}>
                {t('yonetim-karlilik:ortaklar.ilkOnuGorun')}
              </IkincilDugme>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function Icerik({ vm }: { vm: KarlilikSayfasiModeli }) {
  const { t } = useTranslation();
  switch (vm.durum) {
    case 'yukleniyor':
      return <YukleniyorDurumu />;
    case 'yasak':
      return (
        <HataDurumu
          baslik={t('yonetim-karlilik:hata.yasakBaslik')}
          aciklama={vm.hataMesaji ?? undefined}
        />
      );
    case 'bulunamadi':
      return (
        <BosDurum
          baslik={t('yonetim-karlilik:hata.bulunamadiBaslik')}
          aciklama={vm.hataMesaji ?? undefined}
        />
      );
    case 'hata':
      return <HataDurumu baslik={t('yonetim-karlilik:hata.baslik')} tekrarDene={vm.tekrarDene} />;
    case 'hazir':
      if (!vm.gorunum) return null;
      return (
        <>
          <div className={stiller.ilkEkran}>
            <Cevap gorunum={vm.gorunum} />
            <Formul />
          </div>
          {vm.gorunum.aylikCizgi.length > 0 ? (
            <AylikGrafik noktalar={vm.gorunum.aylikCizgi} />
          ) : null}
          <Turler gorunum={vm.gorunum} />
          <Ortaklar vm={vm} gorunum={vm.gorunum} />
        </>
      );
  }
}

/**
 * Karlılık ekranının masaüstü görünümü.
 * Koyu cevap bölümü ile katkı payının tanımı yan yana durur.
 * Altında geniş çizgi grafiği, sonra tür ve ortak tabloları gelir.
 * Bütün tutarlar sunucudan gelir.
 */
export function KarlilikMasaustu({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const vm = useKarlilikSayfasi();
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi
        baslik={t(`yonetim-karlilik:rotalar.${adresKimligi}.baslik`)}
        aciklama={t(`yonetim-karlilik:rotalar.${adresKimligi}.soru`)}
      />
      <Icerik vm={vm} />
    </div>
  );
}
