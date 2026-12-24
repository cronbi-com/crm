import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CevapMetni } from './CevapMetni';

describe('CevapMetni', () => {
  it('paragrafları ve tireli satırları ayrı parçalar olarak çizer', () => {
    const { container } = render(
      <CevapMetni metin={'Kasım öne geçti.\n\n- Birinci satır\n- İkinci satır\n\nYarın arayın.'} />,
    );
    expect([...container.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      'Kasım öne geçti.',
      'Yarın arayın.',
    ]);
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      'Birinci satır',
      'İkinci satır',
    ]);
  });

  it('cümlenin hemen altından başlayan listeyi de tanır', () => {
    render(<CevapMetni metin={'Üç iş var:\n- Arayın\n- Yazın'} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.getByText('Üç iş var:')).toBeInTheDocument();
  });

  it('tutarı ve para işaretini satır sonunda ayırmaz', () => {
    const { container } = render(<CevapMetni metin="Şirkete 2.616.543,78 ₺ kalıyor." />);
    expect(container.textContent).toBe('Şirkete 2.616.543,78\u00a0₺ kalıyor.');
  });

  it('eksi tutarı liste saymaz', () => {
    render(<CevapMetni metin="-250,00 ₺ fark var." />);
    expect(screen.queryByRole('listitem')).toBeNull();
  });
});
