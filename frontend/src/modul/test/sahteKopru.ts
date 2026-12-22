import type { EvSahibiGezinmesi } from '../secenekler';

/**
 * Ev sahibinin yönlendiricisini taklit eder.
 * `git` isteği yalnız kaydeder. Gezinmeyi `yaz` bitirir ve dinleyicilere haber verir.
 * `kendiliginden` doğruysa her istek hemen yazılır. Gerçek ev sahibi de böyle davranır.
 * `sozlu` doğruysa `git` bir söz döner. Testi yazan sözü `sozuCoz` ile çözer.
 */
export function sahteKopru(ilk: string, { kendiliginden = false, sozlu = false } = {}) {
  let adres = ilk;
  const dinleyiciler = new Set<() => void>();
  const istekler: Array<{ adres: string; degistir: boolean }> = [];
  const adimlar: number[] = [];
  const sozler: Array<() => void> = [];

  function yaz(yeni: string): void {
    adres = yeni;
    for (const dinleyici of dinleyiciler) dinleyici();
  }

  const kopru: EvSahibiGezinmesi = {
    adres: () => adres,
    git: (yeni, secenek) => {
      istekler.push({ adres: yeni, degistir: secenek.degistir });
      if (kendiliginden) queueMicrotask(() => yaz(yeni));
      if (!sozlu) return undefined;
      // Vue Router gibi: gezinme bitince ya da iptal olunca çözülen söz.
      return new Promise<void>((coz) => {
        sozler.push(coz);
      });
    },
    adimAt: (adim) => {
      adimlar.push(adim);
    },
    dinle: (dinleyici) => {
      dinleyiciler.add(dinleyici);
      return () => dinleyiciler.delete(dinleyici);
    },
  };

  return {
    kopru,
    istekler,
    adimlar,
    dinleyiciSayisi: () => dinleyiciler.size,
    /** Ev sahibi adresi yazar ve haber verir. */
    yaz,
    /** `sira` numaralı isteğin sözünü çözer. Sıra sıfırdan başlar. */
    async sozuCoz(sira: number): Promise<void> {
      sozler[sira]?.();
      await Promise.resolve();
      await Promise.resolve();
    },
    /** Ev sahibi gezinmeyi iptal eder. Adres değişmez ama haber verilir. */
    iptal(): void {
      for (const dinleyici of dinleyiciler) dinleyici();
    },
  };
}
