/**
 * Kabul cümlesi: Bir adayın sayfasında yazılan taslak ve sonuç cümlesi başka adaya taşınmaz.
 * Yönlendirici aynı adres için bileşeni yeniden kurmaz. Bu yüzden sayfa gövdesi kayıt koduyla
 * anahtarlanır.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { OturumPortuSaglayici, type Oturum } from '@/baglanti/oturum';
import AdaySayfasi from './AdaySayfasi';

const OTURUM: Oturum = {
  kullanici: { ad: 'Deneme Kişi', eposta: 'deneme@ornek.test' },
  roller: ['ortak'],
  aktifRol: 'ortak',
  ortakKodu: 'istoc-cozum-05',
  proje: 'istoc',
};

// jsdom IntersectionObserver sağlamaz. Ant Design X balon listesi bunu kullanır.
class GozlemciYerine {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', GozlemciYerine);
  sunucu.listen({ onUnhandledFrame: 'error' });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => {
  sunucu.close();
  vi.unstubAllGlobals();
});

/** Adayın sayfasını gerçek yönlendiriciyle çizer. */
function sayfayiCiz(kod: string) {
  const kok = createRootRoute();
  const sayfa = createRoute({
    getParentRoute: () => kok,
    path: '/crm/adaylar/$adayKodu',
    component: () => <AdaySayfasi adresKimligi="crm-aday" />,
  });
  const yonlendirici = createRouter({
    routeTree: kok.addChildren([sayfa]),
    history: createMemoryHistory({ initialEntries: [`/crm/adaylar/${kod}`] }),
  });
  const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={istemci}>
      <OturumPortuSaglayici
        port={{
          mevcutOturum: () => Promise.resolve(OTURUM),
          girisYap: () => Promise.resolve(OTURUM),
          cikisYap: () => Promise.resolve(),
          csrfBelirteci: () => null,
        }}
      >
        <RouterProvider router={yonlendirici} />
      </OturumPortuSaglayici>
    </QueryClientProvider>,
  );
  return yonlendirici;
}

describe('AdaySayfasi', () => {
  it('bir adaya yazılan not taslağı başka adayın sayfasına taşınmaz', async () => {
    ornekRolSec('ortak');
    const yonlendirici = sayfayiCiz('ADY-0001');

    expect(
      await screen.findByRole('heading', { name: 'Ayşe Korkmaz' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    const not = screen.getByRole('textbox', { name: 'Yeni not' });
    await userEvent.type(not, 'Yalnız Ayşe Hanım için taslak.');
    expect(not).toHaveValue('Yalnız Ayşe Hanım için taslak.');

    await act(() =>
      yonlendirici.navigate({ to: '/crm/adaylar/$adayKodu', params: { adayKodu: 'ADY-0002' } }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Yeni not' })).toHaveValue('');
  }, 40_000);

  it('durum seçilince sıra sonraki gruba geçer ve randevu günü sorulur', async () => {
    ornekRolSec('ortak');
    sayfayiCiz('ADY-0001');
    const dugme = (name: string | RegExp) =>
      screen.findByRole('button', { name }, { timeout: 15_000 });

    // Yalnız sırası gelen grubun durumları görünür. Sonraki gruplar kapalıdır.
    expect(await dugme('Arama')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: /^İlgi ?Bu adım şimdi açılmaz\.$/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'İlgileniyor' })).not.toBeInTheDocument();

    await userEvent.click(await dugme('Görüşüldü'));
    expect(screen.getByText('Sıra İlgi grubuna geçer.')).toBeInTheDocument();
    await userEvent.click(await dugme('“Görüşüldü” yapın'));
    expect(
      await screen.findByText('Adayın durumunu “İlgi: Anlatılmadı” yaptınız.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'İlgi' })).toHaveFocus());

    await userEvent.click(await dugme('İlgileniyor'));
    await userEvent.click(await dugme('“İlgileniyor” yapın'));
    expect(await dugme('Kurulum')).toHaveAttribute('aria-current', 'step');

    await userEvent.click(await dugme('Planlandı'));
    // Gün seçilmeden saat seçilmez. Saatler, sorumlunun takviminden gelir.
    expect(screen.getByRole('combobox', { name: 'Saat' })).toBeDisabled();
    expect(screen.getByText('Önce günü seçin. Sonra boş saatler görünür.')).toBeInTheDocument();
    await userEvent.click(await dugme('“Planlandı” yapın'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Günü seçin.');

    await userEvent.type(screen.getByLabelText('Gün'), '19.11.2026');
    await userEvent.click(await screen.findByTitle('2026-11-19'));
    expect(await screen.findByText('Bu saatlerde takviminiz boş.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: 'Saat' }));
    await userEvent.click(await screen.findByTitle('09:00'));
    // jsdom hareketi bitirmez. Bekleme simgesinin adı düğmede kalır.
    await userEvent.click(await dugme(/“Planlandı” yapın$/));
    expect(
      await screen.findByText('Randevu 19 Kasım 2026 Perşembe günü saat 09:00 için alındı.'),
    ).toBeInTheDocument();
  }, 40_000);

  it('aramayın diyen müşteride arama düğmesi görünmez, ortak durumu değiştiremez', async () => {
    ornekRolSec('ortak');
    sayfayiCiz('ADY-0001');
    const dugme = (name: string) => screen.findByRole('button', { name }, { timeout: 15_000 });
    expect(
      await screen.findByRole('link', { name: 'Adayı telefonla arayın' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    await userEvent.click(await dugme('Aramayın'));
    await userEvent.click(await dugme('“Aramayın” yapın'));
    expect(
      await screen.findByText('Müşteri aranmak istemiyor. Bu müşteriyi aramayın.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Adayı telefonla arayın' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Arama ?Bu adım şimdi açılmaz\.$/ })).toBeDisabled();
    // Düğmeler kapanınca odak kaybolmaz. Kilit cümlesine geçer.
    await waitFor(() => expect(screen.getByText(/yalnız yönetim yeniden açar/)).toHaveFocus());
  }, 40_000);

  it('bilgiyi tekrarlamaz, telefon ve e-posta dokununca açılır, eksikler tek cümledir', async () => {
    ornekRolSec('sahip');
    sayfayiCiz('ADY-0001');
    const bolum = within(
      await screen.findByRole('region', { name: 'Aday bilgileri' }, { timeout: 15_000 }),
    );
    expect(bolum.getByRole('link', { name: '+90 555 000 01 01' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^tel:/),
    );
    expect(bolum.getByRole('link', { name: 'aday01@ornek.test' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^mailto:/),
    );
    expect(bolum.queryByText('Kayıtlı değil')).not.toBeInTheDocument();
    expect(bolum.queryByText('Korkmaz Züccaciye')).not.toBeInTheDocument();
    // Satış temsilcisi seçim kutusunda yazar. Listede ikinci kez yazmaz.
    await waitFor(() => expect(bolum.queryByText('Seda Özdemir')).not.toBeInTheDocument());
    expect(bolum.getByText('Adayın ihtiyacı henüz yazılmadı.')).toBeInTheDocument();
  }, 40_000);
});
