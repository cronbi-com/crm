import { useLayoutEffect, useRef, useState } from 'react';

/**
 * Sekme ya da seçim şeridi kabına sığıyor mu?
 *
 * Şerit tek satırdır. Dar ekranda seçenekler sığmazsa son seçenek kesilir ve kullanıcı onu görmez.
 * Bu kanca seçeneklerin doğal genişliğini kabın genişliğiyle karşılaştırır.
 * Sığmıyorsa `true` döner. Şerit o zaman seçenekleri alt satıra geçirir. Yazı küçülmez.
 * Kap genişleyince şerit yeniden tek satıra döner.
 *
 * Ölçümün kuralları:
 * - Doğal genişlik metnin kendi kutusundan ölçülür. Esnemiş kutunun genişliği ölçülmez:
 *   kabı paylaşan seçeneklerde kutu metinden geniştir ve toplam her zaman kabın genişliğini verir.
 * - Karar sınırda gidip gelmez. Sarılı şerit ancak rahat sığınca açılır (`SARMA_PAYI`).
 * - Gözlemciler bir kez kurulur. Üst bileşenin yeniden çizilmesi yeni gözlemci kurmaz.
 * - Seçenekler değişince ve yazı tipi yüklenince şerit yeniden ölçülür. İlk karar yedek yazı
 *   tipiyle verilmiş olabilir.
 */

/** Sarılı şeridin açılması için kapta kalması gereken boşluk, CSS piksel. */
export const SARMA_PAYI = 8;

/**
 * Yuvarlama payı, CSS piksel. Kabın genişliği tam sayıya yuvarlanır, metnin genişliği kesirlidir.
 * Kap şeridin kendisi kadarsa (içeriğine göre boylanan kap) ikisi yarım piksele kadar ayrışır.
 * Bu fark sığmama değildir.
 */
const YUVARLAMA_PAYI = 1;

/** Sarma kararı. Ölçülemeyen şeritte eski karar korunur. Yan etkisi yoktur. */
export function sarmaKarari(sarili: boolean, dogal: number, yer: number): boolean {
  if (dogal <= 0 || yer <= 0) return sarili;
  if (sarili) return dogal > yer - SARMA_PAYI;
  return dogal > yer + YUVARLAMA_PAYI;
}

function yanDolgu(oge: Element): number {
  const stil = getComputedStyle(oge);
  return (
    (parseFloat(stil.paddingLeft) || 0) +
    (parseFloat(stil.paddingRight) || 0) +
    (parseFloat(stil.borderLeftWidth) || 0) +
    (parseFloat(stil.borderRightWidth) || 0)
  );
}

/**
 * Seçeneklerin yan yana tek satırda tuttuğu genişlik.
 * `ogeSecici` her seçeneğin içerik kutusunu seçer. İçeriğin genişliği metnin kutusundan okunur.
 * Kutunun kendi dolgusu eklenir. `dolguSecici` verilirse o üst öğenin dolgusu da eklenir.
 */
export function dogalGenislik(kok: Element, ogeSecici: string, dolguSecici?: string): number {
  let toplam = 0;
  const aralik = kok.ownerDocument.createRange();
  for (const secenek of Array.from(kok.querySelectorAll(ogeSecici))) {
    aralik.selectNodeContents(secenek);
    // Aralık içeriğin kapladığı yeri verir. Kutu esnese de metnin genişliği değişmez.
    const icerik =
      typeof aralik.getBoundingClientRect === 'function' ? aralik.getBoundingClientRect().width : 0;
    toplam += icerik + yanDolgu(secenek);
    const dolgulu = dolguSecici ? secenek.closest(dolguSecici) : null;
    if (dolgulu && dolgulu !== secenek) toplam += yanDolgu(dolgulu);
  }
  return toplam;
}

export function useSarma(
  /** Şeridin kök öğesini verir. Çizimden sonra çağrılır. */
  kokuOku: () => HTMLElement | null,
  ogeSecici: string,
  { etkin = true, dolguSecici }: { etkin?: boolean; dolguSecici?: string } = {},
): boolean {
  const [sarili, sariliAyarla] = useState(false);
  // Kök okuyucu ve seçiciler her çizimde yeni değer olabilir. Etki yeniden kurulmasın diye
  // en son değerler burada tutulur. Gözlemciler yalnız `etkin` değişince yeniden kurulur.
  const guncel = useRef({ kokuOku, ogeSecici, dolguSecici });
  useLayoutEffect(() => {
    guncel.current = { kokuOku, ogeSecici, dolguSecici };
  });

  useLayoutEffect(() => {
    const oge = guncel.current.kokuOku();
    const kap = oge?.parentElement;
    if (!etkin || !oge || !kap || typeof ResizeObserver === 'undefined') return undefined;
    let bitti = false;
    const olc = () => {
      if (bitti) return;
      const dogal = dogalGenislik(oge, guncel.current.ogeSecici, guncel.current.dolguSecici);
      const kapStili = getComputedStyle(kap);
      const yer =
        kap.clientWidth -
        (parseFloat(kapStili.paddingLeft) || 0) -
        (parseFloat(kapStili.paddingRight) || 0);
      sariliAyarla((onceki) => sarmaKarari(onceki, dogal, yer));
    };
    // Gözlemci ilk ölçümü kendisi yapar: izleme başlayınca boyamadan önce bir kez çağrılır.
    const boyut = new ResizeObserver(olc);
    boyut.observe(kap);
    // Seçenek eklenir, çıkar ya da yazısı değişirse şerit yeniden ölçülür.
    const icerik = new MutationObserver(olc);
    icerik.observe(oge, { childList: true, subtree: true, characterData: true });
    // İlk ölçüm yedek yazı tipiyle yapılmış olabilir. Yazı tipi gelince metin genişler.
    const yazilar = oge.ownerDocument.fonts as FontFaceSet | undefined;
    void yazilar?.ready.then(olc);
    yazilar?.addEventListener?.('loadingdone', olc);
    return () => {
      bitti = true;
      boyut.disconnect();
      icerik.disconnect();
      yazilar?.removeEventListener?.('loadingdone', olc);
    };
  }, [etkin]);

  return etkin && sarili;
}
