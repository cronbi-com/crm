// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../../api/istemci';
import { sunucu } from '../../api/mock/sunucu';
import { ornekRolSec } from '../../api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '../../api/mock/oturumDurumu';
import { aracAdimiMi, ayrintiliBittiMi, type KipliSoru } from '../olaylar';
import type { AsistanOlayi } from '../port';
import { httpAsistanOlustur } from './httpAsistan';

/**
 * Kabul cümlesi: HTTP uyarlayıcısı sunucu cevabını olay akışına çevirir.
 * Akış araç adımlarını, metni, kartları ve kaynakları verir. Akış "bitti" ile kapanır.
 * Uyarlayıcı sahte "başladı" adımı üretmez.
 */
const asistan = httpAsistanOlustur(istemciOlustur('http://localhost/api/v1'));

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function topla(soru: KipliSoru): Promise<AsistanOlayi[]> {
  const olaylar: AsistanOlayi[] = [];
  for await (const olay of asistan.sor(soru)) olaylar.push(olay);
  return olaylar;
}

describe('httpAsistan', () => {
  it('önerileri kimlik, metin ve kip olarak verir', async () => {
    ornekRolSec('ortak');
    const oneriler = await asistan.oneriler({ ekranKimligi: 'bugun' });
    expect(oneriler.length).toBeGreaterThanOrEqual(3);
    for (const o of oneriler)
      expect(o).toMatchObject({ kimlik: expect.any(String), kip: expect.any(String) });
    // Sıra sunucudan gelir. En önemli iş başta durur.
    expect(oneriler[0]).toMatchObject({ kip: 'islem', oncelik: 1, adres: '/belgeler' });
  });

  it('cevabı sıralı olaylara çevirir', async () => {
    ornekRolSec('ortak');
    const olaylar = await topla({
      metin: 'Son tutarım neden bu kadar?',
      kip: 'sor',
      baglam: { ekranKimligi: 'bugun', ay: '2026-11' },
    });
    expect(olaylar.map((o) => o.tur)).toEqual(['adim', 'metin', 'kart', 'kart', 'kaynak', 'bitti']);
    const adim = olaylar[0];
    expect(adim && aracAdimiMi(adim)).toBe(true);
    expect(adim).toMatchObject({ arac: 'hakedis_acikla', durum: 'bitti', sira: 1 });
    expect(olaylar.some((o) => o.tur === 'adim' && o.durum === 'basladi')).toBe(false);
    const kart = olaylar[2];
    expect(kart).toMatchObject({ tur: 'kart', katalogKimligi: 'hakedis-aciklama' });
    const bitti = olaylar.at(-1);
    expect(bitti && ayrintiliBittiMi(bitti)).toBe(true);
    expect(bitti).toMatchObject({ uretim: 'kural', zaman: '2026-11-18' });
  });

  it('hata durumundaki aracı "hata" olarak verir', async () => {
    const olaylar = await topla({
      metin: 'Bu ay ne kadar ödeyeceğim?',
      kip: 'sor',
      baglam: { ekranKimligi: 'yonetim-ozet', ay: '2020-01' },
    });
    expect(olaylar[0]).toMatchObject({ tur: 'adim', durum: 'hata' });
  });

  it('kapsamı sunucuya iletir', async () => {
    const olaylar = await topla({
      metin: 'Bu tutar neden bu kadar?',
      kip: 'sor',
      baglam: { ekranKimligi: 'yonetim-ortak', ay: '2026-11', ortakKodu: 'istoc-cozum-05' },
    });
    const adim = olaylar.find(aracAdimiMi);
    expect(adim?.girdi.ortak_kodu).toBe('istoc-cozum-05');
  });

  it('boş cevapta hata fırlatır', async () => {
    const bos = httpAsistanOlustur({
      POST: () => Promise.resolve({ data: undefined }),
    } as unknown as Parameters<typeof httpAsistanOlustur>[0]);
    const akis = bos.sor({ metin: 'Soru', baglam: { ekranKimligi: 'bugun' } });
    await expect(async () => {
      for await (const olay of akis) void olay;
    }).rejects.toThrow();
  });
});
