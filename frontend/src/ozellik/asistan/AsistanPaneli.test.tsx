/**
 * Kabul cümleleri:
 * 1. Cevap düz yazıdır. Altında cevabı kimin ürettiği ve veri günü yazar.
 * 2. Kaynaklar, bakılan veriler ve kapsam kapalı başlar. Düğmeleri onları açar.
 * 3. "Ara" kipinin sonuçları soru kutusunun içinde değildir.
 * 4. Süren işler yalnız konuşma boşken görünür.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AsistanPaneli } from './AsistanPaneli';
import { konusmaDeposu } from './model/konusmaDeposu';
import { asistanIleCiz } from './test/ciz';

async function ciz() {
  asistanIleCiz(<AsistanPaneli yer="sayfa" surenIsler={<p>Süren işler</p>} />, {
    rota: { yol: '/', kimlik: 'asistan' },
  });
  return screen.findByRole('textbox', { name: 'Sorunuz' });
}

async function sor() {
  await userEvent.type(await ciz(), 'Bu ayı özetler misiniz lütfen?{Enter}');
  return screen.findByRole('region', { name: 'Asistanın cevabı' });
}

describe('AsistanPaneli', () => {
  beforeEach(() => {
    // jsdom bu gözlemciyi vermez. Ant Design X mesaj listesi onu ister.
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    konusmaDeposu.oturumAyarla(null);
    konusmaDeposu.kipSec('sor');
  });

  it('cevabı kutusuz gösterir ve kimin ürettiğini yazar', async () => {
    const cevap = await sor();
    await waitFor(() => expect(cevap).toHaveTextContent('Kurallı cevap'));
    expect(cevap).toHaveTextContent('Veri günü: 18 Kasım 2026');
    expect(document.querySelector('.sp-koyu')).toBeNull();
    expect(screen.queryByText('Süren işler')).toBeNull();
  });

  it('kaynakları ve bakılan verileri düğmeyle açar', async () => {
    await sor();
    const kaynak = await screen.findByRole('button', { name: '1 kaynak' });
    expect(kaynak).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(kaynak);
    expect(kaynak).toHaveAttribute('aria-expanded', 'true');

    const veri = screen.getByRole('button', { name: 'Asistan 1 veriye baktı' });
    expect(screen.queryByText('Ayın özeti')).toBeNull();
    await userEvent.click(veri);
    expect(screen.getByText('Ayın özeti')).toBeInTheDocument();
  });

  it('kapsam kapalı başlar ve kapatılan parça düğmede sayıyla görünür', async () => {
    await ciz();
    const kutu = screen.getByRole('region', { name: 'Soru kutusu' });
    const kapsam = within(kutu).getByRole('button', { name: /^Kapsam/ });
    expect(within(kutu).queryByRole('button', { name: /^Ay: / })).toBeNull();
    await userEvent.click(kapsam);
    const ay = within(kutu).getByRole('button', { name: /^Ay: / });
    await userEvent.click(ay);
    expect(ay).toHaveAttribute('aria-pressed', 'false');
    expect(kapsam).toHaveTextContent('2/3');
  });

  it('soru gidince açık kapsam kapanır ve cevabın üstünü örtmez', async () => {
    const girdi = await ciz();
    const kapsam = screen.getByRole('button', { name: /^Kapsam/ });
    await userEvent.click(kapsam);
    expect(kapsam).toHaveAttribute('aria-expanded', 'true');
    await userEvent.type(girdi, 'Bu ay ne kadar kazandım?{Enter}');
    await screen.findByRole('region', { name: 'Asistanın cevabı' });
    expect(kapsam).toHaveAttribute('aria-expanded', 'false');
  });

  it('arama sonuçları soru kutusunun dışındadır', async () => {
    const girdi = await ciz();
    await userEvent.click(screen.getByRole('radio', { name: 'Ara' }));
    await userEvent.type(girdi, 'ödeme{Enter}');
    const sonuclar = await screen.findByRole('region', { name: 'Bulunan sayfalar' });
    expect(screen.getByRole('region', { name: 'Soru kutusu' })).not.toContainElement(sonuclar);
  });
});
