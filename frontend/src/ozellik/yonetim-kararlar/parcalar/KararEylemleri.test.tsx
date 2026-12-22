import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { yonlendiriciIleCiz } from '@/test/cizim';
import type { KararKartVerisi } from '../useKararlar';
import { KararEylemleri } from './KararEylemleri';

/** Kabul cümlesi: Her kartın düğmeleri hangi karara ait olduğunu ekran okuyucuya söyler. */
const karar: KararKartVerisi = {
  no: 'K-1',
  tur: 'odeme_talebi',
  baslik: 'Ödeme onayı',
  aciklama: 'Ekim ödemesi onay bekliyor.',
  neden: 'Belge geldi.',
  gecikti: false,
  kartDurumu: 'bekliyor',
  eylem: 'sec',
  baglanti: { to: '/yonetim/odemeler', search: {} },
  ai: { nesne: { tur: 'karar', kimlik: 'K-1' }, konu: 'Ödeme onayı' },
  etkiAi: { nesne: { tur: 'karar', kimlik: 'K-1' }, konu: 'Ödeme onayı' },
};

describe('KararEylemleri', () => {
  it('düğmeleri kartın başlığıyla tanımlar', async () => {
    yonlendiriciIleCiz(
      <KararEylemleri karar={karar} secimiAc={vi.fn()} baslikKimligi="karar-K-1" />,
    );
    const dugmeler = await screen.findAllByRole('button');
    expect(dugmeler.length).toBeGreaterThan(0);
    for (const dugme of dugmeler) {
      expect(dugme).toHaveAttribute('aria-describedby', 'karar-K-1');
    }
  });
});
