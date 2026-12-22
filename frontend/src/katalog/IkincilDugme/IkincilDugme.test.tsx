import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { IkincilDugme } from '@/katalog/IkincilDugme';

describe('IkincilDugme', () => {
  it('birincil olmayan antd düğmesi çizer', () => {
    render(<IkincilDugme>Bağlantıyı kopyalayın</IkincilDugme>);
    const dugme = screen.getByRole('button', { name: 'Bağlantıyı kopyalayın' });
    expect(dugme).not.toHaveClass('ant-btn-primary');
    expect(dugme.getAttribute('data-katalog')).toBe('ikincil-dugme');
  });

  it('tıklamayı iletir', async () => {
    const tik = vi.fn();
    render(<IkincilDugme onClick={tik}>Tekrar deneyin</IkincilDugme>);
    await userEvent.click(screen.getByRole('button', { name: 'Tekrar deneyin' }));
    expect(tik).toHaveBeenCalledTimes(1);
  });
});
