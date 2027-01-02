/**
 * Kabul cümlesi: Aday sayfası dört adımlık bir iştir ve ekranda bir anda yalnız bir adım durur.
 * Kişi arar, sonucu seçer, notu yazar ve sonraki işi seçer. Adım adrestedir, kilit yoktur.
 * Yan bilgi adıma göre değişir. Seyrek bakılan kaynaklar kapalı satırlarda durur ve içini söyler.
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
import { adaySayfaCiz } from '../test/adaySayfaCiz';
import { adimBasligi, adimaGit, kaynakDugmesi } from '../test/akis';

class GozlemciYerine {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const UZUN = { timeout: 15_000 };
const SONUC_YOLU = '*/crm/adaylar/:kod/gorusme-sonucu';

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

const dugme = (ad: string | RegExp) => screen.findByRole('button', { name: ad }, UZUN);
const anaDugmeler = () =>
  [...document.querySelectorAll('[data-katalog="ana-dugme"]')].map((oge) => oge.textContent);
const yan = () => within(screen.getByRole('complementary'));
/** jsdom `tel:` adresine gitmez. Gerçek gidiş burada durur. */
async function ara() {
  const dur = (olay: MouseEvent) => olay.preventDefault();
  window.addEventListener('click', dur);
  await userEvent.click(await screen.findByRole('link', { name: 'Adayı telefonla arayın' }, UZUN));
  window.removeEventListener('click', dur);
}

describe('adımlar', () => {
  it('sayfa aramayla açılır, öteki adımların işi ekranda yoktur', async () => {
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0002');
    await adimBasligi('Adayı arayın');
    const adimlar = within(screen.getByRole('list', { name: 'Görüşmenin adımları' }));
    expect(adimlar.getAllByRole('button')).toHaveLength(4);
    expect(adimlar.getByRole('button', { name: /Arayın/ })).toHaveAttribute('aria-current', 'step');
    expect(anaDugmeler()).toEqual(['Telefonla arayın']);
    expect(screen.queryByRole('button', { name: 'Açmadı' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Not' })).not.toBeInTheDocument();
    expect(yonlendirici.state.location.search).toEqual({});
  }, 40_000);

  it('arama sonucu sorar, adım adrese yazılır, geri tuşu aramaya döner', async () => {
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001');
    await ara();
    const baslik = await adimBasligi('Sonucu seçin');
    await waitFor(() => expect(baslik).toHaveFocus());
    expect(baslik).toHaveAccessibleDescription(/Görüşme bitince sonucu seçin\.$/);
    expect(yonlendirici.state.location.search).toEqual({ akis: 'sonuc' });
    act(() => yonlendirici.history.back());
    await waitFor(async () => expect(await adimBasligi('Adayı arayın')).toHaveFocus());
    expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar/ADY-0001');
  }, 40_000);

  it('açmadı üç dokunuştur: arayın, açmadı, kaydedip geçin. Yeni aday ilk adımdan başlar', async () => {
    const istekler: unknown[] = [];
    sunucu.use(
      http.post(SONUC_YOLU, async ({ request }) => {
        istekler.push(await request.clone().json());
        return undefined;
      }),
    );
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001');
    await ara();
    await userEvent.click(await dugme('Açmadı'));
    expect(anaDugmeler()).toEqual(['Kaydedin ve sıradaki adaya geçin']);
    // Kendiliğinden yazılacak takip günü kaydetmeden önce okunur.
    expect(screen.getByText(/Sonraki takip günü 19 Kasım 2026/)).toBeInTheDocument();
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    await screen.findByRole('link', { name: '“Ayşe Korkmaz” adayına dönün' }, UZUN);
    await adimBasligi('Adayı arayın');
    expect(yonlendirici.state.location.search).toEqual({});
    expect(istekler).toHaveLength(1);
  }, 40_000);

  it('konuşulan sonuç nota geçer, kayıttan sonra sonraki iş seçilir', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Görüşüldü'));
    expect(anaDugmeler()).toEqual(['Devam edin']);
    await userEvent.click(await dugme('Devam edin'));
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Not' }, UZUN),
      'Fiyat istedi.',
    );
    expect(screen.queryByRole('button', { name: 'Görüşüldü' })).not.toBeInTheDocument();
    expect(anaDugmeler()).toEqual(['Kaydedin ve devam edin']);
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    const baslik = await adimBasligi('Sonraki işi seçin');
    await waitFor(() => expect(baslik).toHaveFocus());
    expect(baslik).toHaveAccessibleDescription(/Adayın durumunu .* yaptınız\./);
    expect(anaDugmeler()).toEqual(['Sıradaki adaya geçin']);
    const isler = within(screen.getByRole('list', { name: 'Yapabileceğiniz işler' }));
    expect(isler.getByRole('button', { name: /Randevu verin/ })).toBeInTheDocument();
    // Biten adım ne yapıldığını söyler.
    expect(screen.getByRole('button', { name: /Sonuç.*Görüşüldü.*Bitti/ })).toBeInTheDocument();
  }, 40_000);

  it('her adıma serbestçe gidilir, yarım giriş kalır ve soru çıkmaz', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Not');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Not' }, UZUN), 'Meşguldü.');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await adimaGit('Sonrası');
    await adimaGit('Arayın');
    await adimaGit('Not');
    expect(await screen.findByRole('textbox', { name: 'Not' })).toHaveValue('Meşguldü.');
    await adimaGit('Sonuç');
    expect(await dugme('Açmadı')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByText('Yazdıklarınız kaydedilmedi')).not.toBeInTheDocument();
  }, 40_000);

  it('sonuç seçilmeden devam edilirse eksik olan söylenir, adım değişmez', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Devam edin'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Görüşmenin sonucunu seçin.');
    await adimBasligi('Sonucu seçin');
  }, 40_000);

  it('eksik sorunun cevabı istenince kişi sonuç adımına döner', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Tekrar aranacak'));
    await userEvent.click(await dugme('Devam edin'));
    await userEvent.type(
      await screen.findByRole('textbox', { name: 'Not' }, UZUN),
      'Öğlen arayın.',
    );
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    expect(await screen.findByRole('alert', {}, UZUN)).toBeInTheDocument();
    await adimBasligi('Sonucu seçin');
    expect(await dugme('Tekrar aranacak')).toHaveAttribute('aria-pressed', 'true');
  }, 40_000);

  it('tanınmayan adım ilk adımı açar', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=yok');
    await adimBasligi('Adayı arayın');
  }, 40_000);

  it('art arda iki dokunuş sonraki adımın düğmesine basmaz', async () => {
    const istekler: unknown[] = [];
    sunucu.use(
      http.post(SONUC_YOLU, async ({ request }) => {
        istekler.push(await request.clone().json());
        return undefined;
      }),
    );
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Görüşüldü'));
    // Saat iki basış arasında durur. Yavaş makine ikinci basışı geç saymaz.
    const saat = vi.spyOn(performance, 'now').mockReturnValue(performance.now());
    await userEvent.click(await dugme('Devam edin'));
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    saat.mockRestore();
    await adimBasligi('Not ve takip');
    expect(istekler).toEqual([]);
  }, 40_000);
});

describe('aranamayan aday', () => {
  it('aramayın diyen müşteride neden yazar, yol sıradaki adaydır', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Aramayın'));
    await userEvent.click(await dugme('Devam edin'));
    // Kayıt bu adımdadır. Uyarı burada da okunur.
    expect(
      await screen.findByText('Kaydederseniz bu adayı siz yeniden açamazsınız.'),
    ).toBeInTheDocument();
    await userEvent.type(await screen.findByRole('textbox', { name: 'Not' }), 'Aranmak istemiyor.');
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    await adimBasligi('Sonraki işi seçin');
    await adimaGit('Arayın');
    await adimBasligi('Bu aday aranmaz');
    expect(
      screen.getByText('Müşteri aranmak istemiyor. Bu müşteriyi aramayın.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Adayı telefonla arayın' })).not.toBeInTheDocument();
    expect(anaDugmeler()).toEqual(['Sıradaki adaya geçin']);
  }, 40_000);

  it('yalnız okuyan kişide adım çubuğu yoktur, bilgiler ve kaynaklar durur', async () => {
    ornekRolSec('muhasebe');
    adaySayfaCiz('/crm/adaylar/ADY-0002?akis=not', 'sahip');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    expect(screen.queryByRole('list', { name: 'Görüşmenin adımları' })).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Not' })).not.toBeInTheDocument();
    expect(screen.getByText('Bu kaydı yalnız görebilirsiniz.')).toBeInTheDocument();
    // CRM'den e-posta gönderemez. Kendi e-posta programını bağlantıyla açar.
    expect(screen.queryByRole('button', { name: /E-posta hazırlayın/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Adaya e-posta yazın' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^mailto:/),
    );
    expect(await kaynakDugmesi('Geçmiş')).toBeInTheDocument();
  }, 40_000);
});

describe('yan bilgi ve kaynaklar', () => {
  it('açık kartı gösteren adres kişi satırını açık getirir', async () => {
    // Sayfa yenilenince ve ekran düzeni değişince kart kapalı satırın içinde kalmaz.
    adaySayfaCiz('/crm/adaylar/ADY-0002#kartvizit-aday');
    await adimBasligi('Adayı arayın');
    expect(await kaynakDugmesi('Kişiler ve kartvizitler')).toHaveAttribute('aria-expanded', 'true');
    expect(await kaynakDugmesi('Geçmiş')).toHaveAttribute('aria-expanded', 'false');
  }, 40_000);

  it('yan bilgi yalnız o adımın konusunu gösterir', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await adimBasligi('Adayı arayın');
    expect(yan().getByRole('region', { name: 'Yeri ve kaynağı' })).toBeInTheDocument();
    await adimaGit('Sonuç');
    expect(yan().getByRole('region', { name: 'Son denemeler' })).toBeInTheDocument();
    expect(yan().queryByRole('region', { name: 'Yeri ve kaynağı' })).not.toBeInTheDocument();
    await adimaGit('Not');
    expect(yan().getByRole('region', { name: 'Son notlar' })).toBeInTheDocument();
    expect(yan().getByRole('region', { name: 'Açık görevler' })).toBeInTheDocument();
    await adimaGit('Sonrası');
    expect(yan().getByRole('region', { name: 'Satış temsilcisi' })).toBeInTheDocument();
  }, 40_000);

  it('kaynak satırı kapalıyken içini söyler, düğmeyle açılır, birden çok satır açık kalır', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await adimBasligi('Adayı arayın');
    const gecmis = await kaynakDugmesi('Geçmiş');
    const gorevler = await kaynakDugmesi('Görevler');
    expect(gecmis).toHaveAttribute('aria-expanded', 'false');
    expect(gecmis).toHaveAccessibleName(/Son kayıt: .*2026/);
    expect(gorevler).toHaveAccessibleName(/Gecikti/);
    expect(gorevler).toHaveAccessibleName(/Fiyat listesini gönderin\./);
    expect(gecmis.closest('h3')).not.toBeNull();
    expect(screen.queryByRole('list', { name: 'Görevler' })).not.toBeInTheDocument();
    gorevler.focus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(gecmis);
    expect(gorevler).toHaveAttribute('aria-expanded', 'true');
    expect(gecmis).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('list', { name: 'Görevler' })).toBeInTheDocument();
  }, 40_000);

  it('görev işlemleri her adımda kaynak satırındadır, kilit açıklaması yalnız sonuç adımındadır', async () => {
    // Yan bilgi görevi artık yalnız gösterir. Bu yüzden satır not adımında da durur.
    adaySayfaCiz('/crm/adaylar/ADY-0002?akis=not');
    await adimBasligi('Not ve takip');
    expect(await kaynakDugmesi('Görevler')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Kilitli aşamalar/ })).toBeNull();
    await adimaGit('Sonuç');
    expect(await kaynakDugmesi('Görevler')).toBeInTheDocument();
    expect(await kaynakDugmesi('Kilitli aşamalar nasıl açılır?')).toBeInTheDocument();
  }, 40_000);
});

describe('liste ve ayrıntı görünümü', () => {
  it('adım adreste adayla birlikte durur, başka aday ilk adımdan başlar', async () => {
    const yonlendirici = adaySayfaCiz('/crm/adaylar?gorunum=bolunmus');
    await adimaGit('Sonuç');
    expect(yonlendirici.state.location.search).toMatchObject({
      gorunum: 'bolunmus',
      akis: 'sonuc',
      secili: expect.stringMatching(/^ADY-/),
    });
    const liste = within(screen.getByRole('navigation', { name: 'Aday listesi' }));
    await userEvent.click(liste.getAllByRole('link')[1] as HTMLElement);
    await adimBasligi('Adayı arayın');
    expect(yonlendirici.state.location.search).not.toHaveProperty('akis');
  }, 40_000);

  it('kaydedip geçen kişi listedeki sıradaki adayı ve sonucu görür', async () => {
    adaySayfaCiz('/crm/adaylar?gorunum=bolunmus&secili=ADY-0001');
    await adimaGit('Sonuç');
    const liste = within(screen.getByRole('navigation', { name: 'Aday listesi' }));
    const kodlar = liste.getAllByRole('link').map((bag) => bag.dataset.kod);
    const sonraki = kodlar[kodlar.indexOf('ADY-0001') + 1];
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    expect(await screen.findByText(/adayının durumunu “Arama: Açmadı” yaptınız\./)).toBeVisible();
    await waitFor(() =>
      expect(document.querySelector('[data-secili="evet"]')).toHaveAttribute(
        'data-kod',
        sonraki ?? 'yok',
      ),
    );
    await adimBasligi('Adayı arayın');
  }, 40_000);
});

describe('kaydedilmemiş giriş', () => {
  const secUnut = async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Açmadı'));
    await adimaGit('Sonrası');
  };

  it('son adım kaydedilmediğini yazar, ana düğme kaydetmedir', async () => {
    await secUnut();
    expect(screen.getByRole('button', { name: /Sonuç.*Açmadı, kaydedilmedi/ })).toBeInTheDocument();
    const uyari = document.querySelector('[data-parca="kaydedilmedi"]');
    expect(uyari).toHaveTextContent('“Açmadı” sonucunu seçtiniz ama kaydetmediniz.');
    expect(anaDugmeler()).toEqual(['Kaydedin ve sıradaki adaya geçin']);
    await userEvent.click(await dugme('Sonucu kaydedin'));
    await waitFor(() => expect(anaDugmeler()).toEqual(['Sıradaki adaya geçin']), UZUN);
    expect(screen.getByRole('button', { name: /Sonuç.*Açmadı, kaydedildi/ })).toBeInTheDocument();
    expect(document.querySelector('[data-parca="kaydedilmedi"]')).toBeNull();
  }, 40_000);

  it('fırsata dönüştürmeden önce sorar, kaydedince form açılır', async () => {
    await secUnut();
    await userEvent.click(await dugme(/^Fırsata dönüştürün/));
    const soru = await screen.findByRole('dialog', { name: 'Yazdıklarınız kaydedilmedi' }, UZUN);
    expect(screen.queryByRole('dialog', { name: 'Adayı fırsata dönüştürün' })).toBeNull();
    await userEvent.click(within(soru).getByRole('button', { name: 'Kaydedin ve dönüştürün' }));
    await screen.findByRole('dialog', { name: 'Adayı fırsata dönüştürün' }, UZUN);
    expect(
      await screen.findByText(/Adayın durumunu .*Açmadı.* yaptınız\./, {}, UZUN),
    ).toBeInTheDocument();
  }, 40_000);

  it('kayıt sürerken adım değişse de bekleme ve hata okunur', async () => {
    sunucu.use(
      http.post(SONUC_YOLU, async () => {
        await delay(500);
        return HttpResponse.json({ kod: 'x', mesaj: 'Sunucu cevap vermedi.' }, { status: 500 });
      }),
    );
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    await adimaGit('Arayın');
    expect(screen.getByText('Sonuç kaydediliyor.')).toBeInTheDocument();
    expect(await screen.findByRole('alert', {}, UZUN)).toHaveTextContent('Sunucu cevap vermedi.');
    await adimaGit('Sonrası');
    expect(screen.getByRole('alert')).toHaveTextContent('Sunucu cevap vermedi.');
  }, 40_000);
});

describe('seçimin sürümü', () => {
  const PATCH_YOLU = '/api/v1/crm/adaylar/ADY-0002';
  const oku = async () =>
    ((await (await fetch(PATCH_YOLU)).json()) as { aday: { surum: string } }).aday.surum;
  async function kendiDuzenle() {
    await userEvent.click(await dugme('Adayı düzenleyin'));
    const form = await screen.findByRole('dialog', { name: 'Adayı düzenleyin' }, UZUN);
    const [alan] = await within(form).findAllByRole('textbox', {}, UZUN);
    await userEvent.type(alan as HTMLElement, ' A');
    await userEvent.click(within(form).getByRole('button', { name: 'Bilgileri kaydedin' }));
    await screen.findByText('Adayın bilgilerini değiştirdiniz.', {}, UZUN);
  }
  async function sonucSec() {
    adaySayfaCiz('/crm/adaylar/ADY-0002?akis=sonuc');
    await userEvent.click(await dugme(/^Arama/));
    await userEvent.click(await dugme(/^Numara yanlış/));
  }

  it('kişinin kendi düzenlemesi seçimi eskitmez', async () => {
    await sonucSec();
    await kendiDuzenle();
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    await screen.findByText(/durumunu “Arama: Numara yanlış” yaptınız/, {}, UZUN);
  }, 40_000);

  it('kişinin düzenlemesinden önce başkası yazdıysa kayıt yine reddedilir', async () => {
    await sonucSec();
    const baskasi = await fetch('/api/v1/crm/adaylar/ADY-0002/gorusme-sonucu', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ grup: 'arama', durum: 'ulasilamadi', surum: await oku() }),
    });
    expect(baskasi.status).toBe(200);
    // Görev işlemi kaydı yeniden okutur. Düzenleme formu yeni sürümle açılır ve kaydedilir.
    await userEvent.click(await kaynakDugmesi('Görevler'));
    await userEvent.click(
      await screen.findByRole('checkbox', { name: /Fiyat listesini gönderin/ }, UZUN),
    );
    const ust = document.querySelector('[data-parca="kayit-basi"]');
    await waitFor(() => expect(ust).toHaveTextContent('Ulaşılamadı'), UZUN);
    await kendiDuzenle();
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    expect(await screen.findByRole('alert', {}, UZUN)).toHaveTextContent(
      'Bu kayıt siz bakarken değişti.',
    );
    await adimBasligi('Sonucu seçin');
  }, 40_000);
});

describe('adımların yardımı', () => {
  it('not alanında Enter alt satıra geçer, Ctrl ile Enter kaydeder', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=not');
    const not = await screen.findByRole('textbox', { name: 'Not' }, UZUN);
    await userEvent.type(not, 'Birinci satır{Enter}ikinci satır');
    expect(not).toHaveValue('Birinci satır\nikinci satır');
    expect(not).toHaveAccessibleDescription(/Enter tuşu alt satıra geçer\./);
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await adimBasligi('Sonraki işi seçin');
  }, 40_000);

  it('not adımının yan bilgisinde işlem yoktur, görev işlemleri kaynak satırındadır', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0002?akis=not');
    await adimBasligi('Not ve takip');
    expect(yan().getByRole('region', { name: 'Açık görevler' })).toHaveTextContent(
      'Fiyat listesini gönderin.',
    );
    expect(yan().getByRole('region', { name: 'Son notlar' })).toBeInTheDocument();
    for (const rol of ['button', 'checkbox', 'link'] as const) {
      expect(yan().queryAllByRole(rol)).toEqual([]);
    }
    await userEvent.click(await kaynakDugmesi('Görevler'));
    expect(
      await screen.findByRole('checkbox', { name: /Fiyat listesini gönderin/ }),
    ).toBeInTheDocument();
  }, 40_000);

  it('her adım kaçıncı adımda olunduğunu söyler', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    expect(await adimBasligi('Sonucu seçin')).toHaveAccessibleDescription(/4 adımın 2\. adımı/);
  }, 40_000);

  it('telefonda geri düğmesi önceki adıma, ilk adımda listeye döner', async () => {
    matchMediaKur(390);
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=not');
    await adimBasligi('Not ve takip');
    await userEvent.click(await dugme('“Sonuç” adımına dönün'));
    await adimBasligi('Sonucu seçin');
    await userEvent.click(await dugme('“Arayın” adımına dönün'));
    await adimBasligi('Adayı arayın');
    const cubuk = document.querySelector<HTMLElement>('[data-parca="alt-eylem-cubugu"]');
    expect(
      within(cubuk as HTMLElement).getByRole('link', { name: 'Adaylara dönün' }),
    ).toHaveAttribute('href', '/crm/adaylar');
  }, 40_000);

  it('arama düğmesi aramayı bitmiş göstermez, kaydedilen sonuç gösterir', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await ara();
    await adimBasligi('Sonucu seçin');
    const arama = document.querySelector('[data-adim="arama"]');
    expect(arama).toHaveAccessibleName(/Arayın.*Arama başladı/);
    expect(arama).not.toHaveAttribute('data-bitti');
    await userEvent.click(await dugme('Görüşüldü'));
    await adimaGit('Not');
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    await adimBasligi('Sonraki işi seçin');
    expect(document.querySelector('[data-adim="arama"]')).toHaveAttribute('data-bitti');
  }, 40_000);

  it('yalnız takip günü yazıldıysa özet "Not: Takip günü" demez', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=not');
    await userEvent.click(await dugme(/^Haftaya \d/));
    const cubuk = document.querySelector('[data-parca="kayit-basi"]');
    expect(cubuk).toHaveTextContent('Takip günü seçildi, kaydedilmedi');
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    await adimBasligi('Sonraki işi seçin');
    expect(cubuk).toHaveTextContent('Takip günü kaydedildi');
    expect(cubuk).not.toHaveTextContent('Not: Takip');
  }, 40_000);

  it('başlık ile işin adı aynıysa cümle bir kez yazar', async () => {
    sunucu.use(
      http.get('*/crm/adaylar/ADY-0001', async ({ request }) => {
        const yanit = await fetch(new URL('/api/v1/crm/adaylar/ADY-0003', request.url));
        const govde = (await yanit.json()) as { aday: object };
        return HttpResponse.json({
          ...govde,
          aday: {
            ...govde.aday,
            kod: 'ADY-0001',
            durum: 'yeni',
            arama: 'aranacak',
            adim: 'arama',
            telefon: '+90 555 000 01 01',
            siradaki_is: 'Adayı arayın.',
            siradaki_is_zamani: 'bugun',
            siradaki_is_tarihi: '2026-11-18',
          },
        });
      }),
    );
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimBasligi('Adayı arayın');
    const is = document.querySelector<HTMLElement>('[data-parca="adim"]');
    expect(is?.textContent.match(/Adayı arayın/g)).toHaveLength(1);
  }, 40_000);
});

describe('yan bilgi ve aşamalar', () => {
  it('hiç aranmayan adayda sonuç adımının yanında aramanın nedeni durur', async () => {
    const depo = crmDeposu();
    depo.hareketler = depo.hareketler.filter((h) => h.kayit_kodu !== 'ADY-0001');
    const aday = depo.adaylar.find((a) => a.kod === 'ADY-0001');
    if (aday) aday.ihtiyac = 'Toptan satış sitesi';
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await adimBasligi('Sonucu seçin');
    expect(yan().getByRole('region', { name: 'Aramanın nedeni' })).toBeInTheDocument();
    expect(yan().getByText('Toptan satış sitesi')).toBeInTheDocument();
  }, 40_000);

  it('müşterinin yolu aşama der, adım sözü yalnız iş adımlarındadır', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await adimBasligi('Sonucu seçin');
    expect(await dugme(/^Kurulum ?Bu aşama şimdi açılmaz\.$/)).toBeDisabled();
    expect(await kaynakDugmesi('Kilitli aşamalar nasıl açılır?')).toBeInTheDocument();
    const yol = screen.getByRole('list', { name: 'Müşterinin yolu' });
    expect(yol.textContent).not.toMatch(/adım/i);
    expect(yol.querySelector('[aria-current="step"]')).toBeNull();
  }, 40_000);
});

describe('son adımın işleri', () => {
  it('“Kişi ekleyin” tek basışta formu açar, satır yeniden açılınca form kendiliğinden gelmez', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonrasi');
    await adimBasligi('Sonraki işi seçin');
    await userEvent.click(await dugme(/^Kişi ekleyin Aynı/));
    const pencere = await screen.findByRole('dialog', {}, UZUN);
    expect(within(pencere).getAllByRole('textbox').length).toBeGreaterThan(0);
    await userEvent.click(within(pencere).getByRole('button', { name: /[Kk]apat/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
    const satir = await kaynakDugmesi('Kişiler ve kartvizitler');
    await userEvent.click(satir);
    await userEvent.click(satir);
    expect(screen.queryByRole('dialog')).toBeNull();
  }, 40_000);

  it('kaydedilmemiş sonuç varken randevudan önce kaydetmeyi sorar', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Görüşüldü'));
    await adimaGit('Sonrası');
    await userEvent.click(await dugme(/^Randevu verin/));
    const soru = await screen.findByRole('dialog', {}, UZUN);
    expect(soru).toHaveTextContent('Randevu adayın durumunu değiştirir. Önce sonucu kaydedin.');
    await userEvent.click(within(soru).getByRole('button', { name: 'Kaydedin ve randevu verin' }));
    await waitFor(
      () =>
        expect(crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001')?.gruplar).toMatchObject({
          arama: 'gorusuldu',
        }),
      UZUN,
    );
    expect(await screen.findByText('Ne yapacaksınız?', {}, UZUN)).toBeInTheDocument();
  }, 40_000);

  it('kişinin kendi değiştirdiği ana kişi, seçtiği sonucu eskitmez', async () => {
    const surumler: unknown[] = [];
    sunucu.use(
      http.post(SONUC_YOLU, async ({ request }) => {
        surumler.push(((await request.clone().json()) as { surum: unknown }).surum);
        return undefined;
      }),
    );
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    const kisi = crmDeposu().kisiler.find((k) => k.telefon);
    if (!aday || !kisi) throw new Error('Örnek kayıt yok.');
    crmDeposu().kisiBaglari.push({ tur: 'aday', kayit: aday.kod, kisi: kisi.kod });
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Açmadı'));
    const ilk = aday.surum;
    await adimaGit('Sonrası');
    await userEvent.click(await kaynakDugmesi('Kişiler ve kartvizitler'));
    await userEvent.click(await dugme('Kişiyi değiştirin'));
    const pencere = await screen.findByRole('dialog', {}, UZUN);
    await userEvent.click(within(pencere).getByRole('radio', { name: kisi.ad }));
    await userEvent.click(within(pencere).getByRole('button', { name: 'Bu kişiyle devam edin' }));
    await waitFor(() => expect(aday.surum).not.toBe(ilk), UZUN);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
    await userEvent.click(await dugme('Sonucu kaydedin'));
    await waitFor(() => expect(aday.gruplar).toMatchObject({ arama: 'acmadi' }), UZUN);
    expect(surumler).toHaveLength(1);
  }, 40_000);
});

describe('kayıt sürerken ve kayıttan sonra', () => {
  /** Kayıt `bitir` çağrılınca biter. İstek örnek sunucuya gider, sayısı `giden` içindedir. */
  const yavasKayit = () => {
    const giden: unknown[] = [];
    let bitir = (): void => undefined;
    const kapi = new Promise<void>((ac) => {
      bitir = ac;
    });
    sunucu.use(
      http.post(SONUC_YOLU, async ({ request }) => {
        giden.push(await request.clone().json());
        await kapi;
        return undefined;
      }),
    );
    return { giden, bitir };
  };
  const yazildi = (durum: string) =>
    waitFor(
      () =>
        expect(crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001')?.gruplar).toMatchObject({
          arama: durum,
        }),
      UZUN,
    );

  it.each([
    [/^Fırsata dönüştürün/, 'Kaydedin ve dönüştürün', 'Bu yüzden fırsat formu açılmadı.'],
    [/^Randevu verin/, 'Kaydedin ve randevu verin', 'Bu yüzden randevu ekranı açılmadı.'],
  ])(
    '“Aramayın” kaydedilince %s işi açılmaz ve nedeni yazar',
    async (is, kaydet, neden) => {
      adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
      await userEvent.click(await dugme('Aramayın'));
      await adimaGit('Sonrası');
      // Geri alınamayan seçim kaydetmenin olduğu her yerde yazar.
      const GERI_ALINMAZ = '[data-parca="geri-alinmaz"]';
      expect(document.querySelector(`[data-parca="adim"] ${GERI_ALINMAZ}`)).not.toBeNull();
      await userEvent.click(await dugme(is));
      const soru = await screen.findByRole('dialog', {}, UZUN);
      expect(soru.querySelector(GERI_ALINMAZ)).not.toBeNull();
      await userEvent.click(within(soru).getByRole('button', { name: kaydet }));
      expect(await screen.findByText(new RegExp(neden), {}, UZUN)).toHaveTextContent(
        'Müşteri aranmak istemiyor.',
      );
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
      await yazildi('aramayin');
    },
    40_000,
  );

  it('adım değiştiren kişi sıradaki adaya götürülmez, sonucu okur', async () => {
    const { bitir } = yavasKayit();
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    await adimaGit('Arayın');
    bitir();
    await yazildi('acmadi');
    expect(await screen.findByText(/durumunu “Arama: Açmadı” yaptınız/, {}, UZUN)).toBeVisible();
    await adimBasligi('Adayı arayın');
    expect(screen.getByRole('heading', { name: 'Ayşe Korkmaz' })).toBeInTheDocument();
  }, 40_000);

  it('adım değiştiren kişi son adıma da götürülmez', async () => {
    const { bitir } = yavasKayit();
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Görüşüldü'));
    await adimaGit('Not');
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    await adimaGit('Arayın');
    bitir();
    await yazildi('gorusuldu');
    expect(await screen.findByText(/durumunu “.+” yaptınız/, {}, UZUN)).toBeVisible();
    await adimBasligi('Adayı arayın');
  }, 40_000);

  it('reddedilen kayıt kişinin yeni seçtiği adımı değiştirmez', async () => {
    sunucu.use(
      http.post(SONUC_YOLU, async () => {
        await delay(600);
        return HttpResponse.json({ kod: 'surum-eski', mesaj: 'Kayıt değişti.' }, { status: 409 });
      }),
    );
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    await adimaGit('Arayın');
    expect(await screen.findByRole('alert', {}, UZUN)).toHaveTextContent('Kayıt değişti.');
    await adimBasligi('Adayı arayın');
  }, 40_000);

  /** Son adımda kaydı başlatır. Kayıt `bitir` çağrılana kadar sürer. */
  const sonrasindaKaydet = async (sonuc: string) => {
    const kayit = yavasKayit();
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme(sonuc));
    await adimaGit('Sonrası');
    await userEvent.click(await dugme('Sonucu kaydedin'));
    await screen.findByText('Sonuç kaydediliyor.', {}, UZUN);
    return { ...kayit, yonlendirici };
  };

  it.each([
    [/^Randevu verin/, 'Ne yapacaksınız?'],
    [/^Fırsata dönüştürün/, 'Fırsatın adı'],
  ])(
    'kayıt sürerken istenen iş soru sormadan kaydın bitmesini bekler: %s',
    async (is, acilan) => {
      const { giden, bitir } = await sonrasindaKaydet('Görüşüldü');
      await userEvent.click(await dugme(is));
      expect(screen.queryByRole('dialog')).toBeNull();
      bitir();
      expect(await screen.findByText(acilan, {}, UZUN)).toBeInTheDocument();
      expect(giden).toHaveLength(1);
    },
    40_000,
  );

  it('süren kayıt kaydedilmedi diye anlatılmaz ve bir kez yazar', async () => {
    const { bitir } = await sonrasindaKaydet('Açmadı');
    expect(screen.queryByText(/kaydetmediniz|kaydedilmedi/)).toBeNull();
    bitir();
    await screen.findByText(/durumunu “Arama: Açmadı” yaptınız/, {}, UZUN);
    // İkinci kayıtta önceki kaydın cümlesi vardır. Süren kayıt yine tek yerde yazar.
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Ulaşılamadı'));
    await adimaGit('Sonrası');
    yavasKayit();
    await userEvent.click(await dugme('Sonucu kaydedin'));
    await screen.findAllByText('Sonuç kaydediliyor.', {}, UZUN);
    expect(screen.getAllByText('Sonuç kaydediliyor.')).toHaveLength(1);
  }, 40_000);

  it('kayıt sürerken çıkan kişi bekler, kayıt bitince seçtiği yere gider', async () => {
    const { bitir, yonlendirici } = await sonrasindaKaydet('Açmadı');
    void yonlendirici.navigate({ to: '/crm/adaylar' });
    const soru = await screen.findByRole('dialog', {}, UZUN);
    expect(soru).toHaveTextContent('Kayıt sürüyor');
    // Silinme yalnız kayıt olmazsa söz konusudur. Soru kaydı şimdiden olmamış saymaz.
    expect(soru).toHaveTextContent('Kayıt olmazsa seçiminiz ve yazdıklarınız silinir.');
    expect(soru).not.toHaveTextContent(/kaydedilmedi|Kaydetmeden/);
    expect(within(soru).queryByRole('button', { name: 'Kaydetmeden çıkın' })).toBeNull();
    bitir();
    await waitFor(() => expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar'), UZUN);
  }, 40_000);

  it.each([
    ['x', 500],
    ['surum-eski', 409],
  ])(
    'beklenen kayıt olmazsa soru kapanır, kişi kalır ve hatayı görür: %s',
    async (kod, status) => {
      let bitir = (): void => undefined;
      const kapi = new Promise<void>((cozul) => {
        bitir = cozul;
      });
      sunucu.use(
        http.post(SONUC_YOLU, async () => {
          await kapi;
          return HttpResponse.json({ kod, mesaj: 'Sunucu kaydetmedi.' }, { status });
        }),
      );
      const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
      await userEvent.click(await dugme('Açmadı'));
      await adimaGit('Sonrası');
      await userEvent.click(await dugme('Sonucu kaydedin'));
      void yonlendirici.navigate({ to: '/crm/adaylar' });
      expect(await screen.findByText('Kayıt sürüyor', {}, UZUN)).toBeInTheDocument();
      bitir();
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
      expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar/ADY-0001');
      expect(await screen.findByRole('alert', {}, UZUN)).toHaveTextContent('Sunucu kaydetmedi.');
    },
    40_000,
  );

  it('aranmak istemeyen adayda fırsat formu hiçbir yoldan açılmaz', async () => {
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    if (aday) aday.gruplar = { ...aday.gruplar, arama: 'aramayin' };
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonrasi');
    await userEvent.click(await dugme(/^Fırsata dönüştürün/));
    expect(await screen.findByText(/Bu yüzden fırsat formu açılmadı/, {}, UZUN)).toBeVisible();
    await adimaGit('Not');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Not' }, UZUN), 'Yarım');
    await adimaGit('Sonrası');
    await userEvent.click(await dugme(/^Fırsata dönüştürün/));
    await userEvent.click(await dugme('Kaydetmeden dönüştürün'));
    expect(await screen.findByText(/Bu yüzden fırsat formu açılmadı/, {}, UZUN)).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
  }, 40_000);

  it('eksik sonuç uyarısı yalnız sonuç adımında yazar', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await dugme('Açmadı');
    await userEvent.click(await dugme('Devam edin'));
    await screen.findByText('Görüşmenin sonucunu seçin.', {}, UZUN);
    for (const adim of ['Not', 'Sonrası', 'Arayın'] as const) {
      await adimaGit(adim);
      expect(screen.queryByText('Görüşmenin sonucunu seçin.')).toBeNull();
    }
  }, 40_000);

  it.each([
    [/^Fırsata dönüştürün/, 'Kaydetmeden dönüştürün', 'Fırsatın adı'],
    [/^Fırsata dönüştürün/, 'Kaydedin ve dönüştürün', 'Fırsatın adı'],
    [/^Randevu verin/, 'Kaydedin ve randevu verin', 'Ne yapacaksınız?'],
  ])(
    'sorudan sonra açılan pencere kapanınca odak adımda kalır: %s %s',
    async (is, kaydet, acilan) => {
      adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
      await userEvent.click(await dugme('Görüşüldü'));
      await adimaGit('Sonrası');
      await userEvent.click(await dugme(is));
      await userEvent.click(await dugme(kaydet));
      await screen.findByText(acilan, {}, UZUN);
      await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1), UZUN);
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), UZUN);
      await waitFor(() => expect(document.activeElement).not.toBe(document.body), UZUN);
      expect(document.activeElement?.closest('[data-parca="adim"]')).not.toBeNull();
    },
    40_000,
  );

  it('son adımda kaydedince odak başlığa gelir, sonuç duyurulur', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001?akis=sonuc');
    await userEvent.click(await dugme('Açmadı'));
    await adimaGit('Sonrası');
    await userEvent.click(await dugme('Sonucu kaydedin'));
    const cumle = await screen.findByText(/durumunu “Arama: Açmadı” yaptınız/, {}, UZUN);
    expect(cumle).toHaveAttribute('role', 'status');
    await waitFor(
      () => expect(screen.getByRole('heading', { name: 'Sonraki işi seçin' })).toHaveFocus(),
      UZUN,
    );
  }, 40_000);
});
