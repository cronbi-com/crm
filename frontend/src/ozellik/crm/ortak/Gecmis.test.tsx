/** Kabul cümlesi: Uzun geçmişte önce son 5 olay görünür. Kullanıcı eskileri düğmeyle açar, yerini kaybetmez. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { yonlendiriciIleCiz } from '@/test/cizim';
import type { Hareket } from '../sorgular';
import { Gecmis } from './KayitSayfasi';

const olaylar = (sayi: number): Hareket[] =>
  Array.from(
    { length: sayi },
    (_, i) =>
      ({
        kod: `HRK-${String(i + 1)}`,
        tur: 'not',
        cumle: `${String(i + 1)}. olay`,
        ozet: null,
        tarih: '2026-11-18',
        kayit_adi: 'Akın Mobilya',
      }) as Hareket,
  );

describe('Gecmis', () => {
  it('önce 5 olay çizer, düğmeden sonra odak yeni gelen ilk olaydadır', async () => {
    yonlendiriciIleCiz(<Gecmis hareketler={olaylar(30)} />);
    const bolum = await screen.findByRole('region', { name: 'Geçmiş' });
    expect(within(bolum).getAllByText(/^\d+\. olay$/)).toHaveLength(5);
    expect(bolum).toHaveTextContent('30 olayın 5 tanesi görünüyor.');
    await userEvent.click(within(bolum).getByRole('button', { name: 'Daha fazla gösterin' }));
    expect(within(bolum).getAllByText(/^\d+\. olay$/)).toHaveLength(25);
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-kod', 'HRK-6'));
    // Son sayfada düğme kalkar. Odak yine yeni olaydadır, sayfanın başına düşmez.
    await userEvent.click(within(bolum).getByRole('button', { name: 'Daha fazla gösterin' }));
    expect(within(bolum).getAllByText(/^\d+\. olay$/)).toHaveLength(30);
    await waitFor(() => expect(document.activeElement).toHaveAttribute('data-kod', 'HRK-26'));
    expect(within(bolum).queryByRole('button')).toBeNull();
  });

  it('kısa geçmişte düğme ve sayaç yoktur', async () => {
    yonlendiriciIleCiz(<Gecmis hareketler={olaylar(5)} />);
    const bolum = await screen.findByRole('region', { name: 'Geçmiş' });
    expect(within(bolum).getAllByText(/^\d+\. olay$/)).toHaveLength(5);
    expect(within(bolum).queryByRole('button')).toBeNull();
    expect(bolum).not.toHaveTextContent('görünüyor');
  });
});
