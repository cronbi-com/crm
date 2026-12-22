import {
  ArrowDownOutlined,
  BarChartOutlined,
  FileTextOutlined,
  TableOutlined,
} from '@ant-design/icons';
import { Drawer } from 'antd';
import { useEffect, useId, useMemo, useRef, type MouseEvent, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { Gecis } from '@/katalog/Gecis';
import { Grafik, type GrafikSecenegi } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import { KaynakListesi, icKaynakMi } from '@/katalog/KaynakListesi';
import { Sekmeler } from '@/katalog/Sekmeler';
import { UretimEtiketi } from '@/katalog/UretimEtiketi';
import { VeriGorunumu, type VeriModeli, type VeriSutunu } from '@/katalog/VeriGorunumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { aiOznitelikleri, type AiBaglami, type AiUretim } from '@/katalog/ai';
import { ay as ayMetni, sayi, tarih, tutar, yuzde } from '@/uygulama/bicim';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { yaricap, yazi, yerlesim } from '@/tasarim/tokenlar';
import { tanim } from './tanim';
import stiller from './RaporPaneli.module.css';

/** Grafiğin verisi. Sunucu verir. Renkleri tasarım tokenları verir. */
export interface RaporGrafigi {
  tur: 'cubuk' | 'cizgi' | 'halka';
  /** Grafiğin söylediği şeyin tek cümlesi. Ekran okuyucu bunu okur. */
  ozet: string;
  /** Yatay eksenin ya da dilimlerin adları. */
  etiketler: readonly string[];
  seriler: readonly { ad: string; degerler: readonly number[] }[];
  birim: 'tl' | 'adet' | 'yuzde';
}

export interface RaporSutunu {
  anahtar: string;
  baslik: string;
  tur: 'metin' | 'tutar' | 'yuzde' | 'tarih' | 'ay';
}

/** Tablo grafikle aynı veriyi gösterir. */
export interface RaporTablosu {
  sutunlar: readonly RaporSutunu[];
  satirlar: readonly Readonly<Record<string, string | number | null>>[];
}

export interface RaporKaynagi {
  baslik: string;
  /** Uygulama içi adres. Kullanıcı açamıyorsa `null` olur. */
  adres: string | null;
}

/** Bir neden ve onun sonucu. İkisi de tam cümledir. */
export interface NedenSonucCifti {
  neden: string;
  sonuc: string;
  kaynak?: RaporKaynagi;
}

export interface RaporVerisi {
  /** Grafiğin ve tablonun gösterdiği verinin kısa adı. */
  baslik: string;
  /** Raporun sonucunu anlatan tek cümle. */
  ozetCumlesi: string;
  grafik: RaporGrafigi;
  tablo: RaporTablosu;
  nedenSonuc: readonly NedenSonucCifti[];
  kaynaklar: readonly RaporKaynagi[];
  /** Raporu kim üretti. Sunucu raporu kurallarla üretir. */
  uretim: AiUretim;
  /** Verinin zamanı, `2026-11-18` biçiminde. */
  veriZamani?: string;
}

export interface RaporPaneliOzellikleri {
  acik: boolean;
  kapat: () => void;
  /** Raporu istenen kaydın yalın adı. Panelin başlığı olur. */
  konu: string;
  /** "yok": bu kayıt için rapor yok. Sakin bir boş durum görünür. */
  durum: 'yukleniyor' | 'hata' | 'yok' | 'hazir';
  rapor?: RaporVerisi;
  /** Yanıt örnek veriden geldiyse doğrudur. Ekranda "Örnek veri" yazar. */
  ornekVeri?: boolean;
  tekrarDene?: () => void;
  /** Verilirse kaynak bağlantısı sayfayı yenilemeden bu işlevle açılır. */
  kaynakSecildi?: (adres: string) => void;
  /** Parçanın AI bağlamı. */
  ai?: AiBaglami;
}

/** Eksen yazısı kısa olur. Örneğin "530,4 B". Değer sunucunun tutarıdır. */
const KISA_SAYI = new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 });

/** Eksen etiketinin en çok genişliği (CSS piksel). Uzun ad kelime arasından alt satıra geçer. */
const ETIKET_GENISLIGI = 72;

function tokenOku(ad: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(ad).trim();
}

function degerMetni(birim: RaporGrafigi['birim'], deger: number): string {
  if (birim === 'tl') return tutar(deger);
  if (birim === 'yuzde') return yuzde(deger);
  return sayi(deger);
}

function eksenMetni(birim: RaporGrafigi['birim'], deger: number): string {
  if (birim === 'yuzde') return yuzde(deger);
  return KISA_SAYI.format(deger);
}

/**
 * Sunucunun grafik verisinden ECharts seçeneği kurar. Hesap yapmaz, yalnız çizer.
 * Grafiğin kendi açıklaması kapalıdır. Açıklama grafiğin altında yazıyla durur.
 * Böylece dar ekranda açıklama eksen yazılarının üstüne binmez.
 */
function grafikSecenegi(g: RaporGrafigi): GrafikSecenegi {
  const deger = (v: unknown) => (typeof v === 'number' ? degerMetni(g.birim, v) : '');
  const eksenYazisi = { fontSize: yazi.boyut.taban };
  if (g.tur === 'halka') {
    const seri = g.seriler[0];
    return {
      legend: { show: false },
      xAxis: { show: false },
      yAxis: { show: false },
      tooltip: { trigger: 'item', valueFormatter: deger },
      series: [
        {
          type: 'pie',
          name: seri?.ad,
          radius: ['46%', '72%'],
          center: ['50%', '50%'],
          avoidLabelOverlap: true,
          label: { show: false },
          labelLine: { show: false },
          itemStyle: { borderColor: tokenOku('--sp-renk-yuzey'), borderWidth: 3 },
          data: g.etiketler.map((ad, i) => ({ name: ad, value: seri?.degerler[i] ?? 0 })),
        },
      ],
    };
  }
  return {
    legend: { show: false },
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: g.tur === 'cubuk' ? 'shadow' : 'line' },
      valueFormatter: deger,
    },
    xAxis: {
      type: 'category',
      data: [...g.etiketler],
      axisTick: { show: false },
      axisLabel: { ...eksenYazisi, hideOverlap: true, width: ETIKET_GENISLIGI, overflow: 'break' },
    },
    yAxis: {
      type: 'value',
      minInterval: g.birim === 'adet' ? 1 : undefined,
      axisLabel: { ...eksenYazisi, formatter: (v: number) => eksenMetni(g.birim, v) },
    },
    series: g.seriler.map((s) =>
      g.tur === 'cubuk'
        ? {
            type: 'bar',
            name: s.ad,
            data: [...s.degerler],
            barMaxWidth: 40,
            itemStyle: { borderRadius: [yaricap.kucuk, yaricap.kucuk, 0, 0] },
          }
        : {
            type: 'line',
            name: s.ad,
            data: [...s.degerler],
            symbolSize: 6,
            lineStyle: { width: 3 },
          },
    ),
  };
}

/**
 * Grafiğin yazılı açıklaması. Her serinin ya da dilimin rengi ve adı yan yana durur.
 * Halkada her dilimin değeri de yazılır. Renk sırası grafiğin tema renk sırasıyla aynıdır.
 */
function Lejant({ grafik }: { grafik: RaporGrafigi }) {
  const halka = grafik.tur === 'halka';
  const ogeler = halka
    ? grafik.etiketler.map((ad, i) => ({
        ad,
        deger: degerMetni(grafik.birim, grafik.seriler[0]?.degerler[i] ?? 0),
      }))
    : grafik.seriler.map((s) => ({ ad: s.ad, deger: null }));
  if (!halka && ogeler.length < 2) return null;
  return (
    <ul className={stiller.lejant}>
      {ogeler.map((oge, sira) => (
        <li key={oge.ad} className={stiller.lejantOgesi}>
          <span className={stiller.isaret} data-sira={sira % 6} aria-hidden="true" />
          <span>{oge.ad}</span>
          {oge.deger ? <strong className={stiller.lejantDegeri}>{oge.deger}</strong> : null}
        </li>
      ))}
    </ul>
  );
}

type TabloSatiri = { sira: number; degerler: Readonly<Record<string, string | number | null>> };

/** Hücre değerini sütunun türüne göre yazar. Değer yoksa "Yok" yazar. */
function hucreMetni(t: TFunction, tur: RaporSutunu['tur'], deger: string | number | null) {
  if (deger === null || deger === '') return t('katalog:raporPaneli.degerYok');
  try {
    if (tur === 'tutar' && typeof deger === 'number') return tutar(deger);
    if (tur === 'yuzde' && typeof deger === 'number') return yuzde(deger);
    if (tur === 'ay' && typeof deger === 'string') return ayMetni(deger);
    if (tur === 'tarih' && typeof deger === 'string') return tarih(deger);
  } catch {
    // Biçim bozuksa değer olduğu gibi yazılır.
  }
  return typeof deger === 'number' ? sayi(deger) : deger;
}

/** Sunucunun tablo türünü katalog tablosunun sütun türüne çevirir. */
const SUTUN_TURU: Record<RaporSutunu['tur'], VeriSutunu<TabloSatiri>['tur']> = {
  metin: 'metin',
  tutar: 'tutar',
  yuzde: 'tutar',
  tarih: 'tarih',
  ay: 'metin',
};

function tabloModeli(t: TFunction, tablo: RaporTablosu): VeriModeli<TabloSatiri> {
  return {
    sutunlar: tablo.sutunlar.map((s, i) => ({
      anahtar: s.anahtar,
      baslik: s.baslik,
      tur: SUTUN_TURU[s.tur],
      birincil: i === 0,
      deger: (satir) => hucreMetni(t, s.tur, satir.degerler[s.anahtar] ?? null),
    })),
    satirlar: tablo.satirlar.map((degerler, sira) => ({ sira, degerler })),
    satirAnahtari: (satir) => String(satir.sira),
  };
}

/** Sol tık ve değiştirici tuş yoksa bağlantı uygulama içinde açılır. */
function uygulamaIciTiklamaMi(olay: MouseEvent<HTMLAnchorElement>): boolean {
  return olay.button === 0 && !olay.metaKey && !olay.ctrlKey && !olay.shiftKey && !olay.altKey;
}

function NedenSonucListesi({
  ciftler,
  kaynakAc,
}: {
  ciftler: readonly NedenSonucCifti[];
  kaynakAc: (olay: MouseEvent<HTMLAnchorElement>, adres: string) => void;
}) {
  const { t } = useTranslation();
  const baslikKimligi = useId();
  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h3 id={baslikKimligi} className={stiller.altBaslik}>
        {t('katalog:raporPaneli.nedenSonucBasligi')}
      </h3>
      {/* Liste işareti CSS ile kaldırıldı. Rol yazılı kalır. Böylece ekran okuyucu listeyi duyurur. */}
      <ol className={stiller.ciftler} role="list">
        {ciftler.map((cift, sira) => (
          <li key={`${sira}-${cift.neden}`} className={stiller.cift}>
            <span className={stiller.sira} aria-hidden="true">
              {sira + 1}
            </span>
            <div className={stiller.ciftGovdesi}>
              <p className={stiller.satir}>
                <span className={stiller.terim}>{t('katalog:raporPaneli.neden')}</span>
                <span>{cift.neden}</span>
              </p>
              <ArrowDownOutlined aria-hidden className={stiller.ok} />
              <p className={stiller.satir}>
                <span className={stiller.terim}>{t('katalog:raporPaneli.sonuc')}</span>
                <span>{cift.sonuc}</span>
              </p>
              {cift.kaynak?.adres && icKaynakMi(cift.kaynak.adres) ? (
                <a
                  href={cift.kaynak.adres}
                  className={stiller.ciftKaynagi}
                  onClick={(olay) => kaynakAc(olay, cift.kaynak?.adres ?? '')}
                >
                  <FileTextOutlined aria-hidden />
                  <span>{cift.kaynak.baslik}</span>
                </a>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

function SekmeEtiketi({ ikon, metin }: { ikon: ReactNode; metin: string }) {
  return (
    <span className={stiller.sekmeEtiketi}>
      {ikon}
      <span>{metin}</span>
    </span>
  );
}

function HazirRapor({
  rapor,
  ornekVeri,
  kaynakAc,
}: {
  rapor: RaporVerisi;
  ornekVeri: boolean;
  kaynakAc: (olay: MouseEvent<HTMLAnchorElement>, adres: string) => void;
}) {
  const { t } = useTranslation();
  const telefon = useYerlesim() === 'telefon';
  const veriBasligi = useId();
  const secenek = useMemo(() => grafikSecenegi(rapor.grafik), [rapor.grafik]);
  const model = useMemo(() => tabloModeli(t, rapor.tablo), [t, rapor.tablo]);
  const kaynaklar = rapor.kaynaklar.flatMap((k) =>
    k.adres ? [{ baslik: k.baslik, adres: k.adres }] : [],
  );
  const yukseklik = telefon ? 260 : 340;
  return (
    <div className={stiller.hazir}>
      <div className={stiller.bilgi}>
        <UretimEtiketi uretim={rapor.uretim} veriZamani={rapor.veriZamani} />
        {ornekVeri && rapor.uretim !== 'ornek' ? <UretimEtiketi uretim="ornek" /> : null}
      </div>
      <p className={stiller.ozet}>{rapor.ozetCumlesi}</p>
      <section className={stiller.bolum} aria-labelledby={veriBasligi}>
        <h3 id={veriBasligi} className={stiller.altBaslik}>
          {rapor.baslik}
        </h3>
        <Sekmeler
          className={stiller.sekmeler}
          defaultActiveKey="grafik"
          items={[
            {
              key: 'grafik',
              label: (
                <SekmeEtiketi
                  ikon={<BarChartOutlined aria-hidden />}
                  metin={t('katalog:raporPaneli.grafik')}
                />
              ),
              children: (
                <Gecis anahtar="grafik">
                  <Grafik
                    ozet={rapor.grafik.ozet}
                    secenek={secenek}
                    yukseklik={yukseklik}
                    yuzey="yok"
                  >
                    <Lejant grafik={rapor.grafik} />
                  </Grafik>
                </Gecis>
              ),
            },
            {
              key: 'tablo',
              label: (
                <SekmeEtiketi
                  ikon={<TableOutlined aria-hidden />}
                  metin={t('katalog:raporPaneli.tablo')}
                />
              ),
              children: (
                <Gecis anahtar="tablo">
                  <VeriGorunumu model={model} baslik={rapor.baslik} yuzey="yok" />
                </Gecis>
              ),
            },
          ]}
        />
      </section>
      {rapor.nedenSonuc.length > 0 ? (
        <NedenSonucListesi ciftler={rapor.nedenSonuc} kaynakAc={kaynakAc} />
      ) : null}
      {kaynaklar.length > 0 ? (
        <div className={stiller.kaynaklar}>
          <KaynakListesi
            kaynaklar={kaynaklar}
            baslik={t('katalog:raporPaneli.kaynaklar', { sayi: kaynaklar.length })}
          />
        </div>
      ) : null}
    </div>
  );
}

/**
 * Ana rapor paneli. "Rapor oluşturun" eylemi bu paneli açar.
 * Telefonda ekranın tamamını kaplayan alt sayfadır. Masaüstünde sağdan açılan geniş çekmecedir.
 *
 * Sıra: başlık (kaydın adı), üretim etiketi, tek cümlelik özet, "Grafik" ve "Tablo" sekmeleri,
 * "Neden ve sonuç" çiftleri ve kaynaklar. İlk sekme grafiktir. Tablo aynı veriyi gösterir.
 * Önce iskelet parıltısı görünür. İçerik Gecis ile kayarak gelir. Kutu içinde kutu yoktur.
 * Bu parça hesap yapmaz. Bütün sayılar ve cümleler sunucudan gelir.
 */
export function RaporPaneli({
  acik,
  kapat,
  konu,
  durum,
  rapor,
  ornekVeri = false,
  tekrarDene,
  kaynakSecildi,
  ai,
}: RaporPaneliOzellikleri) {
  const { t } = useTranslation();
  const telefon = useYerlesim() === 'telefon';
  const baslikKimligi = useId();
  // Panel kapanınca odak paneli açan düğmeye döner.
  const acan = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (acik && document.activeElement instanceof HTMLElement) {
      acan.current = document.activeElement;
    }
  }, [acik]);

  const kaynakAc = (olay: MouseEvent<HTMLAnchorElement>, adres: string) => {
    if (!kaynakSecildi || !uygulamaIciTiklamaMi(olay)) return;
    olay.preventDefault();
    kapat();
    kaynakSecildi(adres);
  };

  // Ekran okuyucu yalnız kısa durumu duyar. Raporun tamamı bir kez okunmaz.
  const durumSozu =
    durum === 'yukleniyor'
      ? t('katalog:raporPaneli.yukleniyor')
      : durum === 'hata'
        ? t('katalog:raporPaneli.hataBaslik')
        : durum === 'yok' || !rapor
          ? t('katalog:raporPaneli.yokBaslik')
          : rapor.ozetCumlesi;

  let icerik: ReactNode;
  if (durum === 'yukleniyor') {
    icerik = <YukleniyorDurumu metin={t('katalog:raporPaneli.yukleniyor')} />;
  } else if (durum === 'hata') {
    icerik = (
      <HataDurumu
        yuzey="yok"
        baslik={t('katalog:raporPaneli.hataBaslik')}
        aciklama={t('katalog:raporPaneli.hataAciklama')}
        tekrarDene={tekrarDene}
      />
    );
  } else if (durum === 'yok' || !rapor) {
    icerik = <BosDurum baslik={t('katalog:raporPaneli.yokBaslik')} />;
  } else {
    icerik = <HazirRapor rapor={rapor} ornekVeri={ornekVeri} kaynakAc={kaynakAc} />;
  }

  return (
    <Drawer
      open={acik}
      onClose={kapat}
      placement={telefon ? 'bottom' : 'right'}
      size={telefon ? '100%' : yerlesim.raporPaneliGenisligi}
      destroyOnHidden={false}
      rootClassName={stiller.cekmece}
      classNames={{ body: stiller.govde }}
      styles={telefon ? altSayfaStilleri('tam') : undefined}
      title={
        <span className={stiller.baslik} id={baslikKimligi}>
          <span className={stiller.ust}>{t('katalog:raporPaneli.ust')}</span>
          <span className={stiller.konu}>{konu}</span>
        </span>
      }
      afterOpenChange={(gorunur) => {
        if (!gorunur && acan.current?.isConnected) acan.current.focus();
      }}
      {...aiOznitelikleri('rapor-paneli', ai, tanim.ai.eylemler)}
    >
      <p className={stiller.gizli} role="status">
        {acik ? durumSozu : ''}
      </p>
      <div aria-busy={durum === 'yukleniyor'} className={stiller.icerik}>
        <Gecis anahtar={`${konu}|${durum}`} tur="icerik">
          {icerik}
        </Gecis>
      </div>
    </Drawer>
  );
}
