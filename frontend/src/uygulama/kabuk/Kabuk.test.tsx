import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { yuvaKaydet, yuvalariSifirla } from '@/uygulama/yuvalar';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import { Kabuk } from './Kabuk';

afterEach(() => {
  yuvalariSifirla();
});

describe('Kabuk', () => {
  it('1024 pikselin altında telefon kabuğunu çizer', async () => {
    matchMediaKur(320);
    yonlendiriciIleCiz(
      <Kabuk>
        <p>Sayfa içeriği</p>
      </Kabuk>,
      { oturum: ornekOturum('ortak') },
    );
    const sekmeler = await screen.findByRole('navigation', { name: 'Ana sekmeler' });
    const ogeler = within(sekmeler).getAllByRole('listitem');
    expect(ogeler).toHaveLength(4);
    expect(within(sekmeler).getByRole('link', { name: 'Bugün' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(within(sekmeler).getByRole('button', { name: 'Daha fazla' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Ana menü' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('Sayfa içeriği');
    expect(await screen.findByText('Ortak')).toBeInTheDocument();
  });

  it('1024 piksel ve üstünde masaüstü kabuğunu çizer', async () => {
    matchMediaKur(1024);
    yonlendiriciIleCiz(
      <Kabuk>
        <p>Sayfa içeriği</p>
      </Kabuk>,
      { oturum: ornekOturum('sahip'), yol: '/hakedis' },
    );
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    expect(within(menu).getByRole('link', { name: 'Hakediş' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(await within(menu).findByRole('link', { name: 'Özet' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Ana sekmeler' })).not.toBeInTheDocument();
    expect(screen.getByRole('main')).toHaveTextContent('Sayfa içeriği');
  });

  it('masaüstünde ortak rolü yönetim grubunu görmez', async () => {
    matchMediaKur(1440);
    yonlendiriciIleCiz(
      <Kabuk>
        <p>Sayfa içeriği</p>
      </Kabuk>,
      { oturum: ornekOturum('ortak') },
    );
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    expect(await screen.findByText('Ortak')).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: 'Özet' })).not.toBeInTheDocument();
  });

  it('masaüstü menüsünde çıkış düğmesi vardır', async () => {
    matchMediaKur(1440);
    yonlendiriciIleCiz(
      <Kabuk>
        <p>Sayfa içeriği</p>
      </Kabuk>,
      { oturum: ornekOturum('ortak') },
    );
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    expect(within(menu).getByRole('button', { name: 'Çıkış yapın' })).toBeInTheDocument();
  });

  it('telefonda çıkış düğmesi Daha fazla çekmecesindedir', async () => {
    matchMediaKur(320);
    yonlendiriciIleCiz(
      <Kabuk>
        <p>Sayfa içeriği</p>
      </Kabuk>,
      { oturum: ornekOturum('ortak') },
    );
    const sekmeler = await screen.findByRole('navigation', { name: 'Ana sekmeler' });
    expect(screen.queryByRole('button', { name: 'Çıkış yapın' })).not.toBeInTheDocument();
    fireEvent.click(within(sekmeler).getByRole('button', { name: 'Daha fazla' }));
    expect(await screen.findByRole('button', { name: 'Çıkış yapın' })).toBeInTheDocument();
  });

  it('telefonda niyet yüzeyi ve süren işler sayfa içeriğinden sonra çizilir', async () => {
    matchMediaKur(320);
    yuvaKaydet('niyet-yuzeyi', () => <p>Niyet yüzeyi</p>);
    yuvaKaydet('calisma-seridi', () => <p>Süren işler</p>);
    yonlendiriciIleCiz(
      <Kabuk>
        <p>Sayfa içeriği</p>
      </Kabuk>,
      { oturum: ornekOturum('sahip') },
    );
    const ana = await screen.findByRole('main');
    const metinler = within(ana)
      .getAllByText(/Sayfa içeriği|Niyet yüzeyi|Süren işler/)
      .map((o) => o.textContent);
    expect(metinler).toEqual(['Sayfa içeriği', 'Niyet yüzeyi', 'Süren işler']);
  });
});
