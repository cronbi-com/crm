import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AiEylemleri } from '@/katalog/AiEylemleri';

describe('AiEylemleri', () => {
  it('yalnız işlevi verilen eylemleri çizer', async () => {
    const aciklayin = vi.fn();
    render(<AiEylemleri konu="Prim kararı" aciklayin={aciklayin} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: /^Açıklayın/ }));
    expect(aciklayin).toHaveBeenCalledTimes(1);
  });

  it('sunucunun kapattığı eylem çalışmaz ve nedenini söyler', async () => {
    const taslakHazirlayin = vi.fn();
    render(
      <AiEylemleri
        konu="Prim kararı"
        taslakHazirlayin={taslakHazirlayin}
        ai={{ yasakEylemler: [{ eylem: 'taslak', neden: 'Bu karar kapandı.' }] }}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: /Bu karar kapandı\.$/ }));
    expect(taslakHazirlayin).not.toHaveBeenCalled();
  });

  it('eylem yoksa hiçbir şey çizmez', () => {
    const { container } = render(<AiEylemleri konu="Prim kararı" />);
    expect(container).toBeEmptyDOMElement();
  });
});
