/**
 * Kabul cümlesi: Kullanıcı benzer kayıt uyarısından tek tıkla birleştirir. Yazdıkları kaybolmaz.
 * Dolu bilgi sessizce değişmez. Değerler farklıysa kullanıcı iki değeri yan yana görür ve seçer.
 */
import { onlineManager } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, getResponse, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { crmBenzerBirlestirmeIsleyicileri } from '@/baglanti/api/mock/crmBenzerBirlestirme';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { adaySayfaCiz } from '../test/adaySayfaCiz';

class GozlemciYerine {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const BEKLE = { timeout: 15_000 };
const ESKI = 'ADY-0701';
const YENI = 'ADY-0702';
const BIRLESTIR = /Bu kayıtla birleştirin/;
const dugme = (name: string | RegExp) => screen.findByRole('button', { name }, BEKLE);
const alan = (name: string | RegExp) => screen.findByRole('textbox', { name }, BEKLE);
/** Şehir listeden önerir, bu yüzden metin kutusu değildir. */
const sehirAlani = () => screen.findByRole('combobox', { name: 'Şehir' }, BEKLE);
const kayit = (kod: string) => crmDeposu().adaylar.find((a) => a.kod === kod);
const istekler: string[] = [];

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', GozlemciYerine);
  sunucu.listen({ onUnhandledFrame: 'error' });
});
beforeEach(() => {
  ornekRolSec('ortak');
  istekler.length = 0;
  sunucu.events.on('request:start', ({ request }) => {
    const { pathname } = new URL(request.url);
    if (pathname.includes('/crm/benzer/')) istekler.push(pathname.split('/').at(-1) ?? '');
  });
  const [ornek] = crmDeposu().adaylar;
  if (!ornek) throw new Error('örnek aday yok');
  const ortak = {
    ...ornek,
    ozel: {},
    sehir: null,
    ilce: null,
    is_merkezi: null,
    ihtiyac: null,
    telefon: null,
    kaynak: 'fuar' as const,
    surum: '1',
    ad: 'Örnek Aday',
  };
  crmDeposu().adaylar.push(
    { ...ortak, kod: ESKI, eposta: 'bir@ornek.test' },
    { ...ortak, kod: YENI, eposta: 'iki@ornek.test' },
  );
});
afterEach(() => {
  onlineManager.setOnline(true);
  sunucu.events.removeAllListeners();
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => {
  sunucu.close();
  vi.unstubAllGlobals();
});

/** Kayıt kodu ayrı bir öğededir. Cümle bu yüzden paragrafın bütün metninde aranır. */
const cumle = (metin: string) => (_: string, oge: Element | null) =>
  oge?.tagName === 'P' && oge.textContent === metin;
/** Sunucu işi yapar ama yanıtı yolda kaybolur. Ara sunucu yerine kendi hatasını yazabilir. */
const yanitiKaybet = (yanit: () => Response = () => HttpResponse.error()) =>
  sunucu.use(
    http.post('*/crm/benzer/birlestir', async ({ request }) => {
      await getResponse(crmBenzerBirlestirmeIsleyicileri, request.clone());
      return yanit();
    }),
  );
const birlestirmeSayisi = () => istekler.filter((ad) => ad === 'birlestir').length;

async function yeniAdayYaz(ad = 'Örnek Aday') {
  const yonlendirici = adaySayfaCiz('/crm/adaylar/yeni');
  await userEvent.type(await alan(/^Ad ve soyad/), ad);
  await userEvent.click(await screen.findByRole('combobox', { name: /Aday nereden geldi/ }));
  await userEvent.click(await screen.findByTitle('Fuar'));
  await userEvent.type(await alan('E-posta'), 'bir@ornek.test');
  await userEvent.type(await sehirAlani(), 'Bursa');
  await userEvent.click(await dugme(/Adayı kaydedin$/));
  await dugme('Yine de yeni aday ekleyin');
  return yonlendirici;
}

async function adayiDuzenle(ihtiyac?: string, kod = YENI, yeniEposta = 'bir@ornek.test') {
  const yonlendirici = adaySayfaCiz(`/crm/adaylar/${kod}`);
  await userEvent.click(await dugme('Adayı düzenleyin'));
  const cekmece = await screen.findByRole('dialog', {}, BEKLE);
  const eposta = await within(cekmece).findByRole('textbox', { name: 'E-posta' }, BEKLE);
  await userEvent.clear(eposta);
  await userEvent.type(eposta, yeniEposta);
  if (ihtiyac) {
    await userEvent.type(
      within(cekmece).getByRole('textbox', { name: 'Adayın ihtiyacı' }),
      ihtiyac,
    );
  }
  await userEvent.click(within(cekmece).getByRole('button', { name: 'Bilgileri kaydedin' }));
  await within(cekmece).findByRole('button', { name: 'Yine de kaydedin' }, BEKLE);
  return { yonlendirici, cekmece };
}

describe('yeni aday formundan birleştirme', () => {
  it('çakışma yoksa tek tıkla işler, çift tıklama tek istek gönderir', async () => {
    const once = crmDeposu().adaylar.length;
    const yonlendirici = await yeniAdayYaz();
    // Kullanıcı ne olacağını tıklamadan önce okur.
    expect(
      screen.getByText(cumle(`“Örnek Aday, ${ESKI}” kaydı kalır. Yeni kayıt açılmaz.`)),
    ).toBeVisible();
    expect(screen.getByText('Sistem kalan kayda şu bilgileri ekler: Bölge.')).toBeVisible();
    expect(screen.getByText('Bu işlem geri alınmaz.')).toBeVisible();
    const birlestir = await dugme(BIRLESTIR);
    fireEvent.click(birlestir);
    fireEvent.click(birlestir);
    expect(await screen.findByText(/Yeni kayıt açılmadı/, {}, BEKLE)).toBeInTheDocument();
    expect(yonlendirici.state.location.pathname).toBe(`/crm/adaylar/${ESKI}`);
    expect(kayit(ESKI)?.sehir).toBe('Bursa');
    expect(crmDeposu().adaylar).toHaveLength(once);
    expect(birlestirmeSayisi()).toBe(1);
  }, 60_000);

  it('çakışma varsa önce sorar, seçilen değer kalır', async () => {
    await yeniAdayYaz('Örnek Uzun Aday');
    await userEvent.click(await dugme(BIRLESTIR));
    const pencere = await screen.findByRole('dialog', { name: 'Kalacak bilgileri seçin' }, BEKLE);
    expect(birlestirmeSayisi()).toBe(0);
    // Yalnız farklı olan bilgi sorulur. Mantıklı değer baştan seçilidir.
    expect(within(pencere).getAllByRole('radiogroup')).toHaveLength(1);
    const ad = within(pencere).getByRole('radiogroup', { name: /^Ad/ });
    expect(within(ad).getByRole('radio', { name: /Örnek Uzun Aday/ })).toBeChecked();
    await userEvent.click(within(ad).getByRole('radio', { name: /^Örnek Aday/ }));
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    await screen.findByText(/Yeni kayıt açılmadı/, {}, BEKLE);
    expect(kayit(ESKI)).toMatchObject({ ad: 'Örnek Aday', sehir: 'Bursa' });
  }, 60_000);

  it('öneri kabul edilince de çakışan alanın seçimini gönderir', async () => {
    await yeniAdayYaz('Örnek Uzun Aday');
    await userEvent.click(await dugme(BIRLESTIR));
    const pencere = await screen.findByRole('dialog', {}, BEKLE);
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    await screen.findByText(/Yeni kayıt açılmadı/, {}, BEKLE);
    expect(kayit(ESKI)?.ad).toBe('Örnek Uzun Aday');
  }, 60_000);

  it('kayıt bu arada değiştiyse yeni hâlini gösterir, hata olunca form kalır', async () => {
    await yeniAdayYaz();
    Object.assign(kayit(ESKI) ?? {}, { surum: '9', sehir: 'İzmir' });
    await userEvent.click(await dugme(BIRLESTIR));
    expect(await screen.findByText(/siz bakarken değişti/, {}, BEKLE)).toBeInTheDocument();
    expect(
      await screen.findByText(/^Şu bilgiler iki yerde farklı: Bölge\./, {}, BEKLE),
    ).toBeInTheDocument();
    expect(kayit(ESKI)?.sehir).toBe('İzmir');

    sunucu.use(http.post('*/crm/benzer/birlestir', () => HttpResponse.error()));
    await userEvent.click(await dugme(BIRLESTIR));
    const pencere = await screen.findByRole('dialog', {}, BEKLE);
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    const uyari = await within(pencere).findByRole('alert', {}, BEKLE);
    expect(uyari).toHaveTextContent('Kayıtlar birleşmiş olabilir');
    await userEvent.click(within(pencere).getByRole('button', { name: 'Vazgeçin' }));
    expect(await sehirAlani()).toHaveValue('Bursa');
  }, 60_000);

  it('seçim eksikse karşılaştırmayı tazeler ve pencereyi açar', async () => {
    await yeniAdayYaz();
    // Sürüm aynı kalır ama alan artık doludur.
    Object.assign(kayit(ESKI) ?? {}, { sehir: 'İzmir' });
    await userEvent.click(await dugme(BIRLESTIR));
    const pencere = await screen.findByRole('dialog', {}, BEKLE);
    expect(await within(pencere).findByRole('radio', { name: /İzmir/ }, BEKLE)).toBeChecked();
    expect(within(pencere).getByRole('alert')).toHaveTextContent('farklı bilgiler var');
    expect(kayit(ESKI)?.sehir).toBe('İzmir');
  }, 60_000);

  it('karşılaştırma yüklenemezse pencere açılır ve yeniden denenir', async () => {
    sunucu.use(http.post('*/crm/benzer/karsilastir', () => HttpResponse.error()));
    await yeniAdayYaz();
    await userEvent.click(await dugme(BIRLESTIR));
    const pencere = await screen.findByRole('dialog', {}, BEKLE);
    expect(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' })).toBeDisabled();
    const dene = await within(pencere).findByRole('button', { name: /Tekrar deneyin/ }, BEKLE);
    sunucu.resetHandlers();
    await userEvent.click(dene);
    await waitFor(
      () =>
        expect(
          within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }),
        ).toBeEnabled(),
      BEKLE,
    );
    expect(birlestirmeSayisi()).toBe(0);
  }, 60_000);

  it('engel varsa düğme yerine nedenini yazar', async () => {
    Object.assign(kayit(ESKI) ?? {}, { gruplar: { arama: 'aramayin' } });
    await yeniAdayYaz();
    expect(screen.getByText(/aranmak istemiyor/)).toBeVisible();
    expect(screen.queryByRole('button', { name: BIRLESTIR })).toBeNull();
    expect(screen.getByRole('link', { name: 'Örnek Aday kaydını açın' })).toBeVisible();
  }, 60_000);

  it('birleştirme izni yoksa seçenek görünmez ve karşılaştırma istenmez', async () => {
    const izin = (await api.GET('/crm/izinler')).data;
    sunucu.use(
      http.get('*/crm/izinler', () => HttpResponse.json({ ...izin, kayit_birlestirebilir: false })),
    );
    await yeniAdayYaz();
    expect(screen.queryByRole('button', { name: BIRLESTIR })).toBeNull();
    expect(istekler).toEqual([]);
  }, 60_000);

  it('kayıt artık görünmüyorsa seçenek sunmaz', async () => {
    sunucu.use(
      http.post('*/crm/benzer/karsilastir', () =>
        HttpResponse.json({ kod: 'kayit-yok', mesaj: 'Kayıt yok.' }, { status: 404 }),
      ),
    );
    await yeniAdayYaz();
    await waitFor(
      () => expect(screen.queryByRole('button', { name: BIRLESTIR })).toBeNull(),
      BEKLE,
    );
  }, 60_000);
});

describe('aday düzenleme formundan birleştirme', () => {
  it('iki aday tek kayda iner, kalan aday açılır', async () => {
    const [not] = crmDeposu().notlar;
    if (!not) throw new Error('örnek not yok');
    not.kayit_kodu = YENI;
    const { yonlendirici, cekmece } = await adayiDuzenle();
    expect(
      within(cekmece).getByText(
        cumle(`“Örnek Aday, ${ESKI}” kaydı kalır. Sistem “Örnek Aday, ${YENI}” kaydını siler.`),
      ),
    ).toBeVisible();
    expect(within(cekmece).getByText('Sistem kalan kayda şunları taşır: 1 not.')).toBeVisible();
    await userEvent.click(within(cekmece).getByRole('button', { name: BIRLESTIR }));
    expect(await screen.findByText(/İki adayı birleştirdiniz/, {}, BEKLE)).toBeInTheDocument();
    expect(yonlendirici.state.location.pathname).toBe(`/crm/adaylar/${ESKI}`);
    expect(screen.queryByText('Bu kayıt bulunamadı.')).toBeNull();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), BEKLE);
    expect(kayit(YENI)).toBeUndefined();
    expect(not.kayit_kodu).toBe(ESKI);
  }, 60_000);

  it('düzenlenen aday kalırsa çekmece kapanır ve sonuç aynı sayfada yazar', async () => {
    Object.assign(kayit(ESKI) ?? {}, { ihtiyac: 'Vitrin istiyor.' });
    const { yonlendirici, cekmece } = await adayiDuzenle('Raf istiyor.');
    await userEvent.click(within(cekmece).getByRole('button', { name: BIRLESTIR }));
    // Çekmecenin üstünde ikinci pencere açılır. İki pencere jsdom'da aynı başlık kimliğini alır.
    await screen.findByText('Kalacak bilgileri seçin', {}, BEKLE);
    const pencere = screen.getAllByRole('dialog').at(-1);
    if (!pencere) throw new Error('pencere yok');
    // Kullanıcının az önce yazdığı değer baştan seçilidir.
    expect(within(pencere).getByRole('radio', { name: /Raf istiyor/ })).toBeChecked();
    await userEvent.click(within(pencere).getByRole('radio', { name: new RegExp(YENI) }));
    expect(within(pencere).getByRole('radio', { name: /Raf istiyor/ })).toBeChecked();
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    expect(await screen.findByText(/İki adayı birleştirdiniz/, {}, BEKLE)).toBeInTheDocument();
    expect(yonlendirici.state.location.pathname).toBe(`/crm/adaylar/${YENI}`);
    await waitFor(() => expect(kayit(ESKI)).toBeUndefined());
    expect(kayit(YENI)?.ihtiyac).toBe('Raf istiyor.');
  }, 60_000);
});

describe('birleştirmenin sonucu önceden okunur', () => {
  it('seçilemeyen durum değişecekse yeni durumu ve nedenini uyarıda ve pencerede yazar', async () => {
    Object.assign(kayit(ESKI) ?? {}, { gruplar: {}, durum: 'yeni' });
    Object.assign(kayit(YENI) ?? {}, { gruplar: { arama: 'aramayin' }, ihtiyac: 'Raf istiyor.' });
    // Eski aday düzenlenir. Kalan aday odur, durumu silinen adaydan gelir.
    const { cekmece } = await adayiDuzenle('Vitrin istiyor.', ESKI, 'iki@ornek.test');
    const yeniDurum = /Kalan kayıtta Durum “[^”]*Aramayın” olur\./;
    const neden = /Bu müşteri aranmak istemiyor\. Bu durum her zaman kalır\./;
    expect(within(cekmece).getByText(yeniDurum)).toHaveTextContent(neden);
    await userEvent.click(within(cekmece).getByRole('button', { name: BIRLESTIR }));
    await screen.findByText('Kalacak bilgileri seçin', {}, BEKLE);
    const pencere = screen.getAllByRole('dialog').at(-1);
    if (!pencere) throw new Error('pencere yok');
    expect(within(pencere).getByText(yeniDurum)).toHaveTextContent(neden);
  }, 60_000);

  it('pencerede kalan ve silinen kayıt sorulardan önce yazar, bir kez yazar', async () => {
    Object.assign(kayit(ESKI) ?? {}, { ihtiyac: 'Vitrin istiyor.' });
    const { cekmece } = await adayiDuzenle('Raf istiyor.');
    await userEvent.click(within(cekmece).getByRole('button', { name: BIRLESTIR }));
    await screen.findByText('Kalacak bilgileri seçin', {}, BEKLE);
    const pencere = screen.getAllByRole('dialog').at(-1);
    if (!pencere) throw new Error('pencere yok');
    const geriAlinmaz = within(pencere).getByText('Bu işlem geri alınmaz.');
    const [kalacak, ilkSoru] = within(pencere).getAllByRole('radiogroup');
    if (!kalacak || !ilkSoru) throw new Error('sorular yok');
    expect(kalacak).toHaveAccessibleName('Hangi kayıt kalsın?');
    const sonra = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(geriAlinmaz.compareDocumentPosition(ilkSoru) & sonra).toBeTruthy();
    expect(within(kalacak).getByRole('radio', { name: new RegExp(ESKI) })).toHaveAccessibleName(
      /Bu kayıt kalır\./,
    );
    const yeni = within(kalacak).getByRole('radio', { name: new RegExp(YENI) });
    expect(yeni).toHaveAccessibleName(/Sistem bu kaydı siler\./);
    expect(within(pencere).getAllByText(new RegExp(YENI))).toHaveLength(1);
    await userEvent.click(yeni);
    expect(yeni).toHaveAccessibleName(/Bu kayıt kalır\./);
  }, 60_000);
});

describe('bağlantı kesilince', () => {
  it('hata hemen yazar, pencere kapanır, form dolu kalır', async () => {
    await yeniAdayYaz('Örnek Uzun Aday');
    await userEvent.click(await dugme(BIRLESTIR));
    const pencere = await screen.findByRole('dialog', {}, BEKLE);
    sunucu.use(http.post('*/crm/benzer/*', () => HttpResponse.error()));
    act(() => onlineManager.setOnline(false));
    // Gerçek istemci bu durumda isteği hiç göndermez.
    const baglanti = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    expect(await within(pencere).findByRole('alert', {}, { timeout: 3000 })).toHaveTextContent(
      'İnternet yok',
    );
    // Seçimler ekranda kalır.
    expect(within(pencere).getByRole('radio', { name: /Örnek Uzun Aday/ })).toBeChecked();
    baglanti.mockRestore();
    await userEvent.click(within(pencere).getByRole('button', { name: 'Vazgeçin' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await sehirAlani()).toHaveValue('Bursa');
    expect(await dugme('Yine de yeni aday ekleyin')).toBeEnabled();
  }, 60_000);

  it('karşılaştırma yüklenirken bağlantı kesilirse uyarı yine çıkar', async () => {
    sunucu.events.on('response:mocked', ({ request }) => {
      if (request.url.endsWith('/crm/mukerrer-denetimi')) onlineManager.setOnline(false);
    });
    sunucu.use(http.post('*/crm/benzer/karsilastir', () => HttpResponse.error()));
    await yeniAdayYaz();
    expect(await dugme(BIRLESTIR)).toBeEnabled();
  }, 60_000);

  it('kayıt değiştiyse tazelenene kadar eski karşılaştırmayla birleştirmez', async () => {
    await yeniAdayYaz();
    Object.assign(kayit(ESKI) ?? {}, { surum: '9' });
    sunucu.use(http.post('*/crm/benzer/karsilastir', () => delay('infinite')));
    const birlestir = await dugme(BIRLESTIR);
    await userEvent.click(birlestir);
    expect(await screen.findByText(/siz bakarken değişti/, {}, { timeout: 3000 })).toBeVisible();
    fireEvent.click(await dugme(BIRLESTIR));
    expect(birlestirmeSayisi()).toBe(1);
    expect(await dugme('Yine de yeni aday ekleyin')).toBeEnabled();
  }, 60_000);
});

describe('birleştirme sürerken ve bitince', () => {
  it('yalnız basılan düğme yükleniyor görünür', async () => {
    await yeniAdayYaz();
    sunucu.use(http.post('*/crm/benzer/birlestir', () => delay('infinite')));
    const birlestir = await dugme(BIRLESTIR);
    const yineDe = await dugme('Yine de yeni aday ekleyin');
    await userEvent.click(birlestir);
    await waitFor(() => expect(birlestir).toHaveClass('ant-btn-loading'));
    expect(yineDe).not.toHaveClass('ant-btn-loading');
    expect(yineDe).toBeDisabled();
  }, 60_000);

  it('yine de kaydederken birleştirme düğmesi yalnız kapalıdır', async () => {
    await yeniAdayYaz();
    sunucu.use(http.post('*/crm/adaylar', () => delay('infinite')));
    const birlestir = await dugme(BIRLESTIR);
    const yineDe = await dugme('Yine de yeni aday ekleyin');
    await userEvent.click(yineDe);
    await waitFor(() => expect(yineDe).toHaveClass('ant-btn-loading'));
    expect(birlestir).not.toHaveClass('ant-btn-loading');
    expect(birlestir).toBeDisabled();
  }, 60_000);

  it('sonuç bir kez görünür, geri dönünce yinelenmez', async () => {
    const yonlendirici = await yeniAdayYaz();
    await userEvent.click(await dugme(BIRLESTIR));
    const sonuc = await screen.findByText(/Yeni kayıt açılmadı/, {}, BEKLE);
    expect(sonuc.closest('[data-parca="birlestirme-sonucu"]')).toHaveFocus();
    // Tarayıcı geçmişinde iz kalmaz. Sayfa yenilenince ileti bu yüzden yeniden çıkmaz.
    await waitFor(() => expect(yonlendirici.state.location.state.birlesti).toBeUndefined());
    expect(screen.getByText(/Yeni kayıt açılmadı/)).toBeVisible();
    await act(() => yonlendirici.navigate({ to: `/crm/adaylar/${YENI}` }));
    await waitFor(() => expect(screen.queryByText(/Yeni kayıt açılmadı/)).toBeNull());
    act(() => yonlendirici.history.back());
    await waitFor(() => expect(yonlendirici.state.location.pathname).toContain(ESKI));
    await dugme('Adayı düzenleyin');
    expect(screen.queryByText(/Yeni kayıt açılmadı/)).toBeNull();
  }, 60_000);
});

describe('düzenlenen aday bu arada değişirse', () => {
  const DEGISTI = /Siz yazarken bu aday değişti\./;
  const baskasiDegistirir = () =>
    Object.assign(kayit(YENI) ?? {}, { surum: '2', sehir: 'İzmir', unvan: 'Satın alma' });

  it('sayfa yeni sürümü okusa da eski formla birleştirmez, yazılanlar durur', async () => {
    adaySayfaCiz(`/crm/adaylar/${YENI}`);
    await userEvent.click(await dugme('Adayı düzenleyin'));
    const cekmece = await screen.findByRole('dialog', {}, BEKLE);
    const eposta = await within(cekmece).findByRole('textbox', { name: 'E-posta' }, BEKLE);
    baskasiDegistirir();
    // Kullanıcı sekmeye döner. Sayfa kaydı yeniden okur, form eski değerleri tutar.
    const okundu = new Promise<void>((bitti) => {
      sunucu.events.on('response:mocked', ({ request }) => {
        if (request.method === 'GET' && request.url.endsWith(`/crm/adaylar/${YENI}`)) bitti();
      });
    });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    act(() => void window.dispatchEvent(new Event('visibilitychange')));
    await okundu;
    await act(() => delay(100));
    await userEvent.clear(eposta);
    await userEvent.type(eposta, 'bir@ornek.test');
    await userEvent.click(within(cekmece).getByRole('button', { name: 'Bilgileri kaydedin' }));
    expect(await within(cekmece).findByText(DEGISTI, {}, BEKLE)).toBeVisible();
    expect(within(cekmece).queryByRole('button', { name: BIRLESTIR })).toBeNull();
    expect(eposta).toHaveValue('bir@ornek.test');
    expect(kayit(YENI)).toMatchObject({ sehir: 'İzmir', surum: '2' });
    // Bu düğme de formun açıldığı andaki sürümü gönderir. Başkasının değişikliği silinmez.
    await userEvent.click(within(cekmece).getByRole('button', { name: 'Yine de kaydedin' }));
    expect(
      await within(cekmece).findByText(/Siz yazarken bu kayıt değişti/, {}, BEKLE),
    ).toBeVisible();
    expect(kayit(YENI)).toMatchObject({ sehir: 'İzmir', surum: '2' });
    expect(within(cekmece).queryByRole('button', { name: 'Yine de kaydedin' })).toBeNull();
    expect(within(cekmece).getByRole('button', { name: /Yeni bilgileri getirin$/ })).toBeVisible();
  }, 60_000);

  it('uyarıdan sonra değişirse sunucu geri çevirir, düğme kalkar', async () => {
    const { cekmece } = await adayiDuzenle();
    baskasiDegistirir();
    await userEvent.click(within(cekmece).getByRole('button', { name: BIRLESTIR }));
    expect(await within(cekmece).findByText(DEGISTI, {}, BEKLE)).toBeVisible();
    await waitFor(() =>
      expect(within(cekmece).queryByRole('button', { name: BIRLESTIR })).toBeNull(),
    );
    expect(within(cekmece).queryByText(/siz bakarken değişti/)).toBeNull();
    // Odaktaki düğme kalktı. Odak nedeni yazan cümleye geçer.
    await waitFor(() => expect(within(cekmece).getByText(DEGISTI)).toHaveFocus());
    expect(within(cekmece).getByRole('textbox', { name: 'E-posta' })).toHaveValue('bir@ornek.test');
    expect(kayit(YENI)).toMatchObject({ sehir: 'İzmir' });
    expect(kayit(ESKI)).toBeDefined();
  }, 60_000);
});

describe('birleştirme yanıtı kaybolursa', () => {
  const BELIRSIZ = /Kayıtlar birleşmiş olabilir/;

  it('yeni kayıtta sonucun bilinmediğini yazar, kayıt bağlantısı durur', async () => {
    await yeniAdayYaz();
    yanitiKaybet();
    await userEvent.click(await dugme(BIRLESTIR));
    expect(await screen.findByText(BELIRSIZ, {}, BEKLE)).toBeVisible();
    expect(screen.queryByText(/İşlem yapılamadı/)).toBeNull();
    expect(kayit(ESKI)?.sehir).toBe('Bursa');
    expect(await sehirAlani()).toHaveValue('Bursa');
    // Kayıt yeni sekmede açılır. Birleşme olmadıysa yazılanlar burada durur.
    expect(screen.getByRole('link', { name: /yeni sekmede açın/ })).toHaveAttribute(
      'target',
      '_blank',
    );
  }, 60_000);

  it.each([
    ['ara sunucunun 504 yanıtında', () => new HttpResponse('zaman doldu', { status: 504 })],
    [
      'sonuc-belirsiz kodunda',
      () => HttpResponse.json({ kod: 'sonuc-belirsiz', mesaj: 'Yanıt gelmedi.' }, { status: 503 }),
    ],
  ])(
    '%s da sonucun bilinmediğini yazar, “aday değişti” demez',
    async (_, yanit) => {
      Object.assign(kayit(ESKI) ?? {}, { ihtiyac: 'Vitrin istiyor.' });
      const { cekmece } = await adayiDuzenle('Raf istiyor.');
      await userEvent.click(within(cekmece).getByRole('button', { name: BIRLESTIR }));
      await screen.findByText('Kalacak bilgileri seçin', {}, BEKLE);
      const pencere = screen.getAllByRole('dialog').at(-1);
      if (!pencere) throw new Error('pencere yok');
      await userEvent.click(within(pencere).getByRole('radio', { name: new RegExp(YENI) }));
      yanitiKaybet(yanit);
      await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
      expect(await within(pencere).findByText(BELIRSIZ, {}, BEKLE)).toBeVisible();
      // Bağlantı geri gelince sayfa adayı yeniden okur. Kayıtlar birleştiği için sürüm artmıştır.
      act(() => void window.dispatchEvent(new Event('visibilitychange')));
      await act(() => delay(300));
      expect(screen.queryByText(/Siz yazarken bu aday değişti/)).toBeNull();
      expect(within(pencere).getByText(BELIRSIZ)).toBeVisible();
    },
    60_000,
  );

  it('düzenlemede silinen adayın sayfası kaybolmaz, kalan kayıt açılır', async () => {
    const { yonlendirici, cekmece } = await adayiDuzenle();
    yanitiKaybet();
    await userEvent.click(within(cekmece).getByRole('button', { name: BIRLESTIR }));
    expect(await within(cekmece).findByText(BELIRSIZ, {}, BEKLE)).toBeVisible();
    expect(kayit(YENI)).toBeUndefined();
    const baglanti = within(cekmece).getByRole('link', { name: /yeni sekmede açın/ });
    expect(baglanti).toHaveAttribute('href', expect.stringContaining(`/crm/adaylar/${ESKI}`));
    expect(yonlendirici.state.location.pathname).toBe(`/crm/adaylar/${YENI}`);
  }, 60_000);

  it('düzenlenen aday kalacaksa bağlantısı o adayı yeni sekmede açar, form durur', async () => {
    Object.assign(kayit(ESKI) ?? {}, { ihtiyac: 'Vitrin istiyor.' });
    const { yonlendirici, cekmece } = await adayiDuzenle('Raf istiyor.');
    await userEvent.click(within(cekmece).getByRole('button', { name: BIRLESTIR }));
    await screen.findByText('Kalacak bilgileri seçin', {}, BEKLE);
    const pencere = screen.getAllByRole('dialog').at(-1);
    if (!pencere) throw new Error('pencere yok');
    await userEvent.click(within(pencere).getByRole('radio', { name: new RegExp(YENI) }));
    yanitiKaybet();
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    expect(await within(pencere).findByRole('alert', {}, BEKLE)).toHaveTextContent(BELIRSIZ);
    const baglanti = new RegExp(`Örnek Aday, ${YENI} kaydını yeni sekmede açın`);
    expect(within(pencere).getByRole('link', { name: baglanti })).toBeVisible();
    // Pencere kapanınca cümle ve bağlantı uyarıda kalır.
    await userEvent.click(within(pencere).getByRole('button', { name: 'Vazgeçin' }));
    expect(within(cekmece).getByText(BELIRSIZ)).toBeInTheDocument();
    expect(within(cekmece).getByRole('link', { name: baglanti, hidden: true })).toHaveAttribute(
      'target',
      '_blank',
    );
    expect(yonlendirici.state.location.pathname).toBe(`/crm/adaylar/${YENI}`);
    expect(within(cekmece).getByDisplayValue('Raf istiyor.')).toBeInTheDocument();
  }, 60_000);
});
