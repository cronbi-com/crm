/**
 * Kabul cümlesi: Kullanıcı rehberinde kişi arar, seçer ve CRM'e ekler. Kişiler ekranı açılınca
 * eski rehber sessizce eşitlenir.
 */
import { useQuery } from '@tanstack/react-query';
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { ornekBaglantiyiOnayla } from '@/baglanti/api/mock/crmBaglanti';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { api, sorguAnahtari } from '@/baglanti/api';
import type { RehberKisisi } from '../sorgular';
import { bekle, hookCiz } from '../test/hookCiz';
import { rehberdeAra, useRehberPenceresi } from './useRehberPenceresi';
import { useRehberTazele } from './useRehberTazele';

const YOL = '/crm/ayarlar/baglantilar';
const TUR = 'google-kisiler' as const;

async function bagla() {
  ornekRolSec('ortak');
  await api.POST('/crm/baglantilar/{tur}/baslat', { params: { path: { tur: TUR } }, body: {} });
  expect(ornekBaglantiyiOnayla(TUR)).toBe(true);
}
const ciz = () => hookCiz(() => useRehberPenceresi(TUR, true), 'ortak', YOL, YOL);
const kisi = (no: number): RehberKisisi => ({
  kimlik: `k${no}`,
  ad: `Kişi ${no}`,
  eposta: null,
  telefon: `+90 555 000 ${String(no).padStart(4, '0')}`,
  unvan: null,
  kurum: null,
});

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('rehberdeAra', () => {
  const liste = [
    { ...kisi(1), ad: 'İpek Işık', kurum: 'Çınar Mobilya' },
    { ...kisi(2), ad: 'Can', telefon: null, eposta: 'can@ornek.test' },
  ];
  it.each([
    ['ipek', ['k1']],
    ['IŞIK', ['k1']],
    ['çınar', ['k1']],
    ['0555 000', ['k1']],
    ['can@', ['k2']],
    ['', ['k1', 'k2']],
    ['yok', []],
  ])('“%s” araması', (aranan, beklenen) => {
    expect(rehberdeAra(liste, aranan).map((k) => k.kimlik)).toEqual(beklenen);
  });
});

describe('useRehberPenceresi', () => {
  it('seçilen kişileri ekler, seçimi bırakır ve listeyi yeniler', async () => {
    await bagla();
    const kayit = ciz();
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(m.satirlar.map((s) => [s.ad, s.secili])).toEqual([
      ['Çiğdem Örnek', false],
      ['Kemal Örnek', false],
      ['Zeynep Örnek', false],
    ]);
    act(() => m.ara('zeynep'));
    const bulundu = await bekle(kayit, (x) => x.satirlar.length === 1);
    act(() => bulundu.hepsiniSec(true));
    const secti = await bekle(kayit, (x) => x.secilen === 1);
    expect(secti.hepsiSecili).toBe(true);
    act(() => secti.ekle());
    const sonra = await bekle(kayit, (x) => x.sonuc !== null && x.satirlar.length === 0);
    expect([sonra.sonuc, sonra.secilen]).toEqual(["1 kişi CRM'e eklendi.", 0]);
    act(() => sonra.ara(''));
    await bekle(kayit, (x) => x.satirlar.length === 2);
  });

  it('uzun rehberi parça parça gösterir ve seçimi sınırda tutar', async () => {
    await bagla();
    const kisiler = Array.from({ length: 230 }, (_, i) => kisi(i));
    sunucu.use(
      http.get('*/api/v1/crm/rehber/:tur', () =>
        HttpResponse.json({ kisiler, cumle: 'x', secim_siniri: 200 }),
      ),
    );
    const kayit = ciz();
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    expect([m.satirlar.length, m.dahaVar]).toEqual([50, true]);
    // Toplu seçim yalnız ekrandaki kişileri kapsar.
    expect(m.hepsiEtiketi).toBe('Görünen 50 kişiyi seçin');
    act(() => m.hepsiniSec(true));
    let son = await bekle(kayit, (x) => x.secilen === 50);
    while (son.dahaVar) {
      const onceki = son.satirlar.length;
      const { dahaFazla } = son;
      act(() => dahaFazla());
      son = await bekle(kayit, (x) => x.satirlar.length > onceki);
    }
    expect(son.hepsiEtiketi).toBe('Hepsini seçin');
    act(() => son.hepsiniSec(true));
    const hepsi = await bekle(kayit, (x) => x.secilen === 200);
    expect(hepsi.sinirCumlesi).toBeNull();
    act(() => hepsi.sec('k229', true));
    const fazla = await bekle(kayit, (x) => x.secilen === 201);
    expect(fazla.sinirCumlesi).toBe('Bir seferde en çok 200 kişi ekleyebilirsiniz.');
  });
});

describe('useRehberTazele', () => {
  const dinle = () => {
    const istekler: string[] = [];
    sunucu.events.on('request:start', ({ request }) => {
      if (request.method === 'POST') istekler.push(new URL(request.url).pathname);
    });
    return istekler;
  };
  const SON = Date.parse('2026-11-18T09:30:00+03:00');

  it('eski rehberi bir kez eşitler, tazesine ve bağlı olmayana dokunmaz', async () => {
    await bagla();
    const istekler = dinle();
    hookCiz(() => useRehberTazele(() => SON + 60_000), 'ortak', YOL, YOL);
    await act(() => new Promise((r) => setTimeout(r, 150)));
    expect(istekler).toEqual([]);
    hookCiz(() => useRehberTazele(() => SON + 3_600_000), 'ortak', YOL, YOL);
    await vi.waitFor(() =>
      expect(istekler).toEqual(['/api/v1/crm/baglantilar/google-kisiler/esitle']),
    );
    await act(() => new Promise((r) => setTimeout(r, 150)));
    expect(istekler).toHaveLength(1);
    sunucu.events.removeAllListeners();
  });

  it('eşitleme arka planda bitince kişi listesi yenilenir', async () => {
    await bagla();
    const { data } = await api.GET('/crm/baglantilar');
    let okuma = 0;
    sunucu.use(
      http.get('*/api/v1/crm/baglantilar', () => {
        okuma += 1;
        // İş ilk iki okumada sürer, sonra biter.
        const son_esitleme = okuma > 2 ? '2026-11-18T10:30:00+03:00' : '2026-11-18T09:30:00+03:00';
        const baglantilar = data?.baglantilar.map((b) =>
          b.tur === TUR ? { ...b, son_esitleme } : b,
        );
        return HttpResponse.json({ ...data, baglantilar });
      }),
      http.post('*/api/v1/crm/baglantilar/:tur/esitle', () =>
        HttpResponse.json(
          data?.baglantilar.find((b) => b.tur === TUR),
          { status: 202 },
        ),
      ),
    );
    let kisiOkuma = 0;
    hookCiz(
      () => {
        useRehberTazele(() => SON + 3_600_000);
        return useQuery({
          queryKey: sorguAnahtari.crmKisiler(),
          queryFn: () => ++kisiOkuma,
        });
      },
      'ortak',
      YOL,
      YOL,
    );
    await vi.waitFor(() => expect(okuma).toBe(2));
    expect(kisiOkuma, 'İş sürerken liste boşuna okunmaz.').toBe(1);
    await vi.waitFor(() => expect(kisiOkuma).toBe(2), { timeout: 8000 });
  }, 12_000);
});
