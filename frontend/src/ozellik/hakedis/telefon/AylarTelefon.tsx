import { Link } from '@tanstack/react-router';
import { Card } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { RightOutlined } from '@ant-design/icons';
import { useId, useMemo, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { AyMetni } from '@/katalog/AyMetni';
import { BosDurum } from '@/katalog/BosDurum';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi, tutar } from '@/uygulama/bicim';
import { yaricap, yazi } from '@/tasarim/tokenlar';
import { AyDurumuEtiketi } from '../parcalar/AyDurumuEtiketi';
import { aylarGrafigiAi, hakedisAyiAi, yalnizBaglam } from '../parcalar/ai';
import { UCLU_EYLEMLER, type AiBaglami } from '@/katalog/ai';
import { useAylar, type AylarGorunumu, type AylarGrafigi, type AySatiri } from '../aylar/useAylar';
import stiller from './AylarTelefon.module.css';

/** Eksen yazısı kısa olur. Örneğin "530,4 B". Değer sunucunun tutarıdır. */
const KISA_SAYI = new Intl.NumberFormat('tr-TR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Ay kartının görünümü. Beyaz yüzey, büyük köşe, yumuşak gölge. Kenar çizgisi yoktur. */
const KART_STILI: { root: CSSProperties; body: CSSProperties } = {
  root: {
    background: 'var(--sp-renk-yuzey)',
    borderRadius: 'var(--sp-yaricap-buyuk)',
    boxShadow: 'var(--sp-golge-yuzey)',
    minInlineSize: 0,
  },
  body: {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--sp-bosluk-b3)',
    padding: 'var(--sp-bosluk-b5) var(--sp-bosluk-b4)',
  },
};

/** Çubuk grafiğin ECharts seçeneği. Renkler tokenlardan gelir. */
function cubukSecenegi(grafik: AylarGrafigi, ayBirimi: (n: number) => string): GrafikSecenegi {
  const deger = (n: number) => (grafik.birim === 'ay' ? ayBirimi(n) : tutar(n));
  return {
    legend: { show: false },
    grid: { left: 4, right: 4, top: 12, bottom: 4, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      valueFormatter: (v: unknown) => (typeof v === 'number' ? deger(v) : ''),
    },
    xAxis: {
      type: 'category',
      data: grafik.aylar.map((a) => a.kisaAd),
      axisTick: { show: false },
      axisLabel: { hideOverlap: true, fontSize: yazi.boyut.taban },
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
        barMaxWidth: 20,
        itemStyle: { borderRadius: [yaricap.kucuk, yaricap.kucuk, 0, 0] },
      },
    ],
  };
}

function AyGrafigi({ grafik }: { grafik: AylarGrafigi }) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  const secenek = useMemo(
    () => cubukSecenegi(grafik, (n) => t('hakedis:aylar.telefon.aySayisi', { sayi: n })),
    [grafik, t],
  );
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {t('hakedis:aylar.telefon.grafikBasligi')}
      </h2>
      <Grafik ozet={grafik.ozet} secenek={secenek} yukseklik={220} ai={aylarGrafigiAi(t)} />
    </section>
  );
}

function KazancCumlesi({ satir, ai }: { satir: AySatiri; ai?: AiBaglami }) {
  const { kazanc } = satir;
  if (kazanc.kalip !== null && kazanc.tutar !== null) {
    return <TutarCumlesi deger={kazanc.tutar} kalip={kazanc.kalip} ai={ai} />;
  }
  return <>{kazanc.metin}</>;
}

/**
 * Tek ayın kartı. Ayın adı bağlantıdır. Bağlantının görünmez alanı bütün kartı kaplar.
 * Böylece kartın her yerine dokunulur. AI düğmesi başlık satırının sağında durur.
 * Düğme bağlantının içinde değildir. Basınca ayın üçlü AI eylemleri açılır.
 */
function AyKarti({ satir }: { satir: AySatiri }) {
  const { t } = useTranslation();
  const ai = hakedisAyiAi(t, satir.ay, satir.ayAdi);
  return (
    <Card variant="borderless" styles={KART_STILI} className={stiller.kart}>
      <AiBaslikSatiri ai={ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <div className={stiller.baslikGrubu}>
          <h3 className={stiller.ayAdi}>
            <Link to={satir.adres} className={stiller.kartBaglantisi}>
              <AyMetni deger={satir.ay} />
            </Link>
          </h3>
          <AyDurumuEtiketi
            durum={satir.durum}
            odemeBicimi={satir.odemeBicimi}
            ai={yalnizBaglam(ai)}
          />
        </div>
      </AiBaslikSatiri>
      <p className={stiller.kazanc}>
        <KazancCumlesi satir={satir} ai={yalnizBaglam(ai)} />
      </p>
      <p className={stiller.metin}>{satir.odemeCumlesi}</p>
      <p className={stiller.ikincil}>{satir.durumCumlesi}</p>
      <span className={stiller.ayrinti} aria-hidden="true">
        {t('hakedis:aylar.telefon.ayrintiyiGorun')}
        <RightOutlined />
      </span>
    </Card>
  );
}

/** Ay kartlarının listesi. Her kartın kendi AI düğmesi vardır. */
function AyKartlari({ g }: { g: AylarGorunumu }) {
  const baslikKimligi = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {g.listeBasligi}
      </h2>
      {g.yilSecenekleri.length > 1 ? (
        <SekmeGrubu
          blok
          aria-label={g.yilEtiketi}
          options={g.yilSecenekleri}
          value={g.yil === null ? undefined : String(g.yil)}
          onChange={(deger) => g.yilSec(String(deger))}
        />
      ) : null}
      <p className={stiller.metin}>{g.girisCumlesi}</p>
      <ul className={stiller.kartlar} role="list">
        {g.satirlar.map((satir) => (
          <li key={satir.ay}>
            <AyKarti satir={satir} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Icerik({ g }: { g: AylarGorunumu }) {
  if (g.durum === 'yukleniyor') return <YukleniyorDurumu metin={g.yukleniyorMetni} />;
  if (g.durum === 'hata') {
    return <HataDurumu baslik={g.hataBaslik} aciklama={g.hataAciklama} tekrarDene={g.tekrarDene} />;
  }
  if (g.durum === 'bos') return <BosDurum baslik={g.bosBaslik} aciklama={g.bosAciklama} />;
  return (
    <>
      {g.grafik ? <AyGrafigi grafik={g.grafik} /> : null}
      <AyKartlari g={g} />
    </>
  );
}

/**
 * Hakediş aylarının telefon görünümü.
 * Üstte son 12 ayın çubuk grafiği durur. Altında seçili yılın ayları kart olarak sıralanır.
 * Yalnız çizer. Cümleler ve sayılar görünüm modelinden gelir.
 */
export function AylarTelefon() {
  const g = useAylar();
  return (
    <div className={stiller.kok}>
      <div className={stiller.ust}>
        <SayfaBasligi baslik={g.baslik} aciklama={g.soru} />
        <p className={stiller.metin}>{g.terim}</p>
      </div>
      <Icerik g={g} />
    </div>
  );
}
