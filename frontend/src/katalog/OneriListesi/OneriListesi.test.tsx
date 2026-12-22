import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { OneriListesi } from '@/katalog/OneriListesi';

describe('OneriListesi', () => {
  const oneriler = [
    {
      kimlik: 'a',
      metin: 'Faturanızı yükleyin.',
      neden: 'Ödeme faturayla yapılır.',
      tur: 'git' as const,
    },
    { kimlik: 'b', metin: 'Ödemem ne zaman?' },
  ];

  it('her öneriyi nedeniyle birlikte düğme olarak gösterir', () => {
    render(<OneriListesi etiket="Sonraki adımlar" oneriler={oneriler} sec={() => {}} />);
    expect(screen.getByRole('group', { name: 'Sonraki adımlar' })).toBeVisible();
    expect(screen.getByRole('button', { name: /Faturanızı yükleyin/ })).toHaveTextContent(
      'Ödeme faturayla yapılır.',
    );
  });

  it('klavyeyle seçilen öneriyi bildirir', async () => {
    const sec = vi.fn();
    render(<OneriListesi etiket="Sonraki adımlar" oneriler={oneriler} sec={sec} />);
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(sec).toHaveBeenCalledWith(oneriler[0]);
  });
});
