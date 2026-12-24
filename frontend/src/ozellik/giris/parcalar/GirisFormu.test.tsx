import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { GirisFormu } from './GirisFormu';

function doldurVeGonder(ad: string) {
  const gonder = vi.fn();
  render(<GirisFormu gonder={gonder} gonderiliyor={false} />);
  fireEvent.change(screen.getByLabelText('E-posta'), { target: { value: ad } });
  fireEvent.change(screen.getByLabelText('Parola'), { target: { value: 'deneme' } });
  fireEvent.click(screen.getByRole('button', { name: 'Giriş yapın' }));
  return gonder;
}

describe('GirisFormu', () => {
  it.each(['Administrator', ' administrator ', 'ad@ornek.test'])(
    '"%s" adıyla form gönderilir',
    async (ad) => {
      const gonder = doldurVeGonder(ad);
      await waitFor(() => expect(gonder).toHaveBeenCalledTimes(1));
      expect(gonder).toHaveBeenCalledWith({ eposta: ad, parola: 'deneme' });
    },
  );

  it('e-posta olmayan başka bir ad kabul edilmez', async () => {
    const gonder = doldurVeGonder('murat');
    expect(await screen.findByText(/E-posta adresi doğru yazılmamış/)).toBeInTheDocument();
    expect(gonder).not.toHaveBeenCalled();
  });

  it('tarayıcının kendi e-posta denetimi yönetici adını engellemez', () => {
    render(<GirisFormu gonder={vi.fn()} gonderiliyor={false} />);
    const kutu = screen.getByLabelText('E-posta');
    expect(kutu).toHaveAttribute('type', 'text');
    // Telefonda e-posta klavyesi yine açılır.
    expect(kutu).toHaveAttribute('inputmode', 'email');
  });
});
