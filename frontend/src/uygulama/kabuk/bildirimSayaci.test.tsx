/**
 * Kabul cümlesi: Menü "Bildirimler" bağlantısının yanında okunmamış bildirim sayısını gösterir.
 * Sayı sunucudan gelir. Ekran okuyucu bağlantıyı "Bildirimler, 5 okunmamış" diye okur.
 */
import { fireEvent, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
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
  window.localStorage.clear();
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
    fireEvent.click(
      await within(sekmeler).findByRole('button', { name: 'Daha fazla, 5 okunmamış bildirim' }),
    );
    const cekmece = await screen.findByRole('navigation', { name: 'Diğer sayfalar' });
    const baglanti = await within(cekmece).findByRole('link', {
      name: 'Bildirimler, 5 okunmamış',
    });
    expect(baglanti.querySelector('[data-menu-sayaci]')).toHaveAttribute('data-menu-sayaci', '5');
  });

  it('telefonun üst satırı sayıyı gösterir ve bildirimleri açar', async () => {
    ciz(320, 'ortak');
    const ustSatir = await screen.findByRole('banner');
    const baglanti = await within(ustSatir).findByRole('link', {
      name: 'Bildirimler, 5 okunmamış',
    });
    expect(baglanti).toHaveAttribute('href', '/crm/bildirimler');
    expect(baglanti.querySelector('[data-menu-sayaci]')).toHaveAttribute('data-menu-sayaci', '5');
  });

  it("99'dan büyük sayı rozette kısalır, ekran okuyucu tam sayıyı okur", async () => {
    sunucu.use(
      http.get('*/crm/bildirimler/sayi', () => HttpResponse.json({ okunmamis_sayisi: 1240 })),
    );
    ciz(320, 'ortak');
    // Rozet üst satırdaki zildedir. Alt sekme sayıyı yalnız ekran okuyucuya söyler.
    const ustSatir = await screen.findByRole('banner');
    const zil = await within(ustSatir).findByRole('link', {
      name: 'Bildirimler, 1.240 okunmamış',
    });
    expect(zil.querySelector('[data-menu-sayaci]')).toHaveAttribute('data-menu-sayaci', '99+');
    const sekme = screen.getByRole('button', { name: 'Daha fazla, 1.240 okunmamış bildirim' });
    expect(within(sekme).getByText('Daha fazla')).toBeInTheDocument();
  });

  it('kapalı menü grubunun başlığı içindeki okunmamış sayısını söyler', async () => {
    ciz(1440, 'ortak');
    const menu = await screen.findByRole('navigation', { name: 'Ana menü' });
    await within(menu).findByRole('link', { name: 'Bildirimler, 5 okunmamış' });
    fireEvent.click(within(menu).getByRole('button', { name: 'Satış takibi' }));
    expect(
      within(menu).getByRole('button', { name: 'Satış takibi, 5 okunmamış bildirim' }),
    ).toHaveAttribute('aria-expanded', 'false');
    expect(within(menu).queryByRole('link', { name: /Bildirimler/ })).not.toBeInTheDocument();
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
