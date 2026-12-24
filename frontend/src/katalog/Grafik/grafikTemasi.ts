/**
 * Grafiğin ECharts teması. Grafiğin çizdiği her yazı ve her çizgi rengini buradan alır.
 *
 * Renkler ECharts temasına yazılır, seçeneğe değil. Tema her eksen türüne ayrı uygulanır.
 * Seçeneğe yazılan renk, eksenin türü değişince (örneğin yatay çubukta) kaybolur.
 * O zaman ECharts kendi gri rengini kullanır ve yazı karanlık yüzeyde okunmaz.
 *
 * Bütün renkler tasarım tokenlarıdır. `oku` tokenı grafiğin kendi öğesinden okur.
 * Böylece grafik açık sayfada, koyu bölümde, karanlık temada ve modülde doğru rengi alır.
 * Eksen ve gösterge yazısı ikincil metin rengidir. Izgara ve eksen çizgisi ayırıcı rengidir.
 * `npm run denetim:kontrast` bu çiftleri dört renk bölgesinde denetler.
 */
const YAZI_BOYU = 14;

function eksenTemasi(yazi: string, cizgi: string) {
  return {
    axisLine: { lineStyle: { color: cizgi } },
    axisTick: { lineStyle: { color: cizgi } },
    axisLabel: { color: yazi, fontSize: YAZI_BOYU },
    splitLine: { lineStyle: { color: cizgi } },
    nameTextStyle: { color: yazi, fontSize: YAZI_BOYU },
  };
}

/**
 * `tema` ECharts'a kurulurken verilir (`echarts.init`). `taban` renk taşımayan ortak seçenektir.
 * `oku` bir CSS değişkeninin değerini verir. Örnek: `oku('--sp-renk-metin')`.
 */
export function grafikTemasi(oku: (ad: string) => string) {
  const metin = oku('--sp-renk-metin');
  const ikincil = oku('--sp-renk-metin-ikincil');
  const ayirici = oku('--sp-renk-ayirici');
  const aile = oku('--sp-yazi-aile');
  const yuzey = oku('--sp-renk-yuzey');
  const eksen = eksenTemasi(ikincil, ayirici);
  const tema = {
    color: [
      oku('--sp-renk-birincil'),
      oku('--sp-renk-vurgu-dolgu'),
      oku('--sp-durum-bilgi-ikon'),
      oku('--sp-durum-basari-ikon'),
      oku('--sp-durum-uyari-ikon'),
      oku('--sp-durum-hata-ikon'),
    ],
    backgroundColor: 'transparent',
    textStyle: { fontFamily: aile, fontSize: YAZI_BOYU, color: metin },
    // Dilimlerin kenarı yüzey rengidir. ECharts varsayılanı beyazdır ve karanlık yüzeyde parlar.
    funnel: { itemStyle: { borderColor: yuzey } },
    pie: { itemStyle: { borderColor: yuzey } },
    categoryAxis: eksen,
    valueAxis: eksen,
    logAxis: eksen,
    timeAxis: eksen,
    legend: {
      textStyle: { fontSize: YAZI_BOYU, color: ikincil },
      itemGap: 16,
      // Kapatılan serinin göstergesi devre dışı metin rengindedir.
      inactiveColor: oku('--sp-renk-devre-disi-metin'),
    },
    // Fareyle izlenen eksen çizgisi. Kenar rengindedir, yüzeyde en az 3:1 kontrast verir.
    axisPointer: {
      lineStyle: { color: oku('--sp-renk-kenar') },
      crossStyle: { color: oku('--sp-renk-kenar') },
    },
    tooltip: {
      backgroundColor: yuzey,
      borderColor: ayirici,
      textStyle: { fontFamily: aile, fontSize: YAZI_BOYU, color: metin },
    },
  };
  const taban = {
    aria: { enabled: true },
    animationDuration: Number.parseInt(oku('--sp-sure-orta-acilis'), 10) || 0,
    // ECharts'ın simetrik kübik eğrisi. Token eğrisinin karşılığıdır.
    animationEasing: 'cubicInOut' as const,
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
  };
  return { tema, taban };
}
