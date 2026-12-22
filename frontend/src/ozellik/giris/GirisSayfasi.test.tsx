import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OturumHatasi, type Oturum, type OturumPortu } from '@/baglanti/oturum';
import { GIRIS_HATA_KODLARI } from '@/baglanti/oturum/girisHatalari';
import { CikisDugmesi } from './CikisDugmesi';
import GirisSayfasi from './index';
import { giristeCiz } from './test/cizim';

const ayse: Oturum = {
  kullanici: { ad: 'Ayşe Yılmaz', eposta: 'ayse@ornek.test' },
  roller: ['ortak'],
  aktifRol: 'ortak',
  ortakKodu: 'istoc-cozum-05',
  proje: 'istoc',
};

function port(baslangic: Oturum | null, giris?: OturumPortu['girisYap']): OturumPortu {
  let mevcut = baslangic;
  return {
    mevcutOturum: () => Promise.resolve(mevcut),
    girisYap:
      giris ??
      vi.fn(() => {
        mevcut = ayse;
        return Promise.resolve(ayse);
      }),
    cikisYap: vi.fn(() => {
      mevcut = null;
      return Promise.resolve();
    }),
    csrfBelirteci: () => null,
  };
}

afterEach(() => window.sessionStorage.clear());

describe('GirisSayfasi', () => {
  it('shows one heading, the form and one primary button', async () => {
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null) });
    expect(await screen.findByRole('heading', { level: 1, name: 'Giriş' })).toBeInTheDocument();
    expect(await screen.findByLabelText('E-posta')).toBeInTheDocument();
    expect(screen.getByLabelText('Parola')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Giriş yapın' })).toHaveLength(1);
  });

  it('tells the user what to do when the e-mail is empty', async () => {
    const kullanici = userEvent.setup();
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null) });
    await kullanici.click(await screen.findByRole('button', { name: 'Giriş yapın' }));
    expect(await screen.findByText('E-posta adresinizi yazın.')).toBeInTheDocument();
    expect(screen.getByText('Parolanızı yazın.')).toBeInTheDocument();
  });

  it('shows a warning that says what to do when the password is wrong', async () => {
    const kullanici = userEvent.setup();
    const yanlis = vi.fn(() =>
      Promise.reject(new OturumHatasi(GIRIS_HATA_KODLARI.girisHatali, 'x', 401)),
    );
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null, yanlis) });
    await kullanici.type(await screen.findByLabelText('E-posta'), 'ayse@ornek.test');
    await kullanici.type(screen.getByLabelText('Parola'), 'yanlis');
    await kullanici.click(screen.getByRole('button', { name: 'Giriş yapın' }));
    const uyari = await screen.findByText(/E-posta ya da parola yanlış/);
    expect(uyari.closest('[data-tur="uyari"]')).not.toBeNull();
    expect(screen.getByText('Giriş yapılamadı')).toBeInTheDocument();
  });

  it('logs in and opens the page saved when the session expired', async () => {
    window.sessionStorage.setItem('sp-donus-adresi', '/odemeler');
    window.sessionStorage.setItem('sp-oturum-goruldu', '1');
    const kullanici = userEvent.setup();
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null) });
    expect(await screen.findByText('Oturumunuz kapandı')).toBeInTheDocument();
    await kullanici.type(screen.getByLabelText('E-posta'), 'ayse@ornek.test');
    await kullanici.type(screen.getByLabelText('Parola'), 'ornek-parola');
    await kullanici.click(screen.getByRole('button', { name: 'Giriş yapın' }));
    expect(await screen.findByText('Hedef: /odemeler')).toBeInTheDocument();
  });

  it('offers continue and logout when the session is open', async () => {
    const kullanici = userEvent.setup();
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(ayse) });
    expect(await screen.findByText('Ayşe Yılmaz olarak girdiniz.')).toBeInTheDocument();
    expect(screen.getByText('Rolünüz Ortak.')).toBeInTheDocument();
    await kullanici.click(screen.getByRole('button', { name: 'Çıkış yapın' }));
    expect(await screen.findByText('Çıkış yaptınız')).toBeInTheDocument();
    expect(screen.getByLabelText('E-posta')).toBeInTheDocument();
  });

  it('lists the sample people in development', async () => {
    giristeCiz(<GirisSayfasi adresKimligi="giris" />, { port: port(null) });
    expect(
      await screen.findByRole(
        'heading',
        { level: 2, name: 'Örnek kişiyle girin' },
        { timeout: 10000 },
      ),
    ).toBeInTheDocument();
    for (const ad of ['Sahip', 'Muhasebe', 'Operasyon', 'Ağ lideri', 'Marka elçisi']) {
      expect(screen.getByRole('button', { name: `${ad} olarak girin` })).toBeInTheDocument();
    }
  });
});

describe('CikisDugmesi', () => {
  it('logs out and opens the login page', async () => {
    const kullanici = userEvent.setup();
    const p = port(ayse);
    giristeCiz(<CikisDugmesi />, { port: p, yol: '/giris' });
    await kullanici.click(await screen.findByRole('button', { name: 'Çıkış yapın' }));
    await waitFor(() => expect(p.cikisYap).toHaveBeenCalled());
  });
});
