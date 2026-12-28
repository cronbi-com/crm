/**
 * Kabul cümlesi: Kullanıcı tek aramayla adayı, fırsatı, kişiyi ve kurumu bulur.
 * Arama adrese yazılır. Sonuçları sunucu eşler.
 */
import { act, waitFor } from '@testing-library/react';
import { http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { buyukVeriEkle } from '@/baglanti/api/mock/crmBuyukVeri';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useArama } from './useArama';
import { useSonBakilan, useSonBakilanlarSorgusu } from './useSonBakilan';

const ciz = (yol = '/crm/ara') => hookCiz(useArama, 'ortak', '/crm/ara', yol);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useArama', () => {
  it('arama yokken ne yapılacağını söyler, arama adrese yazılır', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    expect(ilk.durumCumlesi).toBe('Aramak için en az 2 harf yazın.');
    act(() => ilk.aramaYap('akın'));
    const sonra = await bekle(kayit, (m) => m.sonuclar.length > 0);
    expect(kayit.yol()).toBe('/crm/ara?ara=ak%C4%B1n');
    expect(sonra.durumCumlesi).toBe('5 kayıt bulundu.');
    expect(sonra.sonuclar.map((s) => [s.turAdi, s.adres])).toEqual([
      ['Fırsat', '/crm/firsatlar/FRS-0005'],
      ['Fırsat', '/crm/firsatlar/FRS-0001'],
      ['Kişi', '/crm/kisiler/KSI-0001'],
      ['Kişi', '/crm/kisiler/KSI-0005'],
      ['Kurum', '/crm/kurumlar/KRM-0001'],
    ]);
  });

  it('sonuçları türe göre ayırır ve seçilen türü adrese yazar', async () => {
    const kayit = ciz('/crm/ara?ara=ak%C4%B1n');
    const m = await bekle(kayit, (x) => x.sonuclar.length === 5);
    expect(m.sekmeler.map((s) => s.label)).toEqual([
      'Hepsi (5)',
      'Fırsat (2)',
      'Kişi (2)',
      'Kurum (1)',
    ]);
    act(() => m.turSec('kisi'));
    const kisiler = await bekle(kayit, (x) => x.sonuclar.length === 2);
    expect(kayit.yol()).toBe('/crm/ara?ara=ak%C4%B1n&tur=kisi');
    expect(kisiler.sekmeler).toHaveLength(4);
    act(() => kisiler.turSec('hepsi'));
    await bekle(kayit, (x) => x.sonuclar.length === 5);
    expect(kayit.yol()).toBe('/crm/ara?ara=ak%C4%B1n');
  });

  it('otuzdan sonraki kayıtları ister', async () => {
    buyukVeriEkle({ aday: 400, firsat: 0, kisi: 0, kurum: 0, gorev: 0 });
    const kayit = hookCiz(useArama, 'sahip', '/crm/ara', '/crm/ara?ara=an');
    const ilk = await bekle(kayit, (x) => x.sonuclar.length === 30);
    expect(ilk.uzak.toplam).toBeGreaterThan(30);
    act(() => ilk.uzak.getir());
    await bekle(kayit, (x) => x.sonuclar.length > 30);
  });

  it('arama yokken son açılan kayıtları gösterir', async () => {
    hookCiz(() => useSonBakilan('aday', 'ADY-0001'), 'ortak', '/crm/ara', '/crm/ara');
    await waitFor(async () => {
      const { data } = await api.GET('/crm/son-bakilanlar');
      expect(data?.kayitlar).toHaveLength(1);
    });
    const m = await bekle(ciz(), (x) => x.sonBakilanlar.length > 0);
    expect(m.sonBakilanlar[0]).toMatchObject({ turAdi: 'Aday', adres: '/crm/adaylar/ADY-0001' });
  });

  it('kayıt yazılırken okunan eski liste yeni kaydı silmez', async () => {
    let listeyiGonder = () => {};
    let okumayiBildir = () => {};
    const eskiListe = new Promise<void>((coz) => (listeyiGonder = coz));
    const okumaBasladi = new Promise<void>((coz) => (okumayiBildir = coz));
    sunucu.use(
      // Liste kayıt yazılmadan okunur, yanıtı yazmadan sonra gelir.
      http.get(
        '*/crm/son-bakilanlar',
        async () => {
          okumayiBildir();
          await eskiListe;
          return Response.json({ kayitlar: [] });
        },
        { once: true },
      ),
      http.post('*/crm/son-bakilanlar', async () => {
        await okumaBasladi;
        // Yanıt gelmez, istek asıl karşılayıcıya geçer.
        return undefined;
      }),
    );
    const kayit = hookCiz(
      () => {
        useSonBakilan('aday', 'ADY-0001');
        return useSonBakilanlarSorgusu();
      },
      'ortak',
      '/crm/ara',
      '/crm/ara',
    );
    await bekle(kayit, (s) => (s.data ?? []).length === 1);
    await act(async () => {
      listeyiGonder();
      await new Promise((r) => setTimeout(r, 50));
    });
    const son = await bekle(kayit, (s) => !s.isFetching);
    expect(son.data).toHaveLength(1);
  });

  it('bulamayınca bunu söyler, tek harfte istek göndermez', async () => {
    const yok = await bekle(ciz('/crm/ara?ara=zzzz'), (m) => !m.yukleniyor);
    expect(yok.bos).toBe(true);
    const kisa = await bekle(ciz('/crm/ara?ara=a'), () => true);
    expect(kisa.durumCumlesi).toBe('En az 2 harf yazın.');
    expect(kisa.yukleniyor).toBe(false);
  });
});
