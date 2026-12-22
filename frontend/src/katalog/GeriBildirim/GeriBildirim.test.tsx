import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { GeriBildirim } from '@/katalog/GeriBildirim';
import { ORNEK_METINLER } from './GeriBildirim.ornek';

describe('GeriBildirim', () => {
  it('değeri hemen gönderir ve sessiz bir cümle yazar', async () => {
    const gonder = vi.fn(() => Promise.resolve());
    render(<GeriBildirim metinler={ORNEK_METINLER} gonder={gonder} />);
    await userEvent.click(screen.getByRole('button', { name: 'Faydalı' }));
    expect(gonder).toHaveBeenCalledWith('iyi', undefined);
    expect(screen.getByRole('button', { name: 'Faydalı' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(ORNEK_METINLER.alindi);
  });

  it('"Faydalı değil" seçilince kısa nedeni de gönderir', async () => {
    const gonder = vi.fn(() => Promise.resolve());
    render(<GeriBildirim metinler={ORNEK_METINLER} gonder={gonder} />);
    await userEvent.click(screen.getByRole('button', { name: 'Faydalı değil' }));
    await userEvent.type(screen.getByLabelText(ORNEK_METINLER.nedenEtiketi), 'Tarih yanlış');
    await userEvent.click(screen.getByRole('button', { name: 'Nedeni gönderin' }));
    expect(gonder).toHaveBeenLastCalledWith('kotu', 'Tarih yanlış');
  });
});
