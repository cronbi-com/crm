/**
 * Kabul cümlesi: Satışçı "Bugün" sayfasından çıkmadan görevi bitirir, geri alır, erteler ve müşteriyi arar.
 * İşlem yapılan satır yerinde kalır. Son görev bitince satır sıradaki takip görevini önerir.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import BugunSayfasi from './BugunSayfasi';
import { useBugunBolumu } from './useBugunBolumu';
import { useGunIslemi } from './useGunIslemi';

const gorev = (kod: string) => crmDeposu().gorevler.find((g) => g.kod === kod);
const GECIKEN = 'GRV-0002';

async function ac(rol: Parameters<typeof hookCiz>[1] = 'ortak') {
  hookCiz(() => null, rol, '/', <BugunSayfasi adresKimligi="bugun" />);
  return screen.findByRole('list', { name: 'Önce bunlar' }, { timeout: 5000 });
}
const satirSirasi = (liste: HTMLElement, metin: string) =>
  within(liste)
    .getAllByRole('listitem')
    .findIndex((x) => x.textContent?.includes(metin));

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('BugunSayfasi: satırda görev işlemleri', () => {
  it('biten görev yerinde kalır, odak kutuda durur ve işlem geri alınır', async () => {
    const liste = await ac();
    const ad = gorev(GECIKEN)?.baslik ?? '';
    const sira = satirSirasi(liste, ad);
    const kutu = within(liste).getByRole('checkbox', { name: `Görevi bitirin: ${ad}` });
    await userEvent.click(kutu);
    expect(kutu).toBeChecked();
    await waitFor(() => expect(gorev(GECIKEN)?.durum).toBe('tamamlandi'));
    await screen.findByRole('button', { name: `Geri alın: ${ad}` });
    expect(satirSirasi(liste, ad)).toBe(sira);
    expect(kutu).toHaveFocus();

    await userEvent.click(screen.getByRole('button', { name: `Geri alın: ${ad}` }));
    await waitFor(() => expect(gorev(GECIKEN)?.durum).toBe('acik'));
    const yeniKutu = within(liste).getByRole('checkbox', { name: `Görevi bitirin: ${ad}` });
    await waitFor(() => expect(yeniKutu).not.toBeChecked());
    expect(yeniKutu).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('Görevi yeniden açtınız.');
  });

  it('geri alınan görevin satırı, liste yavaş yenilense de kaybolmaz', async () => {
    const liste = await ac();
    const ad = gorev(GECIKEN)?.baslik ?? '';
    await userEvent.click(within(liste).getByRole('checkbox', { name: `Görevi bitirin: ${ad}` }));
    await screen.findByRole('button', { name: `Geri alın: ${ad}` });
    // Liste bitmiş görevi düşürür. Satırı ekran tutar.
    await new Promise((cozul) => setTimeout(cozul, 300));
    sunucu.use(
      http.get('*/api/v1/bugun/*', async () => {
        await new Promise((cozul) => setTimeout(cozul, 300));
        return undefined;
      }),
    );
    let kayboldu = false;
    const gozcu = new MutationObserver(() => {
      if (satirSirasi(liste, ad) === -1) kayboldu = true;
    });
    gozcu.observe(document.body, { childList: true, subtree: true, characterData: true });
    await userEvent.click(screen.getByRole('button', { name: `Geri alın: ${ad}` }));
    await screen.findByText('Görevi yeniden açtınız.', {}, { timeout: 5000 });
    await new Promise((cozul) => setTimeout(cozul, 600));
    gozcu.disconnect();
    expect(kayboldu).toBe(false);
  });

  it('görev haftaya ertelenir ve satır yeni günü söyler', async () => {
    const liste = await ac();
    const ad = gorev(GECIKEN)?.baslik ?? '';
    const dugme = within(liste).getByRole('button', { name: `Haftaya erteleyin: ${ad}` });
    await userEvent.click(dugme);
    await waitFor(() => expect(gorev(GECIKEN)?.bitis_tarihi).toBe('2026-11-25'));
    expect(
      await within(liste).findByText('Görevin yeni günü 25 Kasım 2026 Çarşamba.'),
    ).toBeInTheDocument();
    expect(dugme).toHaveFocus();
  });

  it('müşteri satırdan tek dokunuşla aranır', async () => {
    const liste = await ac();
    const baglanti = within(liste).getAllByRole('link', { name: /^Arayın: Mehmet Öztürk/ })[0];
    expect(baglanti?.getAttribute('href')).toMatch(/^tel:\+?\d+$/);
  });

  it('kaydın son görevi bitince sıradaki takip görevinin formu sayfada açılır', async () => {
    const kayit = gorev(GECIKEN);
    for (const g of crmDeposu().gorevler) {
      if (g.kod !== GECIKEN && g.kayit_kodu === kayit?.kayit_kodu) g.durum = 'tamamlandi';
    }
    const liste = await ac();
    const ad = kayit?.baslik ?? '';
    await userEvent.click(within(liste).getByRole('checkbox', { name: `Görevi bitirin: ${ad}` }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Sıradaki takip görevini ekleyin' }),
    );
    const pencere = await screen.findByRole('dialog', { name: 'Sıradaki takip görevi' });
    expect(
      await within(pencere).findByRole('textbox', { name: /^Görev(?!in)/ }),
    ).toBeInTheDocument();
  });

  it('takip görevi biten görevin kaydına eklenir ve öneri kapanır', async () => {
    const satirlar = hookCiz(() => useBugunBolumu('once'), 'ortak');
    const bolum = await bekle(satirlar, (x) => x.durum === 'hazir');
    const satir = bolum.durum === 'hazir' ? bolum.satirlar[0] : undefined;
    if (!satir) throw new Error('Satır yok');
    const kayit = hookCiz(useGunIslemi, 'ortak');
    const m = await bekle(kayit, () => true);
    act(() => m.bitir(satir, { kimlik: 'once', baslik: 'Önce bunlar' }, 0));
    const biten = await bekle(kayit, (x) => x.sonuc === 'Görevi tamamladınız.');
    act(() => biten.takip.ac(satir));
    const acik = await bekle(kayit, (x) => x.takip.satir !== null);
    await act(() => acik.takip.ekle({ baslik: 'Yarın arayın.', bitis_tarihi: '2026-11-20' }));
    const sonra = await bekle(kayit, (x) => x.sonuc === 'Takip görevini eklediniz.');
    expect(sonra.satirlar('once', [])[0]?.durum).toBe('Takip görevini eklediniz.');
    expect(sonra.islemi(satir).siradaki).toBe(false);
    expect(crmDeposu().gorevler.at(-1)).toMatchObject({
      baslik: 'Yarın arayın.',
      kayit_kodu: satir.gorev?.kayit_kodu,
    });
  });

  it('istek hata verirse kutu eski hâline döner ve neden yazılır', async () => {
    sunucu.use(
      http.patch('*/api/v1/crm/gorevler/:kod', () =>
        HttpResponse.json(
          { kod: 'surum-eski', mesaj: 'Kayıt sizden sonra değişti.' },
          { status: 409 },
        ),
      ),
    );
    const liste = await ac();
    const kutu = within(liste).getAllByRole('checkbox')[0] as HTMLElement;
    await userEvent.click(kutu);
    expect(await screen.findByRole('alert')).toHaveTextContent('Kayıt sizden sonra değişti.');
    expect(kutu).not.toBeChecked();
  });
});
