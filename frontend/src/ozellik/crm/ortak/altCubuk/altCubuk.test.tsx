/**
 * Kabul cümleleri:
 * - Telefonda uzun sayfanın ana düğmesi ve geri bağlantısı alt çubuktadır. İkisi de tek kez çizilir.
 * - Masaüstünde çubuk yoktur. Düğme ve bağlantı sayfadaki yerindedir.
 * - Teklifin kalemleri telefonda birim fiyat, KDV ve toplamla alt alta yazar.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import YeniAdaySayfasi from '../../adaylar/YeniAdaySayfasi';
import type { TeklifOnizleme } from '../../sorgular';
import { TeklifHesabi } from '../../teklifler/TeklifHesabi';
import { AraDugmesi } from '../parcalar';
import { AltCubukluSayfa } from './AltEylemCubugu';

const KALEMLER = 'Kalemler';
const cubuk = () => document.querySelector<HTMLElement>('[data-parca="alt-eylem-cubugu"]');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  matchMediaKur(320);
  ornekRolSec('ortak');
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const sayfa = (
  <AltCubukluSayfa geri={{ adres: '/crm/adaylar', metin: 'Adaylara dönün' }}>
    {(ust) => (
      <>
        {ust}
        <main>
          <AraDugmesi adres="tel:+905550000000" etiket="Telefonla arayın" />
        </main>
      </>
    )}
  </AltCubukluSayfa>
);

it('telefonda ana düğme ve geri bağlantısı yalnız alt çubuktadır', async () => {
  yonlendiriciIleCiz(sayfa, { oturum: ornekOturum('ortak'), yol: '/crm/adaylar/A-1' });
  const ara = await screen.findByRole('link', { name: 'Telefonla arayın' });
  expect(cubuk()).toContainElement(ara);
  expect(cubuk()).toHaveAttribute('data-kabuk-cubugu', 'alt');
  const geri = screen.getByRole('link', { name: 'Adaylara dönün' });
  expect(cubuk()).toContainElement(geri);
  expect(geri).toHaveTextContent('Dönün');
});

it('ana düğmesi olmayan sayfada çubuk çizilmez, dönüş bağlantısı üsttedir', async () => {
  yonlendiriciIleCiz(
    <AltCubukluSayfa geri={{ adres: '/crm/adaylar', metin: 'Adaylara dönün' }}>
      {(ust) => <main>{ust}</main>}
    </AltCubukluSayfa>,
    { oturum: ornekOturum('ortak'), yol: '/crm/adaylar/A-1' },
  );
  expect(await screen.findByRole('link', { name: 'Adaylara dönün' })).toBeVisible();
  expect(cubuk()).toBeNull();
});

it('masaüstünde çubuk çizilmez, düğme sayfadaki yerinde kalır', async () => {
  matchMediaKur(1280);
  yonlendiriciIleCiz(sayfa, { oturum: ornekOturum('ortak'), yol: '/crm/adaylar/A-1' });
  const ara = await screen.findByRole('link', { name: 'Telefonla arayın' });
  expect(cubuk()).toBeNull();
  expect(screen.getByRole('main')).toContainElement(ara);
  expect(screen.getByRole('link', { name: 'Adaylara dönün' })).toHaveTextContent('Adaylara dönün');
});

it('uzun formda gönder düğmesi alt çubuktan formu gönderir', async () => {
  const kullanici = userEvent.setup();
  yonlendiriciIleCiz(<YeniAdaySayfasi adresKimligi="crm-aday-yeni" />, {
    oturum: ornekOturum('ortak'),
    yol: '/crm/adaylar/yeni',
  });
  const [ad] = await screen.findAllByRole('textbox');
  const cubukta = within(cubuk() as HTMLElement);
  const gonder = cubukta.getByRole('button', { name: 'Adayı kaydedin' });
  expect(gonder).toHaveAttribute('type', 'submit');
  // Çubukta tek düğme vardır. İkinci düğme formun sonundadır.
  const ikinci = screen.getByRole('button', { name: 'Kaydedin ve yeni aday ekleyin' });
  expect(ikinci).toBeVisible();
  expect(cubuk()).not.toContainElement(ikinci);
  await kullanici.click(gonder);
  // Boş form gönderilmez. Zorunlu alanın uyarısı formun içinde yazar.
  expect((await screen.findAllByRole('alert')).length).toBeGreaterThan(0);
  expect(ad).toBeInTheDocument();
});

it('teklif kalemleri telefonda alt alta, masaüstünde tabloda yazar', async () => {
  const hesap: TeklifOnizleme = {
    sunum: 'toplam',
    para_birimi: 'TRY',
    kalemler: [
      {
        urun_kodu: 'U-1',
        urun_adi: 'Mağaza paketi',
        ozellikler: [],
        miktar: 2,
        birim_fiyat: 1500,
        iskonto_orani: 0,
        ara_toplam: 3000,
        iskonto_tutari: 0,
        kdv_orani: 20,
        kdv_tutari: 600,
        toplam: 3000,
      },
    ],
    ara_toplam: 3000,
    iskonto_tutari: 0,
    kdv_tutari: 600,
    genel_toplam: 3600,
  };
  const ciz = () =>
    yonlendiriciIleCiz(<TeklifHesabi hesap={hesap} />, {
      oturum: ornekOturum('ortak'),
      yol: '/crm/teklifler',
    });
  const { unmount } = ciz();
  const liste = await screen.findByRole('list', { name: KALEMLER });
  expect(screen.queryByRole('table')).toBeNull();
  for (const ad of ['Miktar', 'Birim fiyat', 'KDV', 'Toplam']) {
    expect(within(liste).getByText(ad)).toBeInTheDocument();
  }
  expect(within(liste).getByText(/1\.500/)).toBeInTheDocument();
  unmount();
  matchMediaKur(1280);
  ciz();
  expect(await screen.findByRole('table')).toBeInTheDocument();
});
