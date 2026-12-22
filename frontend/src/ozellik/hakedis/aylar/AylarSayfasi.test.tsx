/**
 * Kabul cümlesi:
 * "Aylar" sayfası telefonda satır listesi, 1024 piksel ve üstünde tablo çizer.
 * Her ay ayın sayfasına bağlanır. Yükleme, hata ve boş durumda başlık ve soru görünür.
 */
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { AylarSayfasi } from './AylarSayfasi';
import { adresteCiz, genislikSabitle } from './test/ortam';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  window.localStorage.clear();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function ciz(genislik: number, yol = '/hakedis') {
  genislikSabitle(genislik);
  ornekRolSec('ortak');
  return adresteCiz(AylarSayfasi, yol);
}

describe('AylarSayfasi', () => {
  it('telefonda satır listesi çizer ve ayı ayın sayfasına bağlar', async () => {
    ciz(320);
    const liste = await screen.findByRole(
      'list',
      { name: '2026 yılının ayları' },
      { timeout: 5000 },
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Aylar' })).toBeInTheDocument();
    expect(screen.getByText('2026 yılında 11 ayın kaydı var.')).toBeInTheDocument();
    expect(screen.getByText('Hakediş, ortak olarak kazandığınız paradır.')).toBeInTheDocument();
    const kasim = within(liste).getAllByRole('link')[0];
    expect(kasim).toHaveAttribute('href', '/hakedis/2026-11');
    expect(kasim).toHaveTextContent('Kasım 2026');
    expect(kasim).toHaveTextContent('Açık');
    expect(kasim).toHaveTextContent('Ödemenizi 31 Aralık 2026 Perşembe günü yapacağız.');
    expect(screen.getByRole('combobox', { name: 'Yıl' })).toBeInTheDocument();
  });

  it('geniş ekranda tablo çizer', async () => {
    ciz(1440);
    const tablo = await screen.findByRole('table', {}, { timeout: 5000 });
    expect(within(tablo).getByRole('columnheader', { name: 'Ödeme günü' })).toBeInTheDocument();
    expect(within(tablo).getByRole('link', { name: 'Kasım 2026' })).toHaveAttribute(
      'href',
      '/hakedis/2026-11',
    );
  });

  it('liste boşsa boş durum çizer ve başlığı korur', async () => {
    sunucu.use(http.get('*/api/v1/hakedis/aylar', () => HttpResponse.json({ aylar: [] })));
    ciz(320);
    expect(
      await screen.findByRole('heading', { name: 'Henüz bir ayınız yok.' }, { timeout: 5000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Aylar' })).toBeInTheDocument();
    expect(screen.getByText('Hangi ay ne kadar kazandım?')).toBeInTheDocument();
  });

  it('hata durumunda başlığı ve soruyu korur', async () => {
    sunucu.use(http.get('*/api/v1/hakedis/aylar', () => HttpResponse.json({}, { status: 500 })));
    ciz(320);
    expect(await screen.findByRole('alert', {}, { timeout: 5000 })).toHaveTextContent(
      'Kazanç bilgileriniz gelmedi.',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Aylar' })).toBeInTheDocument();
    expect(screen.getByText('Hangi ay ne kadar kazandım?')).toBeInTheDocument();
  });
});
