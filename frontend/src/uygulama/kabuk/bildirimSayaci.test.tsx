/**
 * Kabul cümlesi: Menü "Bildirimler" bağlantısının yanında okunmamış bildirim sayısını gösterir.
 * Sayı sunucudan gelir. Ekran okuyucu bağlantıyı "Bildirimler, 5 okunmamış" diye okur.
 */
import { fireEvent, screen, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import { yuvalariSifirla } from '@/uygulama/yuvalar';
import { Kabuk } from './Kabuk';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'bypass' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
  yuvalariSifirla();
});
afterAll(() => sunucu.close());

function ciz(genislik: number, rol: 'ortak' | 'sahip') {
  matchMediaKur(genislik);
  ornekRolSec(rol);
  yonlendiriciIleCiz(
    <Kabuk>
      <p>Sayfa içeriği</p>
    </Kabuk>,
    { oturum: ornekOturum(rol) },
  );
}

describe('menüdeki okunmamış bildirim sayısı', () => {
  it('masaüstü menüsü sayıyı gösterir ve bağlantıyı sayıyla adlandırır', async () => {
    ciz(1440, 'ortak');
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    const baglanti = await within(menu).findByRole('link', { name: 'Bildirimler, 5 okunmamış' });
    expect(baglanti).toHaveAttribute('href', '/crm/bildirimler');
    const rozet = baglanti.querySelector('[data-menu-sayaci]');
    // Görünen sayı CSS ile çizilir ve ekran okuyucuya ikinci kez okunmaz. Sayı bağlantının adındadır.
    expect(rozet).toHaveAttribute('data-menu-sayaci', '5');
    expect(rozet).toHaveAttribute('aria-hidden', 'true');
    expect(within(baglanti).getByText('Bildirimler')).toBeInTheDocument();
  });

  it('telefon çekmecesi sayıyı gösterir ve bağlantıyı sayıyla adlandırır', async () => {
    ciz(320, 'ortak');
    const sekmeler = await screen.findByRole('navigation', { name: 'Ana sekmeler' });
    fireEvent.click(within(sekmeler).getByRole('button', { name: 'Daha fazla' }));
    const cekmece = await screen.findByRole('navigation', { name: 'Diğer sayfalar' });
    const baglanti = await within(cekmece).findByRole('link', {
      name: 'Bildirimler, 5 okunmamış',
    });
    expect(baglanti.querySelector('[data-menu-sayaci]')).toHaveAttribute('data-menu-sayaci', '5');
  });

  it('okunmamış bildirim yoksa sayı çizilmez ve bağlantının adı yalındır', async () => {
    ciz(1440, 'sahip');
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    const baglanti = await within(menu).findByRole('link', { name: 'Bildirimler' });
    // Sunucunun cevabı gelsin diye başka bir menü öğesi beklenir.
    await within(menu).findByRole('link', { name: 'Adaylar' });
    expect(baglanti).not.toHaveAttribute('aria-label');
    expect(baglanti.querySelector('[data-menu-sayaci]')).toBeNull();
  });
});
