import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AiKarakteri } from '@/katalog/AiKarakteri';

describe('AiKarakteri', () => {
  it('süstür: ekran okuyucu görmez ve odak almaz', () => {
    const { container } = render(<AiKarakteri />);
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('svg')).toHaveAttribute('focusable', 'false');
    expect(container.querySelector('button, a, [tabindex]')).toBeNull();
  });

  it('boyutu ve bakış yönünü taşır', () => {
    const { container } = render(<AiKarakteri boyut="kucuk" bakis="asagi" bakiyor />);
    expect(container.firstElementChild).toHaveAttribute('data-boyut', 'kucuk');
    const yuz = container.querySelector('svg');
    expect(yuz).toHaveAttribute('data-bakis', 'asagi');
    expect(yuz).toHaveAttribute('data-bakiyor');
  });

  it('küçük karakter kendiliğinden hareket etmez', () => {
    const { container } = render(<AiKarakteri boyut="kucuk" />);
    expect(container.firstElementChild).not.toHaveAttribute('data-hareket');
  });
});
