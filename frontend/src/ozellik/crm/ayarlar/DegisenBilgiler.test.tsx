/**
 * Kabul cümlesi: İşletme sahibi her satırda değişen bilgiyi, eski değeri ve yeni değeri okur.
 * Boş değer yazıyla belirtilir. Çok bilgi değiştiyse ilk ikisi görünür, kalanı düğme açar.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { API, hata, yanit } from '@/baglanti/api/mock/yardimci';
import { sayfaCiz } from '../test/sayfaCiz';
import { DegisenBilgiler } from './DegisenBilgiler';
import DenetimKaydiSayfasi from './DenetimKaydiSayfasi';

const ADRES = '/crm/ayarlar/denetim-kaydi';
const Sayfa = () => <DenetimKaydiSayfasi adresKimligi="crm-denetim-kaydi" />;
const uret = (sayi: number) =>
  Array.from({ length: sayi }, (_, i) => ({
    alan: `Bilgi ${i + 1}`,
    eski: `eski ${i + 1}`,
    yeni: `yeni ${i + 1}`,
  }));

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('DegisenBilgiler', () => {
  it('her bilginin adını, eski ve yeni değerini birbirine bağlar', () => {
    render(
      <DegisenBilgiler
        degisiklikler={[{ alan: 'Telefon', eski: '0532 000 00 01', yeni: '0532 000 00 02' }]}
      />,
    );
    const satir = within(screen.getByRole('list', { name: 'Değişen bilgiler' })).getByRole(
      'listitem',
    );
    expect(within(satir).getByText('Telefon')).toBeVisible();
    expect(
      within(satir)
        .getAllByRole('term')
        .map((o) => o.textContent),
    ).toEqual(['Eski değer', 'Yeni değer']);
    expect(
      within(satir)
        .getAllByRole('definition')
        .map((o) => o.textContent),
    ).toEqual(['0532 000 00 01', '0532 000 00 02']);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('boş değeri yazıyla söyler', () => {
    render(
      <DegisenBilgiler
        degisiklikler={[
          { alan: 'E-posta', eski: null, yeni: 'a@ornek.test' },
          { alan: 'Not', eski: 'Yarın arayın.', yeni: null },
        ]}
      />,
    );
    expect(screen.getAllByRole('definition').map((o) => o.textContent)).toEqual([
      'Boş',
      'a@ornek.test',
      'Yarın arayın.',
      'Boş',
    ]);
  });

  it('değişiklik yoksa hiçbir şey çizmez', () => {
    const { container } = render(<DegisenBilgiler degisiklikler={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('üç değişikliği düğmesiz gösterir', () => {
    render(<DegisenBilgiler degisiklikler={uret(3)} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('dört ve daha çok değişiklikte ilk ikisini gösterir, kalanını düğme açar ve kapatır', async () => {
    render(
      <>
        <p id="cumle">Kerem Polat bir kaydı değiştirdi.</p>
        <DegisenBilgiler degisiklikler={uret(7)} aciklayan="cumle" />
      </>,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    const dugme = screen.getByRole('button', { name: 'Kalan 5 değişikliği gösterin' });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    expect(dugme).toHaveAccessibleDescription('Kerem Polat bir kaydı değiştirdi.');
    await userEvent.click(dugme);
    expect(screen.getAllByRole('listitem')).toHaveLength(7);
    expect(dugme).toHaveAttribute('aria-expanded', 'true');
    expect(dugme).toHaveAccessibleName('Kalan 5 değişikliği gizleyin');
    expect(dugme).toHaveFocus();
    const kalan = document.getElementById(dugme.getAttribute('aria-controls') ?? '');
    expect(kalan).toHaveTextContent('Bilgi 7');
    await userEvent.click(dugme);
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
  });

  it('uzun değeri kısa gösterir, bütün metni klavyeyle açılan düğme gösterir', async () => {
    const eski = `Eski not. ${'Müşteri fiyat sordu. '.repeat(47)}`.trim();
    const yeni = `Yeni not. ${'Müşteri demo istedi. '.repeat(47)}`.trim();
    render(
      <>
        <p id="cumle">Kerem Polat notu düzeltti.</p>
        <DegisenBilgiler degisiklikler={[{ alan: 'Not', eski, yeni }]} aciklayan="cumle" />
      </>,
    );
    const yazilar = () => screen.getAllByRole('definition').map((o) => o.textContent);
    expect(yazilar().every((m) => m.length <= 110 && m.endsWith('…'))).toBe(true);
    const dugme = screen.getByRole('button', { name: 'Metnin tamamını gösterin' });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    expect(dugme).toHaveAccessibleDescription('Not Kerem Polat notu düzeltti.');
    await userEvent.tab();
    expect(dugme).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(yazilar()).toEqual([eski, yeni]);
    expect(dugme).toHaveAccessibleName('Metni kısaltın');
    expect(dugme).toHaveAttribute('aria-expanded', 'true');
    expect(dugme).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(yazilar().every((m) => m.length <= 110)).toBe(true);
  });

  it('yalnız boşluk değiştiyse bunu söyler', () => {
    const uzun = 'Müşteri fiyat sordu. '.repeat(20).trim();
    const { rerender } = render(
      <DegisenBilgiler
        degisiklikler={[{ alan: 'Not', eski: uzun, yeni: uzun.replace('. ', '.\n') }]}
      />,
    );
    expect(screen.getByText('Yalnız boşluk ya da satır sonu değişti.')).toBeVisible();
    rerender(
      <DegisenBilgiler degisiklikler={[{ alan: 'Not', eski: uzun, yeni: `${uzun} Ek.` }]} />,
    );
    expect(screen.queryByText('Yalnız boşluk ya da satır sonu değişti.')).toBeNull();
  });

  it('kısa değerde metin düğmesi yoktur', () => {
    render(<DegisenBilgiler degisiklikler={[{ alan: 'Not', eski: null, yeni: 'Arayın.' }]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Denetim kaydı sayfası', () => {
  it('silme satırında iki işe de uyan ikon durur', async () => {
    crmDeposu().denetim.push({
      kod: 'DNT-9999',
      zaman: '2026-11-17T23:59:00+03:00',
      yapan: 'personel:murat@ornek.test',
      yapan_adi: 'Murat Bey',
      eylem: 'silme',
      cumle: 'Murat Bey “Gül Aydın” adlı aday kaydını sildi.',
      kayit_kodu: 'ADY-0005',
      kayit_adi: 'Gül Aydın',
    });
    sayfaCiz(Sayfa, 'sahip', ADRES, ADRES);
    const etiket = await screen.findByText('Silme ve geri alma');
    const satir = etiket.closest('li');
    // Sunucu silmeyi ve geri almayı aynı türle yazar. Çöp kutusu geri alma satırına uymaz.
    expect(satir?.querySelector('[data-icon="file-text"]')).not.toBeNull();
    expect(satir?.querySelector('[data-icon="delete"]')).toBeNull();
    expect(satir?.querySelector('[data-icon="edit"]')).toBeNull();
  });

  it('hangi satırlarda değer olmadığını söyler', async () => {
    sayfaCiz(Sayfa, 'sahip', ADRES, ADRES);
    const kutu = await screen.findByText(/Eski işlemlerin satırında eski ve yeni değer yazmaz\./);
    // Kesin liste docs/SUNUCU.md dosyasındadır.
    expect(kutu).toHaveTextContent('Yeni kayıt, silme ve geri alma satırında da');
    expect(kutu).toHaveTextContent('Ayar değişikliğinde yalnız ürünün');
    expect(kutu).toHaveTextContent('İç not ve talep yanıtı satırında');
  });

  it('satırın altında değişen bilgiyi gösterir', async () => {
    sayfaCiz(Sayfa, 'sahip', ADRES, ADRES);
    const liste = await screen.findByRole('list', { name: 'Denetim kaydı' });
    const ilk = liste.querySelector<HTMLElement>(':scope > li');
    if (!ilk) throw new Error('Satır yok');
    const degisenler = within(ilk).getByRole('list', { name: 'Değişen bilgiler' });
    expect(degisenler).toHaveTextContent(
      'Satış temsilcisiEski değerZeynep DoğanYeni değerSeda Özdemir',
    );
  });

  it('eski sunucu değişiklikleri göndermezse satırı yine çizer', async () => {
    sunucu.use(
      http.get(`${API}/crm/denetim-kaydi`, () =>
        yanit({
          kayitlar: [
            {
              kod: 'DNT-0001',
              zaman: '2026-11-17T16:40:00+03:00',
              yapan_adi: 'Kerem Polat',
              eylem: 'ayar',
              eylem_adi: 'Ayar değişikliği',
              cumle: 'Kerem Polat bir ayarı değiştirdi.',
              kayit_kodu: null,
              kayit_adi: null,
              kayit_baglantisi: null,
            },
          ],
          toplam: 1,
          sayfa: 1,
          sayfa_sayisi: 1,
          cumle: '1 kayıt bulundu.',
          eylemler: [],
          kullanicilar: [],
        }),
      ),
    );
    sayfaCiz(Sayfa, 'sahip', ADRES, ADRES);
    expect(await screen.findByText('Kerem Polat bir ayarı değiştirdi.')).toBeVisible();
    expect(screen.queryByRole('list', { name: 'Değişen bilgiler' })).toBeNull();
  });

  /** Süzülen ya da sayfası değişen isteği bekletir. Dönen işlev isteği bırakır. */
  function beklet(uyar: (sorgu: URLSearchParams) => boolean) {
    let birak = () => {};
    const kapi = new Promise<void>((coz) => {
      birak = coz;
    });
    sunucu.use(
      http.get(`${API}/crm/denetim-kaydi`, async ({ request }) => {
        if (uyar(new URL(request.url).searchParams)) await kapi;
      }),
    );
    return () => {
      birak();
    };
  }
  const listesi = () => screen.queryByRole('list', { name: 'Denetim kaydı' });

  it('süzgeç değişince eski satırları göstermez, yüklendiğini söyler, süzgeç yerinde kalır', async () => {
    const birak = beklet((s) => s.get('eylem') === 'ayar');
    sayfaCiz(Sayfa, 'sahip', ADRES, ADRES);
    await screen.findByRole('list', { name: 'Denetim kaydı' });
    const secim = screen.getByRole('combobox', { name: 'Hangi işlemleri görmek istiyorsunuz?' });
    await userEvent.click(secim);
    await userEvent.click(await screen.findByTitle('Ayar değişikliği'));
    await waitFor(() => {
      expect(listesi()).toBeNull();
    });
    const bekleyen = screen
      .getAllByRole('status')
      .find((o) => o.getAttribute('aria-busy') === 'true');
    expect(bekleyen).toHaveTextContent('İşlemler yükleniyor.');
    expect(secim).toBeInTheDocument();
    expect(secim).toHaveFocus();
    birak();
    expect(await screen.findByText('Murat Bey e-posta ayarlarını değiştirdi.')).toBeVisible();
    expect(screen.getByText(/^1 kayıt bulundu/)).toBeVisible();
    expect(secim).toHaveFocus();
  });

  it('sayfa değişince eski satırlar durur ve güncellendiği yazar', async () => {
    const birak = beklet((s) => s.get('sayfa') === '2');
    sayfaCiz(Sayfa, 'sahip', ADRES, ADRES);
    await userEvent.click(await screen.findByRole('link', { name: 'Sonraki sayfa' }));
    expect(await screen.findByText('Liste güncelleniyor.')).toBeVisible();
    expect(listesi()).toHaveAttribute('aria-busy', 'true');
    birak();
    expect(await screen.findByText(/3 sayfanın 2\. sayfasındasınız/)).toBeVisible();
    expect(listesi()).toHaveAttribute('aria-busy', 'false');
  });

  it('adresteki süzgeç bozuksa hata ekranından süzgeç temizlenir', async () => {
    const kayit = sayfaCiz(Sayfa, 'sahip', ADRES, `${ADRES}?eylem=bozuk`);
    expect(await screen.findByRole('alert')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Süzgeci temizleyin' }));
    expect(await screen.findByRole('list', { name: 'Denetim kaydı' })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(kayit.yol()).toBe(ADRES);
    expect(screen.getByRole('region', { name: 'Kayıtları süzün' })).toHaveFocus();
  });

  it('süzülen istek hata verirse süzgeçler yerinde kalır', async () => {
    sunucu.use(
      http.get(`${API}/crm/denetim-kaydi`, ({ request }) =>
        new URL(request.url).searchParams.get('eylem') === 'ayar'
          ? hata(500, 'sunucu-hatasi', 'Liste açılmadı.')
          : undefined,
      ),
    );
    sayfaCiz(Sayfa, 'sahip', ADRES, ADRES);
    const secim = await screen.findByRole('combobox', {
      name: 'Hangi işlemleri görmek istiyorsunuz?',
    });
    await userEvent.click(secim);
    await userEvent.click(await screen.findByTitle('Ayar değişikliği'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Liste açılmadı.');
    expect(secim).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Süzgeci temizleyin' })).toBeVisible();
  });
});
