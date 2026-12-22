import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { KararKarti } from './KararKarti';

describe('KararKarti', () => {
  it('başlığı, açıklamayı ve son tarihi cümleyle gösterir', () => {
    render(
      <KararKarti
        baslik="Ödeme talebini onaylayın"
        aciklama="Ayşe Demir kasım ayı hakedişini istedi."
        tutarCumlesi="Ayşe Demir'e 6.620 ₺ ödenecek."
        sonTarih="2026-11-30"
      />,
    );
    expect(
      screen.getByRole('heading', { level: 2, name: 'Ödeme talebini onaylayın' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Ayşe Demir kasım ayı hakedişini istedi.')).toBeInTheDocument();
    expect(screen.getByText("Ayşe Demir'e 6.620 ₺ ödenecek.")).toBeInTheDocument();
    const zaman = screen.getByText('30 Kasım 2026 Pazartesi günü');
    expect(zaman.tagName).toBe('TIME');
    expect(zaman.closest('p')).toHaveTextContent(
      'Bu kararı en geç 30 Kasım 2026 Pazartesi günü verin.',
    );
  });

  it('başlık seviyesini ve eylem yuvasını kullanır', () => {
    render(
      <KararKarti
        seviye={3}
        baslik="Kural taslağını inceleyin"
        aciklama="Yeni oran taslağı hazır."
        eylem={<button type="button">Taslağı açın</button>}
      />,
    );
    expect(screen.getByRole('heading', { level: 3 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Taslağı açın' })).toBeInTheDocument();
  });

  it('durumu yazıyla gösterir', () => {
    render(<KararKarti baslik="Faturayı bekleyin" aciklama="Fatura gelmedi." durum="gecikti" />);
    expect(screen.getByText('Süresi geçti')).toBeInTheDocument();
  });

  it('neden cümlesini gösterir ve kartı başlığıyla adlandırır', () => {
    render(
      <KararKarti
        baslik="Ödeme onayı"
        aciklama="Ekim ödemesi onay bekliyor."
        neden="Belge geldi. Muhasebe tutarı denetledi."
        baslikKimligi="karar-K-1"
      />,
    );
    expect(screen.getByText('Belge geldi. Muhasebe tutarı denetledi.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ödeme onayı' })).toHaveAttribute('id', 'karar-K-1');
    expect(screen.getByRole('article', { name: 'Ödeme onayı' })).toBeInTheDocument();
  });

  it('kimlik verilmezse başlığa kendi kimliğini verir', () => {
    render(<KararKarti baslik="Ödeme onayı" aciklama="Açıklama." />);
    expect(screen.getByRole('heading', { name: 'Ödeme onayı' }).id).not.toBe('');
    expect(screen.getByRole('article', { name: 'Ödeme onayı' })).toBeInTheDocument();
  });
});
