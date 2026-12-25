/**
 * Kabul cümlesi: E-posta ayarı eksikse kullanıcı metni yine deneyebilir ve önizler.
 * Yalnız gönder düğmesi kapanır. Düğmenin yanında kapanma nedeni yazar.
 */
import { QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { OturumPortuSaglayici } from '@/baglanti/oturum';
import { testSorguIstemcisi } from '@/test/cizim';
import { ornekOturum, sahteOturumPortu } from '@/test/sahteOturum';
import CrmSayfasi from '../index';

const NEDEN = 'E-posta ayarları eksik. İşletme sahibi ayarları tamamlamalı.';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'bypass' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

function ciz() {
  ornekRolSec('ortak');
  const kok = createRootRoute();
  const sayfa = createRoute({
    getParentRoute: () => kok,
    path: '/crm/adaylar/$adayKodu/eposta',
    component: () => <CrmSayfasi adresKimligi="crm-eposta-aday" />,
  });
  const yonlendirici = createRouter({
    routeTree: kok.addChildren([sayfa]),
    history: createMemoryHistory({ initialEntries: ['/crm/adaylar/ADY-0001/eposta'] }),
  });
  render(
    <QueryClientProvider client={testSorguIstemcisi()}>
      <OturumPortuSaglayici port={sahteOturumPortu(ornekOturum('ortak'))}>
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
}

describe('E-posta sayfası', () => {
  it('gönderim ayarı eksikken metin değiştirilir, yalnız gönder düğmesi kapanır', async () => {
    const gonderimler: string[] = [];
    sunucu.use(
      http.get('*/api/v1/crm/eposta/secenekler', () =>
        HttpResponse.json({
          kitleler: [{ kod: 'mali-musavir', ad: 'Mali müşavir' }],
          kartlar: [],
          urunler: [],
          en_cok_kart: 3,
          gonderim_hazir: false,
          gonderim_cumlesi: NEDEN,
        }),
      ),
      http.post('*/api/v1/crm/eposta/gonder', ({ request }) => {
        gonderimler.push(request.url);
        return HttpResponse.json({}, { status: 500 });
      }),
    );
    ciz();
    const konu = await screen.findByRole('textbox', { name: 'Konu' }, { timeout: 10_000 });
    expect(konu).toBeEnabled();
    const dugme = screen.getByRole('button', { name: 'E-postayı gönderin' });
    expect(dugme).toBeDisabled();
    expect(dugme).toHaveAccessibleDescription(expect.stringContaining(NEDEN));
    await userEvent.clear(konu);
    await userEvent.type(konu, 'Yeni konu');
    expect(await screen.findByText('Yazdıklarınız kaydedildi.')).toBeVisible();
    await userEvent.click(screen.getByText('Önizleme'));
    expect(screen.getByText('Konu: Yeni konu')).toBeVisible();
    expect(gonderimler).toEqual([]);
  });

  it('alttaki uzun form yoktur, tam ekran önizlemede cihaz ve yön seçilir', async () => {
    ciz();
    await screen.findByRole('textbox', { name: 'Konu' }, { timeout: 10_000 });
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'E-postayı gönderin' })).toBeEnabled();
    await userEvent.click(screen.getByRole('button', { name: 'Tam ekran önizleyin' }));
    const pencere = await screen.findByRole('dialog', { name: 'Tam ekran önizleme' });
    // Düğmelerde yazı değil resim görünür. Ekran okuyucu yine cihazın adını okur.
    for (const ad of ['Telefon', 'Tablet', 'Dizüstü', 'Dikey', 'Yatay']) {
      const dugme = within(pencere).getByTitle(ad);
      expect(dugme.querySelector('svg')).not.toBeNull();
      expect(within(dugme).getByText(ad)).toHaveClass(/gizli/);
    }
    await userEvent.click(within(pencere).getByText('Tablet'));
    await userEvent.click(within(pencere).getByText('Yatay'));
    expect(within(pencere).getByRole('radio', { name: 'Yatay' })).toBeChecked();
    await userEvent.click(within(pencere).getByText('Dizüstü'));
    expect(within(pencere).queryByRole('radio', { name: 'Yatay' })).toBeNull();
    expect(within(pencere).getByText('Dizüstü bilgisayarın ekranı hep yataydır.')).toBeVisible();
  });
});
