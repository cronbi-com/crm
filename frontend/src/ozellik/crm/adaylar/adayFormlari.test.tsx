/**
 * Kabul cümlesi: Kullanıcı kurumu yazmadan aday ekler ve arka arkaya yeni aday yazar.
 * Kaydettiği adayın bilgilerini sonradan değiştirir. Benzer kayıt varsa önce onu görür.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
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
