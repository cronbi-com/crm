import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AciklamaPaneli } from '@/katalog/AciklamaPaneli';

const KAYNAKLAR = [
  { kimlik: '1', baslik: 'Kasım 2026 hakedişi', adres: '/hakedis/2026-11' },
  { kimlik: '2', baslik: 'Hakediş kuralı', adres: null },
];

describe('AciklamaPaneli', () => {
  it('özeti, adımları ve kaynakları gösterir', async () => {
    render(
      <AciklamaPaneli
        acik
        kapat={vi.fn()}
        konu="Kasım 2026 hakedişi"
        durum="hazir"
        ozetCumlesi="Bu ay 100 ₺ kazandınız."
        adimlar={[{ blok: 'sonuc', aciklama: 'Oranınız %10 oldu.' }]}
        kaynaklar={KAYNAKLAR}
      />,
    );
    expect(await screen.findByText('Bu ay 100 ₺ kazandınız.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent('Oranınız %10 oldu.');
    expect(screen.getByRole('link', { name: 'Kasım 2026 hakedişi' })).toBeInTheDocument();
    // Kullanıcının açamadığı kaynak bağlantı olmaz.
    expect(screen.queryByRole('link', { name: 'Hakediş kuralı' })).not.toBeInTheDocument();
    expect(screen.getByText('Hakediş kuralı')).toBeInTheDocument();
  });

  it('kaynağa basınca panel kapanır ve kaynak uygulama içinde açılır', async () => {
    const kapat = vi.fn();
    const kaynakSecildi = vi.fn();
    render(
      <AciklamaPaneli
        acik
        kapat={kapat}
        konu="Kasım 2026 hakedişi"
        durum="hazir"
        kaynaklar={KAYNAKLAR}
        kaynakSecildi={kaynakSecildi}
      />,
    );
    await userEvent.click(await screen.findByRole('link', { name: 'Kasım 2026 hakedişi' }));
    expect(kapat).toHaveBeenCalledTimes(1);
    expect(kaynakSecildi).toHaveBeenCalledWith('/hakedis/2026-11');
  });

  it('hata durumunda yeniden deneme düğmesi çalışır', async () => {
    const tekrarDene = vi.fn();
    render(<AciklamaPaneli acik kapat={vi.fn()} konu="Ay" durum="hata" tekrarDene={tekrarDene} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Tekrar deneyin' }));
    expect(tekrarDene).toHaveBeenCalledTimes(1);
  });
});
