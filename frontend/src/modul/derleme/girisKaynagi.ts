/** Derleme çıktısındaki dosyanın bu işte kullanılan alanları. */
export interface CiktiDosyasi {
  type: 'chunk' | 'asset';
  fileName: string;
  imports?: readonly string[];
}

/**
 * Gövdenin açılışta gereken bütün parçaları. Tembel sayfalar listede yoktur.
 * Parça parçayı, o da başka parçayı içe aktarır. Tarayıcı bunu katman katman öğrenir ve her katmanda bekler.
 */
export function statikParcalar(
  paket: Readonly<Record<string, CiktiDosyasi>>,
  govde: string,
): string[] {
  const bulunan = new Set<string>([govde]);
  function gez(ad: string): void {
    for (const parca of paket[ad]?.imports ?? []) {
      if (bulunan.has(parca) || paket[parca]?.type !== 'chunk') continue;
      bulunan.add(parca);
      gez(parca);
    }
  }
  gez(govde);
  bulunan.delete(govde);
  return [...bulunan];
}

/**
 * Adı değişmeyen giriş dosyasının kaynağı.
 * Gövdenin parçaları burada da yazılır. Tarayıcı hepsini tek seferde ister, katman katman beklemez.
 * Gövde ilk satırdadır. Bu yüzden parçaların çalışma sırası değişmez.
 */
export function girisKaynagi(govde: string, stil: string, parcalar: readonly string[]): string {
  return [
    `import { crmModulunuBagla as bagla } from './${govde}';`,
    ...parcalar.map((parca) => `import './${parca}';`),
    `const stilAdresi = new URL('./${stil}', import.meta.url).href;`,
    'export function crmModulunuBagla(oge, secenekler) {',
    '  return bagla(oge, { ...secenekler, stilAdresi });',
    '}',
    '',
  ].join('\n');
}
