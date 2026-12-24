import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { KapsamCubugu, type KapsamParcasi } from '@/katalog/KapsamCubugu';

const PARCALAR: KapsamParcasi[] = [
  { anahtar: 'ekran', tur: 'ekran', etiket: 'Ödeme talepleri' },
  { anahtar: 'kabuk-ay', tur: 'ay', etiket: 'Kasım 2026' },
  { anahtar: 'durum', tur: 'suzgec', etiket: 'Durum: Onay bekliyor', kaldirilabilir: true },
];

describe('KapsamCubugu', () => {
  it('parçaları bir liste olarak çizer', () => {
    render(<KapsamCubugu parcalar={PARCALAR} kaldir={() => undefined} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Kasım 2026')).toBeInTheDocument();
  });

  it('yalnız kaldırılabilir parçaya kaldırma düğmesi koyar', () => {
    render(<KapsamCubugu parcalar={PARCALAR} kaldir={() => undefined} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('kaldırma düğmesi parçayla kaldir işlevini çağırır', () => {
    const kaldir = vi.fn();
    render(<KapsamCubugu parcalar={PARCALAR} kaldir={kaldir} />);
    fireEvent.click(screen.getByRole('button'));
    expect(kaldir).toHaveBeenCalledWith(PARCALAR[2]);
  });

  it('parça yoksa hiçbir şey çizmez', () => {
    const { container } = render(<KapsamCubugu parcalar={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('yoğun biçimde ekran adını ikinci kez çizmez ama listede tutar', () => {
    render(<KapsamCubugu parcalar={PARCALAR} kaldir={() => undefined} yogun />);
    const ogeler = screen.getAllByRole('listitem');
    expect(ogeler).toHaveLength(3);
    expect(ogeler[0]).toHaveAttribute('data-gorunmez');
    expect(ogeler[1]).not.toHaveAttribute('data-gorunmez');
    // Kaldırma düğmesi yoğun biçimde de vardır.
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('yoğun biçimde tek parça ekran adıysa ad görünür kalır', () => {
    render(<KapsamCubugu parcalar={PARCALAR.slice(0, 1)} yogun />);
    expect(screen.getByRole('listitem')).not.toHaveAttribute('data-gorunmez');
  });
});
