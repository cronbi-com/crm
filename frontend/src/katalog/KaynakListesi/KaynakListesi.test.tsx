import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { KaynakListesi } from '@/katalog/KaynakListesi';
import { yonlendiriciIleCiz } from '@/test/cizim';

describe('KaynakListesi', () => {
  it('yalnız uygulama içi kaynakları bağlantı olarak gösterir', async () => {
    yonlendiriciIleCiz(
      <KaynakListesi
        baslik="Kaynaklar"
        kaynaklar={[
          { baslik: 'Kasım 2026', adres: '/hakedis/2026-11' },
          { baslik: 'Dış site', adres: '//ornek.test' },
        ]}
      />,
    );
    expect(await screen.findByRole('link', { name: 'Kasım 2026' })).toHaveAttribute(
      'href',
      '/hakedis/2026-11',
    );
    expect(screen.queryByRole('link', { name: 'Dış site' })).toBeNull();
  });
});
