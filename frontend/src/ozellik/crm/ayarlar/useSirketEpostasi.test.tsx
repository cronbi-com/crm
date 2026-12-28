/**
 * Kabul cümlesi: Çalışan şirket e-postasını yalnız adresi ve parolasıyla bağlar. Durumu, hatayı ve
 * son denetimi okur. Yönetici ortak kutuyu da bağlar. Parola ekranda ve bellekte kalmaz.
 */
import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { YANLIS_PAROLA } from '@/baglanti/api/mock/crmPostaKutusu';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { SirketEpostasiBolumu } from './SirketEpostasiBolumu';
import { useSirketEpostasi } from './useSirketEpostasi';

const YOL = '/crm/ayarlar/baglantilar';
const PAROLA = 'ornek-parola-1';
type Rol = Parameters<typeof hookCiz>[1];
const ciz = (rol: Rol = 'muhasebe', istemci?: QueryClient) =>
  hookCiz(useSirketEpostasi, rol, YOL, YOL, istemci);
const bolumuCiz = (rol: Rol) => {
  hookCiz(() => null, rol, YOL, YOL, undefined, SirketEpostasiBolumu);
};

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useSirketEpostasi', () => {
  it('çalışana kendi kutusunu ve hazır adresini verir', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.kutular).toHaveLength(1);
    expect(m.kutular[0]).toMatchObject({
      tur: 'kisisel',
      durumAdi: 'Bağlı değil',
      cumle: null,
      formVar: true,
      ilkAdres: 'muhasebe@ornek.test',
    });
    expect(m.alanAdlari).toEqual(['ornek.test']);
  });

  it('kutuyu bağlar ve parolayı bellekte bırakmaz', async () => {
    const istemci = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const s = ciz('muhasebe', istemci);
    const m = await bekle(s, (x) => x.durum === 'hazir');
    await act(async () =>
      expect(await m.bagla('kisisel', ' muhasebe@ornek.test ', PAROLA)).toBe(true),
    );
    const son = await bekle(s, (x) => x.kutular[0]?.durum === 'bagli' && !x.mesgul);
    expect(son.kutular[0]).toMatchObject({
      adres: 'muhasebe@ornek.test',
      cumle: 'Müşteri yanıtları kaydın geçmişine yazılır.',
      sonuc: 'Posta kutusu bağlandı. Bundan sonra gelen e-postalar okunur.',
      formVar: false,
    });
    await waitFor(() => expect(istemci.getMutationCache().getAll()).toEqual([]));
    expect(
      JSON.stringify(
        istemci
          .getQueryCache()
          .getAll()
          .map((x) => x.state.data),
      ),
    ).not.toContain(PAROLA);
  });

  it('yanlış parolada sunucunun cümlesini yazar, kutu bağlı değil kalır', async () => {
    const s = ciz();
    const m = await bekle(s, (x) => x.durum === 'hazir');
    await act(async () =>
      expect(await m.bagla('kisisel', 'muhasebe@ornek.test', YANLIS_PAROLA)).toBe(false),
    );
    const son = await bekle(s, (x) => (x.kutular[0]?.hata ?? null) !== null);
    expect(son.kutular[0]).toMatchObject({
      durum: 'bagli-degil',
      hata: 'Adres ya da parola yanlış. İkisini denetleyin ve yeniden deneyin. Parolayı yeniden yazın.',
    });
  });

  it('şimdi denetler ve sonucu yazar', async () => {
    const s = ciz();
    const m = await bekle(s, (x) => x.durum === 'hazir');
    await act(async () => void (await m.bagla('kisisel', 'muhasebe@ornek.test', PAROLA)));
    const bagli = await bekle(s, (x) => x.kutular[0]?.durum === 'bagli' && !x.mesgul);
    await act(async () => bagli.denetle('kisisel'));
    expect((await bekle(s, (x) => x.kutular[0]?.denetleniyor === true)).kutular[0]).toMatchObject({
      esitlemeCumlesi: 'Posta kutusu denetleniyor.',
    });
    const son = await bekle(s, (x) => (x.kutular[0]?.sonuc ?? null) !== null, 9000);
    expect(son.kutular[0]).toMatchObject({
      denetleniyor: false,
      sonuc: 'Posta kutusu denetlendi.',
    });
  }, 15_000);

  it('denetim sırasında kutu hata durumuna geçerse kutunun cümlesi görünür', async () => {
    const s = ciz();
    const m = await bekle(s, (x) => x.durum === 'hazir');
    await act(async () => void (await m.bagla('kisisel', 'muhasebe@ornek.test', PAROLA)));
    const bagli = await bekle(s, (x) => x.kutular[0]?.durum === 'bagli' && !x.mesgul);
    const kayit = crmDeposu().postaKutulari[0];
    if (kayit) kayit.hata = 'parola';
    await act(async () => bagli.denetle('kisisel'));
    const son = await bekle(s, (x) => x.kutular[0]?.durum === 'hata');
    expect(son.kutular[0]).toMatchObject({
      durumAdi: 'Çalışmıyor',
      cumle:
        'Posta kutusu parolayı kabul etmiyor. Yeni parolanızı yazın ve kutuyu yeniden bağlayın.',
      formVar: true,
      ilkAdres: 'muhasebe@ornek.test',
      denetleniyor: false,
    });
  });

  it('kaldırma önce sorar, sonra yapar', async () => {
    const s = ciz();
    const m = await bekle(s, (x) => x.durum === 'hazir');
    await act(async () => void (await m.bagla('kisisel', 'muhasebe@ornek.test', PAROLA)));
    const bagli = await bekle(s, (x) => x.kutular[0]?.durum === 'bagli' && !x.mesgul);
    act(() => bagli.kaldirmayiSor('kisisel'));
    const soruldu = await bekle(s, (x) => x.kutular[0]?.soruluyor === true);
    expect(soruldu.kutular[0]?.durum).toBe('bagli');
    await act(async () => soruldu.kaldir());
    const son = await bekle(s, (x) => x.kutular[0]?.durum === 'bagli-degil');
    expect(son.kutular[0]).toMatchObject({
      soruluyor: false,
      sonuc: 'Bağlantıyı kaldırdınız. Parola silindi.',
    });
  });
});

describe('Şirket e-postası bölümü', () => {
  it('formu doldurur, yanlış paroladan sonra parola alanını boşaltır', async () => {
    bolumuCiz('muhasebe');
    expect(await screen.findByLabelText('E-posta adresi')).toHaveValue('muhasebe@ornek.test');
    const bolum = screen.getByRole('region', { name: 'Şirket e-postanız' });
    const parola = within(bolum).getByLabelText('E-posta parolası');
    expect(parola).toHaveAttribute('type', 'password');
    fireEvent.change(parola, { target: { value: YANLIS_PAROLA } });
    fireEvent.click(within(bolum).getByRole('button', { name: 'E-postanızı bağlayın' }));
    expect(await within(bolum).findByRole('alert')).toHaveTextContent('Adres ya da parola yanlış.');
    await waitFor(() => expect(parola).toHaveValue(''));
    expect(screen.queryByRole('region', { name: 'Ortak e-posta' })).toBeNull();
  });

  it('yönetici ortak kutuyu ayrı bölümde görür, ekranda tek ana düğme olur', async () => {
    bolumuCiz('sahip');
    const ortak = await screen.findByRole('region', { name: 'Ortak e-posta' });
    expect(within(ortak).getByLabelText('E-posta adresi')).toHaveValue('');
    expect(within(ortak).getByRole('button', { name: 'Ortak e-postayı bağlayın' })).toBeVisible();
    expect(document.querySelectorAll('[data-katalog="ana-dugme"]')).toHaveLength(1);
  });

  it('liste boşken yöneticiyi ayarlara gönderir, çalışana yalnız durumu yazar', async () => {
    crmDeposu().eposta.alanlar.posta_sunuculari = '';
    bolumuCiz('sahip');
    expect(await screen.findByRole('link', { name: 'E-posta ayarlarını açın' })).toHaveAttribute(
      'href',
      '/crm/ayarlar/eposta',
    );
    expect(screen.queryByRole('region', { name: 'Ortak e-posta' })).toBeNull();
    expect(screen.queryByLabelText('E-posta parolası')).toBeNull();
  });

  it('durum okunamazsa yeniden deneme verir', async () => {
    sunucu.use(
      http.get('*/crm/posta-kutusu', () =>
        HttpResponse.json(
          { kod: 'sunucu-hatasi', mesaj: 'Sunucu yanıt vermedi.' },
          { status: 500 },
        ),
      ),
    );
    bolumuCiz('ortak');
    expect(await screen.findByRole('button', { name: /deneyin/ })).toBeVisible();
  });
});
