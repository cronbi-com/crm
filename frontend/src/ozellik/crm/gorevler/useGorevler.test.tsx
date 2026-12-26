/**
 * Kabul cümlesi: Ortak, görevlerini geciken, bugünkü ve sonraki diye ayrılmış görür.
 * Görevi tamamlayınca görev açık listeden çıkar.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';

import { useGorevler } from './useGorevler';

const ciz = (rol: Parameters<typeof hookCiz>[1] = 'ortak', yol = '/crm/gorevler') =>
  hookCiz(useGorevler, rol, '/crm/gorevler', yol);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useGorevler', () => {
  it('özeti cümleyle söyler ve açık görevleri üç gruba ayırır', async () => {
    const m = await bekle(ciz(), (x) => !x.yukleniyor);
    expect(m.ozet).toEqual([
      'Bugün 3 göreviniz var.',
      '2 görev gecikti.',
      'Sonraki günlerde 4 görev var.',
    ]);
    expect(m.gruplar.map((g) => [g.baslik, g.gorevler.length])).toEqual([
      ['Gecikenler', 2],
      ['Bugün', 3],
      ['Sonraki günler', 4],
    ]);
    expect(m.gruplar[0]?.gorevler[0]?.kayit_adi).toBe('Mehmet Öztürk');
  });

  it('tamamlananları ayrı listede gösterir ve seçimi adrese yazar', async () => {
    const kayit = ciz();
    const m = await bekle(kayit, (x) => !x.yukleniyor);
    act(() => m.secimDegistir('tamamlandi'));
    const sonra = await bekle(kayit, (x) => !x.yukleniyor && x.secim === 'tamamlandi');
    expect(kayit.yol()).toBe('/crm/gorevler?durum=tamamlandi');
    expect(sonra.gruplar.map((g) => [g.baslik, g.gorevler.length])).toEqual([['Tamamlananlar', 1]]);
  });

  it('görev tamamlanınca satır yerinde kalır, özet değişir ve işlem geri alınır', async () => {
    const kayit = ciz();
    const m = await bekle(kayit, (x) => !x.yukleniyor && x.islem.yazabilir);
    const gorev = m.gruplar[0]?.gorevler[0];
    if (!gorev) throw new Error('Görev yok');
    act(() => m.islem.degistir(gorev));
    const sonra = await bekle(kayit, (x) => x.ozet[1] === '1 görev gecikti.');
    expect(sonra.gruplar[0]?.gorevler.map((g) => [g.kod, g.durum])[0]).toEqual([
      gorev.kod,
      'tamamlandi',
    ]);
    const biten = await bekle(kayit, (x) => x.islem.sonuc === 'Görevi tamamladınız.');
    const satir = biten.gruplar[0]?.gorevler[0];
    if (!satir) throw new Error('Satır yok');
    expect(biten.islem.geriAlinabilir(satir)).toBe(true);
    act(() => biten.islem.degistir(satir));
    const geri = await bekle(kayit, (x) => x.islem.sonuc === 'Görevi yeniden açtınız.');
    expect(geri.ozet[1]).toBe('2 görev gecikti.');
    expect(geri.gruplar[0]?.gorevler[0]).toMatchObject({ kod: gorev.kod, durum: 'acik' });
  });

  it('ertelenen görev yerinde kalır ve yeni gününü söyler', async () => {
    const kayit = ciz();
    const m = await bekle(kayit, (x) => !x.yukleniyor && x.islem.yazabilir);
    const gorev = m.gruplar[0]?.gorevler[0];
    if (!gorev) throw new Error('Görev yok');
    act(() => m.islem.ertele(gorev, 'yarin'));
    const sonra = await bekle(kayit, (x) => x.islem.sonuc !== null);
    expect(sonra.islem.sonuc).toBe('Görevin yeni günü 19 Kasım 2026 Perşembe.');
    expect(sonra.gruplar[0]?.gorevler[0]).toMatchObject({
      kod: gorev.kod,
      bitis_tarihi: '2026-11-19',
    });
    // Seçim değişince liste baştan kurulur. Görev kendi grubuna geçer.
    act(() => sonra.secimDegistir('tamamlandi'));
    const biten = await bekle(kayit, (x) => !x.yukleniyor && x.secim === 'tamamlandi');
    act(() => biten.secimDegistir('acik'));
    const yeni = await bekle(kayit, (x) => !x.yukleniyor && x.gruplar.length === 3);
    expect(yeni.gruplar[2]?.gorevler.some((g) => g.kod === gorev.kod)).toBe(true);
  });

  it('açık görev yoksa bunu söyler', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/gorevler', () =>
        HttpResponse.json({ gorevler: [], ozet: { gecikti: 0, bugun: 0, sonra: 0 } }),
      ),
    );
    const m = await bekle(ciz(), (x) => !x.yukleniyor);
    expect(m.bos).toBe(true);
    expect(m.gruplar).toEqual([]);
  });

  it('yönetim ekibine projenin görevlerini söyler', async () => {
    const m = await bekle(ciz('sahip'), (x) => !x.yukleniyor);
    expect(m.ozet[0]).toBe('Bugün 4 görev var.');
  });
});
