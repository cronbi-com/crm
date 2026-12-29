import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DurumEtiketi, type EtiketDurumu } from '@/katalog/DurumEtiketi';

const beklenen: Record<EtiketDurumu, string> = {
  bekliyor: 'Bekliyor',
  odendi: 'Ödendi',
  iptal: 'İptal edildi',
  taslak: 'Taslak',
  onayli: 'Onaylandı',
  'on-kapanis': 'Ön kapanış',
  acik: 'Açık',
  kapandi: 'Kapandı',
  uyari: 'Dikkat edin',
  'bagli-degil': 'Bağlı değil',
  kurulmadi: 'Kurulmadı',
  kayit: 'Kayıt',
};

describe('DurumEtiketi', () => {
  it.each(Object.entries(beklenen))('%s durumunu sözle ve ikonla gösterir', (durum, metin) => {
    const { container } = render(<DurumEtiketi durum={durum as EtiketDurumu} />);
    expect(screen.getByText(metin)).toBeInTheDocument();
    expect(container.querySelector('.anticon')).not.toBeNull();
    expect(container.firstElementChild).toHaveAttribute('data-durum', durum);
  });

  it('verilen metni kullanır', () => {
    render(<DurumEtiketi durum="bekliyor" metin="Onay bekliyor" />);
    expect(screen.getByText('Onay bekliyor')).toBeInTheDocument();
  });

  it('ikon ekran okuyucudan gizlenir', () => {
    const { container } = render(<DurumEtiketi durum="odendi" />);
    expect(container.querySelector('.anticon')).toHaveAttribute('aria-hidden', 'true');
  });

  it('bağlı olmayan ve kurulmayan bağlantı kendi ikonuyla görünür', () => {
    const ikon = (durum: EtiketDurumu) =>
      render(<DurumEtiketi durum={durum} />)
        .container.querySelector('.anticon svg')
        ?.getAttribute('data-icon');
    // Saat beklemeyi, kalem taslağı anlatır. Bağlantı durumları bu ikonları kullanmaz.
    expect([ikon('bagli-degil'), ikon('kurulmadi')]).toEqual(['disconnect', 'minus-circle']);
    expect(ikon('kayit')).toBe('file-text');
  });

  it('ön kapanış bekliyor durumundan ayrı bir ikonla görünür', () => {
    const { container: bekliyor } = render(<DurumEtiketi durum="bekliyor" />);
    const { container: onKapanis } = render(<DurumEtiketi durum="on-kapanis" />);
    const ikon = (k: HTMLElement) => k.querySelector('.anticon')?.getAttribute('aria-label');
    expect(ikon(onKapanis)).not.toBe(ikon(bekliyor));
  });
});
