import { describe, expect, it, vi } from 'vitest';
import { bolgeyiOlc, gizliSutunlar } from './kaydirmaOlcusu';

/** Üç sütunun değerleri 200'er piksel yer tutar. Solda 50, sağda 100 piksel sabit sütun vardır. */
const olc = (kayma: number, gorunen: number) =>
  gizliSutunlar({
    kayma,
    gorunen,
    toplam: 750,
    bas: 50,
    son: 100,
    sutunlar: [50, 250, 450].map((sol) => ({ sol, genislik: 200 })),
  });

describe('gizliSutunlar', () => {
  it('kesik sütunu saymaz ama o yanda içerik olduğunu söyler', () => {
    // Sağ sınır 550 pikseldedir. Üçüncü sütunun yarısı görünür.
    expect(olc(0, 650)).toMatchObject({ sagVar: true, sag: 0, solVar: false, sol: 0 });
  });

  it('tamamen gizli sütunları sayar', () => {
    // Sağ sınır 300 pikseldedir. İkinci sütun kesiktir, üçüncü tamamen gizlidir.
    expect(olc(0, 400)).toMatchObject({ sagVar: true, sag: 1 });
    // Sol sınır 300 pikseldedir. Birinci sütun tamamen gizlidir, ikinci kesiktir.
    expect(olc(250, 500)).toMatchObject({ solVar: true, sol: 1, sagVar: false, sag: 0 });
  });

  it('sığan tabloda gizli içerik yoktur', () => {
    expect(olc(0, 750)).toEqual({ tasiyor: false, solVar: false, sagVar: false, sol: 0, sag: 0 });
  });
});

describe('bolgeyiOlc', () => {
  it('sütunu değerlerinin durduğu yerden ölçer, başlığından değil', () => {
    document.body.innerHTML = `<div><table>
      <thead><tr><th>Açık fırsat sayısı</th></tr></thead>
      <tbody><tr class="ant-table-row"><td>1</td></tr><tr class="ant-table-row"><td>12</td></tr></tbody>
    </table></div>`;
    const bolge = document.body.firstElementChild as HTMLElement;
    bolge.getBoundingClientRect = () => ({ left: 100 }) as DOMRect;
    // Hücre 300 piksel geniştir. Sağa yaslı sayılar hücrenin sağ ucundadır.
    const aralik = vi.spyOn(document, 'createRange').mockImplementation(() => {
      let metin = '';
      return {
        selectNodeContents: (dugum: Node) => (metin = dugum.textContent ?? ''),
        getBoundingClientRect: () => ({
          left: 380 - metin.length * 10,
          right: 380,
          width: metin.length * 10,
        }),
      } as unknown as Range;
    });
    expect(bolgeyiOlc(bolge).sutunlar).toEqual([{ sol: 260, genislik: 20 }]);
    aralik.mockRestore();
  });
});
