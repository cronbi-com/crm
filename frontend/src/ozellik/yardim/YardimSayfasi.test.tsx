import { screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ROLLER, type Oturum, type Rol } from '@/baglanti/oturum';
import YardimSayfasi from './index';
import { yardimCiz } from './test/cizim';

function oturum(rol: Rol): Oturum {
  return {
    kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
    roller: [rol],
    aktifRol: rol,
    ortakKodu: rol === 'ortak' ? 'istoc-cozum-05' : null,
    proje: 'istoc',
  };
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('YardimSayfasi', () => {
  it('sık sorulan soruları görünür numaralı ol listesi olarak çizer', async () => {
    yardimCiz(<YardimSayfasi adresKimligi="yardim" />);
    const baslik = await screen.findByRole('heading', { level: 2, name: 'Sık sorulan sorular' });
    const liste = baslik.parentElement?.querySelector('ol');
    expect(liste).not.toBeNull();
    const ogeler = within(liste as HTMLElement).getAllByRole('listitem');
    expect(ogeler.length).toBeGreaterThanOrEqual(5);
    ogeler.forEach((oge, sira) => {
      expect(oge.textContent).toContain(`${sira + 1}.`);
      expect(within(oge).getByRole('heading', { level: 3 })).toBeInTheDocument();
    });
  });

  it('iletişim yollarını mailto bağlantısı olarak çizer ve tek ana düğme vardır', async () => {
    const { container } = yardimCiz(<YardimSayfasi adresKimligi="yardim" />);
    const eylem = await screen.findByRole('link', { name: 'Muhasebeye e-posta yazın' });
    expect(eylem).toHaveAttribute('href', 'mailto:muhasebe@ornek.test');
    const mailtolar = container.querySelectorAll('a[href^="mailto:"]');
    expect(mailtolar).toHaveLength(3);
    expect(container.querySelectorAll('[data-katalog="ana-dugme"]')).toHaveLength(1);
    // Kişiyi backend söyler. Ekranda "adresler örnektir" notu yoktur.
    expect(screen.getByText('Bu konuya Elif Aksoy bakar.')).toBeInTheDocument();
    expect(screen.getByText('E-posta adresi: muhasebe@ornek.test')).toBeInTheDocument();
    expect(screen.queryByText('Bu iletişim adresleri örnektir.')).not.toBeInTheDocument();
  });

  it('adresi girilmemiş kişide bağlantı yerine backendin cümlesini gösterir', async () => {
    const girilmedi = 'Bu e-posta adresi henüz girilmedi. Adresi işletme sahibi girer.';
    sunucu.use(
      http.get('*/api/v1/yardim/kisiler', () =>
        HttpResponse.json({
          kisiler: [
            { rol: 'muhasebe', ad: null, eposta: null, ayarli: false, cumle: girilmedi },
            {
              rol: 'operasyon',
              ad: null,
              eposta: 'destek@segika.ornek.test',
              ayarli: true,
              cumle: 'Bu konuya operasyon ekibi bakar.',
            },
            { rol: 'sahip', ad: null, eposta: null, ayarli: false, cumle: girilmedi },
          ],
        }),
      ),
    );
    const { container } = yardimCiz(<YardimSayfasi adresKimligi="yardim" />);
    const eylem = await screen.findByRole('link', { name: 'Operasyona e-posta yazın' });
    expect(eylem).toHaveAttribute('href', 'mailto:destek@segika.ornek.test');
    // Boş `mailto:` bağlantısı çizilmez. Ana düğme adresi olan ilk kişidedir.
    expect(container.querySelectorAll('a[href^="mailto:"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-katalog="ana-dugme"]')).toHaveLength(1);
    expect(eylem.closest('[data-katalog="ana-dugme"]')).not.toBeNull();
    expect(screen.getAllByText(girilmedi)).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'Muhasebeye e-posta yazın' })).toBeNull();
    expect(screen.queryByText(/E-posta adresi: $/)).toBeNull();
  });

  it('kişiler okunamazsa hatayı ve yeniden deneme düğmesini gösterir, sorular kalır', async () => {
    sunucu.use(
      http.get('*/api/v1/yardim/kisiler', () =>
        HttpResponse.json({ kod: 'sunucu', mesaj: 'Kişiler şu an okunamıyor.' }, { status: 500 }),
      ),
    );
    const { container } = yardimCiz(<YardimSayfasi adresKimligi="yardim" />);
    expect(await screen.findByText('İletişim kişileri alınamadı.')).toBeInTheDocument();
    expect(screen.getByText('Kişiler şu an okunamıyor.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tekrar deneyin' })).toBeInTheDocument();
    expect(container.querySelectorAll('a[href^="mailto:"]')).toHaveLength(0);
    expect(screen.getByRole('heading', { level: 2, name: 'Sık sorulan sorular' })).toBeVisible();
  });

  it('Ödemelerim sorusunda sayfa bağlantısı vardır', async () => {
    yardimCiz(<YardimSayfasi adresKimligi="yardim" />);
    const baglanti = await screen.findByRole('link', { name: /Ödemelerim/ });
    expect(baglanti).toHaveAttribute('href', '/odemeler');
  });

  it.each(ROLLER)('%s rolü aynı yardımı görür', async (rol) => {
    yardimCiz(<YardimSayfasi adresKimligi="yardim" />, { oturum: oturum(rol) });
    expect(await screen.findByRole('heading', { level: 1, name: 'Yardım' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Kime sorabilirsiniz' })).toBeVisible();
  });
});
