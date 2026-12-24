import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AI_EYLEMLERI_AC_OLAYI, AI_EYLEMLERI_DURUM_OLAYI } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';

const AI = { nesne: { tur: 'karar', kimlik: 'K-0002' }, konu: 'Prim kararı' } as const;
const AD = 'Yapay zekâ eylemleri: Prim kararı';

describe('AiDugmesi', () => {
  const dinleyiciler: ((olay: Event) => void)[] = [];
  const dinle = (islev: (olay: Event) => void) => {
    dinleyiciler.push(islev);
    window.addEventListener(AI_EYLEMLERI_AC_OLAYI, islev);
  };
  afterEach(() => {
    for (const islev of dinleyiciler.splice(0))
      window.removeEventListener(AI_EYLEMLERI_AC_OLAYI, islev);
  });

  it('basınca eylem çubuğunu ister ve satırın kendi tıklamasını çalıştırmaz', async () => {
    const istek = vi.fn();
    const satir = vi.fn();
    dinle(istek);
    render(
      <div onClick={satir}>
        <AiDugmesi ai={AI} />
      </div>,
    );
    await userEvent.click(screen.getByRole('button', { name: AD }));
    expect(istek).toHaveBeenCalledTimes(1);
    expect(satir).not.toHaveBeenCalled();
  });

  it('klavyede Enter ile çalışır', async () => {
    const istek = vi.fn();
    dinle(istek);
    render(<AiDugmesi ai={AI} />);
    await userEvent.tab();
    expect(screen.getByRole('button', { name: AD })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(istek).toHaveBeenCalledTimes(1);
  });

  it('açık durumunu yalnız kendi olayından alır', () => {
    render(<AiDugmesi ai={AI} />);
    const dugme = screen.getByRole('button', { name: AD });
    const bildir = (hedef: HTMLElement) =>
      act(() => {
        window.dispatchEvent(
          new CustomEvent(AI_EYLEMLERI_DURUM_OLAYI, { detail: { dugme: hedef, acik: true } }),
        );
      });
    bildir(document.createElement('button'));
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    bildir(dugme);
    expect(dugme).toHaveAttribute('aria-expanded', 'true');
  });

  it('kaydı olmayan ya da kapalı alanda çizilmez', () => {
    render(
      <>
        <AiDugmesi ai={{}} />
        <AiDugmesi ai={{ ...AI, kapali: true }} />
      </>,
    );
    expect(screen.queryByRole('button')).toBeNull();
  });
});
