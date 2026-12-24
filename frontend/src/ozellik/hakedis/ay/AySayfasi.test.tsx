/**
 * Kabul cümlesi:
 * Ekranın başlığı her durumda "Aylık hakediş" kalır ve soru metni görünür.
 * Ay açılınca ayın adı, kazanç cümlesi ve satır grupları görünür.
 * Geri alma satırı "Düzeltmeler ve geri almalar" bölümünde ayrı durur.
 * Her satırın "Hesabını görün" bağlantısı tek tutar ekranına gider.
 * Bağlantının gizli eki müşteriyi, tarihi ve tutarı söyler. Satır numarası görünür.
 * Durum etiketi koyu bölümün dışında durur. Geri bağlantısı ayın yılını taşır.
 */
import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { adresteCiz } from './test/ortam';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  window.localStorage.clear();
});
afterAll(() => sunucu.close());

describe('AySayfasi', () => {
  it('ay parametresi yoksa yalnız başlık ve soru görünür', async () => {
    adresteCiz('/', 'sahip', false);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Aylık hakediş' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Bu ayki hakedişim nereden geldi?')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('ortak ayın özetini, gruplarını ve ayrı geri alma bölümünü görür', async () => {
    adresteCiz('/hakedis/2026-11', 'ortak');
    expect(await screen.findByText('Kasım 2026', {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Aylık hakediş');
    // Ayın adı kapsam çubuğunda da yazar ve hemen görünür. Cevap cümlesi veriyle birlikte gelir.
    expect(await screen.findByText(/Kasım 2026 ayında/, {}, { timeout: 4000 })).toHaveTextContent(
      'Kasım 2026 ayında 55.171,75 ₺ kazandınız.',
    );
    expect(
      screen.getByText('Ödemeniz 31 Aralık 2026 Perşembe günü yapılacak.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bütün aylara dönün' })).toHaveAttribute(
      'href',
      '/hakedis?yil=2026',
    );
    const ozet = document.querySelector('[data-katalog="cevap-bolumu"]');
    expect(ozet?.querySelector('[data-ay-durumu]')).toBeNull();
    expect(
      document.querySelector('[data-bolum="ay-durumu"] [data-ay-durumu="acik"]'),
    ).not.toBeNull();

    const duzeltme = screen.getByRole('region', { name: 'Düzeltmeler ve geri almalar' });
    expect(within(duzeltme).getByText('Bu satır 14. satırı geri alır.')).toBeInTheDocument();
    expect(within(duzeltme).getByText('15. satır')).toBeInTheDocument();
    expect(within(duzeltme).getByRole('link', { name: '14. satırı görün' })).toHaveAttribute(
      'href',
      '/hakedis/2026-11/satir/14',
    );
    expect(within(duzeltme).getByRole('link', { name: /^Hesabını görün/ })).toHaveAttribute(
      'href',
      '/hakedis/2026-11/satir/15',
    );

    const satirlar = screen.getByRole('region', { name: 'Bu ayın satırları' });
    expect(within(satirlar).getAllByRole('link', { name: /^Hesabını görün/ })).toHaveLength(14);
    expect(within(satirlar).getByRole('heading', { name: /Doğan Gıda/ })).toHaveTextContent(
      'İlk 12 ay',
    );
    expect(within(satirlar).getByText('1. satır')).toBeInTheDocument();
    expect(
      within(satirlar).getByRole('link', {
        name: 'Hesabını görün (Doğan Gıda, 3 Kasım 2026 Salı, 6.620,61 ₺)',
      }),
    ).toHaveAttribute('href', '/hakedis/2026-11/satir/1');
    const adlar = within(satirlar)
      .getAllByRole('link', { name: /^Hesabını görün/ })
      .map((b) => b.textContent);
    expect(new Set(adlar).size).toBe(adlar.length);
  });

  it('yönetim ekibi tek ortağı görünce bağlantı ortak kodunu taşır', async () => {
    adresteCiz('/hakedis/2026-11?ortak=istoc-cozum-05', 'sahip');
    const duzeltme = await screen.findByRole(
      'region',
      { name: 'Düzeltmeler ve geri almalar' },
      { timeout: 4000 },
    );
    expect(within(duzeltme).getByRole('link', { name: /^Hesabını görün/ })).toHaveAttribute(
      'href',
      '/hakedis/2026-11/satir/15?ortak=istoc-cozum-05',
    );
    expect(screen.getByText(/hakediş yazıldı\./)).toBeInTheDocument();
    expect(within(duzeltme).getByRole('link', { name: '14. satırı görün' })).toHaveAttribute(
      'href',
      '/hakedis/2026-11/satir/14?ortak=istoc-cozum-05',
    );
  });

  it('yönetim ekibi süzgeçsiz bakınca ortak başlıkları ve ortağın ayı bağlantısı görünür', async () => {
    adresteCiz('/hakedis/2026-11', 'sahip');
    const satirlar = await screen.findByRole(
      'region',
      { name: 'Bu ayın satırları' },
      { timeout: 4000 },
    );
    const baglanti = within(satirlar).getAllByRole('link', {
      name: /^Bu ortağın ayını görün/,
    });
    expect(baglanti.length).toBeGreaterThan(1);
    expect(
      baglanti.some((b) => b.getAttribute('href') === '/hakedis/2026-11?ortak=istoc-cozum-05'),
    ).toBe(true);
  });

  it('seçilen ortak bulunmazsa ortak bulunamadı durumu ve geri bağlantısı görünür', async () => {
    adresteCiz('/hakedis/2026-11?ortak=yok-boyle-ortak', 'sahip');
    expect(
      await screen.findByText('Bu ortağı bulamadık.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/hakediş yazıldı/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bütün aylara dönün' })).toBeInTheDocument();
  });

  it('satırı olmayan ay boş durumu gösterir', async () => {
    sunucu.use(
      http.get('*/api/v1/hakedis', () =>
        HttpResponse.json({
          ay: {
            ay: '2026-11',
            toplam_hakedis: 0,
            satir_sayisi: 0,
            odeme_tarihi: '2026-12-31',
            durum: 'acik',
            odeme_bicimi: 'nakit',
            tahsilat: null,
            kota_seviyesi: null,
            oran: null,
            maas: null,
            ucretsiz_ay: null,
          },
          ortak: { kod: 'istoc-cozum-05', ad: 'Deneme Ortak' },
          satirlar: [],
        }),
      ),
    );
    adresteCiz('/hakedis/2026-11', 'ortak');
    expect(
      await screen.findByText('Bu ayda satır yok.', {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Aylık hakediş');
  });

  it('hata olunca başlık kalır ve hata görünür', async () => {
    sunucu.use(
      http.get('*/api/v1/hakedis', () =>
        HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun oldu.' }, { status: 500 }),
      ),
    );
    adresteCiz('/hakedis/2026-11', 'ortak');
    expect(await screen.findByRole('alert', {}, { timeout: 4000 })).toHaveTextContent(
      'Kazanç bilgileriniz gelmedi.',
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Aylık hakediş');
    expect(screen.getByText('Bu ayki hakedişim nereden geldi?')).toBeInTheDocument();
  });
});
