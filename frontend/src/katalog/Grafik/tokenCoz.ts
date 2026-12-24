/**
 * Grafik seçeneğindeki renk tokenlarını çözer.
 *
 * Grafiği kuran kod rengi kendisi okumaz. `grafikRengi('--sp-renk-yuzey')` yazar.
 * Grafik parçası bu adı kendi öğesinin bulunduğu bölgenin rengine çevirir.
 * Böylece grafik açık sayfada, koyu bölümde, karanlık temada ve modülde doğru rengi alır.
 * Tema değişince Grafik aynı seçeneği yeniden çözer.
 */
const TOKEN = /^var\((--sp-[\w-]+)\)$/;

/** Bir renk tokenının grafik seçeneğindeki yazımı. Örnek: `grafikRengi('--sp-renk-yuzey')`. */
export function grafikRengi(ad: `--sp-${string}`): string {
  return `var(${ad})`;
}

/**
 * Seçeneğin kopyasını verir. Kopyada her `var(--sp-...)` metni `oku` işlevinin verdiği değerdir.
 * İşlevler, sayılar ve öteki metinler olduğu gibi kalır. Kaynak seçenek değişmez.
 */
export function tokenlariCoz(deger: unknown, oku: (ad: string) => string): unknown {
  if (typeof deger === 'string') {
    const eslesme = TOKEN.exec(deger);
    return eslesme ? oku(eslesme[1]) : deger;
  }
  if (Array.isArray(deger)) return deger.map((oge) => tokenlariCoz(oge, oku));
  if (
    deger !== null &&
    typeof deger === 'object' &&
    Object.getPrototypeOf(deger) === Object.prototype
  ) {
    const sonuc: Record<string, unknown> = {};
    for (const [anahtar, ic] of Object.entries(deger)) sonuc[anahtar] = tokenlariCoz(ic, oku);
    return sonuc;
  }
  return deger;
}
