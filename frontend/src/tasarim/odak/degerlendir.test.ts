import { describe, expect, it } from 'vitest';
import { golgeKatmanlariniAyristir, odakDegerlendir } from './degerlendir';

const temel = {
  outlineStyle: 'none',
  outlineWidth: '0px',
  boxShadow: 'none',
  forcedColors: false,
  klavyeModu: true,
};

describe('golgeKatmanlariniAyristir', () => {
  it('renk önde olan hesaplanmış değeri ayrıştırır', () => {
    expect(golgeKatmanlariniAyristir('rgb(10, 74, 143) 0px 3px 0px 0px')).toEqual([
      { x: 0, y: 3, bulanik: 0, yayilma: 0, ic: false, renk: 'rgb(10, 74, 143)' },
    ]);
  });

  it('birden çok katmanı ve inset değerini ayrıştırır', () => {
    const katmanlar = golgeKatmanlariniAyristir(
      'rgba(0, 0, 0, 0.06) 0px 1px 2px 0px, inset 0 0 0 2px #00f',
    );
    expect(katmanlar).toHaveLength(2);
    expect(katmanlar[1]).toMatchObject({ ic: true, yayilma: 2, renk: '#00f' });
  });

  it('none için boş liste verir', () => {
    expect(golgeKatmanlariniAyristir('none')).toEqual([]);
  });
});

describe('odakDegerlendir', () => {
  it('çevreleyen box-shadow halkası başarısız olur', () => {
    const sonuc = odakDegerlendir({ ...temel, boxShadow: 'rgb(0, 0, 255) 0px 0px 0px 2px' });
    expect(sonuc.gecti).toBe(false);
  });

  it('bulanık parıltı halkası başarısız olur', () => {
    const sonuc = odakDegerlendir({ ...temel, boxShadow: 'rgb(0, 0, 255) 0px 0px 6px 0px' });
    expect(sonuc.gecti).toBe(false);
  });

  it('inset halka başarısız olur', () => {
    const sonuc = odakDegerlendir({
      ...temel,
      boxShadow: 'inset rgb(0, 0, 255) 0px 0px 0px 2px, rgb(1, 2, 3) 0px 3px 0px 0px',
    });
    expect(sonuc.gecti).toBe(false);
  });

  it('görünür outline başarısız olur', () => {
    const sonuc = odakDegerlendir({
      ...temel,
      outlineStyle: 'solid',
      outlineWidth: '2px',
      boxShadow: 'rgb(1, 2, 3) 0px 3px 0px 0px',
    });
    expect(sonuc.gecti).toBe(false);
  });

  it('klavye modunda görünmez odak başarısız olur', () => {
    const sonuc = odakDegerlendir({ ...temel });
    expect(sonuc.gecti).toBe(false);
    expect(sonuc.sorunlar.join(' ')).toMatch(/gösterge/);
  });

  it('saydam alt çizgi gösterge sayılmaz', () => {
    const sonuc = odakDegerlendir({ ...temel, boxShadow: 'rgba(0, 0, 0, 0) 0px 3px 0px 0px' });
    expect(sonuc.gecti).toBe(false);
  });

  it('alt çizgi geçer', () => {
    const sonuc = odakDegerlendir({ ...temel, boxShadow: 'rgb(10, 74, 143) 0px 3px 0px 0px' });
    expect(sonuc).toEqual({ gecti: true, sorunlar: [] });
  });

  it('klavye modu kapalıyken süssüz odak geçer', () => {
    expect(odakDegerlendir({ ...temel, klavyeModu: false }).gecti).toBe(true);
  });

  it('sıfır boyutlu gölge katmanı yok sayılır', () => {
    const sonuc = odakDegerlendir({
      ...temel,
      boxShadow: 'rgba(5, 145, 255, 0.1) 0px 0px 0px 0px, rgb(10, 74, 143) 0px 3px 0px 0px',
    });
    expect(sonuc.gecti).toBe(true);
  });

  it('forced-colors outline yalnız klavye modunda geçer', () => {
    const outline = { outlineStyle: 'solid', outlineWidth: '2px', forcedColors: true };
    expect(odakDegerlendir({ ...temel, ...outline, klavyeModu: true }).gecti).toBe(true);
    expect(odakDegerlendir({ ...temel, ...outline, klavyeModu: false }).gecti).toBe(false);
  });

  it('forced-colors altında 2px dışındaki outline başarısız olur', () => {
    const sonuc = odakDegerlendir({
      ...temel,
      outlineStyle: 'dashed',
      outlineWidth: '4px',
      forcedColors: true,
    });
    expect(sonuc.gecti).toBe(false);
  });
});
