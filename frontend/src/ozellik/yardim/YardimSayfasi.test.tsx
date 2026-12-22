import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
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
    expect(screen.getByText('Bu iletişim adresleri örnektir.')).toBeInTheDocument();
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
