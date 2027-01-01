import { yerlesim } from '@/tasarim/tokenlar';

/** Yuvarlama payı, CSS piksel. Kesirli kayma tam sona hiç ulaşmayabilir. */
const PAY = 2;
/** Hücrenin yan dolgusu. Yazı ölçülemezse değerin yeri hücrenin kutusundan bulunur. */
const DOLGU = yerlesim.tabloHucreDolgusu.rahat;

/** Tablonun yana kaydırma ölçüleri, CSS piksel. */
export interface KaydirmaOlcusu {
  kayma: number;
  gorunen: number;
  toplam: number;
  /** Solda ve sağda sabit duran sütunların genişliği. */
  bas: number;
  son: number;
  /** Sabit olmayan sütunlarda değerlerin tabloda kapladığı yer. Boş dolgu buna girmez. */
  sutunlar: readonly { sol: number; genislik: number }[];
}

export interface GizliSutunlar {
  tasiyor: boolean;
  /** O yanda gizli içerik var mı? Yalnız kesik bir sütun da buna yeter. */
  solVar: boolean;
  sagVar: boolean;
  /** O yanda hiçbir değeri görünmeyen sütunların sayısı. Değeri kesik görünen sütun sayılmaz. */
  sol: number;
  sag: number;
}

export function gizliSutunlar(olcu: KaydirmaOlcusu): GizliSutunlar {
  const { kayma, gorunen, toplam, bas, son, sutunlar } = olcu;
  const solSinir = kayma + bas;
  const sagSinir = kayma + gorunen - son;
  const solVar = kayma >= PAY;
  const sagVar = kayma + gorunen <= toplam - PAY;
  return {
    tasiyor: toplam > gorunen + 1,
    solVar,
    sagVar,
    sol: solVar ? sutunlar.filter((s) => s.sol + s.genislik <= solSinir).length : 0,
    sag: sagVar ? sutunlar.filter((s) => s.sol >= sagSinir).length : 0,
  };
}

/** Yazının sol ve sağ ucu, ekrana göre. Boş ya da ölçülemeyen hücrede `null` döner. */
function yaziUclari(aralik: Range, hucre: Element): { left: number; right: number } | null {
  aralik.selectNodeContents(hucre);
  if (typeof aralik.getBoundingClientRect !== 'function') return null;
  const kutu = aralik.getBoundingClientRect();
  return kutu.width > 0 ? kutu : null;
}

/** Kayarken değişmeyen ölçüler. Kaydırma sırasında yeniden alınmaz. */
export type SutunYerlesimi = Pick<KaydirmaOlcusu, 'bas' | 'son' | 'sutunlar'>;

/**
 * Sütunları ölçer. Sabit sütunlar başlık hücresindeki `data-sabit` ile bilinir.
 * Sütunun yeri başlığından değil, değerlerinden bulunur. Sağa yaslı sayı sütununda başlık
 * görünürken bütün sayılar sabit sütunun altında kalabilir. O sütun kullanıcı için gizlidir.
 */
export function sutunlariOlc(bolge: HTMLElement): SutunYerlesimi {
  const sabitler = { bas: 0, son: 0 };
  const sutunlar: { sol: number; genislik: number }[] = [];
  const satirlar = [...bolge.querySelectorAll<HTMLTableRowElement>('tbody tr.ant-table-row')];
  const baslangic = bolge.getBoundingClientRect().left - bolge.scrollLeft;
  const aralik = document.createRange();
  for (const baslik of bolge.querySelectorAll<HTMLTableCellElement>('thead th')) {
    const { sabit } = baslik.dataset;
    if (sabit === 'bas' || sabit === 'son') {
      sabitler[sabit] += baslik.offsetWidth;
      continue;
    }
    let sol = Infinity;
    let sag = -Infinity;
    for (const satir of satirlar) {
      const hucre = satir.cells[baslik.cellIndex];
      const uclar = hucre ? yaziUclari(aralik, hucre) : null;
      if (!uclar) continue;
      sol = Math.min(sol, uclar.left - baslangic);
      sag = Math.max(sag, uclar.right - baslangic);
    }
    sutunlar.push(
      sol < sag
        ? { sol, genislik: sag - sol }
        : { sol: baslik.offsetLeft + DOLGU, genislik: baslik.offsetWidth - 2 * DOLGU },
    );
  }
  return { ...sabitler, sutunlar };
}

/** Bölgenin o anki kaydırma ölçüsü. */
export function bolgeyiOlc(
  bolge: HTMLElement,
  yerlesimi: SutunYerlesimi = sutunlariOlc(bolge),
): KaydirmaOlcusu {
  return {
    ...yerlesimi,
    kayma: bolge.scrollLeft,
    gorunen: bolge.clientWidth,
    toplam: bolge.scrollWidth,
  };
}
