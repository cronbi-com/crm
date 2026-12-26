import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { SecimDugmesi } from '@/katalog/SecimDugmesi';

it('liste açtığını okla ve ekran okuyucuya söyler', async () => {
  const tik = vi.fn();
  render(<SecimDugmesi onClick={tik}>Durum seçin</SecimDugmesi>);
  const dugme = screen.getByRole('button', { name: 'Durum seçin' });
  expect(dugme).toHaveAttribute('aria-haspopup', 'dialog');
  expect(dugme.querySelector('svg')).not.toBeNull();
  await userEvent.click(dugme);
  expect(tik).toHaveBeenCalledTimes(1);
});
