/**
 * Kabul cümlesi: Ortak, müşterilerini cümlelerle görür: kim, ne zamandan beri, ne kadar ödedi,
 * tanıştırma geçerli mi ve hangi güne kadar.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { OturumPortuSaglayici, type Oturum, type OturumPortu, type Rol } from '@/baglanti/oturum';
import { http, HttpResponse } from 'msw';
import { useMusteriler, type MusterilerGorunumu } from './useMusteriler';

const ORTAK_KODLARI: Partial<Record<Rol, string>> = {
  ortak: 'istoc-cozum-05',
  'ag-lideri': 'istoc-cozum-03',
};

function oturumOlustur(rol: Rol): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.com' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: ORTAK_KODLARI[rol] ?? null,
    proje: 'istoc',
  };
}

function sahtePort(oturum: Oturum): OturumPortu {
  return {
    mevcutOturum: () => Promise.resolve(oturum),
    girisYap: () => Promise.resolve(oturum),
    cikisYap: () => Promise.resolve(),
    csrfBelirteci: () => null,
  };
}

interface Kayit {
  son: MusterilerGorunumu | null;
  yol: () => string;
}

function hookuCiz(rol: Rol, yol = '/musteriler'): Kayit {
  ornekRolSec(rol);
  const kayit: Kayit = { son: null, yol: () => '' };
  function Yakala() {
    kayit.son = useMusteriler();
    return null;
  }
  const gecmis = createMemoryHistory({ initialEntries: [yol] });
  const kok = createRootRoute();
  const sayfa = createRoute({ getParentRoute: () => kok, path: '/musteriler', component: Yakala });
  const yonlendirici = createRouter({ routeTree: kok.addChildren([sayfa]), history: gecmis });
  kayit.yol = () => `${gecmis.location.pathname}${gecmis.location.search}`;
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici port={sahtePort(oturumOlustur(rol))}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
  return kayit;
}

async function yuklenmis(kayit: Kayit): Promise<MusterilerGorunumu> {
  await waitFor(() => expect(kayit.son?.yukleniyor).toBe(false), { timeout: 5000 });
  const son = kayit.son;
  if (!son) throw new Error('Görünüm modeli yok');
  return son;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useMusteriler', () => {
  it('ortağa müşteri sayısını ve aktif sayısını cümleyle söyler', async () => {
    const g = await yuklenmis(hookuCiz('ortak'));
    expect(g.ozet).toEqual(['28 müşteriniz var.', '20 müşteri şu an aktif.']);
    expect(g.satirlar).toHaveLength(28);
    expect(g.dahaFazlaVar).toBe(false);
  });

  it('her satırda ne zamandan beri, ne kadar ödediği ve hakediş cümlesi vardır', async () => {
    const g = await yuklenmis(hookuCiz('ortak'));
    const satir = g.satirlar.find((s) => s.kod === 'IST-0037');
    expect(satir?.ad).toBe('Çetin Ayakkabı');
    expect(satir?.cumleler).toContain('8 Nisan 2025 Salı gününden beri müşteriniz.');
    expect(satir?.cumleler).toContain('Bu müşteri şimdiye kadar 441.373,80 ₺ ödedi.');
    expect(satir?.cumleler).toContain('Bu müşteri size 93.791,96 ₺ hakediş kazandırdı.');
    expect(satir?.cumleler).toContain('Bu satışı siz kapattınız.');
  });

  it('ayrılan müşteride ayrılma gününü yazar', async () => {
    const g = await yuklenmis(hookuCiz('ortak'));
    const satir = g.satirlar.find((s) => s.kod === 'IST-0036');
    expect(satir?.durum).toBe('ayrildi');
    expect(satir?.cumleler).toContain('3 Nisan 2026 Cuma günü ayrıldı.');
    expect(satir?.cumleler).toContain('3 Mart 2025 Pazartesi günü müşteriniz oldu.');
  });

  it('tanıştırmanın geçerli olup olmadığını ve son gününü söyler', async () => {
    const g = await yuklenmis(hookuCiz('ortak'));
    const tanistirmali = g.satirlar.filter((s) =>
      s.cumleler.some((c) => c.startsWith('Tanıştırma')),
    );
    expect(tanistirmali).toHaveLength(5);
    const gecersiz = tanistirmali.filter((s) =>
      s.cumleler.some((c) => c.startsWith('Tanıştırma geçersiz.')),
    );
    expect(gecersiz).toHaveLength(1);
    expect(gecersiz[0]?.cumleler.join(' ')).toMatch(
      /Müşteri \d+ \S+ \d{4} \S+ gününden sonra satın aldı\./,
    );
    const gecerli = tanistirmali.find((s) => s !== gecersiz[0]);
    expect(gecerli?.cumleler.join(' ')).toMatch(
      /Tanıştırma geçerli\. Müşteri \d+ \S+ \d{4} \S+ gününden önce satın aldı\./,
    );
  });

  it('personele proje cümlesini kurar ve ilk 30 müşteriyi gösterir', async () => {
    const kayit = hookuCiz('sahip');
    const g = await yuklenmis(kayit);
    expect(g.ozetBasligi).toBe('Projenin müşteri özeti');
    expect(g.ozet[0]).toBe('Projede 350 müşteri var.');
    expect(g.satirlar).toHaveLength(30);
    expect(g.dahaFazlaVar).toBe(true);
    expect(g.sayfaMetni).toBe('Listede 30 müşteri görünüyor. 320 müşteri daha var.');
    expect(g.satirlar[0]?.cumleler).toContain('Satışı istoc-cozum-01 kodlu ortak kapattı.');
    act(() => g.dahaFazlaGoster());
    await waitFor(() => expect(kayit.son?.satirlar).toHaveLength(60));
  });

  it('ağ liderine kendi kodundan katkı cümlesi kurar', async () => {
    const g = await yuklenmis(hookuCiz('ag-lideri'));
    expect(g.ozet[0]).toBe('15 müşteriniz var.');
    const satir = g.satirlar.find((s) => s.kod === 'IST-0016');
    expect(satir?.cumleler).toContain('Bu satışı siz kapattınız.');
  });

  it('adresteki durum süzgecini okur ve cümleyi ona göre kurar', async () => {
    const g = await yuklenmis(hookuCiz('ortak', '/musteriler?durum=ayrildi'));
    expect(g.secimDegeri).toBe('ayrildi');
    expect(g.ozet).toEqual(['8 müşteriniz ayrıldı.']);
    expect(g.satirlar.every((s) => s.durum === 'ayrildi')).toBe(true);
  });

  it('geçersiz durum değerini süzgeç saymaz', async () => {
    const g = await yuklenmis(hookuCiz('ortak', '/musteriler?durum=bilinmeyen'));
    expect(g.secimDegeri).toBe('hepsi');
    expect(g.satirlar).toHaveLength(28);
  });

  it('durum seçilince adresi değiştirir, hepsi seçilince süzgeci kaldırır', async () => {
    const kayit = hookuCiz('ortak');
    const g = await yuklenmis(kayit);
    await act(async () => g.durumSec('aktif'));
    await waitFor(() => expect(kayit.yol()).toBe('/musteriler?durum=aktif'));
    await waitFor(() => expect(kayit.son?.ozet).toEqual(['20 müşteriniz şu an aktif.']));
    await act(async () => kayit.son?.durumSec('hepsi'));
    await waitFor(() => expect(kayit.yol()).toBe('/musteriler'));
  });

  it('boş süzgeçte boş durum cümlesi verir', async () => {
    const g = await yuklenmis(hookuCiz('ortak', '/musteriler?durum=iade'));
    expect(g.satirlar).toHaveLength(0);
    expect(g.bos?.baslik).toBe('Satışı iade edilen müşteri yok.');
  });

  it('sunucu hatasında hata bayrağını verir ve tekrar denenebilir', async () => {
    sunucu.use(
      http.get('*/api/v1/musteriler', () =>
        HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun' }, { status: 500 }),
      ),
    );
    const g = await yuklenmis(hookuCiz('ortak'));
    expect(g.hata).toBe(true);
    expect(typeof g.tekrarDene).toBe('function');
  });

  it('yetki yoksa yetkiYok bayrağını verir', async () => {
    sunucu.use(
      http.get('*/api/v1/musteriler', () =>
        HttpResponse.json({ kod: 'yetki-yok', mesaj: 'Yok' }, { status: 403 }),
      ),
    );
    const g = await yuklenmis(hookuCiz('ortak'));
    expect(g.yetkiYok).toBe(true);
  });
});
