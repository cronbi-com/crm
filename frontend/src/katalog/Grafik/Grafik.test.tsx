import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Grafik } from '@/katalog/Grafik';

const motor = vi.hoisted(() => ({ init: vi.fn(), dispose: vi.fn(), setOption: vi.fn() }));
vi.mock('./grafikMotoru', () => ({ echarts: { init: motor.init } }));

const SECENEK = { series: [{ type: 'bar', data: [2, 4] }] };

describe('Grafik', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    motor.init.mockReturnValue({
      setOption: motor.setOption,
      resize: vi.fn(),
      dispose: motor.dispose,
    });
  });

  it('özet cümlesini yazar ve çizimi ekran okuyucudan gizler', async () => {
    const { container } = render(<Grafik ozet="Kasım ayında 4 müşteri." secenek={SECENEK} />);
    expect(screen.getByRole('figure')).toHaveTextContent('Kasım ayında 4 müşteri.');
    await vi.waitFor(() => expect(motor.init).toHaveBeenCalledTimes(1));
    expect(container.querySelector('[data-hazir="evet"]')).toHaveAttribute('aria-hidden', 'true');
  });

  it('ekrandan kalkınca grafik motorunu bırakır', async () => {
    const { unmount } = render(<Grafik ozet="Özet." secenek={SECENEK} />);
    await vi.waitFor(() => expect(motor.setOption).toHaveBeenCalled());
    unmount();
    expect(motor.dispose).toHaveBeenCalledTimes(1);
  });
});
