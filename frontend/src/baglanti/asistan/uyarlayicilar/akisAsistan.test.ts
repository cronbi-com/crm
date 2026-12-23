import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, type ApiIstemcisi } from '../../api/istemci';
import type { SiraliAsistanOlayi } from '../port';
import { akisCalismasiOlustur } from './akisAsistan';

const metin = (sira: number) => ({ sira, tur: 'metin', parca: `p${sira}` });
const bitti = (sira: number) => ({
  sira,
  tur: 'bitti',
  bitti: { sonuc: 'tamam', uretim: 'yapay_zeka', zaman: '2026-12-23' },
});

/** Sunucunun kısa yanıtı: o ana kadarki olaylar gelir ve akış kapanır. */
const yanit = (...olaylar: object[]) => ({
  data: new Response(
    ['retry: 1000\n\n', ...olaylar.map((o) => `data: ${JSON.stringify(o)}\n\n`)].join(''),
  ).body,
});

function kur(...yanitlar: Array<() => unknown>) {
  // Son yanıt tekrar eder.
  const GET = vi.fn(async () => (yanitlar.length > 1 ? yanitlar.shift() : yanitlar[0])?.());
  const calisma = akisCalismasiOlustur({ GET } as unknown as ApiIstemcisi);
  const gelen: SiraliAsistanOlayi[] = [];
  const is = (async () => {
    for await (const o of calisma.devamEt('calisma-1', 0)) gelen.push(o);
  })().then(
    () => 'bitti',
    (h: unknown) => (h instanceof ApiHatasi ? h.kod : 'hata'),
  );
  return { GET, gelen, is };
}

describe('akış asistanı', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('cevap uzun sürünce boş kapanan akışı hata saymaz', async () => {
    const boslar = Array.from({ length: 40 }, () => () => yanit());
    const { GET, gelen, is } = kur(
      () => yanit(metin(1)),
      ...boslar,
      () => yanit(bitti(2)),
    );
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await is).toBe('bitti');
    expect(gelen.map((o) => o.sira)).toEqual([1, 2]);
    expect(GET).toHaveBeenCalledTimes(42);
  });

  it('hiç haber gelmezse altı dakika sonra bağlantı koptu der', async () => {
    const { is } = kur(() => yanit());
    await vi.advanceTimersByTimeAsync(7 * 60_000);
    expect(await is).toBe('akis-koptu');
  });

  it('ağ hatasını en çok üç kez yeniden dener', async () => {
    const { GET, is } = kur(() => {
      throw new TypeError('ağ yok');
    });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await is).toBe('akis-koptu');
    expect(GET).toHaveBeenCalledTimes(4);
  });
});
