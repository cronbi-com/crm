/**
 * Kabul cümlesi: Kaydedilmemiş yazı ya da seçim sessizce kaybolmaz.
 * Yazı ekranda kalıyorsa soru çıkmaz. Yazı gidecekse önce sorulur.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { adaySayfaCiz } from '../test/adaySayfaCiz';
import { adimaGit } from '../test/akis';

class GozlemciYerine {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const UZUN = { timeout: 15_000 };
const BOLUNMUS = '/crm/adaylar?gorunum=bolunmus';
const SORU = 'Yazdıklarınız kaydedilmedi';

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', GozlemciYerine);
  sunucu.listen({ onUnhandledFrame: 'error' });
});
beforeEach(() => {
  ornekRolSec('ortak');
  matchMediaKur(1280);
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

const notAlani = () => screen.findByRole('textbox', { name: 'Not' }, UZUN);
/** Test ortamında bütün çekmecelerin başlık kimliği aynıdır. Soru başlığının yazısıyla bulunur. */
const soru = async () => {
  const pencere = (await screen.findByText(SORU, {}, UZUN)).closest<HTMLElement>('[role="dialog"]');
  if (!pencere) throw new Error('Soru bir pencerede değil');
  return pencere;
};
const soruYok = () => expect(screen.queryByText(SORU)).not.toBeInTheDocument();
const listeBagi = (sira: number) => {
  const bag = within(screen.getByRole('navigation', { name: 'Aday listesi' })).getAllByRole('link')[
    sira
  ];
  if (!bag) throw new Error('Listede aday yok');
  return bag;
};
/** Açık adayın adı. Ayrıntının ilk başlığıdır. */
const acikAd = () =>
  document.querySelector('[data-parca="kayit-basi"] h2')?.textContent ?? 'ayrıntı yok';

async function ara(metin: string) {
  const kutu = screen.getByRole('searchbox', { name: 'Ad, telefon, e-posta ya da kod yazın' });
  await userEvent.clear(kutu);
  await userEvent.type(kutu, `${metin}{Enter}`);
}

describe('liste ve ayrıntı görünümünde yarım not', () => {
  it('arama listeyi değiştirir, açık aday ve yarım not ekranda kalır, soru çıkmaz', async () => {
    const yonlendirici = adaySayfaCiz(BOLUNMUS);
    await adimaGit('Not');
    await userEvent.type(await notAlani(), 'Yarım kalan not');
    const ad = acikAd();
    await ara('Emre');
    await waitFor(() => expect(yonlendirici.state.location.search).toMatchObject({ ara: 'Emre' }));
    await waitFor(() => expect(listeBagi(0)).toHaveTextContent('Emre'), UZUN);
    soruYok();
    // Aranan kişi açık aday değildir. Açık aday yeni listede yoktur.
    expect(ad).not.toContain('Emre');
    expect(acikAd()).toBe(ad);
    expect(await notAlani()).toHaveValue('Yarım kalan not');
    // Aramaya uyan aday olmasa da ve liste gelmese de yazı durur.
    await ara('böyle biri yok');
    await screen.findByText('Bu arama için aday yok.', {}, UZUN);
    expect(await notAlani()).toHaveValue('Yarım kalan not');
    sunucu.use(http.get('*/crm/adaylar', () => HttpResponse.json({}, { status: 500 })));
    await ara('başka');
    await screen.findByRole('button', { name: /[Tt]ekrar/ }, UZUN);
    expect(await notAlani()).toHaveValue('Yarım kalan not');
    soruYok();
  }, 40_000);

  it('açık adaya listeden basınca soru çıkmaz, başka adaya basınca çıkar', async () => {
    const yonlendirici = adaySayfaCiz(BOLUNMUS);
    await adimaGit('Not');
    await userEvent.type(await notAlani(), 'Yarım kalan not');
    const ad = acikAd();
    await userEvent.click(listeBagi(0));
    await waitFor(() => expect(yonlendirici.state.location.search).toHaveProperty('secili'));
    soruYok();
    expect(await notAlani()).toHaveValue('Yarım kalan not');

    await userEvent.click(listeBagi(1));
    await userEvent.click(within(await soru()).getByRole('button', { name: 'Sayfada kalın' }));
    expect(acikAd()).toBe(ad);
    expect(await notAlani()).toHaveValue('Yarım kalan not');
    await userEvent.click(listeBagi(1));
    await userEvent.click(within(await soru()).getByRole('button', { name: 'Kaydetmeden çıkın' }));
    await waitFor(() => expect(acikAd()).not.toBe(ad), UZUN);
    await adimaGit('Not');
    expect(await notAlani()).toHaveValue('');
  }, 40_000);

  it('görünüm değişince önce sorar', async () => {
    const yonlendirici = adaySayfaCiz(BOLUNMUS);
    await adimaGit('Not');
    await userEvent.type(await notAlani(), 'Yarım kalan not');
    void yonlendirici.navigate({ to: '/crm/adaylar', search: {} } as never);
    await userEvent.click(within(await soru()).getByRole('button', { name: 'Sayfada kalın' }));
    expect(await notAlani()).toHaveValue('Yarım kalan not');
    expect(yonlendirici.state.location.search).toMatchObject({ gorunum: 'bolunmus' });
  }, 40_000);

  it('yazı yokken arama yeni listenin ilk adayını açar', async () => {
    adaySayfaCiz(BOLUNMUS);
    await adimaGit('Not');
    await notAlani();
    await userEvent.type(await notAlani(), 'a');
    await userEvent.clear(await notAlani());
    await ara('Emre');
    await waitFor(() => expect(acikAd()).toContain('Emre'), UZUN);
  }, 40_000);
});

describe('karttan açılan durum penceresi', () => {
  const pencere = async () => {
    const oge = (await screen.findByText(/: durumu değiştirin$/, {}, UZUN)).closest<HTMLElement>(
      '[role="dialog"]',
    );
    if (!oge) throw new Error('Durum penceresi yok');
    return oge;
  };
  async function ac() {
    matchMediaKur(320);
    adaySayfaCiz('/crm/adaylar');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Durum seçin: Ayşe Korkmaz' }, UZUN),
    );
    return within(await pencere());
  }
  const anaDugmeler = async () =>
    [...(await pencere()).querySelectorAll('[data-katalog="ana-dugme"]')].map((x) => x.textContent);

  it.each(['Kartlara dönün', 'Pencereyi kapatın', 'Escape'])(
    'seçim varken "%s" önce sorar, seçim kalır',
    async (yol) => {
      const ici = await ac();
      await userEvent.click(await ici.findByRole('button', { name: 'Açmadı' }, UZUN));
      if (yol === 'Escape') await userEvent.keyboard('{Escape}');
      else await userEvent.click(ici.getByRole('button', { name: yol }));
      await userEvent.click(within(await soru()).getByRole('button', { name: 'Pencerede kalın' }));
      expect(await pencere()).toBeInTheDocument();
      expect(await anaDugmeler()).toEqual(['Sonucu kaydedin']);
    },
    40_000,
  );

  it('kaydedince ana düğme kartlara döner ve kapanışta soru çıkmaz', async () => {
    const ici = await ac();
    await ici.findByRole('button', { name: 'Açmadı' }, UZUN);
    expect(await anaDugmeler()).toEqual(['Kartlara dönün']);
    await userEvent.click(ici.getByRole('button', { name: 'Açmadı' }));
    expect(await anaDugmeler()).toEqual(['Sonucu kaydedin']);
    await userEvent.click(ici.getByRole('button', { name: 'Sonucu kaydedin' }));
    await waitFor(async () => expect(await anaDugmeler()).toEqual(['Kartlara dönün']), UZUN);
    await userEvent.click(ici.getByRole('button', { name: 'Kartlara dönün' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), UZUN);
  }, 40_000);

  it('kayıt sürerken kapatan kişi bekler, kayıt bitince pencere kapanır', async () => {
    let bitir = (): void => undefined;
    const kapi = new Promise<void>((cozul) => {
      bitir = cozul;
    });
    sunucu.use(
      http.post('*/crm/adaylar/:kod/gorusme-sonucu', async () => {
        await kapi;
        return undefined;
      }),
    );
    const ici = await ac();
    await userEvent.click(await ici.findByRole('button', { name: 'Açmadı' }, UZUN));
    await userEvent.click(ici.getByRole('button', { name: 'Sonucu kaydedin' }));
    await userEvent.click(ici.getByRole('button', { name: 'Kartlara dönün' }));
    expect(await screen.findByText('Kayıt sürüyor', {}, UZUN)).toBeInTheDocument();
    expect(screen.getByText(/kayıt bitince pencere kapanır\./)).toBeInTheDocument();
    soruYok();
    bitir();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), UZUN);
  }, 40_000);

  it('beklenen kayıt eski sürümden reddedilirse soru kapanır, pencere ve hata durur', async () => {
    let bitir = (): void => undefined;
    const kapi = new Promise<void>((cozul) => {
      bitir = cozul;
    });
    sunucu.use(
      http.post('*/crm/adaylar/:kod/gorusme-sonucu', async () => {
        await kapi;
        return HttpResponse.json({ kod: 'surum-eski', mesaj: 'Kayıt değişti.' }, { status: 409 });
      }),
    );
    const ici = await ac();
    await userEvent.click(await ici.findByRole('button', { name: 'Açmadı' }, UZUN));
    await userEvent.click(ici.getByRole('button', { name: 'Sonucu kaydedin' }));
    await userEvent.click(ici.getByRole('button', { name: 'Kartlara dönün' }));
    await screen.findByText('Kayıt sürüyor', {}, UZUN);
    bitir();
    await waitFor(() => expect(screen.queryByText('Kayıt sürüyor')).toBeNull(), UZUN);
    expect(within(await pencere()).getByRole('alert')).toHaveTextContent('Kayıt değişti.');
  }, 40_000);

  it('kaydedilemeyen not alanda kalır, hata görünür, kapatınca sorulur, yeniden kaydedilir', async () => {
    const METIN = 'Salı günü arayacağım.';
    const hata = () =>
      HttpResponse.json({ kod: 'x', mesaj: 'Sunucu cevap vermedi.' }, { status: 500 });
    sunucu.use(
      http.post('*/crm/notlar', hata),
      http.post('*/crm/adaylar/:kod/gorusme-sonucu', hata),
    );
    const ici = await ac();
    const not = await ici.findByRole('textbox', { name: 'Not' }, UZUN);
    await userEvent.type(not, METIN);
    await userEvent.click(await ici.findByRole('button', { name: 'Sonucu kaydedin' }, UZUN));
    expect(await ici.findByRole('alert', {}, UZUN)).toHaveTextContent('Sunucu cevap vermedi.');
    expect(not).toHaveValue(METIN);
    await userEvent.click(ici.getByRole('button', { name: 'Kartlara dönün' }));
    const pencerede = within(await soru());
    expect(pencerede.getByText(/^Kayıt olmadı\./)).toBeInTheDocument();
    await userEvent.click(pencerede.getByRole('button', { name: 'Pencerede kalın' }));
    // Bekleme simgesinin adı jsdom'da düğmenin adından kalkmaz.
    sunucu.resetHandlers();
    await userEvent.click(await ici.findByRole('button', { name: /Sonucu kaydedin$/ }, UZUN));
    await waitFor(async () => expect(await anaDugmeler()).toEqual(['Kartlara dönün']), UZUN);
    expect(crmDeposu().notlar.filter((n) => n.metin === METIN)).toHaveLength(1);
  }, 40_000);

  it('kaydetmeden çıkan kişinin penceresi kapanır', async () => {
    const ici = await ac();
    await userEvent.click(await ici.findByRole('button', { name: 'Açmadı' }, UZUN));
    await userEvent.click(ici.getByRole('button', { name: 'Kartlara dönün' }));
    await userEvent.click(
      within(await soru()).getByRole('button', { name: 'Kaydetmeden kapatın' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), UZUN);
  }, 40_000);
});

it('son adımdaki hazır not penceresinde yarım kalan not için de sorar', async () => {
  const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001');
  await adimaGit('Sonrası');
  await userEvent.click(await screen.findByRole('button', { name: /^Hazır not ekleyin/ }, UZUN));
  const cekmece = within(await screen.findByRole('dialog', { name: 'Not ekleyin' }, UZUN));
  await userEvent.click(await cekmece.findByRole('button', { name: /Başka not/ }, UZUN));
  await userEvent.type(await cekmece.findByRole('textbox'), 'Yarım kalan hızlı not');
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument(), UZUN);
  void yonlendirici.navigate({ to: '/crm/adaylar' });
  await userEvent.click(within(await soru()).getByRole('button', { name: 'Kaydetmeden çıkın' }));
  await waitFor(() => expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar'));
}, 40_000);
