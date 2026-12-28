import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory } from '@tanstack/react-router';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ApiHatasi } from '@/baglanti/api/istemci';
import {
  OturumHatasi,
  OturumPortuSaglayici,
  type Oturum,
  type OturumPortu,
} from '@/baglanti/oturum';
import { GIRIS_HATA_KODLARI } from '@/baglanti/oturum/girisHatalari';
import { ADRESLER } from './adresler';
import { testSorguIstemcisi } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum, sahteOturumPortu } from '@/test/sahteOturum';
import { ekranKoku, yonlendiriciOlustur } from './yonlendirici';

function ac(
  yol: string,
  oturum: Oturum | null = ornekOturum('sahip'),
  port: OturumPortu = sahteOturumPortu(oturum),
  genislik = 320,
) {
  matchMediaKur(genislik);
  const yonlendirici = yonlendiriciOlustur(createMemoryHistory({ initialEntries: [yol] }));
  render(
    <QueryClientProvider client={testSorguIstemcisi()}>
      <OturumPortuSaglayici port={port}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
  return yonlendirici;
}

describe('yönlendirici', () => {
  it('adres tablosundaki her yol için bir rota kurar', () => {
    const yonlendirici = yonlendiriciOlustur(createMemoryHistory());
    const yollar = Object.values(yonlendirici.routesById)
      .map((r) => r.fullPath)
      .filter(Boolean);
    for (const adres of ADRESLER) {
      expect(yollar, adres.kimlik).toContain(adres.yol);
    }
  });

  it('sayfayı kabuk içinde açar ve sayfa adını yazar', async () => {
    ac('/hakedis');
    expect(await screen.findByRole('heading', { level: 1, name: 'Aylar' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Ana sekmeler' })).toBeInTheDocument();
    await waitFor(() => expect(document.title).toBe('Aylar | Satış Ortaklığı'));
  });

  it('aynı ekranın içinde adres değişince sayfa sökülüp yeniden kurulmaz', async () => {
    // Listeden bir müşteri seçmek aynı ekranın bir durumudur. Sayfa yeniden kurulursa
    // içerik bir an boşalır, kaydırma yeri kaybolur ve ekran başa zıplar.
    const yonlendirici = ac('/musteriler', undefined, undefined, 1280);
    // Ekranın parçası ilk kez burada iner. Yavaş bilgisayarda bu iş uzun sürer.
    const baslik = await screen.findByRole('heading', { level: 1 }, { timeout: 20_000 });
    const sayfa = baslik.closest('main') ?? baslik.parentElement;
    const ilkCocuk = sayfa?.firstElementChild;
    expect(ilkCocuk).toBeTruthy();

    await yonlendirici.navigate({
      to: '/musteriler/$musteriKodu',
      params: { musteriKodu: 'IST-0001' },
    });
    await waitFor(() => expect(yonlendirici.state.location.pathname).toBe('/musteriler/IST-0001'));
    await waitFor(() => expect(yonlendirici.state.status).toBe('idle'));

    expect(baslik.isConnected).toBe(true);
    expect(ilkCocuk?.isConnected).toBe(true);
  }, 40_000);

  it('başka bir ekrana geçince sayfa yeniden kurulur', async () => {
    const yonlendirici = ac('/musteriler', undefined, undefined, 1280);
    const baslik = await screen.findByRole('heading', { level: 1 });
    await yonlendirici.navigate({ to: '/hakedis' });
    await screen.findByRole('heading', { level: 1, name: 'Aylar' });
    expect(baslik.isConnected).toBe(false);
  });

  it('geçersiz ayda bulunamadı ekranını gösterir', async () => {
    ac('/hakedis/2026-13');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sayfa bulunamadı' }),
    ).toBeInTheDocument();
  });

  it('bilinmeyen adreste bulunamadı ekranını gösterir', async () => {
    ac('/boyle-bir-sayfa-yok');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sayfa bulunamadı' }),
    ).toBeInTheDocument();
  });

  it('açık adres kabuksuz açılır', async () => {
    ac('/giris', null);
    expect(await screen.findByRole('heading', { level: 1, name: 'Giriş' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Ana sekmeler' })).not.toBeInTheDocument();
  });

  it('oturum yoksa giriş adresine yönlendirir', async () => {
    const yonlendirici = ac('/hakedis', null);
    await waitFor(() => expect(yonlendirici.state.location.pathname).toBe('/giris'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Giriş' })).toBeInTheDocument();
  });

  it('oturum okunamazsa sorun sayfasına dönüş adresiyle gider', async () => {
    const port: OturumPortu = {
      ...sahteOturumPortu(null),
      mevcutOturum: () => Promise.reject(new ApiHatasi('sunucu', 'Sunucu cevap vermedi.', 503)),
    };
    const yonlendirici = ac('/hakedis?tur=x', null, port);
    await waitFor(() => expect(yonlendirici.state.location.pathname).toBe('/sorun'));
    expect(yonlendirici.state.location.search).toEqual({ donus: '/hakedis?tur=x' });
  });

  it('izni olmayan hesap sorun sayfasına değil, çıkış yolunu gösteren giriş sayfasına gider', async () => {
    const port: OturumPortu = {
      ...sahteOturumPortu(null),
      mevcutOturum: () =>
        Promise.reject(new OturumHatasi(GIRIS_HATA_KODLARI.hesapYok, 'izin yok', 403)),
      cikisDurumu: () => 'izinsiz-hesap',
      cikisiTamamla: () => Promise.resolve(),
    };
    const yonlendirici = ac('/', null, port);
    await waitFor(() => expect(yonlendirici.state.location.pathname).toBe('/giris'));
    expect(await screen.findByRole('button', { name: 'Bu hesaptan çıkın' })).toBeInTheDocument();
  });

  it('içeriğe geçiş bağlantısı vardır', async () => {
    ac('/');
    expect(await screen.findByRole('link', { name: 'Ana içeriğe geçin' })).toHaveAttribute(
      'href',
      '#ana-icerik',
    );
  });
});

describe('ekranKoku', () => {
  it('geniş ekranda liste ile seçili kaydı aynı ekran sayar, telefonda ayırır', () => {
    expect(ekranKoku('/musteriler/IST-0001', 'masaustu')).toBe(
      ekranKoku('/musteriler', 'masaustu'),
    );
    expect(ekranKoku('/yonetim/ortaklar/x', 'masaustu')).toBe('yonetim/ortaklar');
    expect(ekranKoku('/musteriler/IST-0001', 'telefon')).not.toBe(
      ekranKoku('/musteriler', 'telefon'),
    );
  });

  it('satış takibinde her adres kendi ekranıdır', () => {
    for (const yerlesim of ['masaustu', 'telefon'] as const) {
      expect(ekranKoku('/crm/adaylar', yerlesim)).not.toBe(ekranKoku('/crm/firsatlar', yerlesim));
      expect(ekranKoku('/crm/adaylar/ADY-0001', yerlesim)).not.toBe(
        ekranKoku('/crm/adaylar', yerlesim),
      );
    }
  });
});
