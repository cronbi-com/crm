/**
 * Kabul cümlesi: Kullanıcı kurumu yazmadan aday ekler ve arka arkaya yeni aday yazar.
 * Kaydettiği adayın bilgilerini sonradan değiştirir. Benzer kayıt varsa önce onu görür.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { adaySayfaCiz } from '../test/adaySayfaCiz';
import { adimaGit, adimBasligi, kaynakSatiri } from '../test/akis';

class GozlemciYerine {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

const BEKLE = { timeout: 15_000 };
/** jsdom bekleme hareketini bitirmez. Bekleme simgesinin adı düğmede kalabilir. */
const ADAYI_KAYDET = /Adayı kaydedin$/;
const dugme = (name: string | RegExp) => screen.findByRole('button', { name }, BEKLE);
const alan = (name: string | RegExp) => screen.findByRole('textbox', { name }, BEKLE);

beforeAll(() => {
  vi.stubGlobal('IntersectionObserver', GozlemciYerine);
  sunucu.listen({ onUnhandledFrame: 'error' });
});
beforeEach(() => ornekRolSec('ortak'));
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

describe('yeni aday', () => {
  it('kurumu sormaz, telefon ya da e-posta ister ve arka arkaya kayıt açar', async () => {
    adaySayfaCiz('/crm/adaylar/yeni');
    await userEvent.type(await alan(/^Ad ve soyad/), 'Fuar Adayı');
    await userEvent.click(await screen.findByRole('combobox', { name: /Aday nereden geldi/ }));
    await userEvent.click(await screen.findByTitle('Fuar'));
    await userEvent.click(await dugme('Kaydedin ve yeni aday ekleyin'));
    expect(
      await screen.findByText('Telefon ya da e-posta yazın. Biri yeterli.', {}, BEKLE),
    ).toBeInTheDocument();

    await userEvent.type(await alan('E-posta'), 'fuar@ornek.test');
    await userEvent.click(await dugme('Kaydedin ve yeni aday ekleyin'));
    expect(
      await screen.findByText(
        '“Fuar Adayı” adlı adayı eklediniz. Sıradaki adayı yazabilirsiniz.',
        {},
        BEKLE,
      ),
    ).toBeInTheDocument();
    const yeniAd = await alan(/^Ad ve soyad/);
    expect(yeniAd).toHaveValue('');
    await waitFor(() => expect(yeniAd).toHaveFocus());
    // Fuarda bütün adayların kaynağı aynıdır. Seçim kalır.
    expect(screen.getByTitle('Fuar')).toBeInTheDocument();
    expect(crmDeposu().adaylar.at(-1)).toMatchObject({ ad: 'Fuar Adayı', kurum_adi: '' });
  }, 60_000);

  it('yazılan kurum adına uyan kurumları önerir', async () => {
    adaySayfaCiz('/crm/adaylar/yeni');
    const kurum = await screen.findByRole('combobox', { name: 'Kurum' }, BEKLE);
    const ad = crmDeposu().kurumlar.find((k) => k.sahip_kodu === 'istoc-cozum-05')?.ad ?? '';
    await userEvent.type(kurum, ad.slice(0, 4));
    await userEvent.click(await screen.findByTitle(ad, {}, BEKLE));
    expect(kurum).toHaveValue(ad);
  }, 60_000);
});

describe('kayıttan sonraki öneri ve benzer kayıt onayı', () => {
  async function formuDoldur(eposta: string) {
    await userEvent.type(await alan(/^Ad ve soyad/), 'Öneri Adayı');
    await userEvent.click(await screen.findByRole('combobox', { name: /Aday nereden geldi/ }));
    await userEvent.click(await screen.findByTitle('Fuar'));
    await userEvent.type(await alan('E-posta'), eposta);
  }

  it('form değişince eski onay kalkar, son bilgiler yeniden denetlenir ve kaydolur', async () => {
    adaySayfaCiz('/crm/adaylar/yeni');
    const once = crmDeposu().adaylar.length;
    await formuDoldur('aday02@ornek.test');
    await userEvent.click(await dugme(ADAYI_KAYDET));
    await dugme('Yine de yeni aday ekleyin');
    expect(screen.getByText('Mehmet Öztürk')).toBeInTheDocument();

    // Hâlâ benzeyen yeni değer: eski onay kalkar, kayıt başka bir kaydı gösterir.
    const eposta = await alan('E-posta');
    await userEvent.clear(eposta);
    await userEvent.type(eposta, 'aday01@ornek.test');
    expect(screen.queryByRole('button', { name: 'Yine de yeni aday ekleyin' })).toBeNull();
    await userEvent.click(await dugme(ADAYI_KAYDET));
    await dugme('Yine de yeni aday ekleyin');
    expect(screen.queryByText('Mehmet Öztürk')).toBeNull();
    expect(crmDeposu().adaylar).toHaveLength(once);

    // Benzemeyen değer: onay istenmez, son değer kaydolur.
    await userEvent.clear(eposta);
    await userEvent.type(eposta, 'yepyeni@ornek.test');
    await userEvent.click(await dugme(ADAYI_KAYDET));
    await screen.findByRole('heading', { name: 'Öneri Adayı' }, BEKLE);
    expect(crmDeposu().adaylar).toHaveLength(once + 1);
    expect(crmDeposu().adaylar.at(-1)?.eposta).toBe('yepyeni@ornek.test');
  }, 60_000);

  it('kayıttan sonra ilk arama gününü önerir ve kullanıcı kaydedince görev açar', async () => {
    adaySayfaCiz('/crm/adaylar/yeni');
    await formuDoldur('oneri@ornek.test');
    await userEvent.click(await dugme(ADAYI_KAYDET));
    await screen.findByRole('heading', { name: 'Öneri Adayı' }, BEKLE);
    const bolum = await kaynakSatiri('İlk arama günü');
    expect(within(bolum).getByLabelText('İlk arama gününü seçin')).toHaveValue(
      '18 Kasım 2026 Çarşamba',
    );
    const kod = crmDeposu().adaylar.at(-1)?.kod;
    expect(crmDeposu().gorevler.filter((g) => g.kayit_kodu === kod)).toHaveLength(0);
    await userEvent.click(within(bolum).getByRole('button', { name: 'İlk arama gününü kaydedin' }));
    expect(
      (await within(bolum).findAllByText('İlk arama gününü kaydettiniz.', {}, BEKLE)).length,
    ).toBeGreaterThan(0);
    expect(crmDeposu().gorevler.filter((g) => g.kayit_kodu === kod)).toMatchObject([
      { baslik: 'Müşteriyi arayın.', bitis_tarihi: '2026-11-18' },
    ]);
  }, 60_000);

  it('arka arkaya kayıtta da ilk arama gününü önerir', async () => {
    adaySayfaCiz('/crm/adaylar/yeni');
    await formuDoldur('oneri2@ornek.test');
    await userEvent.click(await dugme('Kaydedin ve yeni aday ekleyin'));
    await userEvent.click(await dugme('İlk arama gününü kaydedin'));
    await screen.findByText('İlk arama gününü kaydettiniz.', {}, BEKLE);
    const kod = crmDeposu().adaylar.at(-1)?.kod;
    expect(crmDeposu().gorevler.filter((g) => g.kayit_kodu === kod)).toHaveLength(1);
  }, 60_000);
});

describe('arama akışı ve dönüşen aday', () => {
  it('not, takip günü ve kaydetme sırayla durur, “Açmadı” sonraki iş gününü hazırlar', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await adimaGit('Not');
    const not = await alan('Not');
    const takip = screen.getByLabelText('Sonraki takip günü');
    const kaydet = await dugme('Kaydedin ve devam edin');
    [not, takip, kaydet].reduce((once, sonra) => {
      expect(once.compareDocumentPosition(sonra) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      return sonra;
    });
    expect(takip).toHaveValue('');
    await adimaGit('Sonuç');
    await userEvent.click(await dugme('Açmadı'));
    await userEvent.click(await dugme('Not ekleyin'));
    await adimBasligi('Not ve takip');
    // 18 Kasım 2026 Çarşamba gününden sonraki iş günü.
    expect(screen.getByLabelText('Sonraki takip günü')).toHaveValue('19 Kasım 2026 Perşembe');
    await userEvent.click(await dugme('Kaydedin ve devam edin'));
    await waitFor(
      () =>
        expect(crmDeposu().gorevler.at(-1)).toMatchObject({
          kayit_kodu: 'ADY-0001',
          bitis_tarihi: '2026-11-19',
          durum: 'acik',
        }),
      BEKLE,
    );
  }, 60_000);

  it('dönüşen adayın uyarısı fırsatı açar, görülmeyen fırsatta nedeni yazar', async () => {
    const depo = crmDeposu();
    const aday = depo.adaylar.find((a) => a.kod === 'ADY-0003');
    const firsat = depo.firsatlar.find((f) => f.kod === 'FRS-0001');
    if (!aday || !firsat) throw new Error('Örnek kayıt yok.');
    aday.durum = 'donustu';
    firsat.aday_kodu = aday.kod;
    const yonlendirici = adaySayfaCiz('/crm/adaylar/ADY-0003');
    expect(
      await screen.findByRole('link', { name: `“${firsat.ad}” fırsatını açın` }, BEKLE),
    ).toHaveAttribute('href', '/crm/firsatlar/FRS-0001');

    firsat.sahip_kodu = 'istoc-cozum-99';
    await act(() => yonlendirici.navigate({ to: '/crm/adaylar/yeni' }));
    await dugme(ADAYI_KAYDET);
    await act(() => yonlendirici.navigate({ to: '/crm/adaylar/ADY-0003' }));
    expect(
      await screen.findByText(
        'Bu fırsatı görme izniniz yok. Fırsatın satış temsilcisine sorun.',
        {},
        BEKLE,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /fırsatını açın/ })).toBeNull();
  }, 60_000);

  it('telefonu ya da e-postası olan adayda ötekini eksik saymaz', async () => {
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    if (!aday) throw new Error('Örnek kayıt yok.');
    aday.eposta = null;
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await screen.findByRole('heading', { name: aday.ad }, BEKLE);
    expect(screen.queryByText('Telefon ya da e-posta yazın. Biri yeterli.')).toBeNull();
    // "Tanıtım e-postası" cümlesi son adımdadır. Eksikleri yalnız bilgi satırı yazar.
    const bilgiler = await kaynakSatiri('Aday bilgileri');
    expect(within(bilgiler).queryByText(/e-postası/)).toBeNull();
  }, 60_000);
});

describe('adayı düzenleme', () => {
  it('bilgiyi değiştirir, benzer kayıtta önce onay ister', async () => {
    adaySayfaCiz('/crm/adaylar/ADY-0001');
    await userEvent.click(await dugme('Adayı düzenleyin'));
    const cekmece = await screen.findByRole('dialog', {}, BEKLE);
    const eposta = await within(cekmece).findByRole('textbox', { name: 'E-posta' }, BEKLE);
    await userEvent.clear(eposta);
    await userEvent.type(eposta, 'aday02@ornek.test');
    await userEvent.click(within(cekmece).getByRole('button', { name: 'Bilgileri kaydedin' }));
    expect(await within(cekmece).findByText('Mehmet Öztürk', {}, BEKLE)).toBeInTheDocument();
    await userEvent.click(within(cekmece).getByRole('button', { name: 'Yine de kaydedin' }));
    expect(
      await screen.findByText('Adayın bilgilerini değiştirdiniz.', {}, BEKLE),
    ).toBeInTheDocument();
    expect(crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001')?.eposta).toBe('aday02@ornek.test');
  }, 60_000);
});
