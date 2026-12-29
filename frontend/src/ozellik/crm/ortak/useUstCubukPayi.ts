import { useLayoutEffect, type RefObject } from 'react';
import { cubukPaylari } from '@/tasarim/odak/kaydirmaPayi';

/** Öğenin içinde kaydırıldığı kutu. Sayfanın kendisi kayıyorsa `null` döner. */
function kaydirmaKutusu(oge: HTMLElement): HTMLElement | null {
  for (let ata = oge.parentElement; ata && ata !== document.body; ata = ata.parentElement) {
    if (/auto|scroll|hidden/.test(getComputedStyle(ata).overflowY)) return ata;
  }
  return null;
}

/** Öğeyi ya da atasını ekrana sabitleyen öğe. */
function sabitAta(oge: Element): Element | null {
  for (let ata: Element | null = oge; ata; ata = ata.parentElement) {
    if (/fixed|sticky/.test(getComputedStyle(ata).position)) return ata;
  }
  return null;
}

/**
 * Yapışık öğenin üstünde kalan çubuğun gerçek yüksekliği, piksel.
 * Kendi kabuğumuz çubuğunu `data-kabuk-cubugu` ile bildirir. Modül panelin içindeyken çubuk panelindir.
 * O çubuk ekranın üst kenarında aranır. Bütün ekranı örten pencere çubuk sayılmaz.
 */
export function ustCubukPayi(oge: HTMLElement): number {
  const ekran = window.innerHeight;
  const kendi = cubukPaylari(document, ekran).ust;
  const kutu = oge.getBoundingClientRect();
  let panelin = 0;
  if (typeof document.elementsFromPoint === 'function') {
    for (const aday of document.elementsFromPoint(kutu.left + kutu.width / 2, 1)) {
      const cubuk = sabitAta(aday);
      if (!cubuk || cubuk.contains(oge) || oge.contains(cubuk)) continue;
      const { bottom, height } = cubuk.getBoundingClientRect();
      if (height < ekran / 2) panelin = Math.max(panelin, bottom);
    }
  }
  const kutuBasi = kaydirmaKutusu(oge)?.getBoundingClientRect().top ?? 0;
  return Math.max(0, Math.round(Math.max(kendi, panelin) - Math.max(0, kutuBasi)));
}

/**
 * Ölçülen yüksekliği öğeye `--ust-cubuk` olarak yazar. Yapışma yerini stil dosyası bundan hesaplar.
 * Ekran, çubuk ya da kaydırma değişince yeniden ölçer. Sabit çubuk yüksekliği hiçbir yerde yazmaz.
 */
export function useUstCubukPayi(kap: RefObject<HTMLElement | null>, acik: boolean): void {
  useLayoutEffect(() => {
    const oge = kap.current;
    if (!acik || !oge) return undefined;
    let kare = 0;
    const yaz = () => oge.style.setProperty('--ust-cubuk', `${ustCubukPayi(oge)}px`);
    const sonra = () => {
      cancelAnimationFrame(kare);
      kare = requestAnimationFrame(yaz);
    };
    yaz();
    const izleyici = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sonra);
    document.querySelectorAll('[data-kabuk-cubugu="ust"]').forEach((c) => izleyici?.observe(c));
    window.addEventListener('resize', sonra);
    window.addEventListener('scroll', sonra, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(kare);
      izleyici?.disconnect();
      window.removeEventListener('resize', sonra);
      window.removeEventListener('scroll', sonra, { capture: true });
    };
  }, [kap, acik]);
}
