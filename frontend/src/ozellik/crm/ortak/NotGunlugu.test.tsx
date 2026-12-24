import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Not } from '../sorgular';
import { NotGunlugu } from './NotGunlugu';
import type { NotIslemi } from './useGorevIslemi';

const NOTLAR: Not[] = [
  {
    kod: 'NOT-0001',
    metin: 'Teklifi e-postayla gönderdim.',
    yazan_adi: 'Seda Özdemir',
    siz: false,
    tarih: '2026-11-10',
  },
  {
    kod: 'NOT-0002',
    metin: 'Müşteri aradı.',
    yazan_adi: 'Deniz Kaya',
    siz: true,
    tarih: '2026-11-11',
  },
  {
    kod: 'NOT-0003',
    metin: 'Fiyatı sordu.',
    yazan_adi: 'Seda Özdemir',
    siz: false,
    tarih: '2026-11-12',
  },
];

function islem(ek: Partial<NotIslemi> = {}): NotIslemi {
  return {
    yazabilir: true,
    taslak: '',
    taslakDegistir: vi.fn(),
    kaydet: vi.fn(),
    kaydediyor: false,
    sonuc: null,
    hata: null,
    ...ek,
  };
}

describe('NotGunlugu', () => {
  it('her notu ayrı bir liste öğesi olarak çizer ve not sayısını cümleyle söyler', () => {
    render(<NotGunlugu notlar={NOTLAR} islem={islem()} />);
    const liste = within(screen.getByRole('log', { name: 'Not günlüğü' })).getByRole('list', {
      name: 'Notlar',
    });
    expect(within(liste).getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('Bu kayıtta 3 not var.')).toBeInTheDocument();
  });

  it('her notta yazan kişinin adını açıkça gösterir', () => {
    render(<NotGunlugu notlar={NOTLAR} islem={islem()} />);
    const ogeler = screen.getAllByRole('listitem');
    expect(within(ogeler[0]).getByText('Seda Özdemir')).toBeInTheDocument();
    expect(within(ogeler[0]).getByText('Teklifi e-postayla gönderdim.')).toBeInTheDocument();
    expect(within(ogeler[0]).getByText('10 Kasım 2026 Salı günü yazdı.')).toBeInTheDocument();
    // Kendi notunuzda da ad yazar. Yanında notun sizin olduğu söylenir.
    expect(within(ogeler[1]).getByText('Deniz Kaya')).toBeInTheDocument();
    expect(within(ogeler[1]).getByText('Bu not sizin.')).toBeInTheDocument();
    expect(within(ogeler[2]).getByText('Seda Özdemir')).toBeInTheDocument();
  });

  it('yazanın baş harflerini süs olarak çizer', () => {
    render(<NotGunlugu notlar={NOTLAR} islem={islem()} />);
    const harfler = screen.getAllByText('SÖ');
    expect(harfler).toHaveLength(2);
    expect(harfler[0]).toHaveAttribute('aria-hidden', 'true');
  });

  it('yeni not alanında adı yazan bir düğme vardır ve birden çok not eklenebildiğini söyler', async () => {
    const kaydet = vi.fn();
    render(<NotGunlugu notlar={NOTLAR} islem={islem({ taslak: 'Yarın arayacağım.', kaydet })} />);
    expect(
      screen.getByText(
        'Birden çok not ekleyebilirsiniz. Her not ayrı durur. Enter tuşu notu ekler.',
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Notu ekleyin' }));
    expect(kaydet).toHaveBeenCalledTimes(1);
  });

  it('not yokken bunu söyler, yazamayan kullanıcıya yazma alanını çizmez', () => {
    render(<NotGunlugu notlar={[]} islem={islem({ yazabilir: false })} />);
    expect(screen.getByText('Bu kayıtta not yok.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Notu ekleyin' })).not.toBeInTheDocument();
  });
});
