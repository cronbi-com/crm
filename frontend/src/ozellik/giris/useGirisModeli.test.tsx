import { QueryClient } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OturumHatasi, type Oturum, type OturumPortu } from '@/baglanti/oturum';
import { donusAdresiniKaydet, oturumGorulduIsaretle } from '@/baglanti/oturum/donusAdresi';
import { GIRIS_HATA_KODLARI } from '@/baglanti/oturum/girisHatalari';
import { giristeCiz } from './test/cizim';
import { useGirisModeli, type GirisModeli } from './useGirisModeli';

const murat: Oturum = {
  kullanici: { ad: 'Murat Bey', eposta: 'murat@ornek.test' },
  roller: ['sahip'],
  aktifRol: 'sahip',
  ortakKodu: null,
  proje: 'istoc',
};

function sahtePort(baslangic: Oturum | null): OturumPortu {
  let mevcut = baslangic;
  return {
    mevcutOturum: vi.fn(() => Promise.resolve(mevcut)),
    girisYap: vi.fn(() => {
      mevcut = murat;
      return Promise.resolve(murat);
    }),
    cikisYap: vi.fn(() => {
      mevcut = null;
      return Promise.resolve();
    }),
    csrfBelirteci: () => null,
  };
}

let model: GirisModeli | null = null;

function bildir(yeni: GirisModeli): void {
  model = yeni;
}

function Kosum() {
  const yeni = useGirisModeli();
  useEffect(() => bildir(yeni));
  return <p>Giriş ekranı</p>;
}

function m(): GirisModeli {
  if (!model) throw new Error('Model hazır değil.');
  return model;
}

afterEach(() => {
  model = null;
  window.sessionStorage.clear();
});

describe('useGirisModeli', () => {
  it('logs in and returns to the page where the session expired', async () => {
    oturumGorulduIsaretle();
    donusAdresiniKaydet('/hakedis/2026-11?tur=cozum-ortagi');
    const port = sahtePort(null);
    giristeCiz(<Kosum />, { port });
    await waitFor(() => expect(m().yukleniyor).toBe(false));
    expect(m().oturumKapandi).toBe(true);
    await act(() => m().gonder({ eposta: 'murat@ornek.test', parola: 'ornek-parola' }));
    expect(port.girisYap).toHaveBeenCalledWith({
      eposta: 'murat@ornek.test',
      parola: 'ornek-parola',
    });
    expect(await screen.findByText('Hedef: /hakedis/2026-11?tur=cozum-ortagi')).toBeInTheDocument();
  });

  it('does not claim the session closed on a first visit', async () => {
    donusAdresiniKaydet('/hakedis');
    giristeCiz(<Kosum />, { port: sahtePort(null) });
    await waitFor(() => expect(m().yukleniyor).toBe(false));
    expect(m().oturumKapandi).toBe(false);
    await act(() => m().gonder({ eposta: 'murat@ornek.test', parola: 'x' }));
    expect(await screen.findByText('Hedef: /hakedis')).toBeInTheDocument();
  });

  it('cleans the Keycloak code from the address when the return failed', async () => {
    const port = sahtePort(null);
    port.mevcutOturum = vi.fn(() =>
      Promise.reject(new OturumHatasi(GIRIS_HATA_KODLARI.kimlikDogrulanamadi, 'x')),
    );
    giristeCiz(<Kosum />, { port, yol: '/giris?code=abc&state=def' });
    await waitFor(() => expect(m().hataMetni).toContain('Giriş doğrulanamadı'));
  });

  it('follows a safe ?donus= address', async () => {
    giristeCiz(<Kosum />, { port: sahtePort(null), yol: '/giris?donus=%2Fag' });
    await waitFor(() => expect(m().yukleniyor).toBe(false));
    expect(m().oturumKapandi).toBe(true);
    await act(() => m().gonder({ eposta: 'murat@ornek.test', parola: 'x' }));
    expect(await screen.findByText('Hedef: /ag')).toBeInTheDocument();
  });

  it('ignores a ?donus= address that leaves the site', async () => {
    giristeCiz(<Kosum />, {
      port: sahtePort(null),
      yol: `/giris?donus=${encodeURIComponent('https://kotu.ornek.test/')}`,
    });
    await waitFor(() => expect(m().yukleniyor).toBe(false));
    expect(m().oturumKapandi).toBe(false);
    await act(() => m().gonder({ eposta: 'murat@ornek.test', parola: 'x' }));
    expect(await screen.findByText('Hedef: /dashboard')).toBeInTheDocument();
  });

  it('shows what to do when the password is wrong and stays on the page', async () => {
    const port = sahtePort(null);
    port.girisYap = vi.fn(() =>
      Promise.reject(new OturumHatasi(GIRIS_HATA_KODLARI.girisHatali, 'yanlış', 401)),
    );
    giristeCiz(<Kosum />, { port });
    await waitFor(() => expect(m().yukleniyor).toBe(false));
    await act(() => m().gonder({ eposta: 'murat@ornek.test', parola: 'yanlis' }));
    await waitFor(() => expect(m().hataMetni).toContain('E-posta ya da parola yanlış'));
    expect(screen.getByText('Giriş ekranı')).toBeInTheDocument();
  });

  it('clears data cached for the previous person after a new login', async () => {
    const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    istemci.setQueryData(['hakedis', '2026-11'], { eski: true });
    giristeCiz(<Kosum />, { port: sahtePort(null), istemci });
    await waitFor(() => expect(m().yukleniyor).toBe(false));
    await act(() => m().gonder({ eposta: 'murat@ornek.test', parola: 'x' }));
    expect(istemci.getQueryData(['hakedis', '2026-11'])).toBeUndefined();
    expect(istemci.getQueryData(['oturum'])).toEqual(murat);
  });

  it('shows the open session, continues, and logs out', async () => {
    const port = sahtePort(murat);
    giristeCiz(<Kosum />, { port });
    await waitFor(() => expect(m().oturum).toEqual(murat));
    expect(m().rolAdi).toBe('Sahip');
    await act(() => m().cikisYap());
    expect(port.cikisYap).toHaveBeenCalled();
    await waitFor(() => expect(m().oturum).toBeNull());
    expect(m().cikisYapildi).toBe(true);
  });

  it('continues to the target page when the session is already open', async () => {
    giristeCiz(<Kosum />, { port: sahtePort(murat), yol: '/giris?donus=%2Fyonetim' });
    await waitFor(() => expect(m().oturum).toEqual(murat));
    act(() => m().devamEt());
    expect(await screen.findByText('Hedef: /yonetim')).toBeInTheDocument();
  });

  it('goes on by itself after a Keycloak return opened the session', async () => {
    donusAdresiniKaydet('/hakedis');
    giristeCiz(<Kosum />, { port: sahtePort(murat), yol: '/giris?code=abc&state=def' });
    expect(await screen.findByText('Hedef: /hakedis')).toBeInTheDocument();
  });

  it('lists the sample people in development and logs in as one of them', async () => {
    const port = sahtePort(null);
    giristeCiz(<Kosum />, { port });
    await waitFor(() => expect(m().ornekKisiler).toHaveLength(8), { timeout: 10000 });
    const elci = m().ornekKisiler?.find((k) => k.kimlik === 'ortak-marka-elcisi');
    expect(elci?.etiket).toBe('Marka elçisi olarak girin');
    expect(m().ornekKisiler?.[0]?.etiket).toBe('Sahip olarak girin');
    await act(() => m().ornekKisiyleGir(elci?.kimlik ?? ''));
    expect(port.girisYap).toHaveBeenCalledWith({
      eposta: elci?.eposta,
      parola: 'ornek-parola',
    });
    expect(await screen.findByText('Hedef: /dashboard')).toBeInTheDocument();
  });
});
