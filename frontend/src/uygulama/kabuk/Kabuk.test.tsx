import { fireEvent, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { yuvaKaydet, yuvalariSifirla } from '@/uygulama/yuvalar';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { useKabukBasligi } from '@/uygulama/hooks/useKabukBasligi';
import { Kabuk } from './Kabuk';

afterEach(() => {
  yuvalariSifirla();
});

/** Kabuğun yazdığı adı kendi başlığı yapan sayfa. Gerçek sayfaların çoğu böyledir. */
function AyniAdliSayfa() {
  const ad = useKabukBasligi();
  return <SayfaBasligi baslik={ad ?? ''} kapsam={false} />;
}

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
    // Yönetim grubu görünür. Eski "Özet" sayfası Dashboard'a taşındı, menüde yoktur.
    expect(await within(menu).findByRole('link', { name: 'Genel özet' })).toBeInTheDocument();
    expect(await within(menu).findByRole('link', { name: 'Ay kapanışı' })).toBeInTheDocument();
    expect(within(menu).queryByRole('link', { name: 'Özet' })).not.toBeInTheDocument();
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

  it('telefonda asistan girişi üst satırdadır, süren işler sayfa içeriğinden sonra çizilir', async () => {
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
    // Asistan her ekranda görünsün diye yapışık üst satırdadır, sayfa içeriğinde değildir.
    const ustSatir = screen.getByRole('banner');
    expect(within(ustSatir).getByText('Niyet yüzeyi')).toBeInTheDocument();
    expect(within(ana).queryByText('Niyet yüzeyi')).not.toBeInTheDocument();
    const metinler = within(ana)
      .getAllByText(/Sayfa içeriği|Süren işler/)
      .map((o) => o.textContent);
    expect(metinler).toEqual(['Sayfa içeriği', 'Süren işler']);
  });

  it('telefonda ekran adı üst satırda yazar ve sayfa başlığı aynı adı ikinci kez çizmez', async () => {
    matchMediaKur(320);
    yonlendiriciIleCiz(
      <Kabuk>
        <AyniAdliSayfa />
      </Kabuk>,
      { oturum: ornekOturum('ortak') },
    );
    const baslik = await screen.findByRole('heading', { level: 1 });
    const ad = baslik.textContent ?? '';
    expect(ad).not.toBe('');
    // Sayfa başlığı da bir `header` öğesidir. Kabuğun üst satırı ilk olandır.
    const [ustSatir] = screen.getAllByRole('banner');
    expect(ustSatir).toHaveAttribute('data-kabuk-cubugu', 'ust');
    expect(within(ustSatir as HTMLElement).getByText(ad)).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(baslik).toHaveAttribute('data-gorunmez');
  });

  it('telefonda rol "Daha fazla" sayfasında yazar', async () => {
    matchMediaKur(320);
    yonlendiriciIleCiz(
      <Kabuk>
        <p>Sayfa içeriği</p>
      </Kabuk>,
      { oturum: ornekOturum('ortak') },
    );
    const sekmeler = await screen.findByRole('navigation', { name: 'Ana sekmeler' });
    fireEvent.click(within(sekmeler).getByRole('button', { name: 'Daha fazla' }));
    const sayfa = await screen.findByRole('dialog');
    expect(within(sayfa).getByText('Rolünüz:')).toBeInTheDocument();
    expect(within(sayfa).getByText(/Ortak/)).toBeInTheDocument();
  });
});
