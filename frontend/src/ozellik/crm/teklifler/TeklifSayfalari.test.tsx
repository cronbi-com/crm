/**
 * Kabul cümlesi: Yeni teklif bir kalem satırıyla açılır. Taslak düzenlenir, her teklif kopyalanır.
 * Teklif kabul edilince ekran fırsatı kazanıldı yapmayı tek adımda sorar.
 * Müşteri açık sayfada tutarı görür ve teklifi ikinci bir adımda onaylar.
 */
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { teklifIzi } from '@/baglanti/api/mock/crmEpostaGonderimleri';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { tutar } from '@/uygulama/bicim';
import { kalemiSabitle } from '@/baglanti/api/mock/crmVeri';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Rol } from '@/baglanti/oturum';
import { sayfaCiz } from '../test/sayfaCiz';
import AcikTeklifSayfasi from './AcikTeklifSayfasi';
import TeklifDuzenleSayfasi from './TeklifDuzenleSayfasi';
import { Teklifler } from './Teklifler';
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

  it('eski teklifle başlar: paketler ve yazılar gelir, müşteri bilgisi ve gün gelmez', async () => {
    const eski = kayit('TKL-0001');
    Object.assign(eski, {
      sunum: 'secenek',
      kapak_yazisi: 'Örnek kapak.',
      kosullar: 'Örnek koşul.',
    });
    const [kalem] = eski.kalemler;
    if (kalem) Object.assign(kalem, { kapsam: 'Aylık, 100 kullanıcı', iskonto_orani: 0.1 });
    sayfaCiz(
      () => <YeniTeklifSayfasi adresKimligi="crm-teklif-yeni" />,
      'ortak',
      '/crm/firsatlar/$firsatKodu/teklif',
      '/crm/firsatlar/FRS-0002/teklif',
    );
    const secim = await screen.findByRole('combobox', { name: 'Eski bir tekliften başlayın' });
    fireEvent.change(screen.getByRole('spinbutton', { name: /Miktar/ }), {
      target: { value: '7' },
    });
    fireEvent.mouseDown(secim);
    // Kullanıcı yalnız görebildiği teklifleri seçer.
    expect(screen.queryByText(/TKL-0002/)).toBeNull();
    fireEvent.click(await screen.findByTitle(/TKL-0001/));
    expect(await screen.findByText(/Form TKL-0001 numaralı teklifle doldu/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /^Paketler/ })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: '1. paket' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: '1. satır' })).toBeNull();
    expect(screen.getByRole('textbox', { name: /Kapsam/ })).toHaveValue('Aylık, 100 kullanıcı');
    expect(
      screen.getByText(
        'Kapsamı, kapak yazısını ve koşulları okuyun. Eski müşterinin adı yazıyorsa adı silin.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        'Çalışan sayısını değiştirirseniz fiyat değişmez. Başka çalışan sayısı için yöneticiniz fiyatı ürün listesinde değiştirir. Çalışan sayısı koşullarda da geçebilir. Orada da düzeltin.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Bu yazı fiyatı değiştirmez/)).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Miktar/ })).toHaveValue('2');
    expect(screen.getByRole('spinbutton', { name: /İskonto/ })).toHaveValue('0');
    expect(screen.getByRole('textbox', { name: /Kapak yazısı/ })).toHaveValue('Örnek kapak.');
    expect(screen.getByRole('textbox', { name: /koşulları/ })).toHaveValue('Örnek koşul.');
    expect(screen.getByRole('textbox', { name: /hangi güne kadar/ })).toHaveValue('');
    // Yanlış seçim geri alınır. Kullanıcının yazdığı kaybolmaz.
    fireEvent.click(screen.getByRole('button', { name: 'Formu önceki hâline döndürün' }));
    expect(await screen.findByRole('group', { name: '1. satır' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: /Miktar/ })).toHaveValue('7');
    // Basılan düğme kaybolur. Odak seçim kutusuna döner.
    expect(screen.getByRole('combobox', { name: 'Eski bir tekliften başlayın' })).toHaveFocus();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Eski bir tekliften başlayın' }));
    fireEvent.click(await screen.findByTitle(/TKL-0001/));
    await screen.findByText(/Form TKL-0001 numaralı teklifle doldu/);
    fireEvent.click(screen.getByRole('button', { name: 'Teklifi kaydedin' }));
    await waitFor(() => expect(crmDeposu().teklifler).toHaveLength(3));
    expect(kayit('TKL-0003')).toMatchObject({
      firsat_kodu: 'FRS-0002',
      durum: 'taslak',
      kaynak_teklif: 'TKL-0001',
      gecerlilik_tarihi: null,
      kapak_yazisi: 'Örnek kapak.',
    });
  });

  const yeniCiz = () =>
    sayfaCiz(
      () => <YeniTeklifSayfasi adresKimligi="crm-teklif-yeni" />,
      'ortak',
      '/crm/firsatlar/$firsatKodu/teklif',
      '/crm/firsatlar/FRS-0002/teklif',
    );
  const ESKI = { name: 'Eski bir tekliften başlayın' };
  const eskiyiSec = async (kod: RegExp) => {
    fireEvent.mouseDown(await screen.findByRole('combobox', ESKI));
    fireEvent.click(await screen.findByTitle(kod));
  };

  it('eski teklif listesini hafif uçtan alır, aramayı sunucuya sorar', async () => {
    const istekler: string[] = [];
    sunucu.events.on('request:start', ({ request }) => {
      istekler.push(decodeURIComponent(request.url));
    });
    yeniCiz();
    const secim = await screen.findByRole('combobox', ESKI);
    fireEvent.mouseDown(secim);
    expect(await screen.findByTitle(/TKL-0001/)).toBeInTheDocument();
    fireEvent.change(secim, { target: { value: 'olmayan müşteri' } });
    expect(await screen.findByText('Bu aramaya uyan teklif yok.')).toBeInTheDocument();
    sunucu.events.removeAllListeners();
    expect(istekler.some((u) => /teklif-baslangiclari\?ara=olmayan.müşteri$/.test(u))).toBe(true);
    expect(istekler.some((u) => /\/crm\/teklifler(\?|$)/.test(u))).toBe(false);
  });

  it('eski teklif listesi yüklenemezse nedeni söyler ve yeniden dener', async () => {
    sunucu.use(http.get('*/crm/teklif-baslangiclari', () => HttpResponse.error()));
    yeniCiz();
    expect(
      await screen.findByText('Eski teklifler yüklenemedi. Teklifi yine de hazırlayabilirsiniz.'),
    ).toBeInTheDocument();
    // Eski teklifler ve formun alanları ayrı isteklerle yüklenir.
    expect(await screen.findByRole('spinbutton', { name: /Miktar/ })).toBeInTheDocument();
    sunucu.resetHandlers();
    fireEvent.click(screen.getByRole('button', { name: 'Yeniden deneyin' }));
    expect(await screen.findByRole('combobox', ESKI)).toBeInTheDocument();
    expect(screen.queryByText(/yüklenemedi/)).toBeNull();
  });

  it('eski teklifle başladıktan sonra yapılan düzenleme kaybolmaz', async () => {
    const miktar = () => screen.getByRole('spinbutton', { name: /Miktar/ });
    const ikinci = structuredClone(kayit('TKL-0001'));
    Object.assign(ikinci, { kod: 'TKL-0009' });
    crmDeposu().teklifler.push(ikinci);
    yeniCiz();
    await eskiyiSec(/TKL-0001/);
    await screen.findByText(/Form TKL-0001 numaralı teklifle doldu/);
    fireEvent.change(miktar(), { target: { value: '9' } });
    // İkinci seçim ilk teklifin üstünde yapılan düzenlemeyi silmez.
    await eskiyiSec(/TKL-0009/);
    await screen.findByText(/Form TKL-0009 numaralı teklifle doldu/);
    expect(miktar()).toHaveValue('2');
    fireEvent.change(miktar(), { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Formu önceki hâline döndürün' }));
    await screen.findByText(/Form TKL-0001 numaralı teklifle doldu/);
    expect(miktar()).toHaveValue('9');
    // Geri alma da geri alınır.
    fireEvent.click(screen.getByRole('button', { name: 'Geri aldığınız formu getirin' }));
    await screen.findByText(/Form TKL-0009 numaralı teklifle doldu/);
    expect(miktar()).toHaveValue('5');
    expect(screen.queryByRole('button', { name: 'Geri aldığınız formu getirin' })).toBeNull();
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
    // Kapalı düğme yerine nedeni yazar.
    expect(screen.queryByRole('button', { name: 'Teklifi düzenleyin' })).not.toBeInTheDocument();
    expect(screen.getByText(/Gönderim bitince teklifi düzenleyebilirsiniz/)).toBeInTheDocument();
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
    expect(within(bolum).getByText('Fırsatın şimdiki tutarı 80.000 ₺.')).toBeInTheDocument();
    expect(within(bolum).getByText('Teklifin KDV hariç tutarı 96.000 ₺.')).toBeInTheDocument();
    expect(firsat()).toMatchObject({ tutar: 80000, asama: 'teklif' });
    expect(bolum).toHaveTextContent('Önerilen tutar yalnız teklifin tutarıdır.');
    expect(bolum).toHaveTextContent('Kaydetmeden önce iki tutarı karşılaştırın.');
    expect(screen.getByRole('heading', { name: 'Bu fırsatı kazandınız mı?' })).toHaveFocus();
    // İki tutar farklıysa hiçbir seçenek hazır gelmez.
    for (const s of within(bolum).getAllByRole('radio')) expect(s).not.toBeChecked();
    const dugme = within(bolum).getByRole('button', { name: 'Fırsatı kazanıldı yapın' });
    fireEvent.click(dugme);
    expect(await within(bolum).findByRole('alert')).toHaveTextContent('Bir tutar seçin.');
    expect(firsat()).toMatchObject({ tutar: 80000, asama: 'teklif' });
    // Sonuç satırı işlemden önce de sayfadadır. Ekran okuyucu değişikliği böyle okur.
    const satir = document.querySelector('[data-parca="firsat-sonucu"]');
    expect(satir).toHaveAttribute('role', 'status');
    fireEvent.click(within(bolum).getByRole('radio', { name: /Teklifin tutarı/ }));
    fireEvent.click(dugme);
    await waitFor(() => expect(firsat()).toMatchObject({ tutar: 96000, asama: 'kazanildi' }));
    expect(
      await screen.findByText('Fırsatı kazanıldı yaptınız. Fırsatın tutarı 96.000 ₺ oldu.'),
    ).toBe(satir);
    // Basılan düğme kaybolur. Odak sonuç cümlesine geçer.
    await waitFor(() => expect(satir).toHaveFocus());
  });

  const kabulCiz = async (tutar: number, ek: Record<string, unknown> = {}) => {
    const f = firsat();
    if (f) f.tutar = tutar;
    Object.assign(kayit('TKL-0001'), { durum: 'kabul', ...ek });
    teklifCiz('TKL-0001');
    return screen.findByRole('region', { name: 'Bu fırsatı kazandınız mı?' });
  };

  it('tek toplamlı teklifte kalemlerin kapsamını yazar', async () => {
    const [kalem] = kayit('TKL-0001').kalemler;
    if (kalem) kalem.kapsam = 'Aylık, 100 kullanıcı';
    const bolum = await kabulCiz(288000);
    expect(bolum).toHaveTextContent(`${kalem?.urun_adi ?? '-'} kapsamı: Aylık, 100 kullanıcı.`);
  });

  it.each([
    [0, ['Doğru tutarı ben yazacağım']],
    [96000, ['Fırsatın şimdiki tutarı kalsın: 96.000\u00a0₺', 'Doğru tutarı ben yazacağım']],
  ])('0 ₺ olan teklif tutarını seçenek yapmaz, fırsat %i ₺', async (tutar, adlar) => {
    for (const k of kayit('TKL-0001').kalemler) k.iskonto_orani = 1;
    const bolum = await kabulCiz(tutar);
    const secenekler = within(bolum).getAllByRole('radio');
    expect(secenekler).toHaveLength(adlar.length);
    for (const ad of adlar)
      expect(within(bolum).getByRole('radio', { name: ad })).toBeInTheDocument();
    fireEvent.click(within(bolum).getByRole('button', { name: 'Fırsatı kazanıldı yapın' }));
    expect(await within(bolum).findByRole('alert')).toBeInTheDocument();
    expect(firsat()).toMatchObject({ tutar, asama: 'teklif' });
  });

  it('dövizli teklifte döviz tutarını ve kuru yazar', async () => {
    const bolum = await kabulCiz(80000, { para_birimi: 'USD' });
    const kur = tutar(crmDeposu().kurlar.USD);
    expect(bolum).toHaveTextContent(/Teklifin döviz tutarı \$[\d.,]+\. /);
    expect(bolum).toHaveTextContent(`Teklifin hazırlandığı gün $1,00 karşılığı ${kur} idi.`);
  });

  it('PDF hatasını PDF düğmesinin bölümünde yazar', async () => {
    sunucu.use(http.get('*/crm/teklifler/TKL-0001/pdf', () => HttpResponse.error()));
    teklifCiz('TKL-0001');
    const dugme = await screen.findByRole('button', { name: 'Teklifi PDF olarak indirin' });
    fireEvent.click(dugme);
    const bolum = screen.getByRole('region', { name: 'Teklifi gönderin ya da kaydedin' });
    expect(await within(bolum).findByRole('alert')).toBeInTheDocument();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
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

describe('seçenekli teklif', () => {
  /** TKL-0001 üç paketli teklif olur. Fiyatlar örnek kataloğun fiyatlarıdır. */
  function paketliYap() {
    const teklif = kayit('TKL-0001');
    const { urunler } = crmDeposu();
    teklif.sunum = 'secenek';
    teklif.kalemler = ['URN-0001', 'URN-0002', 'URN-0003'].map((kod, i) =>
      kalemiSabitle(
        {
          urun_kodu: kod,
          miktar: 1,
          iskonto_orani: 0,
          kapsam: i === 0 ? 'Aylık, 100 kullanıcı' : null,
        },
        urunler.find((u) => u.kod === kod),
      ),
    );
    return teklif;
  }
  const TOPLAM = /genel toplam|ara toplam|KDV dahil|168\.000|201\.600/i;

  it('sayfa ve liste her paketin KDV hariç fiyatını yazar, toplam yazmaz', async () => {
    paketliYap();
    teklifCiz('TKL-0001');
    const liste = await screen.findByRole('list', { name: 'Paket seçenekleri' });
    expect(screen.getByRole('heading', { name: 'Paketler' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Kalemler' })).toBeNull();
    expect(within(liste).getByText('24.000 TL + KDV')).toBeInTheDocument();
    expect(within(liste).getByText('Aylık, 100 kullanıcı')).toBeInTheDocument();
    expect(screen.getByText('Teklifte 3 paket seçeneği var.')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(TOPLAM);
    cleanup();
    sayfaCiz(() => <Teklifler firsatKodu="FRS-0001" acik />, 'ortak', '/deneme', '/deneme');
    expect(await screen.findByText('Teklifte 3 paket seçeneği var.')).toBeInTheDocument();
    expect(screen.getByText('Mağaza paketi (yıllık): 48.000 TL + KDV')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(TOPLAM);
  });

  it('temsilci paketi seçmeden kabul yazamaz, fırsata yalnız o paketin tutarı gider', async () => {
    paketliYap();
    teklifCiz('TKL-0001');
    fireEvent.click(await screen.findByRole('button', { name: 'Teklifi kabul edildi yapın' }));
    const pencere = await screen.findByRole('dialog');
    fireEvent.click(within(pencere).getByRole('button', { name: 'Teklifi kabul edildi yapın' }));
    expect(await within(pencere).findByRole('alert')).toHaveTextContent('Bir paket seçin.');
    expect(kayit('TKL-0001').durum).toBe('gonderildi');
    fireEvent.click(within(pencere).getByRole('radio', { name: /Mağaza paketi/ }));
    fireEvent.click(within(pencere).getByRole('button', { name: 'Teklifi kabul edildi yapın' }));
    const bolum = await screen.findByRole('region', { name: 'Bu fırsatı kazandınız mı?' });
    expect(kayit('TKL-0001')).toMatchObject({ durum: 'kabul', secilen_paket: 2 });
    // Kapanan pencerenin içeriği kapanış hareketi bitene kadar durur. Sayfada cümle tek olmalı.
    expect(
      screen
        .getAllByText('Seçilen paket: Mağaza paketi (yıllık). Fiyatı 48.000 TL + KDV.')
        .filter((oge) => !oge.closest('.ant-drawer')),
    ).toHaveLength(1);
    fireEvent.click(within(bolum).getByRole('radio', { name: /Seçilen paketin fiyatı/ }));
    fireEvent.click(within(bolum).getByRole('button', { name: 'Fırsatı kazanıldı yapın' }));
    await waitFor(() =>
      expect(crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001')).toMatchObject({
        tutar: 48000,
        asama: 'kazanildi',
      }),
    );
  });

  describe('paketli teklifte fırsatın tutarı', () => {
    const firsat = () => crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001');
    const kazan = (bolum: HTMLElement) =>
      fireEvent.click(within(bolum).getByRole('button', { name: 'Fırsatı kazanıldı yapın' }));
    async function soruyuAc(tutar = 288000) {
      const f = firsat();
      if (f) f.tutar = tutar;
      Object.assign(paketliYap(), { durum: 'kabul', secilen_paket: 1 });
      teklifCiz('TKL-0001');
      return screen.findByRole('region', { name: 'Bu fırsatı kazandınız mı?' });
    }

    it('iki tutarı, kapsamı ve hakedişi yazar, seçim yapılmadan kaydetmez', async () => {
      const bolum = await soruyuAc();
      expect(bolum).toHaveTextContent('Paketin KDV hariç fiyatı 24.000 ₺.');
      expect(bolum).toHaveTextContent('Paketin kapsamı: Aylık, 100 kullanıcı.');
      expect(bolum).toHaveTextContent('Fırsatın şimdiki tutarı 288.000 ₺.');
      expect(bolum).toHaveTextContent('Hakediş, fırsatın tutarından hesaplanır.');
      expect(bolum).toHaveTextContent('Önerilen tutar yalnız paketin fiyatıdır.');
      const secenekler = within(bolum).getAllByRole('radio');
      expect(secenekler).toHaveLength(3);
      for (const s of secenekler) expect(s).not.toBeChecked();
      kazan(bolum);
      expect(await within(bolum).findByRole('alert')).toHaveTextContent('Bir tutar seçin.');
      await waitFor(() => expect(secenekler[0]).toHaveFocus());
      expect(firsat()).toMatchObject({ tutar: 288000, asama: 'teklif' });
    });

    it('tutarı değiştirmeden fırsatı kazanıldı yapar', async () => {
      const bolum = await soruyuAc();
      fireEvent.click(within(bolum).getByRole('radio', { name: /şimdiki tutarı kalsın/ }));
      kazan(bolum);
      expect(
        await screen.findByText(
          'Fırsatı kazanıldı yaptınız. Fırsatın tutarı değişmedi. Tutar 288.000 ₺.',
        ),
      ).toBeInTheDocument();
      expect(firsat()).toMatchObject({ tutar: 288000, asama: 'kazanildi' });
    });

    it('satışçının yazdığı tutarı kaydeder, boş tutarı kaydetmez', async () => {
      const bolum = await soruyuAc(80000);
      fireEvent.click(within(bolum).getByRole('radio', { name: 'Doğru tutarı ben yazacağım' }));
      kazan(bolum);
      expect(await within(bolum).findByRole('alert')).toHaveTextContent(
        'Tutarı rakamla yazın. Tutar 0’dan büyük olmalı.',
      );
      const kutu = within(bolum).getByRole('spinbutton', { name: 'Fırsatın yeni tutarı' });
      await waitFor(() => expect(kutu).toHaveFocus());
      fireEvent.change(kutu, { target: { value: '288.000,50' } });
      kazan(bolum);
      await waitFor(() => expect(firsat()).toMatchObject({ tutar: 288000.5, asama: 'kazanildi' }));
    });
  });

  it('ret penceresi paket sormaz, düzeltme kabule dönerken sorar', async () => {
    paketliYap().durum = 'red';
    ornekRolSec('sahip');
    teklifCiz('TKL-0001', 'sahip');
    fireEvent.click(await screen.findByRole('button', { name: 'Kararı düzeltin' }));
    const pencere = await screen.findByRole('dialog', { name: 'Kararı düzeltin' });
    expect(within(pencere).queryByRole('radio', { name: /Mağaza paketi/ })).toBeNull();
    fireEvent.click(within(pencere).getByRole('radio', { name: 'Kabul edildi' }));
    fireEvent.change(within(pencere).getByRole('textbox'), {
      target: { value: 'Telefonda oldu.' },
    });
    fireEvent.click(within(pencere).getByRole('button', { name: 'Kararı düzeltin' }));
    expect(await within(pencere).findByRole('alert')).toHaveTextContent('Bir paket seçin.');
    fireEvent.click(within(pencere).getByRole('radio', { name: /Kurumsal paket/ }));
    fireEvent.click(within(pencere).getByRole('button', { name: 'Kararı düzeltin' }));
    await waitFor(() =>
      expect(kayit('TKL-0001')).toMatchObject({ durum: 'kabul', secilen_paket: 3 }),
    );
  });

  it('müşteri tek paket seçer, seçmeden ikinci adıma geçemez', async () => {
    const teklif = paketliYap();
    crmDeposu().teklifBaglantilari.push({
      belirtec: BELIRTEC,
      teklif_kodu: teklif.kod,
      olusturma_tarihi: '2026-11-18',
      bitis_tarihi: '2026-11-30',
      iptal: false,
      belge_html: '<ul class="m"><li>Son gün 30 Kasım.</li><li>Örnek koşul.</li></ul>',
      teklif_izi: teklifIzi(teklif.kod),
    });
    sayfaCiz(
      () => <AcikTeklifSayfasi adresKimligi="crm-teklif-baglantisi" />,
      'ortak',
      '/teklif/$belirtec',
      `/teklif/${BELIRTEC}`,
    );
    const grup = await screen.findByRole('radiogroup', { name: 'Hangi paketi istiyorsunuz?' });
    for (const radyo of within(grup).getAllByRole('radio')) expect(radyo).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Devam edin' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Bir paket seçin.');
    // Uyarı seçeneklerin üstündedir ve gruba bağlıdır. Odak ilk pakete geçer.
    const uyari = screen.getByRole('alert');
    expect(grup).toHaveAttribute('aria-describedby', uyari.id);
    expect(uyari.compareDocumentPosition(grup)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(grup).getAllByRole('radio')[0]).toHaveFocus();
    // Seçimsiz ikinci basışta odak yeniden ilk pakete gider.
    screen.getByRole('button', { name: 'Devam edin' }).focus();
    fireEvent.click(screen.getByRole('button', { name: 'Devam edin' }));
    await waitFor(() => expect(within(grup).getAllByRole('radio')[0]).toHaveFocus());
    // Koşullar düğmeden önce okunur.
    const kosul = screen.getByText('Son gün 30 Kasım.');
    const devam = screen.getByRole('button', { name: 'Devam edin' });
    expect(kosul.compareDocumentPosition(devam)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.click(within(grup).getByRole('radio', { name: /Mağaza paketi/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Devam edin' }));
    expect(
      await screen.findByText(
        '“Mağaza paketi (yıllık)” paketini onaylıyor musunuz? Fiyatı 48.000 TL + KDV.',
      ),
    ).toHaveFocus();
    expect(screen.getByText('Örnek koşul.')).toBeInTheDocument();
    // Geri dönen müşterinin seçimi durur.
    fireEvent.click(screen.getByRole('button', { name: 'Başka paket seçin' }));
    expect(await screen.findByRole('radio', { name: /Mağaza paketi/ })).toBeChecked();
    expect(
      screen.getByRole('heading', { name: 'Bu teklifte 3 paket var. Birini seçin.' }),
    ).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Devam edin' }));
    // Bağlantı kopunca seçim durur. Müşteri aynı düğmeye yeniden basar.
    sunucu.use(http.post('*/teklif-baglantisi/:belirtec/onay', () => HttpResponse.error()));
    fireEvent.click(screen.getByRole('button', { name: 'Evet, bu paketi onaylıyorum' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /Mağaza paketi .* onaylıyor musunuz/ }),
    ).toHaveFocus();
    expect(kayit('TKL-0001').durum).toBe('gonderildi');
    sunucu.resetHandlers();
    fireEvent.click(screen.getByRole('button', { name: 'Evet, bu paketi onaylıyorum' }));
    expect(
      await screen.findByText('Seçilen paket: Mağaza paketi (yıllık). Fiyatı 48.000 TL + KDV.'),
    ).toBeInTheDocument();
    expect(kayit('TKL-0001')).toMatchObject({ durum: 'kabul', secilen_paket: 2 });
    // Onaylanan sayfa da koşulları gösterir. Odak yeni başlıktadır.
    expect(screen.getByRole('heading', { name: 'Teklif onaylandı' })).toHaveFocus();
    expect(screen.getByText('Örnek koşul.')).toBeInTheDocument();
  });

  const fiyatsizYap = (teklif = paketliYap()) => {
    teklif.durum = 'taslak';
    const [, kalem] = teklif.kalemler;
    if (kalem) kalem.birim_fiyat = 0;
    const urun = crmDeposu().urunler.find((u) => u.kod === 'URN-0002');
    if (urun) urun.birim_fiyat = 0;
    return teklif;
  };

  it('fiyatı 0 olan ürün için formda açık uyarı yazar', async () => {
    fiyatsizYap();
    duzenleCiz('duzenle', 'TKL-0001');
    expect(
      await screen.findByText(/“Mağaza paketi \(yıllık\)” ürününün fiyatı yazılmamış/),
    ).toBeInTheDocument();
  });

  it('fiyatı yazılmayan paketli teklifi göndermeyi kapatır ve yapılacak adımları sıralar', async () => {
    fiyatsizYap();
    teklifCiz('TKL-0001');
    expect(
      await screen.findByText('Bu paket 0 TL kaldıkça teklif müşteriye gönderilemez.'),
    ).toBeInTheDocument();
    const adimlar = within(screen.getByRole('list', { name: 'Yapılacaklar' }));
    // Satış ortağı ürünü yönetemez. Ekran kime haber vereceğini söyler.
    expect(adimlar.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
      'Yöneticinize haber verin. Ürünün fiyatını yöneticiniz yazar.',
      'Fiyat yazılınca teklifi düzenleyin ve yeniden kaydedin.',
    ]);
    for (const ad of [
      'Teklifi e-postayla gönderin',
      'Teklifi gönderildi yapın',
      'Bağlantıyı kopyalayın',
      'Teklifi PDF olarak indirin',
      'Teklifi yazdırın',
    ]) {
      expect(screen.getByRole('button', { name: ad })).toBeDisabled();
    }
    // Neden, kapalı düğmenin yanında yazar ve düğmeye bağlıdır.
    expect(
      screen.getByRole('button', { name: 'Teklifi e-postayla gönderin' }),
    ).toHaveAccessibleDescription(
      'Bir paketin fiyatı yazılmamış. Yöneticinize haber verin. Ürünün fiyatını yöneticiniz yazar. Fiyat yazılınca teklifi düzenleyin ve yeniden kaydedin. Bu düğmeler o zaman açılır.',
    );
    expect(
      screen.getByRole('button', { name: 'Teklifi gönderildi yapın' }),
    ).toHaveAccessibleDescription(
      'Bir paketin fiyatı yazılmamış. Yöneticinize haber verin. Ürünün fiyatını yöneticiniz yazar. Fiyat yazılınca teklifi düzenleyin ve yeniden kaydedin. Bu düğme o zaman açılır.',
    );
    cleanup();
    ornekRolSec('sahip');
    teklifCiz('TKL-0001', 'sahip');
    expect(
      await screen.findByText('“Ürünler” ekranını açın ve ürünün fiyatını yazın.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Teklifi e-postayla gönderin' }),
    ).toHaveAccessibleDescription(
      'Bir paketin fiyatı yazılmamış. “Ürünler” ekranını açın ve ürünün fiyatını yazın. Fiyat yazılınca teklifi düzenleyin ve yeniden kaydedin. Bu düğmeler o zaman açılır.',
    );
  });

  it('gönderilen teklifte düğmelerin nedeni kopyalamayı söyler', async () => {
    fiyatsizYap().durum = 'gonderildi';
    crmDeposu().teklifBaglantilari.push({
      belirtec: BELIRTEC,
      teklif_kodu: 'TKL-0001',
      olusturma_tarihi: '2026-11-18',
      bitis_tarihi: '2026-11-30',
      iptal: false,
      belge_html: '<p>Belge</p>',
    });
    teklifCiz('TKL-0001');
    // Sayfa kapalıdır. Çalışmayan adres ve bağlantı görünmez, iptal düğmesi kalır.
    expect(
      await screen.findByRole('button', { name: 'Bağlantıyı iptal edin' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Müşterinin göreceği sayfayı açın' })).toBeNull();
    expect(document.body).not.toHaveTextContent(BELIRTEC);
    expect(
      await screen.findByRole('button', { name: 'Teklifi e-postayla gönderin' }),
    ).toHaveAccessibleDescription(
      'Bir paketin fiyatı yazılmamış. Yöneticinize haber verin. Ürünün fiyatını yöneticiniz yazar. Fiyat yazılınca teklifi kopyalayın ve yeni teklifi kaydedin. Bu teklif artık düzenlenmez. Yeni teklifi müşteriye gönderin.',
    );
  });

  it('e-posta giderken durum düğmesinin nedeni yanında yazar', async () => {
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
    const dugme = await screen.findByRole('button', { name: 'Teklifi gönderildi yapın' });
    expect(dugme).toBeDisabled();
    expect(dugme).toHaveAccessibleDescription(
      'Teklifin e-postası gönderiliyor. Gönderim bitince bu düğme açılır.',
    );
  });

  it('tamamı iskonto olan paketi de fiyatsız sayar ve iskontoyu düşürmeyi söyler', async () => {
    const teklif = paketliYap();
    teklif.durum = 'taslak';
    const [, kalem] = teklif.kalemler;
    if (kalem) kalem.iskonto_orani = 1;
    teklifCiz('TKL-0001');
    expect(
      await screen.findByText('“Mağaza paketi (yıllık)” paketinin fiyatı iskontoyla 0 TL oluyor.'),
    ).toBeInTheDocument();
    const adimlar = within(screen.getByRole('list', { name: 'Yapılacaklar' }));
    expect(adimlar.getAllByRole('listitem').map((x) => x.textContent)).toEqual([
      'Teklifi düzenleyin. Paketin iskontosunu düşürün ve teklifi yeniden kaydedin.',
    ]);
    expect(screen.getByRole('button', { name: 'Teklifi yazdırın' })).toHaveAccessibleDescription(
      'Bir paketin fiyatı iskontoyla 0 TL oluyor. Teklifi düzenleyin. Paketin iskontosunu düşürün ve teklifi yeniden kaydedin. Bu düğmeler o zaman açılır.',
    );
    expect(document.body).not.toHaveTextContent('Yöneticinize haber verin');
    expect(screen.getByRole('button', { name: 'Teklifi yazdırın' })).toBeDisabled();
    cleanup();
    teklif.sunum = 'toplam';
    teklifCiz('TKL-0001');
    expect(await screen.findByRole('button', { name: 'Teklifi yazdırın' })).toBeEnabled();
    expect(screen.queryByText(/iskontoyla 0 TL/)).toBeNull();
  });

  it('fiyatsız paketli teklifin bağlantısı geçici olarak kapalıdır, fiyatlar yazdırılmaz', async () => {
    const teklif = fiyatsizYap();
    crmDeposu().teklifBaglantilari.push({
      belirtec: BELIRTEC,
      teklif_kodu: teklif.kod,
      olusturma_tarihi: '2026-11-18',
      bitis_tarihi: '2026-11-30',
      iptal: false,
      belge_html: '<p>Belge</p>',
      teklif_izi: teklifIzi(teklif.kod),
    });
    teklifCiz('TKL-0001');
    expect(
      await screen.findByText(
        'Müşteri bu sayfayı şimdi açamaz. Bir paketin fiyatı 0 TL. Teklif doğru fiyatla yeniden kaydedilince sayfa açılır.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/gününe kadar çalışır/)).toBeNull();
    const fiyatlar = screen.getByRole('list', { name: 'Paket seçenekleri' });
    expect(fiyatlar.closest('[data-yazdirma="yok"]')).not.toBeNull();
    expect(
      screen.getByText('Bir paketin fiyatı 0 TL. Bu yüzden paket fiyatları yazdırılmaz.'),
    ).toHaveAttribute('data-yazdirma', 'yalniz');
  });

  it('tek toplamlı teklifte 0 fiyatlı kalem yalnız uyarı verir', async () => {
    fiyatsizYap().sunum = 'toplam';
    teklifCiz('TKL-0001');
    expect(await screen.findByText(/ürününün fiyatı yazılmamış/)).toBeInTheDocument();
    expect(screen.queryByText(/müşteriye gönderilemez/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Teklifi e-postayla gönderin' })).toBeEnabled();
  });
});
