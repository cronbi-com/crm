import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AyMetni } from './AyMetni';

describe('AyMetni', () => {
  it('ayı ay adı ve yılla yazar', () => {
    render(<AyMetni deger="2026-11" />);
    const oge = screen.getByText('Kasım 2026');
    expect(oge.tagName).toBe('TIME');
    expect(oge).toHaveAttribute('datetime', '2026-11');
  });
});
