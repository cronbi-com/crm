import { useEffect, useRef, useState } from 'react';
import type { EChartsCoreOption } from 'echarts/core';
import stiller from './Grafik.module.css';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { aiAlani, kapSinifi } from '@/katalog/AiDugmesi';
import { useTemaModu } from '@/tasarim';
import { grafikTemasi } from './grafikTemasi';
import { tanim } from './tanim';
import { tokenlariCoz } from './tokenCoz';

/** ECharts seçeneği. Grafiği kuran özellik bunu sunucu verisinden hazırlar. */
export type GrafikSecenegi = EChartsCoreOption;

export interface GrafikOzellikleri {
  /** Grafiğin söylediği şeyin düz cümlesi. Ekranda görünür ve ekran okuyucu bunu okur. */
  ozet: string;
  /**
   * ECharts seçeneği. Renkleri vermeyin. Renkler tasarım tokenlarından gelir.
   * Özel bir renk gerekiyorsa `grafikRengi('--sp-...')` yazın. Grafik rengi kendi bölgesinden çözer.
   * Rengi `getComputedStyle` ile kendiniz okumayın. Okunan renk temayı izlemez.
   */
  secenek: GrafikSecenegi;
  /** CSS piksel. Telefonda varsayılan 240. */
  yukseklik?: number;
  /** Grafiğin altında aynı verinin metin hali, örneğin satır listesi. */
  children?: React.ReactNode;
  /**
   * "kart": grafik kendi beyaz kartında durur. Varsayılan budur.
   * "yok": grafik çerçevesiz durur. Grafik zaten bir kartın içindeyse bunu seçin.
   * Kutu içinde kutu olmaz.
   */
  yuzey?: 'kart' | 'yok';
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
  /**
   * Yanlışsa grafik AI düğmesini çizmez. Varsayılan doğru.
   * Özellik aynı alana kendi AI düğmesini koyduysa bunu kullanır. Böylece alanda tek düğme olur.
   */
  aiDugmesi?: boolean;
}

/**
 * Grafik. ECharts motoru yalnız bu parça ekrana gelince indirilir.
 * Grafik görsel yardımdır. Asıl bilgi `ozet` cümlesinde ve `children` metninde durur.
 * Kayıt verilirse AI düğmesi özet cümlesinin sağında durur. Özet cümlesi grafiğin başlık satırıdır.
 */
export function Grafik({
  ozet,
  secenek,
  yukseklik = 240,
  children,
  yuzey = 'kart',
  ai,
  aiDugmesi = true,
}: GrafikOzellikleri) {
  const kap = useRef<HTMLDivElement>(null);
  const aiAlan = aiAlani(ai, tanim.ai.eylemler, aiDugmesi);
  const [hazir, setHazir] = useState(false);
  const temaModu = useTemaModu();

  useEffect(() => {
    let iptal = false;
    let ornek: { dispose: () => void; resize: () => void } | null = null;
    let gozlemci: ResizeObserver | null = null;
    void import('./grafikMotoru').then(({ echarts }) => {
      if (iptal || !kap.current) return;
      // Tokenlar grafiğin kendi öğesinden okunur. Grafik bulunduğu bölgenin renklerini alır.
      const stil = getComputedStyle(kap.current);
      const oku = (ad: string) => stil.getPropertyValue(ad).trim();
      const { tema, taban } = grafikTemasi(oku);
      // Renkler ECharts temasındadır. Tema her eksen türüne uygulanır (grafikTemasi.ts).
      const grafik = echarts.init(kap.current, tema, { renderer: 'svg' });
      grafik.setOption(taban);
      // Seçenekteki renk tokenları da grafiğin kendi bölgesinden çözülür.
      grafik.setOption(tokenlariCoz(secenek, oku) as GrafikSecenegi);
      ornek = grafik;
      gozlemci = new ResizeObserver(() => grafik.resize());
      gozlemci.observe(kap.current);
      setHazir(true);
    });
    return () => {
      iptal = true;
      gozlemci?.disconnect();
      ornek?.dispose();
    };
    // Tema değişince grafik yeni renklerle yeniden kurulur.
  }, [secenek, temaModu]);

  return (
    <figure
      className={kapSinifi(stiller.kok, aiAlan)}
      {...aiOznitelikleri('grafik', ai, tanim.ai.eylemler)}
      data-yuzey={yuzey}
    >
      <figcaption className={stiller.ozet}>{ozet}</figcaption>
      {aiAlan.dugme}
      <div
        ref={kap}
        className={stiller.tuval}
        style={{ blockSize: yukseklik }}
        aria-hidden="true"
        data-hazir={hazir ? 'evet' : 'hayir'}
      />
      {children ? <div className={stiller.metin}>{children}</div> : null}
    </figure>
  );
}
