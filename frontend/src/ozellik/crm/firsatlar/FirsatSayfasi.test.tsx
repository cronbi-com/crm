/**
 * Kabul cümlesi: Satışçı fırsatı açar. Üst kartta ilgili kişiyi telefonla arar, aşamayı görür
 * ve satışın sonucunu tek düğmeyle yazar. Kaybedilen fırsatın nedeni yine sorulur.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { sayfaCiz } from '../test/sayfaCiz';
import FirsatSayfasi from './FirsatSayfasi';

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

const ac = (kod: string, rol: 'ortak' | 'muhasebe' = 'ortak') =>
  sayfaCiz(
    () => <FirsatSayfasi adresKimligi="crm-firsat" />,
    rol,
    '/crm/firsatlar/$firsatKodu',
    `/crm/firsatlar/${kod}`,
  );

describe('Fırsat sayfasının üst kartı', () => {
  it('telefon düğmesini, aşama çubuğunu ve sonuç düğmelerini gösterir', async () => {
    ac('FRS-0001');
    const kart = await screen.findByRole('region', { name: 'Akın Mobilya yıllık paket' });
    const ara = within(kart).getByRole('link', { name: 'Telefonla arayın' });
    expect(ara.getAttribute('href')).toMatch(/^tel:\+?\d{7,15}$/);
    const cubuk = within(kart).getByRole('list', { name: 'Satış aşaması' });
    expect(within(cubuk).getAllByRole('listitem')).toHaveLength(3);
    expect(within(cubuk).getByText('Teklif').closest('li')).toHaveAttribute('aria-current', 'step');
    expect(await within(kart).findByRole('button', { name: 'Kazanıldı yapın' })).toBeEnabled();
    expect(within(kart).getByRole('button', { name: 'Kaybedildi yapın' })).toBeEnabled();
    expect(document.querySelectorAll('.ant-btn-primary')).toHaveLength(1);
  });

  it('sıradaki aşama kazanma ise düğmeyi bir kez çizer ve tek dokunuşla kazanır', async () => {
    ac('FRS-0003');
    // Aynı adda ikinci bir düğme olsaydı bu sorgu hata verirdi.
    await userEvent.click(await screen.findByRole('button', { name: 'Kazanıldı yapın' }));
    expect(await screen.findByText('Bu fırsatı kazandınız.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kaybedildi yapın' })).toBeNull();
  });

  it('kaybedildi düğmesi önce nedeni sorar', async () => {
    ac('FRS-0001');
    await userEvent.click(await screen.findByRole('button', { name: 'Kaybedildi yapın' }));
    const cekmece = await screen.findByRole('dialog', { name: 'Kayıp nedeni' });
    expect(await within(cekmece).findByRole('combobox')).toBeInTheDocument();
    expect(screen.queryByText('Bu fırsatı kaybettiniz.')).toBeNull();
  });

  it('müşteri aranmak istemiyorsa arama düğmesi yoktur', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/firsatlar/FRS-0001', async ({ request }) => {
        const yanit = await fetch(new URL('/api/v1/crm/firsatlar/FRS-0002', request.url));
        const govde = (await yanit.json()) as { ilgili_kisi: { aranmasin: boolean } };
        return HttpResponse.json({
          ...govde,
          ilgili_kisi: { ...govde.ilgili_kisi, aranmasin: true },
        });
      }),
    );
    ac('FRS-0001');
    expect(await screen.findByText(/Müşteriyi aramayın\./)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Telefonla arayın' })).toBeNull();
  });

  it('yazamayan kullanıcı aşamayı okur, düğmeleri görmez', async () => {
    ac('FRS-0001', 'muhasebe');
    expect(await screen.findByRole('list', { name: 'Satış aşaması' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getAllByText('Bu kaydı yalnız görebilirsiniz.').length).toBeGreaterThan(0),
    );
    expect(screen.queryByRole('button', { name: 'Kazanıldı yapın' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Telefonla arayın' })).toBeInTheDocument();
  });
});

describe('Kabul edilmiş teklifi olan fırsat', () => {
  const kabulEt = () => {
    const teklif = crmDeposu().teklifler.find((k) => k.kod === 'TKL-0001');
    if (teklif) teklif.durum = 'kabul';
  };
  const asama = () => crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001')?.asama;

  it('teklifin cevabını sordurmaz, tutar sorusuna götürür', async () => {
    kabulEt();
    const adres = ac('FRS-0001');
    const kart = await screen.findByRole('region', { name: 'Akın Mobilya yıllık paket' });
    expect(
      await within(kart).findByText(
        'Müşteri TKL-0001 numaralı teklifi kabul etti. Şimdi fırsatın tutarını seçin.',
      ),
    ).toBeInTheDocument();
    expect(within(kart).queryByText('Teklifin cevabını sorun.')).toBeNull();
    const ozet = screen.getByRole('region', { name: 'Fırsatın özeti' });
    expect(within(ozet).queryByText('Teklifin cevabını sorun.')).toBeNull();
    expect(document.querySelectorAll('.ant-btn-primary')).toHaveLength(1);
    await userEvent.click(screen.getByRole('button', { name: 'Fırsatın tutarını seçin' }));
    await waitFor(() => expect(adres.yol()).toBe('/crm/teklifler/TKL-0001'));
    expect(asama()).toBe('teklif');
  });

  it('kazanıldı düğmesi aşamayı değiştirmez, aynı soruya götürür', async () => {
    kabulEt();
    const adres = ac('FRS-0001');
    await userEvent.click(await screen.findByRole('button', { name: 'Kazanıldı yapın' }));
    await waitFor(() => expect(adres.yol()).toBe('/crm/teklifler/TKL-0001'));
    expect(asama()).toBe('teklif');
  });

  it('teklif sayfa açıkken kabul edildiyse de soruyu atlamaz', async () => {
    const adres = ac('FRS-0001');
    const dugme = await screen.findByRole('button', { name: 'Kazanıldı yapın' });
    expect((await screen.findAllByText('Teklifin cevabını sorun.')).length).toBeGreaterThan(1);
    kabulEt();
    await userEvent.click(dugme);
    await waitFor(() => expect(adres.yol()).toBe('/crm/teklifler/TKL-0001'));
    expect(asama()).toBe('teklif');
  });

  it('teklifler okunamazsa aşamayı değiştirmez ve nedenini yazar', async () => {
    ac('FRS-0001');
    const dugme = await screen.findByRole('button', { name: 'Kazanıldı yapın' });
    sunucu.use(http.get('*/api/v1/crm/teklifler', () => HttpResponse.error()));
    await userEvent.click(dugme);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(asama()).toBe('teklif');
  });

  it('kabul edilmiş teklif yoksa tek dokunuşla kazanır', async () => {
    ac('FRS-0001');
    await userEvent.click(await screen.findByRole('button', { name: 'Kazanıldı yapın' }));
    await waitFor(() => expect(asama()).toBe('kazanildi'));
  });
});

describe('Fırsat sayfası: teklif okunamazsa', () => {
  it('bölüm hatada kalır, teklif kendiliğinden yeniden istenmez, düğme yeniden ister', async () => {
    let istek = 0;
    let bozuk = true;
    sunucu.use(
      http.get('*/api/v1/crm/teklifler', () => {
        istek += 1;
        return bozuk
          ? HttpResponse.json({ kod: 'x', mesaj: 'Teklifler okunamadı.' }, { status: 500 })
          : HttpResponse.json({ teklifler: [] });
      }),
    );
    // Bölümün her hâli sırayla yazılır. Kısa süren "yükleniyor" da görünür.
    const haller: string[] = [];
    const gozcu = new MutationObserver(() => {
      const bolum = document.querySelector('[data-bolum="firsatin-teklifi"]');
      if (!bolum) return;
      const hal = bolum.textContent?.includes('Teklifler okunamadı.') ? 'hata' : 'baska';
      if (haller.at(-1) !== hal) haller.push(hal);
    });
    gozcu.observe(document.body, { childList: true, subtree: true, characterData: true });

    ac('FRS-0001');
    const kart = await screen.findByRole('region', { name: 'Akın Mobilya yıllık paket' });
    const bolum = await waitFor(() => {
      const oge = kart.querySelector<HTMLElement>('[data-bolum="firsatin-teklifi"]');
      if (!oge) throw new Error('Teklif bölümü yok');
      return oge;
    });
    const dugme = await within(bolum).findByRole('button', { name: 'Tekrar deneyin' });
    // Kendiliğinden giden bir istek olsaydı bu sürede giderdi.
    await new Promise((coz) => setTimeout(coz, 300));
    gozcu.disconnect();
    expect(haller).toEqual(['hata']);
    expect(istek).toBe(1);

    bozuk = false;
    await userEvent.click(dugme);
    await waitFor(() => expect(bolum).not.toHaveTextContent('Teklifler okunamadı.'));
    expect(within(bolum).queryByRole('button', { name: 'Tekrar deneyin' })).toBeNull();
    expect(istek).toBe(2);
  });
});
