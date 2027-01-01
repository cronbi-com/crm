/**
 * Kabul cümlesi: Tek dokunuş kartvizitin fotoğrafını uygulamanın içinde açar.
 * Pencere kapanınca fotoğraf bellekten silinir.
 */
import { onlineManager } from '@tanstack/react-query';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Sema } from '@/baglanti/api';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekOturum } from '@/test/sahteOturum';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { SatirKartDugmesi } from './KartDugmesi';
import { yakinlastirmaKur } from './yakinlastirma';

const istenen: string[] = [];
/** Uçtan gelen üç bayt. Resim bu adresle görünür, `blob:` adresini panelin güvenlik kuralı açmaz. */
const RESIM = 'data:image/jpeg;base64,/9j/';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  ornekRolSec('ortak');
  istenen.length = 0;
  sunucu.use(
    http.get('*/api/v1/crm/ekler/:kod', ({ params }) => {
      istenen.push(String(params.kod));
      return HttpResponse.arrayBuffer(new Uint8Array([0xff, 0xd8, 0xff]).buffer);
    }),
  );
});
afterEach(() => {
  onlineManager.setOnline(true);
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
  vi.restoreAllMocks();
});
afterAll(() => sunucu.close());

const kart = (kimlik: string, ad: string | null, ...yuzler: string[]): Sema<'CrmKartvizit'> => ({
  kimlik,
  kisi: ad ? { kod: null, ad, ana: false } : null,
  yuzler: yuzler.map((kod, sira) => ({ kod, yuz: sira === 0 ? 'on' : 'arka' })),
});
const ciz = (...kartlar: Sema<'CrmKartvizit'>[]) =>
  yonlendiriciIleCiz(
    <>
      <SatirKartDugmesi kod="ADY-1" ad="Ege Kartlı" kartlar={kartlar} />
      <SatirKartDugmesi kod="ADY-2" ad="Deniz Kartsız" kartlar={[]} />
    </>,
    { oturum: ornekOturum('ortak'), yol: '/crm/adaylar' },
  );

describe('kartvizit penceresi', () => {
  it('fotoğraf yalnız dokununca istenir, kapanınca bellekten silinir', async () => {
    const k = userEvent.setup();
    ciz(kart('bir', 'Ege Kartlı', 'EKL-1'));
    const dugme = await screen.findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(istenen).toEqual([]);

    await k.click(dugme);
    const resim = await screen.findByRole('img', { name: 'Ege Kartlı kartının ön yüzü' });
    expect(resim).toHaveAttribute('src', RESIM);
    expect(istenen).toEqual(['EKL-1']);

    await k.click(screen.getByRole('button', { name: 'Listeye dönün' }));
    await waitFor(() => expect(document.querySelector('img')).toBeNull());
    // Odağın düğmeye dönmesi tarayıcıda denenir (`testler/e2e/kartlar.spec.ts`).
    // Test ortamı kapanma hareketinin bitişini bildirmez.
  });

  it('ön ve arka yüz arasında geçilir, öteki kişinin kartı da açılır', async () => {
    const k = userEvent.setup();
    ciz(kart('bir', 'Ege Kartlı', 'EKL-1', 'EKL-2'), kart('iki', 'Ece Kartlı', 'EKL-3'));
    await k.click(await screen.findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' }));
    await screen.findByRole('img', { name: 'Ege Kartlı kartının ön yüzü' });
    await k.click(screen.getByRole('button', { name: 'Arka yüze bakın' }));
    await screen.findByRole('img', { name: 'Ege Kartlı kartının arka yüzü' });
    await k.click(screen.getByRole('button', { name: 'Kartviziti açın: Ece Kartlı' }));
    await screen.findByRole('img', { name: 'Ece Kartlı kartının ön yüzü' });
    // Yalnız okuyan kişiye olmayan yüz önerilmez.
    expect(screen.queryByRole('button', { name: 'Arka yüze bakın' })).not.toBeInTheDocument();
    await waitFor(() => expect(istenen).toEqual(['EKL-1', 'EKL-2', 'EKL-3']));
  });

  it('fotoğraf çizilemezse kırık resim yerine nedeni yazar', async () => {
    const k = userEvent.setup();
    ciz(kart('bir', 'Ege Kartlı', 'EKL-1'));
    await k.click(await screen.findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' }));
    fireEvent.error(await screen.findByRole('img', { name: 'Ege Kartlı kartının ön yüzü' }));
    expect(await screen.findByText('Fotoğraf açılamadı.')).toBeInTheDocument();
    expect(document.querySelector('img')).toBeNull();
  });

  it('yeniden gelen fotoğraf da açılmazsa sonucu yazar ve sağlam fotoğrafı açar', async () => {
    const k = userEvent.setup();
    ciz(kart('bir', 'Ege Kartlı', 'EKL-1'));
    await k.click(await screen.findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' }));
    const getir = () => screen.findByRole('img', { name: 'Ege Kartlı kartının ön yüzü' });
    const dene = () => k.click(screen.getByRole('button', { name: 'Tekrar deneyin' }));
    fireEvent.error(await getir());
    await dene();
    fireEvent.error(await getir());
    expect(await screen.findByText('Fotoğraf 2. denemede de açılamadı.')).toBeInTheDocument();
    await dene();
    expect(await getir()).toHaveAttribute('src', RESIM);
    expect(istenen).toEqual(['EKL-1', 'EKL-1', 'EKL-1']);
  });

  it('deneme bilgisi başka bir karta taşınmaz', async () => {
    const k = userEvent.setup();
    ciz(kart('bir', 'Ege Kartlı', 'EKL-1'), kart('iki', 'Ece Kartlı', 'EKL-2'));
    const ac = async (ad: string) => {
      await k.click(await screen.findByRole('button', { name: `Kartviziti açın: ${ad}` }));
      return screen.findByRole('img', { name: `${ad} kartının ön yüzü` });
    };
    fireEvent.error(await ac('Ege Kartlı'));
    await k.click(await screen.findByRole('button', { name: 'Tekrar deneyin' }));
    fireEvent.error(await screen.findByRole('img', { name: 'Ege Kartlı kartının ön yüzü' }));
    expect(await screen.findByText('Fotoğraf 2. denemede de açılamadı.')).toBeInTheDocument();
    fireEvent.error(await ac('Ece Kartlı'));
    expect(await screen.findByText('Fotoğraf açılamadı.')).toBeInTheDocument();
  });

  it('sunucu fotoğrafı vermezse nedeni yazar', async () => {
    sunucu.use(
      http.get('*/api/v1/crm/ekler/:kod', () =>
        HttpResponse.json({ kod: 'bulunamadi', mesaj: 'Dosya bulunamadı.' }, { status: 404 }),
      ),
    );
    const k = userEvent.setup();
    ciz(kart('bir', 'Ege Kartlı', 'EKL-1'));
    await k.click(await screen.findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' }));
    expect(await screen.findByText('Fotoğraf açılamadı.')).toBeInTheDocument();
    expect(screen.getByText('Dosya bulunamadı.')).toBeInTheDocument();
  });

  it('internet yokken uyarı çıkar, bağlantı gelince yeniden denenir ve fotoğraf açılır', async () => {
    const k = userEvent.setup();
    ciz(kart('bir', 'Ege Kartlı', 'EKL-1'));
    const ac = await screen.findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' });
    onlineManager.setOnline(false);
    await k.click(ac);
    expect(await screen.findByText('Fotoğraf açılamadı.')).toBeInTheDocument();
    expect(screen.getByText('İnternet yok. Bağlantı gelince yeniden deneyin.')).toBeInTheDocument();
    expect(screen.queryByText('Fotoğraf açılıyor.')).not.toBeInTheDocument();
    expect(istenen).toEqual([]);

    // Bağlantı hâlâ yokken basılan düğme sonucu söyler, ekran takılı kalmaz.
    await k.click(screen.getByRole('button', { name: 'Tekrar deneyin' }));
    expect(await screen.findByText('Fotoğraf 2. denemede de açılamadı.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tekrar deneyin' })).toBeEnabled();

    onlineManager.setOnline(true);
    await k.click(screen.getByRole('button', { name: 'Tekrar deneyin' }));
    expect(await screen.findByRole('img', { name: 'Ege Kartlı kartının ön yüzü' })).toHaveAttribute(
      'src',
      RESIM,
    );
  });

  it('bozuk fotoğraf internetsizken yeniden denenirse neden değişir, istek bir kez gider', async () => {
    const k = userEvent.setup();
    ciz(kart('bir', 'Ege Kartlı', 'EKL-1'));
    await k.click(await screen.findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' }));
    fireEvent.error(await screen.findByRole('img', { name: 'Ege Kartlı kartının ön yüzü' }));
    const tekrar = () => screen.findByRole('button', { name: 'Tekrar deneyin' });
    await tekrar();
    onlineManager.setOnline(false);
    await k.click(await tekrar());
    expect(
      await screen.findByText('İnternet yok. Bağlantı gelince yeniden deneyin.'),
    ).toBeInTheDocument();
    await k.click(await tekrar());
    expect(istenen).toHaveLength(1);

    onlineManager.setOnline(true);
    fireEvent.error(await screen.findByRole('img', { name: 'Ege Kartlı kartının ön yüzü' }));
    // Her dokunuş bir denemedir: ilk açılış ve iki dokunuş.
    expect(await screen.findByText('Fotoğraf 3. denemede de açılamadı.')).toBeInTheDocument();
    expect(istenen).toHaveLength(2);
  });
});

describe('yakınlaştırma', () => {
  const dokun = (sahne: HTMLElement, tur: string, ...x: number[]) => {
    const olay = new Event(tur, { cancelable: true });
    Object.assign(olay, { touches: x.map((clientX) => ({ clientX, clientY: 0 })) });
    sahne.dispatchEvent(olay);
    return olay.defaultPrevented;
  };

  it('iki parmak büyütür, tek parmak kaydırmaya bırakılır, sınırlar aşılmaz', () => {
    const sahne = document.createElement('div');
    const bildir = vi.fn();
    const kol = yakinlastirmaKur(sahne, bildir);
    dokun(sahne, 'touchstart', 0);
    expect(dokun(sahne, 'touchmove', 40)).toBe(false);
    dokun(sahne, 'touchstart', 0, 100);
    expect(dokun(sahne, 'touchmove', 0, 200)).toBe(true);
    expect(bildir).toHaveBeenLastCalledWith(2);
    kol.olcekle(50);
    expect(bildir).toHaveBeenLastCalledWith(5);
    kol.degistir({ clientX: 0, clientY: 0 });
    expect(bildir).toHaveBeenLastCalledWith(1);
    kol.birak();
    dokun(sahne, 'touchstart', 0, 100);
    dokun(sahne, 'touchmove', 0, 200);
    expect(bildir).toHaveBeenCalledTimes(3);
  });
});
