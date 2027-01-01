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
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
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

  it('kısa e-posta düz metinle, CC, BCC ve dosyayla gider', async () => {
    const istekler: Record<string, unknown>[] = [];
    sunucu.events.on('request:start', ({ request }) => {
      if (!request.url.endsWith('/crm/eposta/gonder')) return;
      void request
        .clone()
        .json()
        .then((govde) => istekler.push(govde as Record<string, unknown>));
    });
    const [ornekEk] = crmDeposu().ekler;
    if (!ornekEk) throw new Error('Örnek dosya yok.');
    crmDeposu().ekler.push({
      ...ornekEk,
      kod: 'EK-0900',
      ad: 'Liste.pdf',
      kayit_turu: 'aday',
      kayit_kodu: 'ADY-0001',
    });
    ciz();
    await screen.findByRole('textbox', { name: 'Konu' }, { timeout: 10_000 });
    await userEvent.click(screen.getByText('Kısa e-posta'));
    const metin = await screen.findByRole('textbox', { name: 'E-postanın metni' });
    // Boş e-posta gitmez. Neden ekranda yazar.
    await userEvent.click(screen.getByRole('button', { name: /E-postayı gönderin/ }));
    expect(await screen.findByText('Konuyu yazın.')).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Konu' }), 'Yarınki arama');
    await userEvent.type(metin, 'Merhaba,{enter}{enter}Yarın ararım.');
    await userEvent.click(screen.getByRole('button', { name: 'CC ya da BCC ekleyin' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'CC' }), 'bir@ornek.test');
    await userEvent.type(screen.getByRole('textbox', { name: 'BCC' }), 'iki@ornek.test');
    // Dosya yükleme gerçek tarayıcıda denenir. jsdom çok parçalı gövdeyi gönderemez.
    await userEvent.click(screen.getByRole('checkbox', { name: /Liste\.pdf/ }));
    // Özet gönder düğmesinin yanındadır. Kullanıcı açmadan da gönderebilir.
    const ozet = document.querySelector('[data-parca="gonderim-ozeti"]');
    for (const parca of ['aday01@ornek.test', 'Segika', 'Yarınki arama', 'Liste.pdf']) {
      await waitFor(() => expect(ozet).toHaveTextContent(parca));
    }
    await userEvent.click(screen.getByRole('button', { name: 'Özeti görün' }));
    const pencere = await screen.findByRole('dialog', { name: 'Göndermeden önce bakın' });
    expect(pencere).toHaveTextContent('bir@ornek.test');
    await userEvent.click(within(pencere).getByRole('button', { name: 'Özeti kapatın' }));
    await userEvent.click(screen.getByRole('button', { name: /E-postayı gönderin/ }));
    expect(
      await screen.findByText('E-posta gönderim sırasında bekliyor.', {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/gönderdiniz|gönderdik/)).toBeNull();
    expect(istekler.at(-1)).toMatchObject({
      tur: 'kisa',
      metinler: { 'kisa:konu': 'Yarınki arama', 'kisa:govde': 'Merhaba,\n\nYarın ararım.' },
      cc: ['bir@ornek.test'],
      bcc: ['iki@ornek.test'],
      ekler: ['EK-0900'],
    });
  }, 30_000);

  it('randevu bağlantısı tek düğmeyle eklenir, iptal edilen bağlantı e-postada kalmaz', async () => {
    crmDeposu().randevuBaglantilari = [];
    ciz();
    await screen.findByRole('textbox', { name: 'Konu' }, { timeout: 10_000 });
    const ekle = await screen.findByRole('button', { name: 'Randevu bağlantısını ekleyin' });
    // Bağlantı yoktu. Düğme önce bağlantıyı oluşturur, sonra e-postaya ekler.
    await userEvent.click(ekle);
    expect(await screen.findByText('Randevu bağlantısı bu e-postada var.')).toBeVisible();
    const [baglanti] = crmDeposu().randevuBaglantilari;
    expect(baglanti?.aday_kodu).toBe('ADY-0001');
    await userEvent.click(screen.getByText('Önizleme'));
    const cerceve = () => screen.getByTitle<HTMLIFrameElement>('E-postanın önizlemesi').srcdoc;
    await waitFor(() => expect(cerceve()).toContain(`/randevu/${baglanti?.belirtec ?? 'yok'}`));
    await userEvent.click(screen.getByRole('button', { name: 'Randevu bağlantısını çıkarın' }));
    await screen.findByRole('button', { name: 'Randevu bağlantısını ekleyin' });
    await waitFor(() => expect(cerceve()).not.toContain('/randevu/'));
    expect(crmDeposu().randevuBaglantilari).toHaveLength(1);
  }, 30_000);

  it('bölüm değişince yazılan metin kaybolmaz', async () => {
    ciz();
    await screen.findByRole('textbox', { name: 'Konu' }, { timeout: 10_000 });
    await userEvent.click(screen.getByText('Kısa e-posta'));
    const metin = await screen.findByRole('textbox', { name: 'E-postanın metni' });
    await userEvent.type(metin, 'Merhaba');
    await userEvent.click(screen.getByText('Tanıtım şablonu'));
    expect(screen.queryByRole('textbox', { name: 'E-postanın metni' })).toBeNull();
    await userEvent.click(screen.getByText('Kısa e-posta'));
    expect(screen.getByRole('textbox', { name: 'E-postanın metni' })).toHaveValue('Merhaba');
    expect(await screen.findByText('Yazdıklarınız kaydedildi.')).toBeVisible();
    expect(Object.values(crmDeposu().eposta.taslaklar)).toContainEqual(
      expect.objectContaining({ metinler: expect.objectContaining({ 'kisa:govde': 'Merhaba' }) }),
    );
  }, 30_000);
});
