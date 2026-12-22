import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { HataDurumu } from '@/katalog/HataDurumu';

describe('HataDurumu', () => {
  it('varsayılan başlığı ve açıklamayı çeviriden alır', () => {
    render(<HataDurumu />);
    expect(screen.getByRole('heading', { name: 'Bu bilgi şu an açılmadı.' })).toBeInTheDocument();
    expect(screen.getByText('Bir sorun oldu. Biraz sonra yeniden deneyin.')).toBeInTheDocument();
  });

  it('verilen başlığı kullanır', () => {
    render(<HataDurumu baslik="Hakediş açılmadı." />);
    expect(screen.getByRole('heading', { name: 'Hakediş açılmadı.' })).toBeInTheDocument();
  });

  it('tekrar dene düğmesine basınca işlevi çağırır', async () => {
    const tekrarDene = vi.fn();
    render(<HataDurumu tekrarDene={tekrarDene} />);
    await userEvent.click(screen.getByRole('button', { name: 'Tekrar deneyin' }));
    expect(tekrarDene).toHaveBeenCalledTimes(1);
  });

  it('işlev yoksa düğme çizmez', () => {
    render(<HataDurumu />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
