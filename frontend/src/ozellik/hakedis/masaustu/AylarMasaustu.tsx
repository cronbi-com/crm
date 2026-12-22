import { Link } from '@tanstack/react-router';
import { Card } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { RightOutlined } from '@ant-design/icons';
import { useId, useMemo, type CSSProperties } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { AyMetni } from '@/katalog/AyMetni';
import { BosDurum } from '@/katalog/BosDurum';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { VeriModeli } from '@/katalog/VeriGorunumu';
import { VeriTablosu } from '@/katalog/VeriTablosu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi, tutar } from '@/uygulama/bicim';
import { yaricap, yazi } from '@/tasarim/tokenlar';
import { AyDurumuEtiketi } from '../parcalar/AyDurumuEtiketi';
import { aylarGrafigiAi, hakedisAyiAi, yalnizBaglam } from '../parcalar/ai';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { useAylar, type AylarGorunumu, type AylarGrafigi, type AySatiri } from '../aylar/useAylar';
import stiller from './AylarMasaustu.module.css';

/** Eksen yazısı kısa olur. Örneğin "530,4 B". Değer sunucunun tutarıdır. */
const KISA_SAYI = new Intl.NumberFormat('tr-TR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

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
    gap: 'var(--sp-oge-arasi)',
    padding: 'var(--sp-bosluk-b6)',
  },
};

/** Çubuk grafiğin ECharts seçeneği. Renkler tokenlardan gelir. */
function cubukSecenegi(grafik: AylarGrafigi, ayBirimi: (n: number) => string): GrafikSecenegi {
  const deger = (n: number) => (grafik.birim === 'ay' ? ayBirimi(n) : tutar(n));
  return {
    legend: { show: false },
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: (v: unknown) => (typeof v === 'number' ? deger(v) : ''),
    },
    xAxis: {
      type: 'category',
      data: grafik.aylar.map((a) => a.ayAdi),
      axisTick: { show: false },
      axisLabel: {
        fontSize: yazi.boyut.taban,
        hideOverlap: true,
        formatter: (v: string) => v.slice(0, 3),
      },
    },
    yAxis: {
      type: 'value',
      minInterval: grafik.birim === 'ay' ? 1 : undefined,
      axisLabel: {
        fontSize: yazi.boyut.taban,
        formatter: (v: number) => (grafik.birim === 'ay' ? sayi(v) : KISA_SAYI.format(v)),
      },
    },
    series: [
      {
        type: 'bar',
        data: grafik.aylar.map((a) => a.deger),
        barMaxWidth: 40,
        itemStyle: { borderRadius: [yaricap.kucuk, yaricap.kucuk, 0, 0] },
      },
    ],
  };
}

function KazancCumlesi({ satir, ai }: { satir: AySatiri; ai?: AiBaglami }) {
  const { kazanc } = satir;
  if (kazanc.kalip !== null && kazanc.tutar !== null) {
    return <TutarCumlesi deger={kazanc.tutar} kalip={kazanc.kalip} ai={ai} />;
  }
  return <>{kazanc.metin}</>;
}

function AyGrafigi({ grafik }: { grafik: AylarGrafigi }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const secenek = useMemo(
    () => cubukSecenegi(grafik, (n) => t('hakedis:aylar.masaustu.aySayisi', { sayi: n })),
    [grafik, t],
  );
  return (
    <section aria-labelledby={baslikKimligi} className={stiller.alan}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('hakedis:aylar.masaustu.grafikBasligi')}
      </h2>
      <Grafik ozet={grafik.ozet} secenek={secenek} yukseklik={360} ai={aylarGrafigiAi(t)} />
    </section>
  );
}

/**
 * Yan sütun. Listedeki en yeni ayı kısa cümlelerle gösterir.
 * AI düğmesi kartın başlık satırının sağında durur. Basınca ayın üçlü AI eylemleri açılır.
 */
function SonAy({ satir }: { satir: AySatiri }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const ai = hakedisAyiAi(t, satir.ay, satir.ayAdi);
  return (
    <section aria-labelledby={baslikKimligi} className={stiller.alan}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('hakedis:aylar.masaustu.sonAyBasligi')}
      </h2>
      <Card variant="borderless" styles={KART_STILI}>
        <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
          <div className={stiller.sonAyUst}>
            <p className={stiller.ayAdi}>
              <AyMetni deger={satir.ay} />
            </p>
            <AyDurumuEtiketi
              durum={satir.durum}
              odemeBicimi={satir.odemeBicimi}
              ai={yalnizBaglam(ai)}
            />
          </div>
        </AiBaslikSatiri>
        <p className={stiller.ikincil}>{t('hakedis:aylar.masaustu.sonAyAciklama')}</p>
        <p className={stiller.kazanc}>
          <KazancCumlesi satir={satir} ai={yalnizBaglam(ai)} />
        </p>
        <p className={stiller.metin}>{satir.odemeCumlesi}</p>
        <p className={stiller.ikincil}>{satir.durumCumlesi}</p>
        <Link to={satir.adres} className={stiller.baglanti}>
          {t('hakedis:aylar.masaustu.ayrintiyiGorun')}
          <RightOutlined aria-hidden="true" />
        </Link>
      </Card>
    </section>
  );
}

function veriModeli(g: AylarGorunumu): VeriModeli<AySatiri> {
  return {
    sutunlar: [
      {
        anahtar: 'ay',
        baslik: g.sutunBasliklari.ay,
        deger: (s) => <AyMetni deger={s.ay} />,
        tur: 'metin',
        birincil: true,
      },
      {
        anahtar: 'durum',
        baslik: g.sutunBasliklari.durum,
        deger: (s) => <AyDurumuEtiketi durum={s.durum} odemeBicimi={s.odemeBicimi} />,
        tur: 'durum',
        enAzGenislik: 10,
      },
      {
        anahtar: 'kazanc',
        baslik: g.sutunBasliklari.kazanc,
        deger: (s) => (
          <span className={stiller.hucre}>
            <span>
              <KazancCumlesi satir={s} />
            </span>
            <span className={stiller.ikincil}>{s.durumCumlesi}</span>
          </span>
        ),
        tur: 'aciklama',
        enAzGenislik: 16,
      },
      {
        anahtar: 'odeme',
        baslik: g.sutunBasliklari.odeme,
        deger: (s) => <span className={stiller.sarilir}>{s.odemeCumlesi}</span>,
        tur: 'aciklama',
        enAzGenislik: 14,
      },
    ],
    satirlar: g.satirlar,
    satirAnahtari: (s) => s.ay,
    satirBaglantisi: (s) => s.adres,
  };
}

/** Her satır kendi hakediş ayıdır. Tablo her satırın sonunda AI düğmesini çizer. */
function satirAi(t: TFunction) {
  return (s: AySatiri) => hakedisAyiAi(t, s.ay, s.ayAdi);
}

/** Ayların tablosu. Yıl seçimi tablonun üstünde, sayfa kayarken görünür kalır. */
function AyTablosu({ g }: { g: AylarGorunumu }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section aria-labelledby={baslikKimligi} className={stiller.tabloBolumu}>
      <div className={stiller.suzgecCubugu}>
        <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
          {g.listeBasligi}
        </h2>
        {g.yilSecenekleri.length > 1 ? (
          <SekmeGrubu
            aria-label={g.yilEtiketi}
            options={g.yilSecenekleri}
            value={g.yil === null ? undefined : String(g.yil)}
            onChange={(deger) => g.yilSec(String(deger))}
          />
        ) : null}
      </div>
      <p className={stiller.metin} aria-live="polite">
        {g.girisCumlesi}
      </p>
      <VeriTablosu model={veriModeli(g)} baslik={g.listeBasligi} satirAi={satirAi(t)} />
    </section>
  );
}

function Icerik({ g }: { g: AylarGorunumu }) {
  if (g.durum === 'yukleniyor') return <YukleniyorDurumu metin={g.yukleniyorMetni} />;
  if (g.durum === 'hata') {
    return <HataDurumu baslik={g.hataBaslik} aciklama={g.hataAciklama} tekrarDene={g.tekrarDene} />;
  }
  if (g.durum === 'bos') return <BosDurum baslik={g.bosBaslik} aciklama={g.bosAciklama} />;
  const sonAy = g.satirlar[0];
  return (
    <>
      <div className={stiller.ust}>
        {g.grafik ? <AyGrafigi grafik={g.grafik} /> : null}
        {sonAy ? <SonAy satir={sonAy} /> : null}
      </div>
      <AyTablosu g={g} />
    </>
  );
}

/**
 * Hakediş aylarının masaüstü görünümü.
 * Üstte geniş çubuk grafik ve yanında en yeni ayın kartı durur.
 * Altta seçili yılın ayları tablo olarak sıralanır.
 * Yalnız çizer. Cümleler ve sayılar görünüm modelinden gelir.
 */
export function AylarMasaustu() {
  const g = useAylar();
  return (
    <div className={stiller.kok}>
      <div className={stiller.baslik}>
        <SayfaBasligi baslik={g.baslik} aciklama={g.soru} />
        <p className={stiller.metin}>{g.terim}</p>
      </div>
      <Icerik g={g} />
    </div>
  );
}
