import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ApiIstemcisi } from '../../api/istemci';
import { EN_COK_DENEME, SESSIZLIK_SINIRI_MS } from '../akis/yenidenBaglan';
import type { SiraliAsistanOlayi } from '../port';
import { akisCalismasiOlustur, akisOlayiniCevir } from './akisAsistan';

type Yanit = object[] | 'koptu';

/** SSE gövdesini anlık verir ve kapatır. Backend akışı açık tutmaz, o ana kadarki olayları döner. */
function govde(olaylar: object[]): ReadableStream<Uint8Array> {
  const metin = olaylar.map((o) => `data: ${JSON.stringify(o)}\n\n`).join('');
  return new Response(`retry: 1000\n\n${metin}`).body as ReadableStream<Uint8Array>;
}

function istemci(yanitla: (no: number) => Yanit) {
  const GET = vi.fn(async () => {
    const yanit = yanitla(GET.mock.calls.length);
    if (yanit === 'koptu') throw new TypeError('ağ yok');
    return { data: govde(yanit) };
  });
  return { GET, port: akisCalismasiOlustur({ GET } as unknown as ApiIstemcisi) };
}

async function topla(akis: AsyncIterable<SiraliAsistanOlayi>) {
  const olaylar: SiraliAsistanOlayi[] = [];
  try {
    for await (const o of akis) olaylar.push(o);
    return { olaylar, hata: null };
  } catch (hata) {
    return { olaylar, hata: hata as { kod?: string } };
  }
}

const BITTI = {
  sira: 9,
  tur: 'bitti',
  bitti: { sonuc: 'tamam', uretim: 'model', zaman: '2026-11-18' },
};

describe('akış uyarlayıcısı', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('uzun süren cevapta yeni olay gelmemesini kopma saymaz', async () => {
    const { GET, port } = istemci((no) => (no < 30 ? [] : [BITTI]));
    const sonuc = topla(port.devamEt('c-1', 0));
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await sonuc).hata).toBeNull();
    expect((await sonuc).olaylar.at(-1)?.olay.tur).toBe('bitti');
    expect(GET).toHaveBeenCalledTimes(30);
  });

  it('bağlantı gerçekten koparsa sınırlı sayıda dener ve hata verir', async () => {
    const { GET, port } = istemci(() => 'koptu');
    const sonuc = topla(port.devamEt('c-1', 0));
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await sonuc).hata?.kod).toBe('akis-koptu');
    expect(GET).toHaveBeenCalledTimes(EN_COK_DENEME + 1);
  });

  it('çalışma hiç ilerlemezse sonsuza kadar beklemez', async () => {
    const { port } = istemci(() => []);
    const sonuc = topla(port.devamEt('c-1', 0));
    await vi.advanceTimersByTimeAsync(SESSIZLIK_SINIRI_MS + 5_000);
    expect((await sonuc).hata?.kod).toBe('akis-koptu');
  });

  it.each([
    ['model', 'yapay_zeka'],
    ['yapay_zeka', 'yapay_zeka'],
    ['kural', 'kural'],
  ])('%s etiketini %s olarak gösterir', (gelen, beklenen) => {
    const olay = akisOlayiniCevir({ ...BITTI, bitti: { ...BITTI.bitti, uretim: gelen } });
    expect(olay?.olay).toMatchObject({ tur: 'bitti', uretim: beklenen });
  });
});
