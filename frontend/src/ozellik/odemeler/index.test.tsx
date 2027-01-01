import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Sema } from '@/baglanti/api';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import OdemelerSayfasi from './index';
import { VERI_URETIMI } from './parcalar/ai';
import { rolOturumu, sayfayiCiz } from './test/cizim';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const BORDRO: Sema<'OdemeTalebi'> = {
  no: 'OT-2026-10-0090',
  ortak_kodu: 'istoc-kadrolu-01',
  ortak_adi: 'Selin Çetin',
  ay: '2026-10',
  tutar: 11127,
  odeme_bicimi: 'bordro',
  durum: 'bekliyor',
  odeme_tarihi: '2026-11-30',
  belge_durumu: 'gerekmiyor',
  dokum: null,
  plan_turu: 'ay_toplami',
  taksitler: [],
  dusulen: 0,
};

function ozetKur(parca: Partial<Sema<'OdemeDurumOzeti'>>): Sema<'OdemeDurumOzeti'> {
  return {
    bekleyen_sayisi: 0,
    bekleyen_toplam: 0,
    siradaki_odeme_tarihi: null,
    siradaki: null,
    belge_bekleyen_ay: null,
    yapilan_sayisi: 0,
    cok_ortakli: false,
    ...parca,
  };
}

/** Sunucu gibi yanıt verir: bekleyen listede tek bordro ödemesi var, yapılan liste boş. */
function bordroCevabiVer() {
  sunucu.use(
    http.get('*/api/v1/odemeler', ({ request }) => {
      const bekleyen = new URL(request.url).searchParams.get('durum') !== 'yapilan';
      const satirlar = bekleyen ? [BORDRO] : [];
      return HttpResponse.json({
        durum_ozeti: ozetKur({
          bekleyen_sayisi: 1,
          bekleyen_toplam: BORDRO.tutar,
          siradaki_odeme_tarihi: BORDRO.odeme_tarihi,
          siradaki: BORDRO,
        }),
        odeme_talepleri: satirlar,
        gunler: bekleyen ? [{ odeme_tarihi: BORDRO.odeme_tarihi, sayi: 3, toplam: 11127 }] : [],
        toplam: satirlar.length,
        gorunen: satirlar.length,
        sayfa: 1,
        sayfa_sayisi: 1,
        cumle:
          satirlar.length === 1
            ? '1 ödeme görünüyor.'
            : `${satirlar.length} ödemenin hepsi görünüyor.`,
      } satisfies Sema<'OdemeTalebiListesi'>);
    }),
  );
}

function satirlar(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('[data-odeme]'));
}

describe('Ödemelerim sayfası', () => {
  it('bordroyla prim alan uzmana bordro cümlesini ve tek satırlık bekleyen listeyi gösterir', async () => {
    bordroCevabiVer();
    ornekRolSec('ortak');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));

    const cevap = await screen.findByText(
      'Sıradaki ödemeniz 30 Kasım 2026 Pazartesi günü yapılacak.',
    );
    expect(cevap.closest('[data-katalog="cevap-bolumu"]')).toHaveTextContent(
      'Priminiz maaşınızla birlikte bordroya eklenir.',
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Ödemelerim');
    expect(screen.getByRole('heading', { level: 2, name: 'Bekleyen ödemeler' })).toBeVisible();
    const gun = screen.getByRole('region', { name: '30 Kasım 2026 Pazartesi günü' });
    expect(gun).toHaveTextContent('Bu gün 3 ödeme yapılacak.');
    expect(gun).toHaveTextContent('KDV hariç hakediş toplamı 11.127 ₺.');
    expect(satirlar()).toHaveLength(1);
    expect(satirlar()[0]).toHaveTextContent('Ekim 2026 hakedişi');
    expect(satirlar()[0]).toHaveTextContent('Bekliyor');
    expect(screen.getByText('1 ödeme görünüyor.')).toBeInTheDocument();
    expect(screen.queryByText('Belgelerime gidin')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Daha fazla gösterin' })).not.toBeInTheDocument();
  });

  it('dökümü yalnız istenince açar ve yeniden basınca kapatır', async () => {
    bordroCevabiVer();
    ornekRolSec('ortak');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));
    const dugme = await screen.findByRole('button', { name: 'Dökümü görün' });
    expect(dugme).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Bu ödemenin tutarı 11.127 ₺.')).not.toBeInTheDocument();

    await userEvent.click(dugme);
    const acik = screen.getByRole('button', { name: 'Dökümü kapatın' });
    expect(acik).toHaveAttribute('aria-expanded', 'true');
    const dokum = document.getElementById(acik.getAttribute('aria-controls') ?? '');
    expect(dokum).toHaveTextContent('Bu ödemenin tutarı 11.127 ₺.');
    expect(dokum).toHaveTextContent('Bu ödeme için belge gerekmez.');

    await userEvent.click(acik);
    expect(screen.queryByText('Bu ödemenin tutarı 11.127 ₺.')).not.toBeInTheDocument();
  });

  it('"Yapılan" seçilince yapılan listeyi açar ve seçimi adrese yazar', async () => {
    bordroCevabiVer();
    ornekRolSec('ortak');
    const { yonlendirici } = sayfayiCiz(
      <OdemelerSayfasi adresKimligi="odemeler" />,
      rolOturumu('ortak'),
    );
    await screen.findByRole('heading', { level: 2, name: 'Bekleyen ödemeler' });
    expect(screen.getByRole('radio', { name: 'Bekleyen (1)' })).toBeChecked();

    await userEvent.click(screen.getByText('Yapılan (0)'));
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Yapılan ödemeler' }),
    ).toBeVisible();
    expect(await screen.findByText('Henüz yapılmış ödeme yok.')).toBeInTheDocument();
    expect(satirlar()).toHaveLength(0);
    expect(yonlendirici.state.location.search).toEqual({ liste: 'yapilan' });
    // Özet listeye bağlı değildir. Liste değişince cevap aynı kalır.
    expect(
      screen.getByText('Sıradaki ödemeniz 30 Kasım 2026 Pazartesi günü yapılacak.'),
    ).toBeInTheDocument();
  });

  it('adresteki seçimle yapılan listeyi açar', async () => {
    ornekRolSec('ortak');
    sayfayiCiz(
      <OdemelerSayfasi adresKimligi="odemeler" />,
      rolOturumu('ortak'),
      '/odemeler?liste=yapilan',
    );
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Yapılan ödemeler' }),
    ).toBeVisible();
    await waitFor(() => expect(satirlar()).toHaveLength(12));
    expect(screen.getByText('19 ödemenin 12 tanesi görünüyor.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Daha fazla gösterin' }));
    await waitFor(() => expect(satirlar()).toHaveLength(19));
    expect(screen.getByText('19 ödemenin hepsi görünüyor.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Daha fazla gösterin' })).not.toBeInTheDocument();
  });

  it('yönetim ekibine özeti, ilk sayfayı ve aynı anda tek dökümü gösterir', async () => {
    ornekRolSec('sahip');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('sahip'));
    const cevap = (await screen.findByText('Projede 28 ödeme bekliyor.')).closest(
      '[data-katalog="cevap-bolumu"]',
    );
    expect(cevap).toHaveTextContent('Bekleyen hakedişlerin KDV hariç toplamı');
    expect(cevap).toHaveTextContent('Sıradaki ödeme 30 Kasım 2026 Pazartesi günü yapılacak.');
    expect(screen.getByRole('radio', { name: 'Bekleyen (28)' })).toBeChecked();
    expect(screen.getByRole('radio', { name: 'Yapılan (305)' })).not.toBeChecked();
    await waitFor(() => expect(satirlar()).toHaveLength(12));
    expect(screen.getByText('28 ödemenin 12 tanesi görünüyor.')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-bolum="dokum"]')).toHaveLength(0);

    const [ilk, ikinci] = satirlar();
    if (!ilk || !ikinci) throw new Error('İki satır bekleniyordu');
    await userEvent.click(within(ilk).getByRole('button', { name: 'Dökümü görün' }));
    expect(ilk.querySelector('[data-bolum="dokum"]')).not.toBeNull();
    await userEvent.click(within(ikinci).getByRole('button', { name: 'Dökümü görün' }));
    expect(document.querySelectorAll('[data-bolum="dokum"]')).toHaveLength(1);
    expect(ikinci.querySelector('[data-bolum="dokum"]')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Ödeme yönetimine gidin' })).toBeInTheDocument();
  });

  it('sunucu yeni alanları vermezse eski cevabı sayısız gösterir', async () => {
    sunucu.use(
      http.get('*/api/v1/odemeler', () => HttpResponse.json({ odeme_talepleri: [BORDRO] })),
    );
    ornekRolSec('ortak');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));
    await screen.findByText('Sıradaki ödemeniz 30 Kasım 2026 Pazartesi günü yapılacak.');
    expect(screen.getByRole('radio', { name: 'Bekleyen' })).toBeChecked();
    expect(satirlar()).toHaveLength(1);
    expect(screen.queryByText(/tanesi görünüyor/)).not.toBeInTheDocument();
    expect(screen.queryByText(/KDV hariç hakediş toplamı/)).not.toBeInTheDocument();
  });

  it('sunucu hatasında yeniden deneme düğmesi gösterir', async () => {
    sunucu.use(
      http.get('*/api/v1/odemeler', () =>
        HttpResponse.json(
          { kod: 'sunucu-hatasi', mesaj: 'Sunucuda bir sorun oldu.' },
          { status: 500 },
        ),
      ),
    );
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));
    expect(await screen.findByText('Sunucuda bir sorun oldu.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tekrar deneyin' })).toBeInTheDocument();
  });

  it('hiç ödeme yoksa boş durumu gösterir', async () => {
    sunucu.use(
      http.get('*/api/v1/odemeler', () =>
        HttpResponse.json({ durum_ozeti: ozetKur({}), odeme_talepleri: [] }),
      ),
    );
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));
    expect(await screen.findByText('Henüz ödeme kaydınız yok.')).toBeInTheDocument();
    expect(screen.getByText('Bekleyen ödemeniz yok.')).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });
});

describe('Ödemelerim sayfası: AI yüzeyi ve kaynak etiketi', () => {
  function oznitelik(oge: Element | null, ad: string): string | null {
    return oge?.getAttribute(ad) ?? null;
  }

  it('ortakta cevap bölümü sıradaki ödemenin kaydını taşır ve düğmesi başlığın yanındadır', async () => {
    ornekRolSec('ortak');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));
    const cevap = (
      await screen.findByText('Sıradaki ödemeniz 30 Kasım 2026 Pazartesi günü yapılacak.')
    ).closest('[data-katalog="cevap-bolumu"]');
    if (!cevap) throw new Error('Cevap bölümü bekleniyordu');
    expect(
      within(cevap as HTMLElement).getByRole('heading', {
        level: 2,
        name: 'Hangi ödeme yapıldı? Hangisi bekliyor?',
      }),
    ).toBeVisible();
    expect(oznitelik(cevap, 'data-ai-nesne')).toMatch(/^odeme:OT-2026-10-/);
    expect(oznitelik(cevap, 'data-ai-eylemler')).toBe('acikla sor rapor');
    expect(oznitelik(cevap, 'data-ai-uretim')).toBe(VERI_URETIMI);
    expect(oznitelik(cevap, 'data-ai-zaman')).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    const dugmeler = within(cevap as HTMLElement).getAllByRole('button', {
      name: 'Yapay zekâ eylemleri: Ekim 2026 ödemesi',
    });
    expect(dugmeler).toHaveLength(1);
    expect(dugmeler[0]).toHaveAttribute('data-yer', 'baslik');
    // Ekranın sorusu özetin başlığıdır. Soru ayrı paragraf olarak ikinci kez yazılmaz.
    // Böylece 320 x 480 ekranda cevabın başı görünür.
    expect(screen.getAllByText('Hangi ödeme yapıldı? Hangisi bekliyor?')).toHaveLength(1);
  });

  it('her ödeme satırı kendi kaydını taşır ve satırın sonunda tek AI düğmesi vardır', async () => {
    ornekRolSec('sahip');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('sahip'));
    await waitFor(() => expect(satirlar()).toHaveLength(12));
    for (const satir of satirlar()) {
      const dugmeler = satir.querySelectorAll('[data-katalog="ai-dugmesi"]');
      expect(dugmeler).toHaveLength(1);
      const dugme = dugmeler[0];
      expect(oznitelik(dugme ?? null, 'data-yer')).toBe('satir');
      expect(oznitelik(dugme ?? null, 'data-ai-nesne')).toBe(`odeme:${satir.dataset.odeme}`);
      expect(oznitelik(dugme ?? null, 'data-ai-eylemler')).toBe('acikla sor rapor');
      expect(oznitelik(dugme ?? null, 'data-ai-uretim')).toBe(VERI_URETIMI);
      expect(oznitelik(dugme ?? null, 'data-ai-zaman')).not.toBeNull();
      // Satırın içindeki tutar ve durum aynı kaydı taşır ama eylem sunmaz.
      const etiket = satir.querySelector('[data-katalog="durum-etiketi"]');
      expect(oznitelik(etiket, 'data-ai-nesne')).toBe(`odeme:${satir.dataset.odeme}`);
      expect(oznitelik(etiket, 'data-ai-eylemler')).toBeNull();
    }
  });

  it('yönetim ekibinde cevap bölümü ayın talep özetini taşır ve açıklamayı nedeniyle kapatır', async () => {
    ornekRolSec('sahip');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('sahip'));
    const cevap = (await screen.findByText('Projede 28 ödeme bekliyor.')).closest(
      '[data-katalog="cevap-bolumu"]',
    );
    expect(oznitelik(cevap, 'data-ai-nesne')).toBe('odeme-ozeti:2026-10');
    expect(oznitelik(cevap, 'data-ai-eylemler')).toBe('sor rapor');
    expect(JSON.parse(oznitelik(cevap, 'data-ai-yasak') ?? '[]')).toEqual([
      { eylem: 'acikla', neden: 'Bu özetin adım adım açıklaması yok. Raporu açabilirsiniz.' },
    ]);
    expect(
      within(cevap as HTMLElement).getByRole('button', {
        name: 'Yapay zekâ eylemleri: Ekim 2026 ödeme talepleri',
      }),
    ).toHaveAttribute('data-yer', 'baslik');
  });

  it('yıl özeti soruyu ve raporu açar, açıklamayı nedeniyle kapatır', async () => {
    ornekRolSec('ortak');
    sayfayiCiz(
      <OdemelerSayfasi adresKimligi="odemeler" />,
      rolOturumu('ortak'),
      '/odemeler?liste=yapilan',
    );
    const dugme = await screen.findByRole('button', {
      name: 'Yapay zekâ eylemleri: 2026 yılında yapılan ödemeler',
    });
    expect(oznitelik(dugme, 'data-ai-nesne')).toBe('odeme-yili:2026');
    expect(oznitelik(dugme, 'data-ai-eylemler')).toBe('sor rapor');
    expect(JSON.parse(oznitelik(dugme, 'data-ai-yasak') ?? '[]')).toEqual([
      { eylem: 'acikla', neden: 'Bu özetin adım adım açıklaması yok. Raporu açabilirsiniz.' },
    ]);
  });

  it('listenin altında kaynak etiketi ve asistanın kapsamı yazar', async () => {
    ornekRolSec('ortak');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('ortak'));
    await waitFor(() => expect(satirlar()).toHaveLength(1));
    const etiket = document.querySelector('[data-katalog="uretim-etiketi"]');
    expect(etiket).toHaveAttribute('data-uretim', VERI_URETIMI);
    expect(etiket).toHaveTextContent(
      VERI_URETIMI === 'ornek' ? 'Örnek veri' : 'Kurallar hesapladı',
    );
    expect(etiket).toHaveTextContent(/Veri zamanı: /);
    expect(etiket).not.toHaveTextContent('Yapay zekâ yazdı');
    // Kapsam çubuğu listeden sonra gelir. Böylece ilk ekranda cevap görünür.
    const kapsam = document.querySelector('[data-katalog="kapsam-cubugu"]');
    const liste = document.querySelector('[data-bolum="bekleyen"]');
    if (!kapsam || !liste) throw new Error('Kapsam çubuğu ve liste bekleniyordu');
    expect(liste.compareDocumentPosition(kapsam) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector('[data-katalog="sayfa-basligi"]')).not.toContainElement(
      kapsam as HTMLElement,
    );
  });

  it('seçim ve gün toplamı kayıt taşımaz, yalnız kaynağı taşır', async () => {
    ornekRolSec('sahip');
    sayfayiCiz(<OdemelerSayfasi adresKimligi="odemeler" />, rolOturumu('sahip'));
    await waitFor(() => expect(satirlar()).toHaveLength(12));
    const secim = document.querySelector('[data-katalog="sekme-grubu"]');
    expect(oznitelik(secim, 'data-ai-uretim')).toBe(VERI_URETIMI);
    expect(oznitelik(secim, 'data-ai-nesne')).toBeNull();
    const gunToplami = document.querySelector('[data-gun] header [data-katalog="tutar-cumlesi"]');
    expect(oznitelik(gunToplami, 'data-ai-uretim')).toBe(VERI_URETIMI);
    expect(oznitelik(gunToplami, 'data-ai-nesne')).toBeNull();
  });
});
