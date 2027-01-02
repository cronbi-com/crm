/**
 * Kabul cümlesi: Fırsat sayfası dört adımlık bir iştir: görüşün, notu yazın, teklifi hazırlayın, aşamayı seçin.
 * Ekranda bir anda yalnız bir adım durur. Yazılan not adım değişince kaybolmaz.
 * Kapalı fırsatta ve yalnız okuyan kişide işe yaramayan adım çizilmez.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { adimBasligi, adimaGit, kaynakDugmesi, kaynakSatiri } from '../test/akis';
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
const UZUN = { timeout: 15_000 };

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', GozlemciYerine);
  sunucu.listen({ onUnhandledFrame: 'error' });
});
beforeEach(() => matchMediaKur(1280));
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

type Rol = Parameters<typeof sayfaCiz>[1];
const ac = (kod: string, rol: Rol = 'ortak', ek = '') =>
  sayfaCiz(
    () => <FirsatSayfasi adresKimligi="crm-firsat" />,
    rol,
    '/crm/firsatlar/$firsatKodu',
    `/crm/firsatlar/${kod}${ek}`,
  );
const dugme = (ad: string | RegExp) => screen.findByRole('button', { name: ad }, UZUN);
const anaDugmeler = () =>
  [...document.querySelectorAll('[data-katalog="ana-dugme"]')].map((oge) => oge.textContent);
const yan = () => within(screen.getByRole('complementary'));
const adimAdlari = () =>
  [...document.querySelectorAll('[data-adim]')].map((oge) => oge.getAttribute('data-adim'));

describe('fırsatın adımları', () => {
  it('görüşmeyle açılır, her adımda yalnız o adımın işi ve yan bilgisi durur', async () => {
    ac('FRS-0001');
    await adimBasligi('Müşteriyle görüşün');
    expect(adimAdlari()).toEqual(['gorusme', 'not', 'teklif', 'asama']);
    expect(anaDugmeler()).toEqual(['Telefonla arayın']);
    expect(yan().getByRole('region', { name: 'Müşteri' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Satış aşaması' })).toBeNull();
    await adimaGit('Not');
    expect(await screen.findByRole('textbox', { name: 'Yeni not' })).toBeInTheDocument();
    expect(anaDugmeler()).toEqual(['Devam edin']);
    await userEvent.click(await dugme('Devam edin'));
    await adimBasligi('Müşterinin cevabını bekleyin');
    expect(anaDugmeler()).toEqual(['Aşama adımına geçin']);
    expect(yan().getByText('Beklenen kapanış')).toBeInTheDocument();
    await adimaGit('Aşama');
    await adimBasligi('Aşamayı seçin');
    expect(screen.getByRole('list', { name: 'Satış aşaması' })).toBeInTheDocument();
    expect(anaDugmeler()).toHaveLength(1);
    expect(yan().getByText('Beklenen değer')).toBeInTheDocument();
    expect(await dugme('Sıradaki fırsata geçin')).toBeInTheDocument();
  }, 40_000);

  it('yazılan not adım değişince kalır, kaydedilmediği yazar, kaydedince devam edilir', async () => {
    ac('FRS-0001', 'ortak', '?akis=not');
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Yeni not' }, UZUN),
      'Salı dönecek.',
    );
    expect(anaDugmeler()).toEqual(['Notu kaydedin ve devam edin']);
    await adimaGit('Aşama');
    expect(document.querySelector('[data-adim="not"]')).toHaveAccessibleName(/kaydedilmedi/);
    expect(document.querySelector('[data-parca="kaydedilmedi"]')).toHaveTextContent(
      'Yazdığınız notu kaydetmediniz.',
    );
    await adimaGit('Not');
    expect(await screen.findByRole('textbox', { name: 'Yeni not' })).toHaveValue('Salı dönecek.');
    await userEvent.click(await dugme('Notu kaydedin ve devam edin'));
    await adimBasligi('Müşterinin cevabını bekleyin');
    await waitFor(
      () => expect(crmDeposu().notlar.some((n) => n.metin === 'Salı dönecek.')).toBe(true),
      UZUN,
    );
  }, 40_000);

  it('kaydedilemeyen not öteki adımda da söylenir ve kaybolmaz', async () => {
    sunucu.use(
      http.post('*/api/v1/crm/notlar', () =>
        HttpResponse.json({ kod: 'x', mesaj: 'Sunucu cevap vermedi.' }, { status: 500 }),
      ),
    );
    ac('FRS-0001', 'ortak', '?akis=not');
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Yeni not' }, UZUN),
      'Salı dönecek.',
    );
    await userEvent.click(await dugme('Notu kaydedin ve devam edin'));
    await adimBasligi('Müşterinin cevabını bekleyin');
    expect(await screen.findByRole('alert', {}, UZUN)).toHaveTextContent('Notunuz kaydedilemedi.');
    await userEvent.click(await dugme('Nota dönün'));
    expect(await screen.findByText('Salı dönecek.')).toBeInTheDocument();
    expect(await dugme('Yeniden gönderin')).toBeInTheDocument();
  }, 40_000);

  it('kabul edilmiş teklif ilk adımda söylenir ve aşama adımına götürür', async () => {
    const teklif = crmDeposu().teklifler.find((k) => k.kod === 'TKL-0001');
    if (teklif) teklif.durum = 'kabul';
    ac('FRS-0001');
    expect(
      await screen.findByText(
        'Müşteri TKL-0001 numaralı teklifi kabul etti. Şimdi fırsatın tutarını seçin.',
        {},
        UZUN,
      ),
    ).toBeInTheDocument();
    await userEvent.click(await dugme('Aşama adımına geçin'));
    await adimBasligi('Aşamayı seçin');
    expect(anaDugmeler()).toEqual(['Fırsatın tutarını seçin']);
  }, 40_000);

  it('aynı anda gelen ikinci basış aşamayı ikinci kez yazmaz', async () => {
    const yazmalar: string[] = [];
    sunucu.events.on('request:start', ({ request }) => {
      if (request.method !== 'GET' && request.url.includes('/crm/firsatlar/')) {
        yazmalar.push(request.url);
      }
    });
    ac('FRS-0001', 'ortak', '?akis=asama');
    const gecir = await dugme('“Pazarlık” aşamasına geçin');
    act(() => {
      gecir.click();
      gecir.click();
    });
    await waitFor(
      () => expect(crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001')?.asama).toBe('pazarlik'),
      UZUN,
    );
    expect(yazmalar).toHaveLength(1);
    sunucu.events.removeAllListeners();
  }, 40_000);

  it('kaynak satırları içini söyler, fırsat bilgileri tamdır', async () => {
    ac('FRS-0001');
    await adimBasligi('Müşteriyle görüşün');
    for (const ad of ['Geçmiş', 'Notlar', 'Görevler', 'Kişiler ve kartvizitler', 'Dosyalar']) {
      expect(await kaynakDugmesi(ad)).toHaveAttribute('aria-expanded', 'false');
    }
    const bilgiler = within(await kaynakSatiri('Fırsat bilgileri'));
    expect(bilgiler.getByText('Müşteri kim?')).toBeInTheDocument();
    expect(bilgiler.getByText('Kazanma olasılığı ne?')).toBeInTheDocument();
  }, 40_000);
});

describe('işe yaramayan adım çizilmez', () => {
  it('kapalı fırsatta teklif adımı yoktur, sonuç yazar', async () => {
    const kayit = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
    if (kayit) kayit.asama = 'kazanildi';
    ac('FRS-0001');
    await adimBasligi('Bu fırsat kapandı');
    expect(adimAdlari()).toEqual(['gorusme', 'not', 'asama']);
    expect(screen.getByText('Bu fırsatı kazandınız.')).toBeInTheDocument();
    await waitFor(() => expect(anaDugmeler()).toEqual(['Sıradaki fırsata geçin']), UZUN);
    expect(await kaynakDugmesi('Teklifler')).toBeInTheDocument();
    await adimaGit('Aşama');
    await adimBasligi('Fırsatın sonucu');
    expect(screen.queryByRole('button', { name: 'Kaybedildi yapın' })).toBeNull();
  }, 40_000);

  it('yalnız okuyan kişide adım çubuğu yoktur, aşama ve teklifler okunur', async () => {
    ornekRolSec('muhasebe');
    ac('FRS-0001', 'muhasebe', '?akis=asama');
    await adimBasligi('Müşteriyle görüşün');
    expect(adimAdlari()).toEqual([]);
    expect(screen.getByRole('list', { name: 'Satış aşaması' })).toBeInTheDocument();
    expect(await screen.findByText('Bu kaydı yalnız görebilirsiniz.')).toBeInTheDocument();
    expect(await kaynakDugmesi('Teklifler')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
  }, 40_000);
});

/** jsdom `tel:` adresine gitmez. Gerçek gidiş burada durur. */
async function ara() {
  const dur = (olay: MouseEvent) => olay.preventDefault();
  window.addEventListener('click', dur);
  await adimBasligi('Müşteriyle görüşün');
  const baglanti = document.querySelector('a[data-katalog="ana-dugme"]');
  if (!baglanti) throw new Error('Arama düğmesi yok.');
  await userEvent.click(baglanti);
  window.removeEventListener('click', dur);
  await adimBasligi('Görüşmeyi yazın');
}
/** Giden görüşme ve not istekleri, sırayla. */
function yazmalariIzle() {
  const giden: { uc: string; govde: unknown }[] = [];
  const izle = (uc: string) =>
    http.post(`*/api/v1/crm/${uc}`, async ({ request }) => {
      giden.push({ uc, govde: await request.clone().json() });
      return undefined;
    });
  sunucu.use(izle('hareketler'), izle('notlar'));
  return giden;
}
const gorusmeAlani = () => screen.findByRole('textbox', { name: 'Görüşmede ne konuştunuz?' }, UZUN);
const notAlani = () => screen.findByRole('textbox', { name: 'Yeni not' }, UZUN);
const gorusmesiz = (kod: string) => {
  const depo = crmDeposu();
  depo.hareketler = depo.hareketler.filter((h) => h.kayit_kodu !== kod);
};

describe('aramadan sonra yazılan görüşme', () => {
  it('görüşme olarak kaydedilir, not olarak ikinci kez yazılmaz, eksik uyarısı kalkar', async () => {
    gorusmesiz('FRS-0001');
    const giden = yazmalariIzle();
    ac('FRS-0001');
    await ara();
    await userEvent.type(await gorusmeAlani(), 'Fiyatı sordu.');
    expect(anaDugmeler()).toEqual(['Görüşmeyi kaydedin ve devam edin']);
    await userEvent.click(await dugme('Görüşmeyi kaydedin ve devam edin'));
    await waitFor(
      () =>
        expect(document.querySelector('[data-adim="gorusme"]')).toHaveAccessibleName(/Aradınız/),
      UZUN,
    );
    expect(giden).toEqual([
      {
        uc: 'hareketler',
        govde: {
          kayit_turu: 'firsat',
          kayit_kodu: 'FRS-0001',
          alanlar: { tur: 'arama', ozet: 'Fiyatı sordu.' },
        },
      },
    ]);
    await adimaGit('Aşama');
    expect(screen.queryByText('Bir görüşme kaydedin.')).toBeNull();
    await adimaGit('Görüşün');
    expect(await yan().findByText('Fiyatı sordu.')).toBeInTheDocument();
    // Görüşme yazıldı. Sonraki yazı düz nottur.
    await adimaGit('Not');
    expect(await notAlani()).toHaveValue('');
  }, 40_000);

  it('görüşemeyen kişi yazısını not olarak kaydeder, ekran “Aradınız” demez', async () => {
    const giden = yazmalariIzle();
    ac('FRS-0001');
    await ara();
    await userEvent.type(await gorusmeAlani(), 'Telefon kapalıydı.');
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Müşteriyle görüşemedim. Yazdığım not olsun.' }),
    );
    expect(await notAlani()).toHaveValue('Telefon kapalıydı.');
    await userEvent.click(await dugme('Notu kaydedin ve devam edin'));
    await waitFor(() => expect(giden.map((x) => x.uc)).toEqual(['notlar']), UZUN);
    await waitFor(
      () => expect(document.querySelector('[data-adim="not"]')).toHaveAccessibleName(/Kaydedildi/),
      UZUN,
    );
    expect(document.querySelector('[data-adim="gorusme"]')).not.toHaveAccessibleName(/Aradınız/);
  }, 40_000);

  it('kaydedilemeyen görüşme durur, yeniden gönderince bir kez yazılır', async () => {
    let deneme = 0;
    sunucu.use(
      http.post('*/api/v1/crm/hareketler', async ({ request }) => {
        deneme += 1;
        if (deneme > 1) return undefined;
        // Sunucu kaydı yazdı, cevabı yolda kayboldu.
        const govde = (await request.clone().json()) as { alanlar: { ozet: string } };
        const ornek = crmDeposu().hareketler.find((h) => h.kayit_kodu === 'FRS-0001');
        if (!ornek) throw new Error('Örnek hareket yok.');
        crmDeposu().hareketler.push({
          ...ornek,
          kod: 'HRK-9999',
          tur: 'arama',
          ozet: govde.alanlar.ozet,
        });
        return HttpResponse.error();
      }),
    );
    ac('FRS-0001');
    await ara();
    await userEvent.type(await gorusmeAlani(), 'Fiyatı sordu.');
    await userEvent.click(await dugme('Görüşmeyi kaydedin ve devam edin'));
    // Sunucu yazdı, cevap kayboldu. Ekran "kaydedilemedi" diyemez.
    expect(await screen.findByRole('alert', {}, UZUN)).toHaveTextContent(
      'Cevap gelmedi. Yazınız kaydedilmiş olabilir.',
    );
    expect(document.querySelector('[data-adim="gorusme"]')).not.toHaveAccessibleName(/Aradınız/);
    await userEvent.click(await dugme('Nota dönün'));
    expect(await screen.findByText('Fiyatı sordu.')).toBeInTheDocument();
    await userEvent.click(await dugme('Yeniden gönderin'));
    await waitFor(
      () =>
        expect(document.querySelector('[data-adim="gorusme"]')).toHaveAccessibleName(/Aradınız/),
      UZUN,
    );
    expect(crmDeposu().hareketler.filter((h) => h.ozet === 'Fiyatı sordu.')).toHaveLength(1);
    expect(deneme).toBe(1);
  }, 40_000);

  it('görüşme 500 karakteri aşınca kaydolmaz, yazı durur ve neden yazar', async () => {
    const giden = yazmalariIzle();
    ac('FRS-0001', 'ortak', '?akis=not');
    const uzun = 'a'.repeat(501);
    const alan = await notAlani();
    await userEvent.click(alan);
    await userEvent.paste(uzun);
    await adimaGit('Görüşün');
    await ara();
    await userEvent.type(await gorusmeAlani(), '{Control>}{Enter}{/Control}');
    expect(await screen.findByRole('alert', {}, UZUN)).toHaveTextContent(
      'Görüşme yazısı en çok 500 karakter olur. Yazıyı kısaltın.',
    );
    expect(await gorusmeAlani()).toHaveValue(uzun);
    expect(giden).toEqual([]);
  }, 40_000);

  it('görev satırından arama da görüşmeyi başlatır', async () => {
    ac('FRS-0001', 'ortak', '?akis=not');
    await notAlani();
    const baglanti = document.querySelector<HTMLElement>('[data-parca="adim"] a[href^="tel:"]');
    if (!baglanti) throw new Error('Görevde arama düğmesi yok.');
    const dur = (olay: MouseEvent) => olay.preventDefault();
    window.addEventListener('click', dur);
    await userEvent.click(baglanti);
    window.removeEventListener('click', dur);
    expect(await gorusmeAlani()).toBeInTheDocument();
  }, 40_000);
});

describe('yazı alanı ve geçiş', () => {
  it('Enter alt satıra geçer, Ctrl ve Cmd ile Enter kaydeder', async () => {
    const giden = yazmalariIzle();
    ac('FRS-0001', 'ortak', '?akis=not');
    await userEvent.type(await notAlani(), 'Bir{Enter}İki');
    expect(await notAlani()).toHaveValue('Bir\nİki');
    expect(giden).toEqual([]);
    await userEvent.type(await notAlani(), '{Meta>}{Enter}{/Meta}');
    await waitFor(() => expect(giden).toHaveLength(1), UZUN);
  }, 40_000);

  it('sıradaki fırsata kayıt bitince geçer', async () => {
    sunucu.use(
      http.post('*/api/v1/crm/notlar', async () => {
        await delay(300);
        return undefined;
      }),
    );
    const sayfa = ac('FRS-0001', 'ortak', '?akis=not');
    await userEvent.type(await notAlani(), 'Salı dönecek.');
    const gec = await dugme('Kaydedin ve sıradaki fırsata geçin');
    await userEvent.click(gec);
    expect(sayfa.yol()).toContain('/crm/firsatlar/FRS-0001');
    await waitFor(() => expect(sayfa.yol()).not.toContain('/crm/firsatlar/FRS-0001'), UZUN);
    expect(crmDeposu().notlar.filter((n) => n.metin === 'Salı dönecek.')).toHaveLength(1);
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 40_000);

  it('kayıt olmazsa kişi kayıtta kalır ve yazdığını görür', async () => {
    sunucu.use(
      http.post('*/api/v1/crm/notlar', () =>
        HttpResponse.json({ kod: 'x', mesaj: 'Sunucu cevap vermedi.' }, { status: 500 }),
      ),
    );
    const sayfa = ac('FRS-0001', 'ortak', '?akis=not');
    await userEvent.type(await notAlani(), 'Salı dönecek.');
    await userEvent.click(await dugme('Kaydedin ve sıradaki fırsata geçin'));
    expect(await dugme('Yeniden gönderin')).toBeInTheDocument();
    expect(screen.getByText('Salı dönecek.')).toBeInTheDocument();
    expect(sayfa.yol()).toContain('/crm/firsatlar/FRS-0001');
  }, 40_000);

  it('kayıt sürerken çıkan kişi bekler, adım değişince sorulmaz', async () => {
    let bitir = (): void => undefined;
    const kapi = new Promise<void>((cozul) => {
      bitir = cozul;
    });
    sunucu.use(
      http.post('*/api/v1/crm/notlar', async () => {
        await kapi;
        return undefined;
      }),
    );
    const sayfa = ac('FRS-0001', 'ortak', '?akis=not');
    await userEvent.type(await notAlani(), 'Salı dönecek.');
    await userEvent.click(await dugme('Notu kaydedin ve devam edin'));
    await adimaGit('Aşama');
    expect(screen.queryByRole('dialog')).toBeNull();
    await userEvent.click(await dugme('Sıradaki fırsata geçin'));
    const soru = await screen.findByRole('dialog', {}, UZUN);
    expect(soru).toHaveTextContent('Kayıt sürüyor');
    expect(soru).not.toHaveTextContent(/silinir|kaydedilmedi/);
    expect(sayfa.yol()).toContain('/crm/firsatlar/FRS-0001');
    bitir();
    await waitFor(() => expect(sayfa.yol()).not.toContain('/crm/firsatlar/FRS-0001'), UZUN);
  }, 40_000);
});

describe('aşama kaydı sürerken çıkış', () => {
  const kapi = () => {
    let bitir = (): void => undefined;
    const acilir = new Promise<void>((cozul) => {
      bitir = cozul;
    });
    return { acilir, bitir };
  };

  it('kişi bekler, kayıt bitince seçtiği yere gider', async () => {
    const { acilir, bitir } = kapi();
    sunucu.use(
      http.patch('*/api/v1/crm/firsatlar/:kod', async () => {
        await acilir;
        return undefined;
      }),
    );
    const sayfa = ac('FRS-0001', 'ortak', '?akis=asama');
    await userEvent.click(await dugme('“Pazarlık” aşamasına geçin'));
    await userEvent.click(await dugme('Sıradaki fırsata geçin'));
    expect(await screen.findByRole('dialog', {}, UZUN)).toHaveTextContent('Kayıt sürüyor');
    expect(sayfa.yol()).toContain('/crm/firsatlar/FRS-0001');
    bitir();
    await waitFor(() => expect(sayfa.yol()).not.toContain('FRS-0001'), UZUN);
    expect(crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001')?.asama).toBe('pazarlik');
  }, 40_000);

  it('aşama kaydedilemezse kişi kalır ve nedenini okur', async () => {
    const { acilir, bitir } = kapi();
    sunucu.use(
      http.patch('*/api/v1/crm/firsatlar/:kod', async () => {
        await acilir;
        return HttpResponse.json({ kod: 'surum-eski', mesaj: 'Kayıt değişti.' }, { status: 409 });
      }),
    );
    const sayfa = ac('FRS-0001', 'ortak', '?akis=asama');
    await userEvent.click(await dugme('“Pazarlık” aşamasına geçin'));
    await userEvent.click(await dugme('Sıradaki fırsata geçin'));
    await screen.findByRole('dialog', {}, UZUN);
    bitir();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
    expect(sayfa.yol()).toContain('/crm/firsatlar/FRS-0001');
    expect(screen.getByRole('alert')).toHaveTextContent('Kayıt değişti.');
  }, 40_000);

  it('kabul edilmiş teklif varken çıkan kişi kalır, nedeni ve tutar düğmesini görür', async () => {
    const { acilir, bitir } = kapi();
    const sayfa = ac('FRS-0001', 'ortak', '?akis=asama');
    const kazandi = await dugme('Kazanıldı yapın');
    await waitFor(() => expect(kazandi).toBeEnabled(), UZUN);
    const teklif = crmDeposu().teklifler.find((k) => k.kod === 'TKL-0001');
    if (teklif) teklif.durum = 'kabul';
    sunucu.use(
      http.get('*/api/v1/crm/teklifler', async () => {
        await acilir;
        return undefined;
      }),
    );
    await userEvent.click(kazandi);
    await userEvent.click(await dugme('Sıradaki fırsata geçin'));
    bitir();
    // Aşama yazılmadı. Kişi çıkarılmaz ve tutar sorusuna kendiliğinden götürülmez.
    expect(await screen.findByText(/^Fırsat henüz kazanıldı olmadı\./, {}, UZUN)).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
    await new Promise((cozul) => setTimeout(cozul, 300));
    expect(sayfa.yol()).toContain('/crm/firsatlar/FRS-0001');
    await userEvent.click(await dugme(/Fırsatın tutarını seçin$/));
    await waitFor(() => expect(sayfa.yol()).toContain('/crm/teklifler/TKL-0001'), UZUN);
  }, 40_000);
});

describe('teklif adımı teklifin durumuna uyar', () => {
  const teklifYap = (durum: 'taslak' | 'gonderildi' | 'kabul' | null) => {
    const depo = crmDeposu();
    if (durum === null) depo.teklifler = depo.teklifler.filter((k) => k.firsat_kodu !== 'FRS-0001');
    for (const teklif of depo.teklifler) {
      if (teklif.firsat_kodu === 'FRS-0001' && durum) teklif.durum = durum;
    }
  };
  it.each([
    [null, 'Teklifi hazırlayın', 'Teklif hazırlayın', 'Aşama adımına geçin'],
    ['taslak', 'Taslak teklifi bitirin', 'Taslağı açın', 'Aşama adımına geçin'],
    ['gonderildi', 'Müşterinin cevabını bekleyin', 'Aşama adımına geçin', 'Yeni teklif hazırlayın'],
    ['kabul', 'Müşteri teklifi kabul etti', 'Aşama adımına geçin', 'Yeni teklif hazırlayın'],
  ] as const)(
    'teklif %s ise başlık ve ana düğme',
    async (durum, baslik, ana, ikincil) => {
      teklifYap(durum);
      ac('FRS-0001', 'ortak', '?akis=teklif');
      await adimBasligi(baslik);
      expect(anaDugmeler()).toEqual([ana]);
      expect(await dugme(ikincil)).toBeInTheDocument();
    },
    40_000,
  );
});

describe('yan bilgi', () => {
  it('not ve görev yokken de durur ve gerçek bilgi verir', async () => {
    const depo = crmDeposu();
    depo.notlar = depo.notlar.filter((n) => n.kayit_kodu !== 'FRS-0001');
    depo.gorevler = depo.gorevler.filter((g) => g.kayit_kodu !== 'FRS-0001');
    const firsat = depo.firsatlar.find((f) => f.kod === 'FRS-0001');
    if (firsat) firsat.ihtiyac = 'Yeni kasa sistemi';
    ac('FRS-0001', 'ortak', '?akis=not');
    await notAlani();
    expect(yan().getByText('Yeni kasa sistemi')).toBeInTheDocument();
  }, 40_000);

  it('ilgili kişi bir kez yazar ve kişinin sayfasını açar', async () => {
    ac('FRS-0001');
    await adimBasligi('Müşteriyle görüşün');
    const kod = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001')?.kisi_kodu;
    expect(screen.getAllByText('İlgili kişi')).toHaveLength(1);
    expect(
      document.querySelector(`[data-parca="adim"] a[href="/crm/kisiler/${kod}"]`),
    ).not.toBeNull();
  }, 40_000);
});

describe('kayıttan sonra ve eksik bilgide', () => {
  it('başka adımda kaydedilen nottan sonra odak başlığa gelir, sonuç duyurulur', async () => {
    ac('FRS-0001', 'ortak', '?akis=not');
    await adimBasligi('Notu yazın');
    await userEvent.type(await notAlani(), 'Salı dönecek.');
    await adimaGit('Görüşün');
    await userEvent.click(await dugme('Notu kaydedin'));
    await waitFor(
      () => expect(screen.getByRole('heading', { name: 'Müşteriyle görüşün' })).toHaveFocus(),
      UZUN,
    );
    const cumle = await screen.findByText('Notunuz kaydedildi.', {}, UZUN);
    expect(cumle).toHaveAttribute('role', 'status');
  }, 40_000);

  it('eksik cümlesi bilginin yazıldığı yeri açar', async () => {
    gorusmesiz('FRS-0001');
    const firsat = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
    if (firsat) firsat.ihtiyac = null;
    ac('FRS-0001', 'ortak', '?akis=asama');
    await userEvent.click(await dugme('Müşterinin ihtiyacını yazın.'));
    const form = await screen.findByRole('dialog', {}, UZUN);
    expect(await within(form).findByRole('textbox', { name: /ihtiyacı/ }, UZUN)).toBeVisible();
    await userEvent.click(within(form).getByRole('button', { name: 'Pencereyi kapatın' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
  }, 40_000);

  it('eksik görüşme ve görev kendi formunda yazılır, kayıttan sonra cümle kalkar', async () => {
    gorusmesiz('FRS-0001');
    const depo = crmDeposu();
    depo.gorevler = depo.gorevler.filter((g) => g.kayit_kodu !== 'FRS-0001');
    ac('FRS-0001', 'ortak', '?akis=asama');
    await userEvent.click(await dugme('Sıradaki işi görev olarak ekleyin.'));
    expect(await screen.findByRole('dialog', {}, UZUN)).toHaveTextContent('Görev');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
    await userEvent.click(await dugme('Bir görüşme kaydedin.'));
    const form = within(await screen.findByRole('dialog', {}, UZUN));
    await userEvent.type(await form.findByRole('textbox', {}, UZUN), 'Fiyatı sordu.');
    await userEvent.click(form.getByRole('button', { name: 'Görüşmeyi kaydedin' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
    await waitFor(
      () => expect(screen.queryByRole('button', { name: 'Bir görüşme kaydedin.' })).toBeNull(),
      UZUN,
    );
    await adimBasligi('Aşamayı seçin');
    expect(crmDeposu().hareketler.some((h) => h.ozet === 'Fiyatı sordu.')).toBe(true);
    await waitFor(() => expect(document.activeElement).not.toBe(document.body), UZUN);
  }, 40_000);

  it('aşama sonucu adım değişince silinir', async () => {
    ac('FRS-0001', 'ortak', '?akis=asama');
    await userEvent.click(await dugme('“Pazarlık” aşamasına geçin'));
    await screen.findByText('Fırsatı “Pazarlık” aşamasına taşıdınız.', {}, UZUN);
    await adimaGit('Görüşün');
    expect(screen.queryByText('Fırsatı “Pazarlık” aşamasına taşıdınız.')).toBeNull();
  }, 40_000);

  it('yazamayan kişide eksik cümlesi düğme değildir', async () => {
    ac('FRS-0001', 'destek', '?akis=asama');
    await adimBasligi('Müşteriyle görüşün');
    expect(screen.queryByRole('button', { name: 'Bir görüşme kaydedin.' })).toBeNull();
  }, 40_000);

  it('görüşme kaydı sürerken değişen aşama eski sürüm hatası vermez', async () => {
    const firsat = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
    sunucu.use(
      http.post('*/api/v1/crm/hareketler', async () => {
        await delay(900);
        return undefined;
      }),
    );
    ac('FRS-0001');
    await ara();
    await userEvent.type(await gorusmeAlani(), 'Fiyatı sordu.');
    await userEvent.click(await dugme('Görüşmeyi kaydedin ve devam edin'));
    await adimaGit('Aşama');
    await userEvent.click(await dugme('“Pazarlık” aşamasına geçin'));
    await waitFor(() => expect(firsat?.asama).toBe('pazarlik'), UZUN);
    await waitFor(
      () =>
        expect(document.querySelector('[data-adim="gorusme"]')).toHaveAccessibleName(/Aradınız/),
      UZUN,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(crmDeposu().hareketler.filter((h) => h.ozet === 'Fiyatı sordu.')).toHaveLength(1);
  }, 40_000);
});
