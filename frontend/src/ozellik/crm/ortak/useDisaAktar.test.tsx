/**
 * Kabul cümlesi: Kullanıcı listesini dışa aktarmadan önce dosya türünü seçer. İlk seçenek ve
 * varsayılan Excel dosyasıdır. Dosyayı sunucu hazırlar. Kanca yalnız seçimi tutar ve dosyayı indirir.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useDisaAktar } from './useDisaAktar';

const ciz = (tur: Parameters<typeof useDisaAktar>[0] = 'aday') =>
  hookCiz(() => useDisaAktar(tur), 'ortak', '/crm/adaylar', '/crm/adaylar');

/** İndirilen dosyalar: adı ve içerik türü. Tarayıcının indirme adımı burada yakalanır. */
let indirilenler: { ad: string; tur: string }[] = [];
let sonDosya: Blob | null = null;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  indirilenler = [];
  sonDosya = null;
  // jsdom dosya adresi üretmez. İki işlev burada tanımlanır ve indirilen dosyayı yakalar.
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: (dosya: Blob) => {
      sonDosya = dosya;
      return 'blob:ornek';
    },
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => undefined });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    indirilenler.push({ ad: this.download, tur: sonDosya?.type ?? '' });
  });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useDisaAktar', () => {
  it('iki dosya türünü sunar, ilk ve varsayılan seçenek Excel dosyasıdır', async () => {
    const m = await bekle(ciz(), () => true);
    expect(m.secenekler).toEqual([
      { value: 'xlsx', label: 'Excel dosyası' },
      { value: 'csv', label: 'CSV dosyası' },
    ]);
    expect(m.bicim).toBe('xlsx');
    expect(m.aciklama).toBe('Excel dosyası tek sayfalıdır ve Excel ile açılır.');
    expect([m.bekliyor, m.sonuc, m.hata]).toEqual([false, null, null]);
  });

  it('Excel dosyasını sunucudan alır ve listenin adıyla indirir', async () => {
    const kayit = ciz('kisi');
    const m = await bekle(kayit, () => true);
    await act(() => m.indir());
    const sonra = await bekle(kayit, (x) => x.sonuc !== null);
    expect(sonra.sonuc).toBe('Dosyayı indirdiniz. Dosya Excel ile açılır.');
    expect(indirilenler).toEqual([
      {
        ad: 'kisiler.xlsx',
        tur: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    ]);
  });

  it('seçim CSV olunca açıklama değişir ve CSV dosyası iner', async () => {
    const kayit = ciz();
    const m = await bekle(kayit, () => true);
    act(() => m.bicimSec('csv'));
    const csv = await bekle(kayit, (x) => x.bicim === 'csv');
    expect(csv.aciklama).toBe('CSV dosyası düz metindir. Başka programlar da bu dosyayı açar.');
    await act(() => csv.indir());
    await bekle(kayit, (x) => x.sonuc !== null);
    expect(indirilenler.map((d) => d.ad)).toEqual(['adaylar.csv']);
    expect(indirilenler[0]?.tur).toContain('text/csv');
    // Tanınmayan seçim yok sayılır.
    act(() => csv.bicimSec('pdf'));
    expect((await bekle(kayit, () => true)).bicim).toBe('csv');
  });

  it('dosyayı ekrandaki filtre, sıralama ve aramayla ister', async () => {
    let istenen: URLSearchParams | null = null;
    sunucu.use(
      http.get('*/crm/disa-aktar', ({ request }) => {
        istenen = new URL(request.url).searchParams;
        return new HttpResponse('a', { headers: { 'Content-Type': 'text/csv' } });
      }),
    );
    const ekrandaki = { kosul: '{"bag":"ve","kurallar":[]}', sirala: '-ad', ara: 'selin' };
    const kayit = hookCiz(
      () => useDisaAktar('aday', ekrandaki),
      'ortak',
      '/crm/adaylar',
      '/crm/adaylar',
    );
    const ilk = await bekle(kayit, () => true);
    await act(() => ilk.indir());
    await bekle(kayit, (m) => m.sonuc !== null);
    expect(Object.fromEntries(istenen ?? [])).toMatchObject(ekrandaki);
  });

  it('sunucu dosyayı veremezse sunucunun cümlesini gösterir ve dosya inmez', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/disa-aktar', () =>
        HttpResponse.json(
          { kod: 'bicim-gecersiz', mesaj: 'Dosya biçimini listeden seçin.' },
          { status: 400 },
        ),
      ),
    );
    const kayit = ciz();
    const m = await bekle(kayit, () => true);
    await act(() => m.indir());
    const sonra = await bekle(kayit, (x) => x.hata !== null);
    expect(sonra.hata).toBe('Dosya biçimini listeden seçin.');
    expect([sonra.sonuc, sonra.bekliyor]).toEqual([null, false]);
    expect(indirilenler).toEqual([]);
  });
});
