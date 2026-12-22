import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TarihMetni } from './TarihMetni';

describe('TarihMetni', () => {
  it('tarihi gün, ay adı, yıl ve gün adıyla yazar', () => {
    render(<TarihMetni deger="2026-11-30" />);
    const ogeler = screen.getByText('30 Kasım 2026 Pazartesi');
    expect(ogeler.tagName).toBe('TIME');
    expect(ogeler).toHaveAttribute('datetime', '2026-11-30');
  });

  it('gunu verilince cümle içi biçimi kullanır', () => {
    render(<TarihMetni deger="2026-11-12" gunu />);
    expect(screen.getByText('12 Kasım 2026 Perşembe günü')).toBeInTheDocument();
  });
});
