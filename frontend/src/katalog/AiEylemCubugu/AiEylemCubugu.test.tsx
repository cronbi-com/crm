import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AiEylemCubugu } from '@/katalog/AiEylemCubugu';

const KONU = 'Prim kararı';

describe('AiEylemCubugu', () => {
  it('seçilen eylemi çağırana bildirir', async () => {
    const sec = vi.fn();
    render(<AiEylemCubugu uclu eylemler={['acikla', 'sor', 'rapor']} konu={KONU} sec={sec} />);
    await userEvent.click(screen.getByRole('button', { name: /^Rapor oluşturun/ }));
    expect(sec).toHaveBeenCalledWith('rapor');
  });

  it('kapalı eylem nedenini söyler ve çalışmaz', async () => {
    const sec = vi.fn();
    render(
      <AiEylemCubugu
        uclu
        bicim="sayfa"
        eylemler={['acikla']}
        yasakEylemler={[{ eylem: 'rapor', neden: 'Bu karar için rapor yok.' }]}
        konu={KONU}
        sec={sec}
      />,
    );
    const rapor = screen.getByRole('button', {
      name: /^Rapor oluşturun.*Bu karar için rapor yok\.$/,
    });
    expect(rapor).toHaveAttribute('aria-disabled', 'true');
    await userEvent.click(rapor);
    // Kaydın sunmadığı soru eylemi de kapalıdır ve nedenini söyler.
    await userEvent.click(screen.getByRole('button', { name: /Bu kayıt asistana sorulamaz\.$/ }));
    expect(sec).not.toHaveBeenCalled();
  });

  it('ok tuşları, Home ve End odağı taşır. Escape vazgeçer', async () => {
    const vazgec = vi.fn();
    render(
      <AiEylemCubugu
        uclu
        eylemler={['acikla', 'sor', 'rapor']}
        konu={KONU}
        sec={vi.fn()}
        vazgec={vazgec}
      />,
    );
    const [ilk, ikinci, son] = screen.getAllByRole('button');
    await userEvent.tab();
    expect(ilk).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(ikinci).toHaveFocus();
    await userEvent.keyboard('{End}');
    expect(son).toHaveFocus();
    await userEvent.keyboard('{ArrowRight}');
    expect(ilk).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(vazgec).toHaveBeenCalledTimes(1);
  });
});
