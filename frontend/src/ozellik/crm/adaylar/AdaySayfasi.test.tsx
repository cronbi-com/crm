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
import { adimaGit, adimBasligi, kaynagiAc, kaynakSatiri } from '../test/akis';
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

/** jsdom bekleme hareketini bitirmez. Bekleme simgesinin adı düğmede kalabilir. */
const KAYDET_DEVAM = /Kaydedin ve devam edin$/;
/** Konuşulan sonuç: nota geçer, notu yazar ve kaydeder. */
async function notlaKaydet(metin: string) {
  await userEvent.click(await screen.findByRole('button', { name: 'Devam edin' }));
  await userEvent.type(await screen.findByRole('textbox', { name: 'Not' }), metin);
  await userEvent.click(await screen.findByRole('button', { name: KAYDET_DEVAM }));
}

describe('AdaySayfasi', () => {
  it('bir adaya yazılan not taslağı başka adayın sayfasına taşınmaz', async () => {
    ornekRolSec('ortak');
    const yonlendirici = sayfayiCiz('ADY-0001');

    expect(
      await screen.findByRole('heading', { name: 'Ayşe Korkmaz' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    await adimaGit('Not');
    const not = await screen.findByRole('textbox', { name: 'Not' });
    await userEvent.type(not, 'Yalnız Ayşe Hanım için taslak.');
    expect(not).toHaveValue('Yalnız Ayşe Hanım için taslak.');

    act(() => {
      void yonlendirici.navigate({
        to: '/crm/adaylar/$adayKodu',
        params: { adayKodu: 'ADY-0002' },
      });
    });
    // Yarım not varken sayfa önce sorar. Kişi çıkmayı seçince not silinir.
    await userEvent.click(
      await screen.findByRole('button', { name: 'Kaydetmeden çıkın' }, { timeout: 15_000 }),
    );
    expect(
      await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    await adimaGit('Not');
    expect(screen.getByRole('textbox', { name: 'Not' })).toHaveValue('');
  }, 40_000);

  it('durum seçilince sıra sonraki gruba geçer ve randevu günü sorulur', async () => {
    ornekRolSec('ortak');
    sayfayiCiz('ADY-0001');
    const dugme = (name: string | RegExp) =>
      screen.findByRole('button', { name }, { timeout: 15_000 });

    await adimaGit('Sonuç');
    // Yalnız sırası gelen grubun durumları görünür. Sonraki gruplar kapalıdır.
    expect(await dugme('Arama')).toHaveAttribute('aria-current', 'true');
    expect(screen.getByRole('button', { name: /^İlgi ?Bu aşama şimdi açılmaz\.$/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'İlgileniyor' })).not.toBeInTheDocument();
    // Kilitli adımı neyin açacağı, kapalı başlayan açıklamada yazar.
    await kaynagiAc('Kilitli aşamalar nasıl açılır?');
    expect(
      screen.getByText('Siz Arama aşamasında “Görüşüldü” durumunu kaydedince İlgi aşaması açılır.'),
    ).toBeInTheDocument();

    await userEvent.click(await dugme('Görüşüldü'));
    expect(screen.getByText('Sıra İlgi grubuna geçer.')).toBeInTheDocument();
    await notlaKaydet('İlk görüşme.');
    expect(
      await screen.findByText('Adayın durumunu “İlgi: Anlatılmadı” yaptınız.'),
    ).toBeInTheDocument();
    await waitFor(async () => expect(await adimBasligi('Sonraki işi seçin')).toHaveFocus());

    await adimaGit('Sonuç');

    await userEvent.click(await dugme('İlgileniyor'));
    await notlaKaydet('Demo istiyor.');
    await adimBasligi('Sonraki işi seçin');
    await adimaGit('Sonuç');
    expect(await dugme('Kurulum')).toHaveAttribute('aria-current', 'true');

    await userEvent.click(await dugme('Planlandı'));
    // Gün seçilmeden saat seçilmez. Saatler, sorumlunun takviminden gelir.
    expect(screen.getByRole('combobox', { name: 'Saat' })).toBeDisabled();
    expect(screen.getByText('Önce günü seçin. Sonra boş saatler görünür.')).toBeInTheDocument();
    await notlaKaydet('Günü soracağım.');
    // Cevabı eksik soru sonuç adımındadır. Kişi oraya döner ve neyin eksik olduğunu okur.
    await adimBasligi('Sonucu seçin');
    expect(await screen.findByRole('alert')).toHaveTextContent('Günü seçin.');

    await userEvent.type(screen.getByLabelText('Gün'), '19.11.2026');
    await userEvent.click(await screen.findByTitle('2026-11-19'));
    expect(await screen.findByText('Bu saatlerde takviminiz boş.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('combobox', { name: 'Saat' }));
    await userEvent.click(await screen.findByTitle('09:00'));
    await notlaKaydet(' Tamam.');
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
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Aramayın'));
    await notlaKaydet('İstemiyor.');
    await adimBasligi('Sonraki işi seçin');
    await adimaGit('Arayın');
    expect(
      await screen.findByText('Müşteri aranmak istemiyor. Bu müşteriyi aramayın.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Adayı telefonla arayın' })).not.toBeInTheDocument();
    await adimaGit('Sonuç');
    expect(
      screen.getByRole('button', { name: /^Arama ?Bu aşama şimdi açılmaz\.$/ }),
    ).toBeDisabled();
    expect(screen.getByText(/yalnız yönetim yeniden açar/)).toBeInTheDocument();
  }, 40_000);

  it('sonuç, not ve takip günü tek düğmeyle kaydedilir, geçmişe tek olay yazılır', async () => {
    ornekRolSec('ortak');
    sayfayiCiz('ADY-0001');
    const dugme = (name: string | RegExp) =>
      screen.findByRole('button', { name }, { timeout: 15_000 });
    await adimaGit('Not');
    const bolum = within(await screen.findByRole('region', { name: 'Not ve takip' }));
    expect(screen.queryByRole('button', { name: 'Görüşme kaydedin' })).not.toBeInTheDocument();

    await userEvent.click(await dugme(KAYDET_DEVAM));
    expect(await bolum.findByRole('alert')).toHaveTextContent(
      'Görüşmenin sonucunu seçin ya da not yazın.',
    );
    await userEvent.type(bolum.getByRole('textbox', { name: 'Not' }), 'Fiyat listesini istedi.');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Görüşüldü'));
    await userEvent.click(await dugme('Devam edin'));
    await userEvent.type(await screen.findByLabelText('Sonraki takip günü'), '24.11.2026');
    await userEvent.click(await screen.findByTitle('2026-11-24'));
    await userEvent.click(await dugme(KAYDET_DEVAM));

    await adimBasligi('Sonraki işi seçin');
    await kaynagiAc('Geçmiş');
    await kaynagiAc('Notlar');
    expect(
      await screen.findByText('Telefonla görüştünüz. Durumu “Görüşüldü” yaptınız.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Sonraki takip günü 24 Kasım 2026 Salı. Not: Fiyat listesini istedi.'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('list', { name: 'Notlar' })).getByText('Fiyat listesini istedi.'),
    ).toBeInTheDocument();
    await adimaGit('Not');
    expect(await screen.findByRole('textbox', { name: 'Not' })).toHaveValue('');
  }, 40_000);

  it('sıradaki aday, gelinen listenin süzgecini izler', async () => {
    ornekRolSec('ortak');
    const yonlendirici = sayfayiCiz('ADY-0002?sirala=ad&ara=e&gorunum=liste');
    const gecis = within(
      await screen.findByRole(
        'navigation',
        { name: 'Adaylar arasında geçiş' },
        { timeout: 15_000 },
      ),
    );
    expect(gecis.getByText(/^Listede \d+\. aday\. Toplam \d+ aday var\.$/)).toBeInTheDocument();
    const sonraki = gecis.getByRole('link', { name: /^Sıradaki aday: / });
    const ad = sonraki.getAttribute('aria-label')?.replace('Sıradaki aday: ', '') ?? '';

    // Kaydedilecek bir şey yokken kimse geçmez. Boş kayıtta ne eksik, yazar.
    await adimaGit('Not');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Kaydedin ve sıradaki adaya geçin' }),
    );
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Not' }), 'Kısa not.');
    await userEvent.click(
      screen.getByRole('button', { name: /Kaydedin ve sıradaki adaya geçin$/ }),
    );
    expect(
      await screen.findByRole('heading', { name: ad }, { timeout: 15_000 }),
    ).toBeInTheDocument();
    expect(yonlendirici.state.location.search).toEqual({
      sirala: 'ad',
      ara: 'e',
      gorunum: 'liste',
    });
    expect(screen.getByRole('link', { name: 'Adaylara dönün' })).toHaveAttribute(
      'href',
      '/crm/adaylar?ara=e&gorunum=liste&sirala=ad',
    );
  }, 40_000);

  it('bilgiyi tekrarlamaz, telefon dokununca açılır, eksikler tek cümledir', async () => {
    ornekRolSec('sahip');
    sayfayiCiz('ADY-0001');
    const bolum = within(await kaynakSatiri('Aday bilgileri'));
    expect(bolum.getByRole('link', { name: '+90 555 000 01 01' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^tel:/),
    );
    // E-postanın tek girişi vardır: CRM'in kendi e-posta sayfası. Adres düz yazıdır.
    expect(bolum.getByText('aday01@ornek.test')).toBeInTheDocument();
    await adimaGit('Sonrası');
    expect(screen.getAllByRole('button', { name: /E-posta hazırlayın/ })).toHaveLength(1);
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(bolum.queryByText('Kayıtlı değil')).not.toBeInTheDocument();
    expect(bolum.queryByText('Korkmaz Züccaciye')).not.toBeInTheDocument();
    // Satış temsilcisi seçim kutusunda yazar. Listede ikinci kez yazmaz.
    await waitFor(() => expect(bolum.queryByText('Seda Özdemir')).not.toBeInTheDocument());
    expect(bolum.getByText('Adayın ihtiyacı henüz yazılmadı.')).toBeInTheDocument();
  }, 40_000);
});
