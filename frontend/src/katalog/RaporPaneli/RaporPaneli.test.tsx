import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RaporPaneli } from '@/katalog/RaporPaneli';
import { ornekler } from './RaporPaneli.ornek';

describe('RaporPaneli', () => {
  it('özeti, nedeni ve sonucu gösterir', async () => {
    render(<>{ornekler.hazir?.()}</>);
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    // Aynı cümleyi ekran okuyucu da durum bildirimi olarak duyar.
    const ozet = 'Kasım 2026 ayında 3.310,30 ₺ hakediş kazandınız.';
    expect(screen.getByRole('status')).toHaveTextContent(ozet);
    expect(screen.getAllByText(ozet)).toHaveLength(2);
    expect(screen.getByText('Oranınız %15 oldu.')).toBeInTheDocument();
  });

  it('tablo sekmesi grafikle aynı veriyi gösterir', async () => {
    render(<>{ornekler.hazir?.()}</>);
    await userEvent.click(await screen.findByRole('tab', { name: /Tablo/ }));
    expect((await screen.findAllByText(/3\.310,30/)).length).toBeGreaterThan(1);
  });

  it('rapor yoksa sakin bir durum gösterir', async () => {
    render(<>{ornekler.yok?.()}</>);
    expect(
      await screen.findByRole('heading', { name: 'Bu kayıt için rapor henüz yok.' }),
    ).toBeInTheDocument();
  });

  it('hata durumunda yeniden deneme düğmesi çalışır', async () => {
    const tekrarDene = vi.fn();
    render(<RaporPaneli acik kapat={vi.fn()} konu="Ay" durum="hata" tekrarDene={tekrarDene} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Tekrar deneyin' }));
    expect(tekrarDene).toHaveBeenCalledTimes(1);
  });
});
