/**
 * Kabul cümlesi: Süren kaydın sonucu kişiye her yüzeyde ulaşır.
 * Kayıt sürerken çıkan kişiye aynı soru sorulur. Yalnız olan kayıt onu çıkarır.
 * Olmayan ve yapılmayan kayıtta kişi kalır ve nedenini okur.
 * Kişi beklemeden de çıkabilir. Hiçbir durumda ekranda kilitli kalmaz.
 */
import { onlineManager } from '@tanstack/react-query';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, type HttpHandler } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { adimaGit } from '../test/akis';
import { crmCiz } from '../test/crmCiz';

class GozlemciYerine {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}
const SURE = { timeout: 15_000 };
const SUREN = 'Kayıt sürüyor';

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

const dugme = (ad: string | RegExp) => screen.findByRole('button', { name: ad }, SURE);
const bas = async (ad: string | RegExp) => userEvent.click(await dugme(ad));
/** Test ortamında bütün çekmecelerin başlık kimliği aynıdır. Pencere başlığının yazısıyla bulunur. */
const pencere = async (baslik: string | RegExp) => {
  const oge = (await screen.findByText(baslik, {}, SURE)).closest<HTMLElement>('[role="dialog"]');
  if (!oge) throw new Error(`Pencere yok: ${String(baslik)}`);
  return oge;
};
async function temsilciSec() {
  await userEvent.click(await screen.findByRole('combobox', { name: /atış temsilcisi/ }, SURE));
  const [secenek] = await waitFor(() => {
    const liste = [
      ...document.querySelectorAll<HTMLElement>(
        '.ant-select-item-option:not(.ant-select-item-option-selected)',
      ),
    ];
    expect(liste.length).toBeGreaterThan(0);
    return liste;
  }, SURE);
  await userEvent.click(secenek as HTMLElement);
}

type Ekran = ReturnType<typeof crmCiz>;
interface Yuzey {
  ad: string;
  ac: () => Ekran;
  /** Kaydı başlatır. */
  yaz: () => Promise<void>;
  /** Kaydı süren kişi çıkmak ister. */
  cik: (ekran: Ekran) => Promise<void>;
  cikti: (ekran: Ekran) => void;
  /** Kişi hâlâ yüzeydedir ve cümleyi bu yüzeyde okur. */
  icinde: () => Promise<HTMLElement>;
  yazma: { yol: string; yontem: 'post' | 'patch' };
  oldu: RegExp;
  /** Ret cümlesinin başı hangi işin olmadığını söyler. */
  olmadi: string;
}

const baskaYere = async (ekran: Ekran) => {
  void ekran.navigate({ to: '/crm/kisiler' } as never);
  await Promise.resolve();
};
const sayfadanCikti = (ekran: Ekran) => expect(ekran.state.location.pathname).toBe('/crm/kisiler');
const sayfada = (yol: string) => () =>
  waitFor(() => {
    const oge = document.querySelector<HTMLElement>('[data-parca="adim"]');
    if (!oge) throw new Error(`Sayfa yok: ${yol}`);
    return oge;
  }, SURE);
const pencereKapandi = () => expect(screen.queryByRole('dialog')).toBeNull();
const ADAY = { yol: '*/api/v1/crm/adaylar/:kod', yontem: 'patch' } as const;
const SONUC = { yol: '*/api/v1/crm/adaylar/:kod/gorusme-sonucu', yontem: 'post' } as const;
const FIRSAT = { yol: '*/api/v1/crm/firsatlar/:kod', yontem: 'patch' } as const;
const TEMSILCI = /Satış temsilcisini değiştirdiniz\./;

const YUZEYLER: Yuzey[] = [
  {
    ad: 'aday sayfası, görüşme sonucu',
    ac: () => crmCiz('/crm/adaylar/ADY-0001?akis=sonuc', 'ortak'),
    yaz: async () => {
      await bas(/^Açmadı/);
      // Ana düğme sıradaki adaya da geçirir. Burada yalnız kaydın sonucu denenir.
      await adimaGit('Not');
      await bas('Kaydedin ve devam edin');
    },
    cik: baskaYere,
    cikti: sayfadanCikti,
    icinde: sayfada('aday'),
    yazma: SONUC,
    oldu: /Açmadı/,
    olmadi: 'Sonuç kaydedilmedi.',
  },
  {
    ad: 'aday sayfası, temsilci',
    ac: () => crmCiz('/crm/adaylar/ADY-0001?akis=sonrasi', 'sahip'),
    yaz: temsilciSec,
    cik: baskaYere,
    cikti: sayfadanCikti,
    icinde: sayfada('aday'),
    yazma: ADAY,
    oldu: TEMSILCI,
    olmadi: 'Temsilci değişmedi.',
  },
  {
    ad: 'aday penceresi, görüşme sonucu',
    ac: () => {
      matchMediaKur(320);
      return crmCiz('/crm/adaylar', 'ortak');
    },
    yaz: async () => {
      await bas('Durum seçin: Ayşe Korkmaz');
      const ici = within(await pencere(/: durumu değiştirin$/));
      await userEvent.click(await ici.findByRole('button', { name: 'Açmadı' }, SURE));
      await userEvent.click(ici.getByRole('button', { name: 'Sonucu kaydedin' }));
    },
    cik: () => bas('Kartlara dönün'),
    cikti: pencereKapandi,
    icinde: () => pencere(/: durumu değiştirin$/),
    yazma: SONUC,
    oldu: /Açmadı/,
    olmadi: 'Sonuç kaydedilmedi.',
  },
  {
    ad: 'fırsat sayfası, aşama',
    ac: () => crmCiz('/crm/firsatlar/FRS-0001?akis=asama', 'ortak'),
    yaz: () => bas('“Pazarlık” aşamasına geçin'),
    cik: baskaYere,
    cikti: sayfadanCikti,
    icinde: sayfada('fırsat'),
    yazma: FIRSAT,
    oldu: /Fırsatı “Pazarlık” aşamasına taşıdınız\./,
    olmadi: 'Aşama değişmedi.',
  },
  {
    ad: 'fırsat sayfası, temsilci',
    ac: () => crmCiz('/crm/firsatlar/FRS-0001?akis=asama', 'sahip'),
    yaz: temsilciSec,
    cik: baskaYere,
    cikti: sayfadanCikti,
    icinde: sayfada('fırsat'),
    yazma: FIRSAT,
    oldu: TEMSILCI,
    olmadi: 'Temsilci değişmedi.',
  },
  {
    ad: 'fırsat kartının aşama penceresi',
    ac: () => crmCiz('/crm/firsatlar?gorunum=kart', 'ortak'),
    yaz: async () => {
      const firsat = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
      await bas(`Aşama seçin: ${firsat?.ad ?? ''}`);
      const ici = within(await pencere(/: aşamayı değiştirin$/));
      await userEvent.click(await ici.findByRole('button', { name: 'Pazarlık' }, SURE));
    },
    cik: () => bas('Kartlara dönün'),
    cikti: pencereKapandi,
    icinde: () => pencere(/: aşamayı değiştirin$/),
    yazma: FIRSAT,
    oldu: /Fırsatı “Pazarlık” aşamasına taşıdınız\./,
    olmadi: 'Aşama değişmedi.',
  },
];

/** Cevabı testin bıraktığı ana kadar tutar. */
function tutulan(
  { yol, yontem }: Yuzey['yazma'],
  cevap: () => Response | undefined | Promise<Response>,
) {
  let birak = (): void => undefined;
  const kapi = new Promise<void>((cozul) => {
    birak = cozul;
  });
  const isle = async () => {
    await kapi;
    return cevap();
  };
  const yakala: HttpHandler = yontem === 'post' ? http.post(yol, isle) : http.patch(yol, isle);
  sunucu.use(yakala);
  return () => birak();
}
const HATA = { 409: 'Kayıt değişti.', 500: 'Sunucu cevap vermedi.' } as const;
const reddet = (durum: 409 | 500) => () =>
  HttpResponse.json(
    { kod: durum === 409 ? 'surum-eski' : 'x', mesaj: HATA[durum] },
    { status: durum },
  );

const CEVAPSIZ = 'Cevap gelmedi. Kayıt yapılmış olabilir.';
/** Ekranda bir an bile görünen yazıyı yakalar. */
function gorulenleriTut(aranan: string) {
  let goruldu = false;
  const gozcu = new MutationObserver(() => {
    if (document.body.textContent.includes(aranan)) goruldu = true;
  });
  gozcu.observe(document.body, { childList: true, subtree: true, characterData: true });
  return () => {
    gozcu.disconnect();
    return goruldu;
  };
}

const SONUCLAR = [
  ['başarı', null],
  ['409', 409],
  ['500', 500],
] as const;
const KISI = ['çıkar', 'kalır'] as const;
const TABLO = YUZEYLER.flatMap((yuzey) =>
  SONUCLAR.flatMap(([sonuc, durum]) =>
    KISI.map((kisi) => ({ yuzey, sonuc, durum, kisi, ad: yuzey.ad })),
  ),
);

describe('kayıt sürerken çıkmak', () => {
  it.each(TABLO)(
    '$ad, $sonuc, kişi $kisi',
    async ({ yuzey, durum, kisi }) => {
      const birak = tutulan(yuzey.yazma, durum === null ? () => undefined : reddet(durum));
      const ekran = yuzey.ac();
      await yuzey.yaz();
      await yuzey.cik(ekran);
      const soru = within(await pencere(SUREN));
      const goruldu = gorulenleriTut('Yazdıklarınız kaydedilmedi');
      if (kisi === 'kalır') {
        await userEvent.click(soru.getByRole('button', { name: /kalın$/ }));
        await waitFor(() => expect(screen.queryByText(SUREN)).toBeNull(), SURE);
      }
      birak();
      if (durum === null && kisi === 'çıkar') {
        await waitFor(() => yuzey.cikti(ekran), SURE);
        expect(goruldu()).toBe(false);
        return;
      }
      goruldu();
      await waitFor(() => expect(screen.queryByText(SUREN)).toBeNull(), SURE);
      const ici = within(await yuzey.icinde());
      if (durum === null) {
        expect((await ici.findAllByText(yuzey.oldu, {}, SURE)).length).toBeGreaterThan(0);
      } else {
        expect(await ici.findByRole('alert', {}, SURE)).toHaveTextContent(
          `${yuzey.olmadi} ${HATA[durum]}`,
        );
      }
      expect(ekran.state.location.pathname).not.toBe('/crm/kisiler');
    },
    60_000,
  );

  it.each(YUZEYLER.map((yuzey) => ({ yuzey, ad: yuzey.ad })))(
    '$ad: cevap hiç gelmese de kişi beklemeden çıkar',
    async ({ yuzey }) => {
      const birak = tutulan(yuzey.yazma, () => undefined);
      const ekran = yuzey.ac();
      await yuzey.yaz();
      await yuzey.cik(ekran);
      const soru = await pencere(SUREN);
      expect(soru).toHaveTextContent(
        'Şimdi çıkarsanız kayıt yine de tamamlanabilir. Kaydın sonucunu bu ekranda görmezsiniz.',
      );
      // Yalnız aday sonucunun yazısı bu ekrandadır. Öteki kayıtlarda silinecek yazı yoktur.
      const silinir = /Kayıt olmazsa seçiminiz ve yazdıklarınız silinir\./;
      if (yuzey.yazma === SONUC) expect(soru).toHaveTextContent(silinir);
      else expect(soru).not.toHaveTextContent(silinir);
      await userEvent.click(within(soru).getByRole('button', { name: 'Beklemeden çıkın' }));
      await waitFor(() => yuzey.cikti(ekran), SURE);
      birak();
    },
    60_000,
  );

  it.each(YUZEYLER.map((yuzey) => ({ yuzey, ad: yuzey.ad })))(
    '$ad: bağlantı koparsa ekran "olmadı" demez',
    async ({ yuzey }) => {
      const birak = tutulan(yuzey.yazma, () => HttpResponse.error());
      const ekran = yuzey.ac();
      await yuzey.yaz();
      await yuzey.cik(ekran);
      await pencere(SUREN);
      birak();
      await waitFor(() => expect(screen.queryByText(SUREN)).toBeNull(), SURE);
      const uyari = await within(await yuzey.icinde()).findByRole('alert', {}, SURE);
      expect(uyari).toHaveTextContent(CEVAPSIZ);
      expect(uyari).not.toHaveTextContent(/kaydedilmedi|değişmedi|yapılamadı/);
      if (yuzey.yazma !== SONUC) return;
      // Seçim ekranda durur. Yeniden çıkan kişiye de "olmadı" denmez.
      await yuzey.cik(ekran);
      const soru = await pencere('Yazdıklarınız kaydedilmedi');
      expect(soru).toHaveTextContent(CEVAPSIZ);
      expect(soru).not.toHaveTextContent('Kayıt olmadı');
    },
    60_000,
  );

  it.each(YUZEYLER.filter((y) => y.olmadi === 'Aşama değişmedi.').map((y) => ({ y, ad: y.ad })))(
    '$ad: internet yokken kazanıldı yapılmaz ve sonradan kendiliğinden yazılmaz',
    async ({ y }) => {
      const giden: string[] = [];
      sunucu.use(
        http.patch(FIRSAT.yol, ({ request }) => {
          giden.push(request.url);
          return undefined;
        }),
      );
      y.ac();
      const sayfadadir = y.ad.startsWith('fırsat sayfası');
      if (!sayfadadir) {
        const firsat = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
        await bas(`Aşama seçin: ${firsat?.ad ?? ''}`);
      }
      const kazan = await dugme(sayfadadir ? 'Kazanıldı yapın' : 'Kazanıldı');
      sunucu.use(http.get('*/api/v1/crm/teklifler', () => HttpResponse.error()));
      onlineManager.setOnline(false);
      try {
        await userEvent.click(kazan);
        const ici = within(await y.icinde());
        expect(await ici.findByRole('alert', {}, SURE)).toHaveTextContent(
          /^Aşama değişmedi\. Fırsatın teklifleri okunamadı\./,
        );
        sunucu.resetHandlers();
        sunucu.use(
          http.patch(FIRSAT.yol, ({ request }) => {
            giden.push(request.url);
            return undefined;
          }),
        );
      } finally {
        onlineManager.setOnline(true);
      }
      await new Promise((cozul) => setTimeout(cozul, 1_500));
      expect(giden).toEqual([]);
      expect(crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001')?.asama).toBe('teklif');
    },
    60_000,
  );

  it('aşama penceresi kaydın sürdüğünü yazar', async () => {
    const yuzey = YUZEYLER.find((y) => y.ad === 'fırsat kartının aşama penceresi') as Yuzey;
    const birak = tutulan(yuzey.yazma, () => undefined);
    yuzey.ac();
    await yuzey.yaz();
    const ici = within(await yuzey.icinde());
    expect(await ici.findByText('Aşama kaydediliyor.', {}, SURE)).toBeVisible();
    birak();
    await ici.findByText(yuzey.oldu, {}, SURE);
    expect(ici.queryByText('Aşama kaydediliyor.')).toBeNull();
  }, 60_000);

  // Yapılmayan kayıt yalnız fırsattadır: müşteri teklifi kabul ettiyse aşama yazılmaz, önce tutar sorulur.
  it.each(
    YUZEYLER.filter((y) => y.oldu.source.includes('Pazarlık')).flatMap((yuzey) =>
      KISI.map((kisi) => ({ yuzey, kisi, ad: yuzey.ad })),
    ),
  )(
    '$ad, yapılmadı, kişi $kisi',
    async ({ yuzey, kisi }) => {
      const sayfadadir = yuzey.ad.startsWith('fırsat sayfası');
      const ekran = yuzey.ac();
      const firsat = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
      if (sayfadadir) await dugme('Kazanıldı yapın');
      else {
        await bas(`Aşama seçin: ${firsat?.ad ?? ''}`);
        await within(await pencere(/: aşamayı değiştirin$/)).findByRole(
          'button',
          { name: 'Kazanıldı' },
          SURE,
        );
      }
      const teklif = crmDeposu().teklifler.find((k) => k.kod === 'TKL-0001');
      if (teklif) teklif.durum = 'kabul';
      let birak = (): void => undefined;
      const kapi = new Promise<void>((cozul) => {
        birak = cozul;
      });
      sunucu.use(
        http.get('*/api/v1/crm/teklifler', async () => {
          await kapi;
          return undefined;
        }),
      );
      await bas(sayfadadir ? 'Kazanıldı yapın' : 'Kazanıldı');
      if (kisi === 'çıkar') {
        await yuzey.cik(ekran);
        await pencere(SUREN);
      }
      birak();
      if (kisi === 'kalır') {
        await waitFor(
          () => expect(ekran.state.location.pathname).toBe('/crm/teklifler/TKL-0001'),
          SURE,
        );
        return;
      }
      const ici = within(await yuzey.icinde());
      expect(await ici.findByText(/Fırsat henüz kazanıldı olmadı\./, {}, SURE)).toBeVisible();
      await waitFor(() => expect(screen.queryByText(SUREN)).toBeNull(), SURE);
      expect(firsat?.asama).toBe('teklif');
      expect(ekran.state.location.pathname).toBe(
        sayfadadir ? '/crm/firsatlar/FRS-0001' : '/crm/firsatlar',
      );
      const [tutar] = ici.getAllByRole('button', { name: /Fırsatın tutarını seçin$/ });
      await userEvent.click(tutar as HTMLElement);
      await waitFor(
        () => expect(ekran.state.location.pathname).toBe('/crm/teklifler/TKL-0001'),
        SURE,
      );
    },
    60_000,
  );
});

describe('sonuç adımdan bağımsızdır', () => {
  it.each([
    ['aday', '/crm/adaylar/ADY-0001?akis=sonrasi', ADAY, 'Arayın'],
    ['fırsat', '/crm/firsatlar/FRS-0001?akis=asama', FIRSAT, 'Görüşün'],
  ] as const)(
    '%s: temsilci kaydı sürerken adım değiştiren kişi sonucu okur',
    async (_ad, yol, yazma, adim) => {
      for (const durum of [500, null] as const) {
        // Geri çevrilen isteğin cevabı ikinci denemede durmaz.
        sunucu.resetHandlers();
        const birak = tutulan(yazma, durum ? reddet(durum) : () => undefined);
        if (durum) crmCiz(yol, 'sahip');
        else await adimaGit(adim === 'Arayın' ? 'Sonrası' : 'Aşama');
        await temsilciSec();
        await adimaGit(adim);
        birak();
        const ici = within(await sayfada(yol)());
        if (durum) {
          expect(await ici.findByRole('alert', {}, SURE)).toHaveTextContent(HATA[durum]);
        } else expect(await ici.findByText(TEMSILCI, {}, SURE)).toBeVisible();
      }
    },
    60_000,
  );

  it('yarım yazı varken soru süren kaydı da söyler, kayıt bitince yazı için sorar', async () => {
    const birak = tutulan(FIRSAT, () => undefined);
    const ekran = crmCiz('/crm/firsatlar/FRS-0001?akis=not', 'ortak');
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Yeni not' }, SURE),
      'Salı dönecek.',
    );
    await adimaGit('Aşama');
    await bas('“Pazarlık” aşamasına geçin');
    await baskaYere(ekran);
    const soru = await pencere(SUREN);
    expect(soru).toHaveTextContent(/kaydetmediğiniz/);
    expect(within(soru).queryByRole('button', { name: 'Kaydetmeden çıkın' })).toBeNull();
    birak();
    await pencere('Yazdıklarınız kaydedilmedi');
    expect(ekran.state.location.pathname).toBe('/crm/firsatlar/FRS-0001');
    await bas('Kaydetmeden çıkın');
    await waitFor(() => sayfadanCikti(ekran), SURE);
  }, 60_000);

  it('kayıt ekranın yenilenmesini beklemez', async () => {
    const ekran = crmCiz('/crm/firsatlar/FRS-0001?akis=asama', 'ortak');
    const ilerle = await dugme('“Pazarlık” aşamasına geçin');
    // Aşama yazılır. Sonraki bütün okumalar yolda kalır.
    sunucu.use(http.get('*/api/v1/crm/*', () => new Promise<never>(() => undefined)));
    await userEvent.click(ilerle);
    const ici = within(await sayfada('fırsat')());
    expect(await ici.findByText(/aşamasına taşıdınız\./, {}, SURE)).toBeVisible();
    await baskaYere(ekran);
    await waitFor(() => sayfadanCikti(ekran), SURE);
  }, 60_000);
});

describe('kişinin yeni yazısı başka işin hatasını silmez', () => {
  it('fırsat: aşama hatası not yazılınca ve not kaydedilince durur', async () => {
    sunucu.use(http.patch(FIRSAT.yol, reddet(500)));
    crmCiz('/crm/firsatlar/FRS-0001?akis=asama', 'ortak');
    await bas('“Pazarlık” aşamasına geçin');
    const ici = within(await sayfada('fırsat')());
    expect(await ici.findByRole('alert', {}, SURE)).toHaveTextContent('Aşama değişmedi.');
    await adimaGit('Not');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Yeni not' }, SURE), 'Salı.');
    expect(ici.getByRole('alert')).toHaveTextContent('Aşama değişmedi.');
    await bas('Notu kaydedin ve devam edin');
    expect((await ici.findAllByText('Notunuz kaydedildi.', {}, SURE)).length).toBeGreaterThan(0);
    expect(ici.getByRole('alert')).toHaveTextContent('Aşama değişmedi.');
  }, 60_000);

  it('aday: temsilci hatası sonuç seçilince ve not yazılınca durur', async () => {
    sunucu.use(http.patch(ADAY.yol, reddet(500)));
    crmCiz('/crm/adaylar/ADY-0001?akis=sonrasi', 'sahip');
    await temsilciSec();
    const ici = within(await sayfada('aday')());
    expect(await ici.findByRole('alert', {}, SURE)).toHaveTextContent('Temsilci değişmedi.');
    await adimaGit('Sonuç');
    await bas(/^Açmadı/);
    await adimaGit('Not');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Not' }, SURE), 'Salı.');
    expect(ici.getByRole('alert')).toHaveTextContent('Temsilci değişmedi.');
  }, 60_000);
});

describe('kaydedip sıradakine geçmek başka işi sessizce bırakmaz', () => {
  const SIRADAKI_ADAY = 'Kaydedin ve sıradaki adaya geçin';
  const SIRADAKI_FIRSAT = 'Kaydedin ve sıradaki fırsata geçin';
  const adayda = (ekran: Ekran) =>
    expect(ekran.state.location.pathname).toBe('/crm/adaylar/ADY-0001');

  it('aday: yarım hazır not varsa sorar', async () => {
    const ekran = crmCiz('/crm/adaylar/ADY-0001?akis=sonrasi', 'ortak');
    await bas(/^Hazır not ekleyin/);
    const cekmece = within(await screen.findByRole('dialog', { name: 'Not ekleyin' }, SURE));
    await userEvent.click(await cekmece.findByRole('button', { name: /Başka not/ }, SURE));
    await userEvent.type(await cekmece.findByRole('textbox'), 'Yarım kalan hazır not');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), SURE);
    await adimaGit('Sonuç');
    await bas(/^Açmadı/);
    await bas(SIRADAKI_ADAY);
    const soru = within(await pencere('Yazdıklarınız kaydedilmedi'));
    adayda(ekran);
    await userEvent.click(soru.getByRole('button', { name: 'Kaydetmeden çıkın' }));
    await waitFor(() => expect(ekran.state.location.pathname).not.toContain('ADY-0001'), SURE);
  }, 60_000);

  it.each(['sürüyor', 'reddedildi'])(
    'aday: temsilci kaydı %s',
    async (hal) => {
      // Sunucu temsilciyi sonuçtan önce yazmıştır. Cevabı geç gelir.
      const yazildi = () => fetch('/api/v1/crm/adaylar/ADY-0001');
      const birak = tutulan(ADAY, hal === 'sürüyor' ? yazildi : reddet(500));
      const ekran = crmCiz('/crm/adaylar/ADY-0001?akis=sonrasi', 'sahip');
      await temsilciSec();
      const ici = within(await sayfada('aday')());
      if (hal === 'reddedildi') {
        birak();
        await ici.findByRole('alert', {}, SURE);
      }
      await adimaGit('Sonuç');
      await bas(/^Açmadı/);
      await bas(SIRADAKI_ADAY);
      if (hal === 'reddedildi') {
        expect(await ici.findByText(/Adayın durumunu .*Açmadı/, {}, SURE)).toBeVisible();
        expect(ici.getByRole('alert')).toHaveTextContent('Temsilci değişmedi.');
        adayda(ekran);
        return;
      }
      await pencere(SUREN);
      adayda(ekran);
      birak();
      await waitFor(() => expect(ekran.state.location.pathname).not.toContain('ADY-0001'), SURE);
    },
    60_000,
  );

  it.each(['sürüyor', 'reddedildi'])(
    'fırsat: aşama kaydı %s',
    async (hal) => {
      const birak = tutulan(FIRSAT, hal === 'sürüyor' ? () => undefined : reddet(500));
      const ekran = crmCiz('/crm/firsatlar/FRS-0001?akis=asama', 'ortak');
      await bas('“Pazarlık” aşamasına geçin');
      const ici = within(await sayfada('fırsat')());
      if (hal === 'reddedildi') {
        birak();
        await ici.findByRole('alert', {}, SURE);
      }
      await adimaGit('Not');
      await userEvent.type(await screen.findByRole('textbox', { name: 'Yeni not' }, SURE), 'Salı.');
      await bas(SIRADAKI_FIRSAT);
      if (hal === 'reddedildi') {
        expect((await ici.findAllByText('Notunuz kaydedildi.', {}, SURE)).length).toBeGreaterThan(
          0,
        );
        expect(ici.getByRole('alert')).toHaveTextContent('Aşama değişmedi.');
        expect(ekran.state.location.pathname).toBe('/crm/firsatlar/FRS-0001');
        return;
      }
      await pencere(SUREN);
      expect(ekran.state.location.pathname).toBe('/crm/firsatlar/FRS-0001');
      birak();
      await waitFor(() => expect(ekran.state.location.pathname).not.toContain('FRS-0001'), SURE);
    },
    60_000,
  );
});

describe('dönüşüm sürerken çıkan kişi', () => {
  async function donusturVeCik() {
    const birak = tutulan(
      { yol: '*/api/v1/crm/adaylar/:kod/donustur', yontem: 'post' },
      () => undefined,
    );
    const ekran = crmCiz('/crm/adaylar/ADY-0001?akis=sonrasi', 'ortak');
    await bas(/^Fırsata dönüştürün/);
    await userEvent.type(await screen.findByRole('spinbutton', { name: /Tutar/ }, SURE), '75000');
    await bas('Fırsatı açın');
    void ekran.navigate({ to: '/crm/adaylar/ADY-0002' } as never);
    return { ekran, birak, soru: within(await pencere(SUREN)) };
  }
  const ikinciAdayda = (ekran: Ekran) =>
    expect(ekran.state.location.pathname).toBe('/crm/adaylar/ADY-0002');
  const donustu = () =>
    waitFor(
      () => expect(crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001')?.durum).toBe('donustu'),
      SURE,
    );

  it('beklemeden çıktıysa yeni ekranda kalır ve yarım notu durur', async () => {
    const { ekran, birak, soru } = await donusturVeCik();
    await userEvent.click(soru.getByRole('button', { name: 'Beklemeden çıkın' }));
    await waitFor(() => ikinciAdayda(ekran), SURE);
    await adimaGit('Not');
    const not = await screen.findByRole('textbox', { name: 'Not' }, SURE);
    await userEvent.type(not, 'Yarım kalan not');
    birak();
    await donustu();
    await new Promise((cozul) => setTimeout(cozul, 500));
    ikinciAdayda(ekran);
    expect(not).toHaveValue('Yarım kalan not');
  }, 60_000);

  it('beklediyse fırsata değil, seçtiği yere gider', async () => {
    const { ekran, birak } = await donusturVeCik();
    birak();
    await donustu();
    await waitFor(() => ikinciAdayda(ekran), SURE);
    await new Promise((cozul) => setTimeout(cozul, 500));
    ikinciAdayda(ekran);
  }, 60_000);
});

it('görüşme formu cevap gelmeyince "yapılamadı" demez', async () => {
  crmCiz('/crm/firsatlar/FRS-0001?akis=asama', 'ortak');
  sunucu.use(http.post('*/api/v1/crm/hareketler', () => HttpResponse.error()));
  await bas('Bir görüşme kaydedin.');
  const form = within(await screen.findByRole('dialog', {}, SURE));
  await userEvent.type((await form.findAllByRole('textbox', {}, SURE)).at(-1) as HTMLElement, 'a');
  await userEvent.click(form.getByRole('button', { name: 'Görüşmeyi kaydedin' }));
  const uyari = await form.findByText(/Cevap gelmedi|İşlem yapılamadı/, {}, SURE);
  expect(uyari).toHaveTextContent(CEVAPSIZ);
}, 60_000);
