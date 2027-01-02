/**
 * Kabul cümlesi: Arama yapan kişi adayın sayfasında işini sırayla bitirir.
 * Önce kimi arayacağını okur, sonra arar, sonucu seçer, kaydeder ve sıradaki adaya geçer.
 * Ekranda her an tek ana düğme vardır. Gizli alanın değeri kayda gitmez.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, getResponse, http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmIsleyicileri, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import type { AdayAyrintisi as Ayrinti } from '../sorgular';
import { adaySayfaCiz } from '../test/adaySayfaCiz';
import { adimaGit, adimBasligi, kaynagiAc, kaynakDugmesi, kaynakSatiri } from '../test/akis';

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

function ustKart(): HTMLElement {
  const kart = document.querySelector<HTMLElement>('[data-parca="kayit-basi"]');
  if (!kart) throw new Error('Üst kart yok');
  return kart;
}
/** Açık adımın işi. */
const isAlani = () => {
  const alan = document.querySelector<HTMLElement>('[data-parca="adim"]');
  if (!alan) throw new Error('Adım yok');
  return within(alan);
};
const anaDugmeler = () =>
  [...document.querySelectorAll('[data-katalog="ana-dugme"]')].map((oge) => oge.textContent);
const dugme = (ad: string | RegExp) => screen.findByRole('button', { name: ad }, UZUN);
/** Görev satırında da "Haftaya" düğmesi vardır. Takip günü kendi grubunda aranır. */
const hazirGun = async (ad: RegExp) =>
  within(await screen.findByRole('group', { name: 'Hazır takip günleri' }, UZUN)).getByRole(
    'button',
    { name: ad },
  );

/** Kaydın gövdesini tutar. İsteğin kendisi örnek sunucuya gider. */
function istekleriTut(): Record<string, unknown>[] {
  const istekler: Record<string, unknown>[] = [];
  sunucu.use(
    http.post(SONUC_YOLU, async ({ request }) => {
      istekler.push((await request.clone().json()) as Record<string, unknown>);
      return undefined;
    }),
  );
  return istekler;
}

describe('aday sayfasında iş akışı', () => {
  it('üst kart kimi, hangi numaradan ve neden arayacağını söyler', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    const kart = within(ustKart());
    expect(kart.getByRole('link', { name: '+90 555 000 01 02' })).toHaveAttribute(
      'href',
      'tel:+905550000102',
    );
    expect(kart.getByRole('button', { name: 'Numarayı kopyalayın' })).toBeInTheDocument();
    expect(isAlani().getByText('Fiyat listesini gönderin.')).toBeInTheDocument();
    expect(isAlani().getByText('Karar için ortağına danışacak.')).toBeInTheDocument();
    expect(isAlani().getByText('Son işlem')).toBeInTheDocument();
  }, 40_000);

  it('numara panoya yazılır ve sonucu ekranda okunur', async () => {
    const kullanici = userEvent.setup();
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await kullanici.click(await dugme('Numarayı kopyalayın'));
    expect(await screen.findByText('Numarayı kopyaladınız.')).toBeInTheDocument();
  }, 40_000);

  it('kurum adı adayın adıyla aynıysa kurum cümlesi yazmaz', async () => {
    const cevap = await fetch('/api/v1/crm/adaylar/ADY-0002');
    const ayrinti = (await cevap.json()) as { aday: { kurum_adi: string } };
    ayrinti.aday.kurum_adi = 'MEHMET ÖZTÜRK ';
    sunucu.use(http.get('*/crm/adaylar/ADY-0002', () => HttpResponse.json(ayrinti)));
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    expect(screen.queryByText(/adlı kurumda çalışıyor/)).not.toBeInTheDocument();
  }, 40_000);

  it('ana düğme aramadır, sonuç seçilince kaydedip geçmek olur', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimBasligi('Adayı arayın');
    expect(anaDugmeler()).toEqual(['Telefonla arayın']);
    await adimaGit('Not');
    expect(screen.queryByRole('combobox', { name: 'Nasıl görüştünüz?' })).not.toBeInTheDocument();
    await adimaGit('Sonuç');
    expect(anaDugmeler()).toEqual(['Devam edin']);
    await userEvent.click(await dugme('Açmadı'));
    await waitFor(() => expect(anaDugmeler()).toEqual(['Kaydedin ve sıradaki adaya geçin']));
    await adimaGit('Not');
    expect(screen.getByRole('combobox', { name: 'Nasıl görüştünüz?' })).toBeInTheDocument();
    // Seçim kalkınca kaydedilecek bir şey de kalmaz.
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    expect(anaDugmeler()).toEqual(['Devam edin']);
  }, 40_000);

  it('açmadı iki dokunuştur: sonuç, kaydedip geçme. Yeni sayfa kaydı bir kez söyler', async () => {
    const istekler = istekleriTut();
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    const ileti = await screen.findByText(
      '“Ayşe Korkmaz” adayının durumunu “Arama: Açmadı” yaptınız.',
      {},
      UZUN,
    );
    expect(yonlendirici.state.location.pathname).not.toBe('/crm/adaylar/ADY-0001');
    await waitFor(() => expect(ileti.closest('[tabindex="-1"]')).toHaveFocus());
    expect(istekler).toHaveLength(1);
    expect(istekler[0]).toMatchObject({ durum: 'acmadi', takip_tarihi: '2026-11-19' });
    expect(istekler[0]).not.toHaveProperty('gorusme_turu');
    await waitFor(() =>
      expect(yonlendirici.state.location.state).not.toHaveProperty('gorusmeKaydi'),
    );
  }, 40_000);

  it('kayıt olmazsa sayfa değişmez, yazılanlar ve seçim kalır', async () => {
    sunucu.use(
      http.post(SONUC_YOLU, () =>
        HttpResponse.json({ hata: { kod: 'sunucu', mesaj: 'Olmadı.' } }, { status: 500 }),
      ),
    );
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Not');
    await userEvent.type(await screen.findByRole('textbox', { name: 'Not' }, UZUN), 'Meşguldü.');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar/ADY-0001');
    expect(screen.getByRole('button', { name: 'Açmadı' })).toHaveAttribute('aria-pressed', 'true');
    await adimaGit('Not');
    expect(screen.getByRole('textbox', { name: 'Not' })).toHaveValue('Meşguldü.');
  }, 40_000);

  it('arama sonuçları en sık olandan başlar, kayıtlı sonuç seçili görünmez', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await adimaGit('Not');
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    await adimBasligi('Sonraki işi seçin');
    await adimaGit('Sonuç');
    await screen.findByText('Sonuç aynıysa aynı düğmeye yeniden basın.');
    const grup = within(screen.getByRole('group', { name: 'Müşteriye ulaştınız mı?' }));
    const dugmeler = grup.getAllByRole('button');
    expect(dugmeler.map((d) => d.dataset.durum)).toEqual([
      'acmadi',
      'gorusuldu',
      'tekrar-aranacak',
      'ulasilamadi',
      'numara-yanlis',
      'aramayin',
      'aranacak',
    ]);
    const son = dugmeler.find((d) => d.dataset.kayitli !== undefined);
    expect(son).toHaveTextContent('Son sonuç');
    expect(son).toHaveAttribute('aria-pressed', 'false');
    expect(son?.querySelector('svg')).toBeNull();
    // Kişi yeniden arar ve yine ulaşamaz. Aynı düğme yeniden seçilir.
    if (!son) throw new Error('Son sonuç yok');
    await userEvent.click(son);
    expect(son).toHaveAttribute('aria-pressed', 'true');
  }, 40_000);

  it('kilit açıklaması kapalı başlar ve düğmeyle açılır', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    const ac = await kaynakDugmesi('Kilitli aşamalar nasıl açılır?');
    const cumle = 'Siz Arama aşamasında “Görüşüldü” durumunu kaydedince İlgi aşaması açılır.';
    expect(ac).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText(cumle)).not.toBeInTheDocument();
    ac.focus();
    await userEvent.keyboard('{Enter}');
    expect(ac).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText(cumle)).toBeInTheDocument();
  }, 40_000);

  it('takip günü tek dokunuşla seçilir, gizlenen alan kayda gitmez', async () => {
    const istekler = istekleriTut();
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await adimaGit('Not');
    const haftaya = await hazirGun(/^Haftaya/);
    expect(haftaya).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(haftaya);
    expect(haftaya).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(
      screen.getByRole('checkbox', { name: '“Fiyat listesini gönderin.” görevi bitti' }),
    );
    // Gün bırakılınca sonuç alanı boşalır. Kutu gizlenir.
    await userEvent.click(haftaya);
    expect(haftaya).toHaveAttribute('aria-pressed', 'false');
    expect(
      screen.queryByRole('checkbox', { name: '“Fiyat listesini gönderin.” görevi bitti' }),
    ).not.toBeInTheDocument();
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Görüşmenin sonucunu seçin ya da not yazın.',
    );
    expect(istekler).toEqual([]);
  }, 40_000);

  it('açmadı seçilince önerilen gün seçili görünür', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Not ekleyin'));
    expect(await hazirGun(/^Yarın/)).toHaveAttribute('aria-pressed', 'true');
  }, 40_000);

  it('başlıkta yazan gecikme önerilerde yinelenmez', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    expect(screen.queryByText(/Geciken görevi bugün tamamlayın/)).not.toBeInTheDocument();
  }, 40_000);

  it('arama düğmesi sonuç adımını açar ve bağlantıyı engellemez', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    const ara = await screen.findByRole('link', { name: 'Adayı telefonla arayın' }, UZUN);
    let engellendi: boolean | null = null;
    const dinle = (olay: MouseEvent) => {
      engellendi = olay.defaultPrevented;
      // jsdom `tel:` adresine gitmez. Gerçek gidiş burada durur.
      olay.preventDefault();
    };
    window.addEventListener('click', dinle);
    await userEvent.click(ara);
    window.removeEventListener('click', dinle);
    expect(engellendi).toBe(false);
    await waitFor(async () => expect(await adimBasligi('Sonucu seçin')).toHaveFocus());
  }, 40_000);

  it('bölümler işin sırasındadır', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    const basliklar = screen.getAllByRole('heading', { level: 2 }).map((b) => b.textContent);
    expect(basliklar).toEqual([
      'Mehmet Öztürk',
      'Adayı arayın',
      'Yeri ve kaynağı',
      'Gerekirse bakın',
    ]);
  }, 40_000);

  it('yalnız okuyan kullanıcı sonuç alanını ve kaydetme düğmesini görmez', async () => {
    ornekRolSec('muhasebe');
    adaySayfaCiz('/crm/adaylar/ADY-0002', 'sahip');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    expect(screen.queryByRole('list', { name: 'Görüşmenin adımları' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /kaydedin/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Sonuca geçin/ })).not.toBeInTheDocument();
  }, 40_000);
});

/** Ayrıntı cevabını değiştirir. Örnek sunucunun kaydı değişmez. */
function ayrintiyiDegistir(kod: string, degistir: (ayrinti: Ayrinti) => void) {
  sunucu.use(
    http.get(`*/crm/adaylar/${kod}`, async ({ request }) => {
      const cevap = await getResponse(crmIsleyicileri, request);
      if (!cevap) throw new Error('Örnek sunucu cevap vermedi');
      const ayrinti = (await cevap.json()) as Ayrinti;
      degistir(ayrinti);
      return HttpResponse.json(ayrinti);
    }),
  );
}

const notAlani = () => screen.findByRole('textbox', { name: 'Not' }, UZUN);
/** Görev işi kaydı yeniden okutur. Ekran arka planda yenilenmiş olur. */
const gorevKutusu = (ad: RegExp) =>
  within(screen.getByRole('list', { name: 'Görevler' })).getByRole('checkbox', { name: ad });

describe('kayıt sürerken ve kayıttan önce', () => {
  it('kayıt sürerken alanlar kilitlidir, ikinci basış ikinci istek göndermez', async () => {
    const istekler: unknown[] = [];
    sunucu.use(
      http.post(SONUC_YOLU, async ({ request }) => {
        istekler.push(await request.clone().json());
        await delay(2_000);
        return undefined;
      }),
    );
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await adimaGit('Not');
    const not = await notAlani();
    await userEvent.type(not, 'Meşguldü.');
    const kaydet = await dugme('Kaydedin ve devam edin');
    await userEvent.click(kaydet);
    await waitFor(() => expect(istekler).toHaveLength(1));
    // Kilit odağı düşürmez.
    expect(document.body).not.toHaveFocus();
    await userEvent.type(not, ' Yarın ara.');
    await userEvent.click(await hazirGun(/^Haftaya/));
    await userEvent.click(kaydet);
    expect(not).toHaveValue('Meşguldü.');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Görüşüldü'));
    expect(await dugme('Açmadı')).toHaveAttribute('aria-pressed', 'true');
    expect(
      await screen.findByText('Adayın durumunu “Arama: Açmadı” yaptınız.', {}, UZUN),
    ).toBeInTheDocument();
    expect(istekler).toHaveLength(1);
    expect(istekler[0]).toMatchObject({ durum: 'acmadi', not: 'Meşguldü.' });
    await adimaGit('Not');
    const yeni = await notAlani();
    expect(yeni).toHaveValue('');
    await userEvent.type(yeni, 'Yeni not');
    expect(yeni).toHaveValue('Yeni not');
  }, 40_000);

  it('aynı anda iki basış tek istek gönderir', async () => {
    const istekler = istekleriTut();
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    const gec = await dugme('Kaydedin ve sıradaki adaya geçin');
    act(() => {
      gec.click();
      gec.click();
    });
    await waitFor(
      () => expect(yonlendirici.state.location.pathname).not.toBe('/crm/adaylar/ADY-0001'),
      UZUN,
    );
    expect(istekler).toHaveLength(1);
  }, 40_000);

  it('seçimden sonra başkası durumu değiştirirse eski sürüm gider, kişi yeniden seçip kaydeder', async () => {
    const istekler = istekleriTut();
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await adimaGit('Not');
    await userEvent.type(await notAlani(), 'Pazartesi dönecek.');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme(/^Arama/));
    await userEvent.click(await dugme(/^Tekrar aranacak/));
    const gunler = await screen.findAllByRole('button', { name: /^Haftaya \d/ });
    await userEvent.click(gunler[0] as HTMLElement);
    const oku = async () =>
      ((await (await fetch('/api/v1/crm/adaylar/ADY-0002')).json()) as Ayrinti).aday;
    const eski = await oku();
    const baskasi = await fetch('/api/v1/crm/adaylar/ADY-0002/gorusme-sonucu', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ grup: 'arama', durum: 'numara-yanlis', surum: eski.surum }),
    });
    expect(baskasi.status).toBe(200);
    istekler.length = 0;
    await userEvent.click(await dugme('Devam edin'));
    await notAlani();
    // Görev işlemi kaydı yeniden okutur. Ekrandaki sürüm artık yenidir.
    await kaynagiAc('Görevler');
    await userEvent.click(gorevKutusu(/Fiyat listesini gönderin/));
    await waitFor(() => expect(ustKart()).toHaveTextContent('Numara yanlış'), UZUN);
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    // Sonuç yeniden seçilir. Kişi sonuç adımına döner ve nedeni orada okur.
    await adimBasligi('Sonucu seçin');
    expect(await screen.findByRole('alert', {}, UZUN)).toHaveTextContent(
      'Bu kayıt siz bakarken değişti.',
    );
    expect(istekler[0]).toMatchObject({ surum: eski.surum, grup: 'arama' });
    expect(document.body).not.toHaveFocus();
    // Kişi güncel durumu görür. Seçim kalkar, verdiği cevap yeniden seçince geri gelir.
    const tekrar = await dugme(/^Tekrar aranacak/);
    expect(tekrar).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(tekrar);
    await userEvent.click(await dugme('Devam edin'));
    expect(await notAlani()).toHaveValue('Pazartesi dönecek.');
    await userEvent.click(await notAlani());
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    await screen.findByText('Adayın durumunu “Arama: Tekrar aranacak” yaptınız.', {}, UZUN);
    expect(istekler).toHaveLength(2);
    expect(istekler[1]).toMatchObject({ cevaplar: { tarih: '2026-11-25' } });
  }, 40_000);

  it('görev değişince "bitti" işareti kalkar', async () => {
    let ikinci = false;
    ayrintiyiDegistir('ADY-0002', (ayrinti) => {
      const [ilk] = ayrinti.gorevler;
      if (ikinci && ilk) {
        ayrinti.gorevler = [
          {
            ...ilk,
            kod: 'GRV-9999',
            baslik: 'Sözleşmeyi gönderin.',
            durum: 'acik',
            zaman: 'bugun',
          },
        ];
      }
    });
    const istekler = istekleriTut();
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await adimaGit('Not');
    await userEvent.type(await notAlani(), 'Liste gitti.');
    await userEvent.click(
      screen.getByRole('checkbox', { name: '“Fiyat listesini gönderin.” görevi bitti' }),
    );
    ikinci = true;
    await kaynagiAc('Görevler');
    await userEvent.click(gorevKutusu(/Fiyat listesini gönderin/));
    const yeni = await screen.findByRole(
      'checkbox',
      { name: '“Sözleşmeyi gönderin.” görevi bitti' },
      UZUN,
    );
    expect(yeni).not.toBeChecked();
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    await waitFor(() => expect(istekler).toHaveLength(1), UZUN);
    expect(istekler[0]).not.toHaveProperty('tamamlanan_gorev');
  }, 40_000);

  it('planlanan randevu ve gelecekteki toplantı son işlem sayılmaz', async () => {
    ayrintiyiDegistir('ADY-0002', (ayrinti) => {
      const [ilk] = ayrinti.hareketler;
      if (!ilk) throw new Error('Örnek adayın geçmişi yok');
      const olay = (kod: string, tur: typeof ilk.tur, cumle: string, tarih: string) => ({
        ...ilk,
        kod,
        tur,
        cumle,
        tarih,
      });
      ayrinti.hareketler = [
        olay('HRK-1', 'toplanti', 'Toplantı yaptınız.', '2026-12-01'),
        olay(
          'HRK-2',
          'durum',
          '20 Kasım 2026 günü saat 10.00 için ziyaret planladınız.',
          '2026-11-18',
        ),
        olay('HRK-3', 'arama', 'Telefonla görüştünüz.', '2026-11-10'),
      ];
    });
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    const son = document.querySelector('[data-parca="son-gorusme"]');
    expect(son).toHaveTextContent(/Son işlem\s*Telefonla görüştünüz\. 10 Kasım 2026/);
  }, 40_000);

  it('hiç işlem yoksa kart bunu kısa bir cümleyle söyler', async () => {
    ayrintiyiDegistir('ADY-0002', (ayrinti) => {
      ayrinti.hareketler = [];
      ayrinti.aday.son_temas_tarihi = null;
    });
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    expect(isAlani().getByText('Bu adayla henüz iletişim kurulmadı.')).toBeInTheDocument();
  }, 40_000);

  it('yazılan not kaydedilmeden sayfadan çıkılırsa önce sorar', async () => {
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001');
    const olay = () => {
      const kapanis = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(kapanis);
      return kapanis.defaultPrevented;
    };
    await adimaGit('Not');
    await userEvent.type(await notAlani(), 'Yarım kalan not');
    expect(olay()).toBe(true);
    await userEvent.click(await screen.findByRole('link', { name: /^Sıradaki aday/ }, UZUN));
    const pencere = await screen.findByRole('dialog', { name: 'Yazdıklarınız kaydedilmedi' }, UZUN);
    await userEvent.click(within(pencere).getByRole('button', { name: 'Sayfada kalın' }));
    expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar/ADY-0001');
    expect(await notAlani()).toHaveValue('Yarım kalan not');
    await userEvent.click(await screen.findByRole('link', { name: /^Sıradaki aday/ }, UZUN));
    await userEvent.click(await dugme('Kaydetmeden çıkın'));
    await waitFor(() =>
      expect(yonlendirici.state.location.pathname).not.toBe('/crm/adaylar/ADY-0001'),
    );
    await adimaGit('Not');
    expect(await notAlani()).toHaveValue('');
    expect(olay()).toBe(false);
  }, 40_000);

  it('kaydedip geçen kişiye soru sorulmaz ve ileti önceki adaya döndürür', async () => {
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Not');
    await userEvent.type(await notAlani(), 'Meşguldü.');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    const don = await screen.findByRole('link', { name: '“Ayşe Korkmaz” adayına dönün' }, UZUN);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(don);
    await waitFor(() => expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar/ADY-0001'));
  }, 40_000);

  it('"Aramayın" seçilince kişi kaydın geri alınamayacağını kaydetmeden okur', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Aramayın'));
    const uyari = document.querySelector('[data-parca="geri-alinmaz"]');
    expect(uyari).toHaveTextContent('Kaydederseniz bu adayı siz yeniden açamazsınız.');
    expect(screen.getByText(/Kaydı yalnız yönetim yeniden açar\./)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  }, 40_000);

  it('bilgilerdeki numara ve görevdeki arama düğmesi de sonuç adımına götürür', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0002');
    await screen.findByRole('heading', { name: 'Mehmet Öztürk' }, UZUN);
    const dur = (olay: MouseEvent) => olay.preventDefault();
    window.addEventListener('click', dur);
    const bilgiler = within(await kaynakSatiri('Aday bilgileri'));
    await userEvent.click(bilgiler.getByRole('link', { name: '+90 555 000 01 02' }));
    await waitFor(async () => expect(await adimBasligi('Sonucu seçin')).toHaveFocus());
    await adimaGit('Arayın');
    await kaynagiAc('Görevler');
    const gorevler = within(screen.getByRole('list', { name: 'Görevler' }));
    await userEvent.click(gorevler.getByRole('link', { name: /arayın/i }));
    await waitFor(async () => expect(await adimBasligi('Sonucu seçin')).toHaveFocus());
    window.removeEventListener('click', dur);
  }, 40_000);

  it('geçişten hemen sonraki ikinci dokunuş aramayı başlatmaz, klavye çalışır', async () => {
    const aramalar: boolean[] = [];
    const dinle = (olay: MouseEvent) => {
      if (!(olay.target as Element).closest('a[href^="tel:"]')) return;
      aramalar.push(olay.defaultPrevented);
      olay.preventDefault();
    };
    window.addEventListener('click', dinle);
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Kaydedin ve sıradaki adaya geçin'));
    await screen.findByRole('link', { name: '“Ayşe Korkmaz” adayına dönün' }, UZUN);
    const ara = await screen.findByRole('link', { name: 'Adayı telefonla arayın' }, UZUN);
    act(() => {
      ara.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    });
    expect(aramalar).toEqual([]);
    // Klavyenin ve ekran okuyucunun tıklamasında `detail` sıfırdır.
    act(() => {
      ara.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 0 }));
    });
    expect(aramalar).toEqual([false]);
    await new Promise((bitti) => setTimeout(bitti, 650));
    await adimaGit('Arayın');
    const yine = await screen.findByRole('link', { name: 'Adayı telefonla arayın' }, UZUN);
    act(() => {
      yine.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    });
    expect(aramalar).toEqual([false, false]);
    window.removeEventListener('click', dinle);
  }, 40_000);
});
