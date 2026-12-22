import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AnaDugme } from '@/katalog/AnaDugme';

describe('AnaDugme', () => {
  it('birincil antd düğmesi çizer', () => {
    render(<AnaDugme>Kararları görün</AnaDugme>);
    const dugme = screen.getByRole('button', { name: 'Kararları görün' });
    expect(dugme).toHaveClass('ant-btn-primary');
    expect(dugme.getAttribute('data-katalog')).toBe('ana-dugme');
  });

  it('tıklamayı iletir ve ek sınıfı korur', async () => {
    const tik = vi.fn();
    render(
      <AnaDugme onClick={tik} className="ek">
        Ayı kapatın
      </AnaDugme>,
    );
    const dugme = screen.getByRole('button', { name: 'Ayı kapatın' });
    expect(dugme).toHaveClass('ek');
    await userEvent.click(dugme);
    expect(tik).toHaveBeenCalledTimes(1);
  });
});
