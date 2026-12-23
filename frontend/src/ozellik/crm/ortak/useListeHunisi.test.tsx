/**
 * Kabul cümlesi: Kişi, kurum ve görev listesi huni görünümüyle açılır. Her adım sayısını,
 * ilk adıma oranını ve bir cümleyi gösterir. Sayıyı, oranı ve cümleyi sunucu verir.
 */
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { KISI_GORUNUMLERI } from '../kisiler/gorunumler';
import { KURUM_GORUNUMLERI } from '../kurumlar/gorunumler';
import { GOREV_GORUNUMLERI } from '../gorevler/gorunumler';
import { useListeHunisi } from './useListeHunisi';

const YEDI_GORUNUM = ['tablo', 'pano', 'pivot', 'zaman', 'takvim', 'bolunmus', 'huni'];

const ciz = (liste: 'kisi' | 'kurum' | 'gorev', rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(() => useListeHunisi(liste), rol, '/crm/kisiler', '/crm/kisiler?gorunum=huni');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('liste görünümleri', () => {
  it('kişi, kurum ve görev listesi yedi görünümün hepsini sunar', () => {
    for (const gorunumler of [KISI_GORUNUMLERI, KURUM_GORUNUMLERI, GOREV_GORUNUMLERI]) {
      expect(gorunumler[0]).toBe('liste');
      expect([...gorunumler].sort()).toEqual(['liste', ...YEDI_GORUNUM].sort());
    }
  });
});

describe('useListeHunisi', () => {
  it('kişi hunisinin adımlarını sunucunun sayısı, oranı ve cümlesiyle verir', async () => {
    const m = await bekle(ciz('kisi'), (x) => x.huni !== null);
    expect(m.huni?.bos).toBe(false);
    expect(m.huni?.cumle).toBe('6 kişinin 1 tanesiyle satış kazanıldı.');
    expect(m.huni?.adimlar.map((a) => [a.kod, a.ad, a.sayi, a.cumle, a.payCumlesi])).toEqual([
      ['kisi', 'Kişi', 6, 'Listenizde 6 kişi var.', null],
      [
        'firsat',
        'Fırsatı olan',
        5,
        '5 kişinin fırsatı var.',
        'Bu sayı ilk adımın %83,33 kadarıdır.',
      ],
      ['teklif', 'Teklif alan', 3, '3 kişi teklif aldı.', 'Bu sayı ilk adımın %50 kadarıdır.'],
      [
        'kazanildi',
        'Kazanılan',
        1,
        '1 kişiyle satış kazanıldı.',
        'Bu sayı ilk adımın %16,67 kadarıdır.',
      ],
    ]);
    expect(m.huni?.grafikOzeti).toBe('İlk adımda 6 kayıt var. Son adımda 1 kayıt var.');
  });

  it('kurum ve görev hunisini de aynı biçimde verir', async () => {
    const kurum = await bekle(ciz('kurum', 'sahip'), (x) => x.huni !== null);
    expect(kurum.huni?.adimlar.map((a) => [a.ad, a.sayi])).toEqual([
      ['Kurum', 9],
      ['Fırsatı olan', 8],
      ['Teklif alan', 6],
      ['Kazanılan', 2],
    ]);
    const gorev = await bekle(ciz('gorev'), (x) => x.huni !== null);
    expect(gorev.huni?.cumle).toBe('Günü gelen 6 görevin 1 tanesi tamamlandı.');
    expect(gorev.huni?.adimlar.map((a) => [a.ad, a.sayi])).toEqual([
      ['Açılan görev', 10],
      ['Günü gelen', 6],
      ['Tamamlanan', 1],
      ['Zamanında tamamlanan', 1],
    ]);
  });

  it('kayıt yoksa boş durumu ve sunucunun cümlesini verir', async () => {
    const depo = crmDeposu();
    depo.kisiler = depo.kisiler.filter((k) => k.sahip_kodu !== 'istoc-cozum-03');
    const m = await bekle(ciz('kisi', 'ag-lideri'), (x) => x.huni !== null);
    expect(m.huni?.bos).toBe(true);
    expect(m.huni?.cumle).toBe('Henüz kişi yok.');
    expect(m.huni?.adimlar.every((a) => a.payCumlesi === null)).toBe(true);
  });

  it('sunucu hata verince hatayı sorgu durumunda taşır', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/liste-hunisi', () =>
        HttpResponse.json(
          { kod: 'sunucu-hatasi', mesaj: 'Huni şu an hesaplanamıyor.' },
          {
            status: 500,
          },
        ),
      ),
    );
    const m = await bekle(ciz('kisi'), (x) => x.sorgu.error !== null);
    expect(m.huni).toBeNull();
    expect(m.sorgu.isPending).toBe(false);
  });
});
