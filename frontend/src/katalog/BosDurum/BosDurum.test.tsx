import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { BosDurum } from '@/katalog/BosDurum';

describe('BosDurum', () => {
  it('başlığı ve açıklamayı gösterir', () => {
    render(<BosDurum baslik="Bu ay hareket yok." aciklama="Yeni ödeme gelince burada görünür." />);
    expect(screen.getByRole('heading', { name: 'Bu ay hareket yok.' })).toBeInTheDocument();
    expect(screen.getByText('Yeni ödeme gelince burada görünür.')).toBeInTheDocument();
  });

  it('eylem yuvasını çizer', () => {
    render(<BosDurum baslik="Liste boş." eylem={<button type="button">Ortak ekleyin</button>} />);
    expect(screen.getByRole('button', { name: 'Ortak ekleyin' })).toBeInTheDocument();
  });
});
