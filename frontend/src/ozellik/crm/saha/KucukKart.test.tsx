/** Kabul cümlesi: Kartın küçük resmi hiçbir anda kırık görünmez. Açılamayan fotoğraf bunu yazıyla söyler. */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SahaKisisi } from '@/baglanti/saha';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';
import { KartYuzleri, KucukKart } from './KartYuzleri';
import type { KartAkisi } from './useTekKart';

const cihaz = vi.hoisted(() => ({ foto: undefined as Blob | null | undefined }));
vi.mock('@/baglanti/saha', async (asil) => ({
  ...(await asil<typeof import('@/baglanti/saha')>()),
  useSahaFotosu: () => cihaz.foto,
}));

const kisi = {
  kimlik: 'k1',
  alanlar: {},
  yuzler: { on: { foto: 'f1', okuma: 'okundu', deneme: 1 } },
} as unknown as SahaKisisi;
const ciz = () => render(<KucukKart kisi={kisi} yuz="on" />);
const resim = () => document.querySelector('img');

afterEach(() => {
  cihaz.foto = undefined;
});

describe('kartın küçük resmi', () => {
  it('hazırlanırken resim öğesi yoktur, hazır olunca `data:` adresiyle gelir', async () => {
    const { rerender } = ciz();
    expect(resim()).toBeNull();
    expect(document.querySelector('[data-parca="fotograf-hazirlaniyor"]')).not.toBeNull();
    cihaz.foto = new Blob(['abc'], { type: 'image/jpeg' });
    rerender(<KucukKart kisi={kisi} yuz="on" />);
    expect(resim()).toBeNull();
    await waitFor(() => expect(resim()).toHaveAttribute('src', 'data:image/jpeg;base64,YWJj'));
  });

  it('cihazda bulunamayan fotoğraf yazıyla söylenir', () => {
    cihaz.foto = null;
    ciz();
    expect(screen.getByText('Fotoğraf açılamadı.')).toBeInTheDocument();
    expect(resim()).toBeNull();
  });

  it('çizilemeyen fotoğraf kırık resim bırakmaz', async () => {
    cihaz.foto = new Blob(['abc'], { type: 'image/jpeg' });
    ciz();
    await waitFor(() => expect(resim()).not.toBeNull());
    fireEvent.error(resim() as HTMLImageElement);
    expect(screen.getByText('Fotoğraf açılamadı.')).toBeInTheDocument();
    expect(resim()).toBeNull();
  });

  const yuzleriCiz = (kart = kisi) => {
    const model = {
      cekim: { pencere: {} },
      mesgul: false,
      kilitli: false,
    } as unknown as KartAkisi;
    yonlendiriciIleCiz(<KartYuzleri model={model} kisi={kart} no={1} />, {
      oturum: ornekOturum('ortak'),
      yol: '/crm/hizli-kayit',
    });
  };

  it('yalnız açılan yüz için “Çekildi” yazar', async () => {
    cihaz.foto = new Blob(['abc'], { type: 'image/jpeg' });
    yuzleriCiz();
    const dugme = await screen.findByRole('button', { name: '1. kartın ön yüzünü büyütün' });
    await waitFor(() => expect(dugme.querySelector('img')).not.toBeNull());
    const fotograf = dugme.querySelector('img') as HTMLImageElement;
    expect(screen.queryByText('Çekildi')).not.toBeInTheDocument();
    fireEvent.load(fotograf);
    expect(screen.getByText('Çekildi')).toBeInTheDocument();
    fireEvent.error(fotograf);
    expect(screen.getByText('Fotoğraf açılamadı.')).toBeInTheDocument();
    expect(screen.queryByText('Çekildi')).not.toBeInTheDocument();
  });

  it('ön ve arka yüzün fotoğraf sonucunu ayrı bildirir', async () => {
    cihaz.foto = new Blob(['abc'], { type: 'image/jpeg' });
    yuzleriCiz({
      ...kisi,
      yuzler: { ...kisi.yuzler, arka: { foto: 'f2', okuma: 'okundu', deneme: 1 } },
    });
    const on = await screen.findByRole('button', { name: '1. kartın ön yüzünü büyütün' });
    const arka = screen.getByRole('button', { name: '1. kartın arka yüzünü büyütün' });
    const durumlar = screen.getAllByRole('status');
    expect(durumlar).toHaveLength(2);
    for (const durum of durumlar) expect(durum).toBeEmptyDOMElement();
    await waitFor(() => expect(document.querySelectorAll('img')).toHaveLength(2));
    fireEvent.error(on.querySelector('img') as HTMLImageElement);
    expect(durumlar[0]).toHaveTextContent('1. kartın ön yüzü açılamadı.');
    expect(durumlar[1]).toBeEmptyDOMElement();
    fireEvent.load(arka.querySelector('img') as HTMLImageElement);
    expect(durumlar[0]).toHaveTextContent('1. kartın ön yüzü açılamadı.');
    expect(durumlar[1]).toHaveTextContent('1. kartın arka yüzü çekildi.');
  });

  it('düğmenin adı açılamayan fotoğrafı da söyler', async () => {
    cihaz.foto = null;
    yuzleriCiz();
    expect(
      await screen.findByRole('button', {
        name: '1. kartın ön yüzünü büyütün Fotoğraf açılamadı.',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Çekildi')).not.toBeInTheDocument();
  });
});
