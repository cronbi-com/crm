/**
 * Kabul cümlesi: Yeni teklif bir kalem satırıyla açılır. Taslak düzenlenir, her teklif kopyalanır.
 * Teklif kabul edilince ekran fırsatı kazanıldı yapmayı tek adımda sorar.
 * Müşteri açık sayfada tutarı görür ve teklifi ikinci bir adımda onaylar.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Rol } from '@/baglanti/oturum';
import { sayfaCiz } from '../test/sayfaCiz';
import AcikTeklifSayfasi from './AcikTeklifSayfasi';
import TeklifDuzenleSayfasi from './TeklifDuzenleSayfasi';
import TeklifSayfasi from './TeklifSayfasi';
import YeniTeklifSayfasi from './YeniTeklifSayfasi';

const BELIRTEC = 'Ab3dEfGh1jKlMnOpQrStUvWxYz012345';

function kayit(kod: string) {
  const bulunan = crmDeposu().teklifler.find((t) => t.kod === kod);
  if (!bulunan) throw new Error(`${kod} örnek veride yok`);
  return bulunan;
}

const teklifCiz = (kod: string, rol: Rol = 'ortak') =>
  sayfaCiz(
    () => <TeklifSayfasi adresKimligi="crm-teklif" />,
    rol,
    '/crm/teklifler/$teklifKodu',
    `/crm/teklifler/${kod}`,
  );
const duzenleCiz = (kip: 'duzenle' | 'kopyala', kod: string) =>
  sayfaCiz(
    () => <TeklifDuzenleSayfasi adresKimligi={`crm-teklif-${kip}`} />,
    'ortak',
    `/crm/teklifler/$teklifKodu/${kip}`,
    `/crm/teklifler/${kod}/${kip}`,
  );

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => ornekRolSec('ortak'));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('yeni teklif', () => {
  it('ilk kalem satırı hazır açılır', async () => {
    sayfaCiz(
      () => <YeniTeklifSayfasi adresKimligi="crm-teklif-yeni" />,
      'ortak',
      '/crm/firsatlar/$firsatKodu/teklif',
      '/crm/firsatlar/FRS-0001/teklif',
    );
    expect(await screen.findByRole('combobox', { name: /Ürün/ })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Miktar/ })).toHaveValue('1');
  });
});

describe('teklifi düzenleme ve kopyalama', () => {
  it('taslağı düzenlemeye, gönderilen teklifi yalnız kopyalamaya izin verir', async () => {
    kayit('TKL-0001').durum = 'taslak';
    let sayfa = teklifCiz('TKL-0001');
    fireEvent.click(await screen.findByRole('button', { name: 'Teklifi düzenleyin' }));
    await waitFor(() => expect(sayfa.yol()).toBe('/crm/teklifler/TKL-0001/duzenle'));
    cleanup();
    kayit('TKL-0001').durum = 'gonderildi';
    sayfa = teklifCiz('TKL-0001');
    const kopyala = await screen.findByRole('button', { name: 'Kopyalayın ve değiştirin' });
    expect(screen.queryByRole('button', { name: 'Teklifi düzenleyin' })).toBeNull();
    fireEvent.click(kopyala);
    await waitFor(() => expect(sayfa.yol()).toBe('/crm/teklifler/TKL-0001/kopyala'));
  });

  it('taslağın değerleriyle açılır ve değişikliği kaydeder', async () => {
    kayit('TKL-0001').durum = 'taslak';
    duzenleCiz('duzenle', 'TKL-0001');
    const miktar = await screen.findByRole('spinbutton', { name: /Miktar/ });
    expect(miktar).toHaveValue('2');
    fireEvent.change(miktar, { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Değişiklikleri kaydedin' }));
    await waitFor(() => expect(kayit('TKL-0001').kalemler[0]?.miktar).toBe(4));
    expect(crmDeposu().teklifler).toHaveLength(2);
  });

  it('gönderilen teklifin düzenleme adresi kopyalamaya yönlendirir', async () => {
    duzenleCiz('duzenle', 'TKL-0001');
    expect(await screen.findByText(/Yalnız taslak teklif düzenlenir/)).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton')).toBeNull();
    expect(screen.getByRole('button', { name: 'Kopyalayın ve değiştirin' })).toBeInTheDocument();
  });

  it('kopyayı yeni taslak olarak kaydeder ve kaynağını gösterir', async () => {
    duzenleCiz('kopyala', 'TKL-0001');
    expect(await screen.findByText(/TKL-0001 numaralı teklifin kopyası/)).toBeInTheDocument();
    // Hesap, kullanıcı bir şey yazmadan da görünür.
    expect(await screen.findByText('Teklifin genel toplamı 115.200 ₺.')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Yeni teklifi kaydedin' }));
    await waitFor(() => expect(crmDeposu().teklifler).toHaveLength(3));
    expect(kayit('TKL-0003')).toMatchObject({ durum: 'taslak', kaynak_teklif: 'TKL-0001' });
    cleanup();
    teklifCiz('TKL-0003');
    expect(
      await screen.findByRole('link', { name: 'Kaynak teklifi açın: TKL-0001' }),
    ).toHaveAttribute('href', '/crm/teklifler/TKL-0001');
  });
});

const onayDugmesi = async (ad: string) =>
  within(await screen.findByRole('dialog')).getByRole('button', { name: ad });

describe('teklifin kararı', () => {
  it('kabul ve ret önce müşteriyi, numarayı, toplamı ve sonucu gösterir', async () => {
    const { kurum_kodu: kurumKodu } = crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001') ?? {};
    const kurum = crmDeposu().kurumlar.find((k) => k.kod === kurumKodu)?.ad ?? '-';
    teklifCiz('TKL-0001');
    fireEvent.click(await screen.findByRole('button', { name: 'Teklifi reddedildi yapın' }));
    const pencere = await screen.findByRole('dialog', { name: 'Müşteri bu teklifi reddetti mi?' });
    expect(pencere).toHaveTextContent(`TKL-0001 numaralı teklif ${kurum} için hazırlandı.`);
    expect(pencere).toHaveTextContent('Teklifin KDV dahil toplamı 115.200 ₺.');
    expect(pencere).toHaveTextContent('Onaylarsanız teklifin durumu “Reddedildi” olur.');
    expect(pencere).toHaveTextContent('Fırsatın tutarı ve aşaması kendiliğinden değişmez.');
    fireEvent.click(within(pencere).getByRole('button', { name: 'Vazgeçin' }));
    expect(kayit('TKL-0001').durum).toBe('gonderildi');
    fireEvent.click(screen.getByRole('button', { name: 'Teklifi reddedildi yapın' }));
    fireEvent.click(await onayDugmesi('Teklifi reddedildi yapın'));
    await waitFor(() => expect(kayit('TKL-0001').durum).toBe('red'));
    // Ortak kararı düzeltemez. Ekran kimin düzelteceğini söyler.
    expect(await screen.findByText(/Bu kararı yalnız yönetim düzeltir/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Kararı düzeltin' })).toBeNull();
  });

  it('yönetim kararı gerekçeyle düzeltir ve geçmişi okur', async () => {
    kayit('TKL-0001').durum = 'red';
    ornekRolSec('sahip');
    teklifCiz('TKL-0001', 'sahip');
    fireEvent.click(await screen.findByRole('button', { name: 'Kararı düzeltin' }));
    const pencere = await screen.findByRole('dialog', { name: 'Kararı düzeltin' });
    const duzelt = within(pencere).getByRole('button', { name: 'Kararı düzeltin' });
    fireEvent.click(duzelt);
    expect(await within(pencere).findByRole('alert')).toHaveTextContent(
      'Kararı neden düzelttiğinizi yazın.',
    );
    fireEvent.click(within(pencere).getByRole('radio', { name: 'Kabul edildi' }));
    fireEvent.change(within(pencere).getByRole('textbox'), {
      target: { value: 'Müşteri telefonda kabul etti.' },
    });
    fireEvent.click(duzelt);
    expect(
      await screen.findByText('Kararı düzelttiniz. Teklifin yeni durumu “Kabul edildi”.'),
    ).toBeInTheDocument();
    expect(kayit('TKL-0001').durum).toBe('kabul');
    const gecmis = screen.getByRole('list', { name: 'Kararın geçmişi' });
    expect(gecmis).toHaveTextContent('Gerekçe: Müşteri telefonda kabul etti.');
  });
});

describe('teklifin e-postası', () => {
  it('sonuç gelmeden teklifi taslak gösterir ve ikinci gönderimi kapatır', async () => {
    kayit('TKL-0001').durum = 'taslak';
    crmDeposu().eposta.gonderimler.push({
      kod: 'EPG-9001',
      anahtar: 'deneme',
      durum: 'kuyrukta',
      zaman: '2026-11-18',
      an: Date.now(),
      tur: 'teklif',
      kayit_turu: 'firsat',
      kayit_kodu: 'FRS-0001',
      teklif: 'TKL-0001',
    });
    teklifCiz('TKL-0001');
    const bolum = await screen.findByRole('region', { name: 'Teklifin e-postası' });
    expect(bolum).toHaveTextContent('Gönderim sırasında');
    expect(screen.getByRole('button', { name: 'Teklifi e-postayla gönderin' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Teklifi düzenleyin' })).toBeDisabled();
  });
});

describe('kabul edilen teklif', () => {
  const firsat = () => crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');

  it('fırsatı kendiliğinden değiştirmez, tek düğmeyle tutarı ve aşamayı yazar', async () => {
    const f = firsat();
    if (f) f.tutar = 80000;
    teklifCiz('TKL-0001');
    fireEvent.click(await screen.findByRole('button', { name: 'Teklifi kabul edildi yapın' }));
    fireEvent.click(await onayDugmesi('Teklifi kabul edildi yapın'));
    const bolum = await screen.findByRole('region', { name: 'Bu fırsatı kazandınız mı?' });
    expect(within(bolum).getByText(/80\.000 ₺/)).toBeInTheDocument();
    expect(within(bolum).getByText(/96\.000 ₺/)).toBeInTheDocument();
    expect(firsat()).toMatchObject({ tutar: 80000, asama: 'teklif' });
    fireEvent.click(
      within(bolum).getByRole('button', { name: 'Tutarı güncelleyin ve fırsatı kazanıldı yapın' }),
    );
    await waitFor(() => expect(firsat()).toMatchObject({ tutar: 96000, asama: 'kazanildi' }));
    expect(
      await screen.findByText('Fırsatı kazanıldı yaptınız. Fırsatın tutarı 96.000 ₺ oldu.'),
    ).toBeInTheDocument();
  });

  it('muhasebeye fırsatı değiştiren düğmeyi göstermez', async () => {
    kayit('TKL-0001').durum = 'kabul';
    ornekRolSec('muhasebe');
    teklifCiz('TKL-0001', 'muhasebe');
    await screen.findByRole('heading', { name: 'TKL-0001 numaralı teklif' });
    expect(screen.queryByRole('region', { name: 'Bu fırsatı kazandınız mı?' })).toBeNull();
  });
});

describe('müşterinin açık teklif sayfası', () => {
  beforeEach(() => {
    crmDeposu().teklifBaglantilari.push({
      belirtec: BELIRTEC,
      teklif_kodu: 'TKL-0001',
      olusturma_tarihi: '2026-11-18',
      bitis_tarihi: '2026-11-30',
      iptal: false,
      belge_html: '<p>Belge</p>',
    });
  });
  const acikCiz = () =>
    sayfaCiz(
      () => <AcikTeklifSayfasi adresKimligi="crm-teklif-baglantisi" />,
      'ortak',
      '/teklif/$belirtec',
      `/teklif/${BELIRTEC}`,
    );

  it('tutarı gösterir, ikinci adımda onaylar ve sonucu söyler', async () => {
    acikCiz();
    expect(await screen.findByText('Teklifin KDV dahil toplamı 115.200 ₺.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Teklifi onaylayın' }));
    expect(kayit('TKL-0001').durum).toBe('gonderildi');
    const evet = await screen.findByRole('button', { name: 'Evet, teklifi onaylıyorum' });
    // Odak sorunun başlığına geçer. Klavye kullanıcısı yerini kaybetmez.
    expect(screen.getByText('Bu teklifi onaylıyor musunuz?')).toHaveFocus();
    fireEvent.click(evet);
    expect(
      await screen.findByText('Bu teklifi 18 Kasım 2026 Çarşamba günü onayladınız.'),
    ).toBeInTheDocument();
    expect(kayit('TKL-0001').durum).toBe('kabul');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('vazgeçen müşterinin teklifi değişmez', async () => {
    acikCiz();
    fireEvent.click(await screen.findByRole('button', { name: 'Teklifi onaylayın' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Vazgeçin' }));
    expect(await screen.findByRole('button', { name: 'Teklifi onaylayın' })).toBeInTheDocument();
    expect(kayit('TKL-0001').durum).toBe('gonderildi');
  });

  it('belge o arada değiştiyse yeni belgeyi getirir ve nedenini söyler', async () => {
    acikCiz();
    fireEvent.click(await screen.findByRole('button', { name: 'Teklifi onaylayın' }));
    const baglanti = crmDeposu().teklifBaglantilari.at(-1);
    if (baglanti) baglanti.belge_html = '<p>Yeni belge</p>';
    fireEvent.click(await screen.findByRole('button', { name: 'Evet, teklifi onaylıyorum' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Teklif değişti. Yeni teklifi okuyun ve yeniden onaylayın.',
    );
    expect(kayit('TKL-0001').durum).toBe('gonderildi');
  });
});
