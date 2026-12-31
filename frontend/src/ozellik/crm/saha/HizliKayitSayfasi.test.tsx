/**
 * Kabul cümlesi: Kişi yalnız numarayı ve adı yazar. Not ve randevu dokunarak seçilir.
 */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { istekleriSifirla } from '@/baglanti/api/mock/crmTekrar';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { OturumPortuSaglayici } from '@/baglanti/oturum';
import {
  isDegistir,
  isEkle,
  musteriYaz,
  sahaDurumu,
  sahaSil,
  useSahaEsitleme,
} from '@/baglanti/saha';
import { ornekOturum, sahteOturumPortu } from '@/test/sahteOturum';
import { yonlendiriciIleCiz } from '@/test/cizim';
import HizliKayitSayfasi from './HizliKayitSayfasi';

function Sayfa() {
  useSahaEsitleme();
  return <HizliKayitSayfasi />;
}
const ciz = () =>
  yonlendiriciIleCiz(<Sayfa />, { oturum: ornekOturum('ortak'), yol: '/crm/hizli-kayit' });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => ornekRolSec('ortak'));
afterEach(() => {
  sunucu.resetHandlers();
  sahaSil();
  oturumDurumunuSifirla();
  crmSifirla();
  istekleriSifirla();
  ornekRolSec('sahip');
  vi.restoreAllMocks();
});
afterAll(() => sunucu.close());

const dugme = (ad: string | RegExp) => screen.findByRole('button', { name: ad });
const onay = (ad: string) => screen.findByRole('checkbox', { name: ad });
const secenek = (ad: string | RegExp) => screen.findByRole('radio', { name: ad });
const numara = () => screen.findByRole('textbox', { name: /Telefon numarası/ });
const soru = (ad: string) => screen.findByRole('heading', { level: 2, name: ad });

async function musteriyiKaydet(k: ReturnType<typeof userEvent.setup>) {
  await k.type(await numara(), '5550102030');
  await k.click(await dugme('Devam edin'));
  await k.type(await screen.findByRole('textbox', { name: 'Ad ve soyad' }), 'Deniz Örnek');
  await k.click(await dugme('Müşteriyi kaydedin'));
  await soru('Ne konuştunuz?');
}

describe('hızlı kayıt', () => {
  it('klavye kamerayı örtmez, eksik hane sayılır ve +90 hazırdır', async () => {
    const k = userEvent.setup();
    ciz();
    const alan = await numara();
    expect(alan).not.toHaveFocus();
    // Numara yazılana kadar ana düğme kameradır. Sonra "Devam edin" gelir.
    expect(screen.queryByRole('button', { name: 'Devam edin' })).not.toBeInTheDocument();
    expect(await dugme('Kartın ön yüzünü çekin')).toHaveClass('ant-btn-primary');
    expect(alan).toHaveAttribute('placeholder', '5xx xxx xx xx');
    expect(alan).toHaveAttribute('type', 'tel');
    expect(screen.getByText('4 adımın 1.si')).toBeInTheDocument();
    await k.type(alan, '555010');
    expect(alan).toHaveValue('555 010');
    expect(screen.getByText('4 hane daha yazın.')).toBeInTheDocument();
    expect(await dugme('Kartın ön yüzünü çekin')).not.toHaveClass('ant-btn-primary');
    expect(await dugme('Devam edin')).toHaveClass('ant-btn-primary');
    await k.type(alan, '2030');
    expect(await screen.findByText('Bu numara yeni.')).toBeInTheDocument();
    expect(sahaDurumu().taslak?.telefon).toBe('+90 555 010 20 30');
  });

  it.each(['0555 010 20 30', '+90 555 010 20 30', '905550102030', '(0555) 010-20-30'])(
    'yapıştırılan "%s" doğru anlaşılır',
    async (metin) => {
      const k = userEvent.setup();
      ciz();
      await k.click(await numara());
      await k.paste(metin);
      expect(await screen.findByText('Bu numara yeni.')).toBeInTheDocument();
      expect(sahaDurumu().taslak?.telefon.replace(/\D/g, '')).toBe('905550102030');
    },
  );

  it('yeni müşteri, iki hazır not ve randevu kaydeder', async () => {
    const k = userEvent.setup();
    ciz();
    await musteriyiKaydet(k);
    const aday = crmDeposu().adaylar.at(-1);
    expect(aday).toMatchObject({ ad: 'Deniz Örnek', telefon: '+90 555 010 20 30' });

    await k.click(await onay('Fiyat sordu.'));
    await k.click(await onay('Broşür verdim.'));
    await k.click(await dugme('Randevu verin'));

    await soru('Ne yapacaksınız?');
    await k.click(await secenek('Ziyaret'));
    await soru('Hangi gün?');
    await k.click(await secenek(/^Yarın/));
    await soru('Saat kaçta?');
    await k.click(await dugme('10.30'));
    await soru('Randevu doğru mu?');
    expect(screen.getByText(/günü saat 10\.30'da ziyaret\.$/)).toBeInTheDocument();
    await k.click(await dugme('Randevuyu kaydedin'));

    await soru('Kayıt tamam');
    expect(screen.getByText('2 not yazdınız.')).toBeInTheDocument();
    expect(crmDeposu().notlar.filter((n) => n.kayit_kodu === aday?.kod)).toHaveLength(2);
    expect(crmDeposu().randevular.at(-1)).toMatchObject({ aday_kodu: aday?.kod });
    await k.click(await dugme('Sıradaki müşteri'));
    expect(await numara()).toHaveValue('');
  });

  it('var olan numarada kaydı adıyla söyler ve kartviziti sormaz', async () => {
    const k = userEvent.setup();
    const aday = crmDeposu().adaylar.find((a) => a.telefon && a.sahip_kodu === 'istoc-cozum-05');
    ciz();
    await k.click(await numara());
    await k.paste(aday?.telefon ?? '');
    expect(
      await screen.findByText(`Bu numara ${aday?.ad ?? ''} adına kayıtlı.`),
    ).toBeInTheDocument();
    await k.click(await dugme('Bu kayda devam edin'));
    await soru('Ne konuştunuz?');
    expect(screen.getByText('3 adımın 2.si')).toBeInTheDocument();
    await k.click(await dugme('Başka not yazın'));
    expect(screen.getByRole('textbox', { name: 'Notunuz' })).toHaveFocus();
    await k.type(screen.getByRole('textbox', { name: 'Notunuz' }), 'Yeni fiyat istedi{Enter}');
    expect(screen.getByRole('textbox', { name: 'Notunuz' })).toHaveFocus();
    await waitFor(() =>
      expect(crmDeposu().notlar.at(-1)).toMatchObject({
        kayit_kodu: aday?.kod,
        metin: 'Yeni fiyat istedi',
      }),
    );
  });

  it('ad boşsa kaydetmez, alanın yanında söyler; geri dönmek yazılanı silmez', async () => {
    const k = userEvent.setup();
    ciz();
    await k.type(await numara(), '5550102030');
    await k.click(await dugme('Devam edin'));
    await k.type(await screen.findByRole('textbox', { name: /Firma/ }), 'Örnek AŞ');
    // Eksik varken düğme "kaydedin" demez.
    await k.click(await dugme('Devam edin'));
    expect(screen.getByText('Adı ve soyadı yazın.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Ad ve soyad' })).toHaveFocus();
    await k.click(await dugme('Geri dönün'));
    expect(await numara()).toHaveValue('555 010 20 30');
    await k.click(await dugme('Devam edin'));
    expect(await screen.findByRole('textbox', { name: /Firma/ })).toHaveValue('Örnek AŞ');
  });

  it('kaydedilen müşterinin adı düzeltilince ikinci müşteri açılmaz', async () => {
    const k = userEvent.setup();
    ciz();
    await musteriyiKaydet(k);
    const sayi = crmDeposu().adaylar.length;
    await k.click(await dugme('Geri dönün'));
    await k.type(await screen.findByRole('textbox', { name: 'Ad ve soyad' }), 'er');
    await k.click(await dugme('Müşteriyi kaydedin'));
    await soru('Ne konuştunuz?');
    expect(crmDeposu().adaylar).toHaveLength(sayi);
    expect(crmDeposu().adaylar.at(-1)?.ad).toBe('Deniz Örneker');
  });

  it('hazır notun ikinci dokunuşu notu siler, yazılan not listeden geri alınır', async () => {
    const k = userEvent.setup();
    ciz();
    await musteriyiKaydet(k);
    const sayi = (metin: string) => crmDeposu().notlar.filter((n) => n.metin === metin).length;
    const fiyat = await onay('Fiyat sordu.');
    await k.click(fiyat);
    expect(fiyat).toBeChecked();
    await waitFor(() => expect(sayi('Fiyat sordu.')).toBe(1));
    // İşaretli hazır not listede ikinci kez yazılmaz.
    expect(screen.getAllByText('Fiyat sordu.')).toHaveLength(1);
    await k.click(fiyat);
    expect(fiyat).not.toBeChecked();
    await waitFor(() => expect(sayi('Fiyat sordu.')).toBe(0));

    await k.click(await dugme('Başka not yazın'));
    await k.type(screen.getByRole('textbox', { name: 'Notunuz' }), 'Depo büyük{Enter}');
    await waitFor(() => expect(sayi('Depo büyük')).toBe(1));
    await k.click(await dugme('“Depo büyük” notunu geri alın'));
    await waitFor(() => expect(sayi('Depo büyük')).toBe(0));
  });

  it('randevu seçeneklerinde oklar yalnız gezer, Enter seçer', async () => {
    const k = userEvent.setup();
    ciz();
    await musteriyiKaydet(k);
    await k.click(await dugme('Randevu verin'));
    (await secenek('Arama')).focus();
    await k.keyboard('{ArrowDown}');
    expect(await secenek('Ziyaret')).toHaveFocus();
    await soru('Ne yapacaksınız?');
    await k.keyboard('{Enter}');
    await soru('Hangi gün?');
  });

  it('saat o sırada dolarsa söyler ve en yakın boş saatleri gösterir', async () => {
    const k = userEvent.setup();
    ciz();
    await musteriyiKaydet(k);
    await k.click(await dugme('Randevu verin'));
    await k.click(await secenek('Ziyaret'));
    await k.click(await secenek(/^Yarın/));
    await k.click(await dugme('10.30'));
    sunucu.use(
      http.post(
        '*/crm/adaylar/:kod/randevu',
        () => HttpResponse.json({ kod: 'saat-dolu', mesaj: 'Bu saat dolu.' }, { status: 409 }),
        { once: true },
      ),
    );
    await k.click(await dugme('Randevuyu kaydedin'));
    expect(
      await screen.findByText('Saat 10.30 az önce doldu. Başka bir saat seçin.'),
    ).toBeInTheDocument();
    const yakin = (await screen.findByRole('heading', { name: 'En yakın boş saatler' }))
      .parentElement;
    expect(within(yakin as HTMLElement).getAllByRole('button')).toHaveLength(3);
  });

  it('uyarıyı kapatınca not kalır ve sonraki kesintide uyarı yeniden çıkar', async () => {
    const k = userEvent.setup();
    ciz();
    await musteriyiKaydet(k);
    const internet = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const mesaj = 'İnternet yok. Notunuz bekliyor.';
    await k.click(await onay('Fiyat sordu.'));
    await k.click(await dugme('Bağlantı uyarısını kapatın'));
    expect(screen.queryByText(mesaj)).not.toBeInTheDocument();
    expect(await onay('Fiyat sordu.')).toBeChecked();
    expect(await soru('Ne konuştunuz?')).toHaveFocus();
    internet.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await waitFor(() =>
      expect(crmDeposu().notlar.filter((n) => n.metin === 'Fiyat sordu.')).toHaveLength(1),
    );
    internet.mockReturnValue(false);
    await k.click(await onay('Broşür verdim.'));
    expect(await screen.findByText(mesaj)).toBeInTheDocument();
  });

  it('seçenekler yüklenmezse uyarı kapanır ve bekleyen kayıt görünür kalır', async () => {
    const k = userEvent.setup();
    const ilk = ciz();
    await musteriyiKaydet(k);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await k.click(await onay('Fiyat sordu.'));
    expect(await screen.findByText('İnternet yok. Notunuz bekliyor.')).toBeInTheDocument();
    ilk.unmount();
    sunucu.use(http.get('*/crm/hizli-kayit', () => HttpResponse.error()));
    ciz();
    expect(await screen.findByText('İnternet yok. Kaydınız bekliyor.')).toBeInTheDocument();
    await k.click(await dugme('Bağlantı uyarısını kapatın'));
    expect(screen.queryByText('İnternet yok. Kaydınız bekliyor.')).not.toBeInTheDocument();
    expect(await soru('Kayıt sırada')).toHaveFocus();
    expect(await dugme('Yeniden deneyin')).toBeEnabled();
  });

  it('özette uyarıyı kapatınca bekleyen kayıt ve not kalır', async () => {
    const k = userEvent.setup();
    ciz();
    await musteriyiKaydet(k);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await k.click(await onay('Fiyat sordu.'));
    await k.click(await dugme('Randevu yok, bitirin'));
    const baslik = await soru('Kayıt sırada');
    expect(await screen.findByText('İnternet yok. Kaydınız bekliyor.')).toBeInTheDocument();
    await k.click(await dugme('Bağlantı uyarısını kapatın'));
    expect(screen.queryByText('İnternet yok. Kaydınız bekliyor.')).not.toBeInTheDocument();
    expect(baslik).toHaveFocus();
    expect(screen.getByText('1 not yazdınız.')).toBeInTheDocument();
    expect(sahaDurumu().isler.some((is) => is.durum === 'bekliyor')).toBe(true);
  });

  it('internet yokken akış sürer, bağlantı gelince bir kez gider', async () => {
    const k = userEvent.setup();
    ciz();
    await k.type(await numara(), '5550102030');
    await k.click(await dugme('Devam edin'));
    await k.type(await screen.findByRole('textbox', { name: 'Ad ve soyad' }), 'Deniz Örnek');
    const once = crmDeposu().adaylar.length;
    const internet = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await k.click(await dugme('Müşteriyi kaydedin'));
    await soru('Ne konuştunuz?');
    await k.click(await onay('Fiyat sordu.'));
    expect(await screen.findByText('İnternet yok. Notunuz bekliyor.')).toBeInTheDocument();
    expect(crmDeposu().adaylar).toHaveLength(once);
    internet.mockReturnValue(true);
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(crmDeposu().adaylar).toHaveLength(once + 1));
    await waitFor(() =>
      expect(screen.queryByText('İnternet yok. Notunuz bekliyor.')).not.toBeInTheDocument(),
    );
    expect(crmDeposu().notlar.filter((n) => n.metin === 'Fiyat sordu.')).toHaveLength(1);
  });

  it('numarası olmayan müşteri e-postayla kaydedilir', async () => {
    const k = userEvent.setup();
    ciz();
    await k.click(await dugme('Numara yok, e-posta yazın'));
    await k.type(await screen.findByRole('textbox', { name: 'E-posta adresi' }), 'deniz@x');
    await k.click(await dugme('Devam edin'));
    expect(screen.getByText('E-posta adresini düzeltin. Örnek: ad@firma.com')).toBeInTheDocument();
    await k.type(screen.getByRole('textbox', { name: 'E-posta adresi' }), 'ornek.com{Enter}');
    await screen.findByRole('textbox', { name: 'Ad ve soyad' });
  });

  it('isteğe bağlı alanlar kapalıdır, tek dokunuşla açılır ve Enter sıradaki alana geçer', async () => {
    const k = userEvent.setup();
    ciz();
    await k.type(await numara(), '5550102030{Enter}');
    const ad = await screen.findByRole('textbox', { name: 'Ad ve soyad' });
    await waitFor(() => expect(ad).toHaveFocus());
    expect(screen.queryByRole('textbox', { name: 'Şehir' })).not.toBeInTheDocument();
    await k.click(await dugme('Diğer bilgileri yazın'));
    await k.type(ad, 'Deniz Örnek{Enter}');
    expect(screen.getByRole('textbox', { name: /Firma/ })).toHaveFocus();
    await k.keyboard(
      '{Enter}Müdür{Enter}deniz@ornek.com{Enter}Bursa{Enter}inegol{Enter}BUTTİM{Enter}',
    );
    await soru('Ne konuştunuz?');
    expect(crmDeposu().adaylar.at(-1)).toMatchObject({
      unvan: 'Müdür',
      eposta: 'deniz@ornek.com',
      sehir: 'Bursa',
      ilce: 'İnegöl',
      is_merkezi: 'BUTTİM',
    });
  });

  it('şehir, ilçe ve iş merkezi önerilir, öneri gelmezse alan yine yazılır', async () => {
    const k = userEvent.setup();
    const ac = async () => {
      await k.type(await numara(), '5550102030{Enter}');
      await screen.findByRole('textbox', { name: 'Ad ve soyad' });
      await k.click(await dugme('Diğer bilgileri yazın'));
    };
    const kutu = (ad: string) => screen.findByRole('combobox', { name: ad });
    const ilk = ciz();
    await ac();
    await k.type(await kutu('Şehir'), 'istan');
    await k.click(await screen.findByTitle('İstanbul'));
    expect(await kutu('Şehir')).toHaveValue('İstanbul');
    await k.type(await kutu('İş merkezi'), 'st');
    expect(await screen.findByTitle('İSTOÇ')).toBeInTheDocument();
    expect(screen.queryByTitle('OSTİM')).not.toBeInTheDocument();
    await k.click(screen.getByTitle('İSTOÇ'));
    expect(await kutu('İş merkezi')).toHaveValue('İSTOÇ');
    ilk.unmount();

    sahaSil();
    sunucu.use(http.get('*/crm/bolgeler', () => HttpResponse.error()));
    ciz();
    await ac();
    await k.type(await kutu('Şehir'), 'Bursa');
    expect(await kutu('Şehir')).toHaveValue('Bursa');
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('şehir değişince uymayan ilçe ve iş merkezi kalkar, bölge hatasında alanlar açık gelir', async () => {
    const k = userEvent.setup();
    ciz();
    await k.type(await numara(), '5550102030{Enter}');
    await k.type(await screen.findByRole('textbox', { name: 'Ad ve soyad' }), 'Deniz Örnek');
    await k.click(await dugme('Diğer bilgileri yazın'));
    const kutu = (ad: string) => screen.findByRole('combobox', { name: ad });
    await k.type(await kutu('Şehir'), 'İstanbul');
    await k.type(await kutu('İlçe'), 'Bağcılar');
    await k.type(await kutu('İş merkezi'), 'Küçük Çarşı');
    // Yarım yazılan şehir hiçbir şeyi silmez.
    await k.clear(await kutu('Şehir'));
    await k.type(await kutu('Şehir'), 'Ankar');
    expect(await kutu('İlçe')).toHaveValue('Bağcılar');
    await k.type(await kutu('Şehir'), 'a');
    expect(await kutu('İlçe')).toHaveValue('');
    expect(await kutu('İş merkezi')).toHaveValue('Küçük Çarşı');
    const cumle = 'Ankara şehrinde olmayan seçimi kaldırdık: Bağcılar.';
    expect(screen.getByText(cumle)).toHaveAttribute('role', 'status');

    await k.click(await dugme('Diğer bilgileri gizleyin'));
    const mesaj = 'Ankara şehrinde “Kızılca” adlı ilçe yok. Şehri ya da ilçeyi düzeltin.';
    sunucu.use(
      http.post('*/crm/adaylar', () =>
        HttpResponse.json({ kod: 'alan-gecersiz', mesaj }, { status: 400 }),
      ),
    );
    await k.click(await dugme('Müşteriyi kaydedin'));
    expect((await screen.findAllByText(mesaj, { exact: false })).length).toBeGreaterThan(0);
    expect(await kutu('Şehir')).toHaveValue('Ankara');
    // Hata sürerken kişi bölümü yine kapatabilir.
    await k.click(await dugme('Diğer bilgileri gizleyin'));
    expect(screen.queryByRole('combobox', { name: 'Şehir' })).not.toBeInTheDocument();
  });

  it('gönderme 401 alınca oturum yeniden okunur ve giriş gerektiği yazar', async () => {
    const k = userEvent.setup();
    const oturum = ornekOturum('ortak');
    const mevcutOturum = vi.fn(() => Promise.resolve(oturum));
    yonlendiriciIleCiz(
      <OturumPortuSaglayici port={{ ...sahteOturumPortu(oturum), mevcutOturum }}>
        <Sayfa />
      </OturumPortuSaglayici>,
      { oturum, yol: '/crm/hizli-kayit' },
    );
    await musteriyiKaydet(k);
    sunucu.use(
      http.post('*/crm/notlar', () =>
        HttpResponse.json({ kod: 'oturum-yok', mesaj: 'Oturumunuz kapalı.' }, { status: 401 }),
      ),
    );
    const once = mevcutOturum.mock.calls.length;
    await k.click(await onay('Fiyat sordu.'));
    expect(await screen.findByText('Oturumunuz kapandı. Kaydınız bekliyor.')).toBeInTheDocument();
    expect(screen.queryByText(/İnternet yok/)).toBeNull();
    expect(mevcutOturum.mock.calls.length).toBeGreaterThan(once);
  });

  it('zaten kayıtlı kişiye yazılmayan bilgi görülür ve kapatılınca silinir', async () => {
    const k = userEvent.setup();
    ciz();
    await numara();
    act(() => {
      musteriYaz('m9', { tur: 'aday', kod: 'ADY-0001', ad: 'Örnek' });
      const kimlik = isEkle('m9', {
        tur: 'kisi',
        kisi: 'k9',
        alanlar: { ad: 'Ege Kartlı', unvan: 'Satın alma' },
      });
      isDegistir(kimlik, {
        durum: 'bitti',
        yazilmayan: { kayit: { tur: 'kisi', kod: 'KIS-9' }, alanlar: { unvan: 'Satın alma' } },
      });
    });
    expect(await screen.findByText('Görevi: Satın alma')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Bilgiyi düzeltmek için kaydı açın' })).toHaveAttribute(
      'href',
      '/crm/kisiler/KIS-9',
    );
    await k.click(await dugme('Bu iletiyi kapatın'));
    expect(screen.queryByText('Görevi: Satın alma')).toBeNull();
    expect(sahaDurumu().isler).toEqual([]);
  });
});
