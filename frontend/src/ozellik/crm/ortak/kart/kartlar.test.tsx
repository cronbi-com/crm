/**
 * Kabul cümleleri:
 * - Telefonda kartın altında arama düğmesi durur. Kartın kendisi yine kaydı açar.
 * - Müşteri "Aramayın" dediyse arama düğmesi çizilmez.
 * - Kartın aşaması ve durumu sürüklemeden, klavyeyle de değişir.
 * - Panoda temsilci ve dönem süzgeci adreste durur. Yönetim kartta temsilcinin adını görür.
 */
import { useSearch } from '@tanstack/react-router';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import AdayListesi from '../../adaylar/AdayListesi';
import FirsatlarSayfasi from '../../firsatlar/FirsatlarSayfasi';
import KisiListesi from '../../kisiler/KisiListesi';

const SAYFALAR = {
  adaylar: <AdayListesi adresKimligi="crm-adaylar" />,
  firsatlar: <FirsatlarSayfasi adresKimligi="crm-firsatlar" />,
  kisiler: <KisiListesi adresKimligi="crm-kisiler" />,
};
/** Adres çubuğundaki sorgu. Seçimin adreste durduğunu bununla okuruz. */
function AdresSorgusu() {
  return <output data-testid="adres">{JSON.stringify(useSearch({ strict: false }))}</output>;
}
function ciz(sayfa: keyof typeof SAYFALAR, rol: 'ortak' | 'sahip' = 'ortak', sorgu = '') {
  ornekRolSec(rol);
  return yonlendiriciIleCiz(
    <>
      {SAYFALAR[sayfa]}
      <AdresSorgusu />
    </>,
    {
      oturum: ornekOturum(rol),
      yol: `/crm/${sayfa}${sorgu}`,
    },
  );
}
const kart = async (ad: string) => {
  const baglanti = await screen.findByRole('link', { name: ad });
  return baglanti.closest('li') as HTMLElement;
};

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => matchMediaKur(320));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('karttaki arama düğmesi', () => {
  it('aday kartında telefonu arar ve kart bağlantısının içinde durmaz', async () => {
    const aday = crmDeposu().adaylar.find((a) => a.sahip_kodu === 'istoc-cozum-05' && a.telefon);
    ciz('adaylar');
    const li = await kart(aday?.ad ?? '');
    const ara = within(li).getByRole('link', { name: `Arayın: ${aday?.ad}` });
    expect(ara).toHaveAttribute('href', `tel:${aday?.telefon?.replace(/[^\d+]/g, '')}`);
    expect(li.querySelector('a a, a button, button a')).toBeNull();
    expect(within(li).getByRole('link', { name: aday?.ad ?? '' })).toHaveAttribute(
      'href',
      `/crm/adaylar/${aday?.kod}`,
    );
  });

  it('"Aramayın" diyen adayda çizilmez', async () => {
    const aday = crmDeposu().adaylar.find((a) => a.sahip_kodu === 'istoc-cozum-05' && a.telefon);
    if (aday) aday.gruplar = { ...aday.gruplar, arama: 'aramayin' };
    ciz('adaylar');
    const li = await kart(aday?.ad ?? '');
    expect(within(li).queryByRole('link', { name: /^Arayın/ })).toBeNull();
  });

  it('kişi ve fırsat kartında ilgili kişinin numarası aranır, masaüstünde çizilmez', async () => {
    const { unmount } = ciz('kisiler');
    expect((await screen.findAllByRole('link', { name: /^Arayın: / })).length).toBeGreaterThan(0);
    unmount();
    const telefonda = ciz('firsatlar');
    expect((await screen.findAllByRole('link', { name: /^Arayın: / })).length).toBeGreaterThan(0);
    telefonda.unmount();
    matchMediaKur(1280);
    ciz('firsatlar');
    await screen.findAllByRole('button', { name: /^Aşama seçin: / });
    expect(screen.queryByRole('link', { name: /^Arayın: / })).toBeNull();
  });
});

describe('sürüklemeden değiştirme', () => {
  it('fırsatın aşaması klavyeyle değişir ve kart yeni sütuna geçer', async () => {
    const kullanici = userEvent.setup();
    const firsat = crmDeposu().firsatlar.find(
      (f) => f.sahip_kodu === 'istoc-cozum-05' && f.asama === 'gorusme',
    );
    const ad = firsat?.ad ?? '';
    ciz('firsatlar');
    within(await kart(ad))
      .getByRole('button', { name: `Aşama seçin: ${ad}` })
      .focus();
    await kullanici.keyboard('{Enter}');
    const pencere = await screen.findByRole('dialog', { name: `${ad}: aşamayı değiştirin` });
    (await within(pencere).findByRole('button', { name: 'Teklif' })).focus();
    await kullanici.keyboard('{Enter}');
    expect(
      await within(pencere).findByText('Fırsatı “Teklif” aşamasına taşıdınız.'),
    ).toBeInTheDocument();
    await waitFor(async () =>
      expect((await kart(ad)).closest('[data-asama]')).toHaveAttribute('data-asama', 'teklif'),
    );
  });

  it('"Kaybedildi" seçilince önce neden sorulur', async () => {
    const kullanici = userEvent.setup();
    ciz('firsatlar');
    const [dugme] = await screen.findAllByRole('button', { name: /^Aşama seçin: / });
    await kullanici.click(dugme as HTMLElement);
    await kullanici.click(await screen.findByRole('button', { name: 'Kaybedildi' }));
    expect(await screen.findByLabelText(/Kayıp nedeni/)).toBeInTheDocument();
  });

  it('adayın durumu listedeki karttan değişir', async () => {
    const kullanici = userEvent.setup();
    ciz('adaylar');
    const [dugme] = await screen.findAllByRole('button', { name: /^Durum seçin: / });
    await kullanici.click(dugme as HTMLElement);
    const pencere = await screen.findByRole('dialog');
    expect(await within(pencere).findByRole('list', { name: /yol/i })).toBeInTheDocument();
  });
});

describe('pano süzgeci', () => {
  it('yönetim temsilciyi seçer, seçim adreste durur ve kartta temsilci yazar', async () => {
    const kullanici = userEvent.setup();
    matchMediaKur(1280);
    ciz('firsatlar', 'sahip');
    const kutu = await screen.findByRole('combobox', { name: 'Satış temsilcisi' });
    const [ilk] = await screen.findAllByText(/^Satış temsilcisi: /);
    const ad = ilk?.textContent.replace('Satış temsilcisi: ', '') ?? '';
    await kullanici.click(kutu);
    await kullanici.click(await screen.findByRole('option', { name: ad }));
    await waitFor(() => expect(screen.getByTestId('adres')).toHaveTextContent('sahip_adi'));
    await waitFor(() => {
      const adlar = screen.getAllByText(/^Satış temsilcisi: /).map((o) => o.textContent);
      expect(new Set(adlar)).toEqual(new Set([`Satış temsilcisi: ${ad}`]));
    });
  });

  it('ortak temsilci seçimi ve temsilci adı görmez, dönemi seçebilir', async () => {
    ciz('adaylar', 'ortak', '?gorunum=pano');
    expect(await screen.findByRole('combobox', { name: 'Dönem: Kayıt günü' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Satış temsilcisi' })).toBeNull();
    expect(screen.queryByText(/^Satış temsilcisi: /)).toBeNull();
  });
});

describe('telefondaki kısa aday kartı', () => {
  it('ad, kurum, sıradaki iş, gecikme, durum ve arama düğmesi yazar, başka bilgi yazmaz', async () => {
    ciz('adaylar');
    const li = await kart('Mehmet Öztürk');
    expect(li).toHaveAttribute('data-kart', 'kisa');
    for (const metin of ['Öztürk Hırdavat', 'Fiyat listesini gönderin.', 'Bu iş 2 gün gecikti.']) {
      expect(within(li).getByText(metin)).toBeInTheDocument();
    }
    expect(within(li).getByText('İlgi: Anlatılmadı')).toBeInTheDocument();
    expect(within(li).getByRole('link', { name: 'Arayın: Mehmet Öztürk' })).toBeInTheDocument();
    expect(within(li).queryByText('Gecikti')).toBeNull();
    expect(li.querySelectorAll('p')).toHaveLength(3);
  });

  it('panodaki kart da kısadır, masaüstünde kart eski hâlindedir', async () => {
    const { unmount } = ciz('adaylar', 'ortak', '?gorunum=pano');
    expect(await kart('Mehmet Öztürk')).toHaveAttribute('data-kart', 'kisa');
    unmount();
    matchMediaKur(1280);
    ciz('adaylar', 'ortak', '?gorunum=liste');
    const li = await kart('Mehmet Öztürk');
    expect(li).not.toHaveAttribute('data-kart');
    expect(within(li).getByText('Gecikti')).toBeInTheDocument();
  });
});
