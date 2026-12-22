import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { asistanIleCiz } from '../test/ciz';
import { AsistanKartlari } from './AsistanKartlari';

/**
 * Kabul cümlesi: Onaylı kart X Cards ile kaynak ve zamanıyla çizilir.
 * Onaylı listede olmayan kart çizilmez. Ekranda yalnız bir bilgi notu görünür.
 */
const ortak = {
  kaynak: { baslik: 'Senaryo S-0001', adres: '/yonetim/senaryolar/S-0001' },
  zaman: '2026-11-18',
};

describe('AsistanKartlari', () => {
  it('onaylı kartı kaynak ve zamanla çizer', async () => {
    asistanIleCiz(
      <AsistanKartlari
        onek="t1"
        kartlar={[
          {
            katalogKimligi: 'karar',
            veri: {
              ...ortak,
              baslik: 'Kadrolu uzman için kural taslağı',
              alanlar: {
                aciklama: 'Taslak sürüm 1 kurallarından başlar.',
                durum: 'taslak',
                adres: '/yonetim/turler/kadrolu-uzman/kurallar/1',
                eylem_metni: 'Kuralı inceleyin',
              },
            },
          },
        ]}
      />,
    );
    const kart = await screen.findByRole('article', { name: 'Kadrolu uzman için kural taslağı' });
    expect(kart).toHaveTextContent('Taslak');
    expect(kart).toHaveTextContent('Senaryo S-0001');
    expect(kart).toHaveTextContent('18 Kasım 2026 Çarşamba');
    expect(screen.getByRole('link', { name: 'Kuralı inceleyin' })).toHaveAttribute(
      'href',
      '/yonetim/turler/kadrolu-uzman/kurallar/1',
    );
  });

  it('onaylı olmayan kartı çizmez', async () => {
    asistanIleCiz(
      <AsistanKartlari
        onek="t2"
        kartlar={[
          {
            katalogKimligi: 'serbest-html',
            veri: { ...ortak, baslik: 'Kötü kart', alanlar: { html: '<b>x</b>' } },
          },
        ]}
      />,
    );
    expect(
      await screen.findByText(
        'Bir kart gösterilemedi. Kart onaylı listede yok ya da verisi eksik.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('article')).not.toBeInTheDocument();
    expect(screen.queryByText('Kötü kart')).not.toBeInTheDocument();
  });
});
