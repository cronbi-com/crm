/**
 * Kabul cümlesi: Kaydın sayfasında bütün kişiler görünür. Kişi eklenir, kartı açılır ve
 * not yazılacak kişi değişir.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { Blob as NodeBlobu, File as NodeDosyasi } from 'node:buffer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { istekleriSifirla } from '@/baglanti/api/mock/crmTekrar';
import { kartvizitCevabiSec } from '@/baglanti/api/mock/kartvizit';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yapayZekaSifirla } from '@/baglanti/api/mock/yapayZeka';
import { ornekOturum } from '@/test/sahteOturum';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { AdayIcerigi } from '../../adaylar/AdaySayfasi';
import { useAday } from '../../adaylar/useAday';

vi.mock('../../saha/fotograf', () => ({
  fotografiKucult: () =>
    Promise.resolve(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })),
}));

const KOD = 'ADY-0001';
const EGE = { ad: 'Ege Kartlı', unvan: 'Müdür', telefon: '+90 555 999 88 77' };
const TarayiciDosyasi = File;

function Sayfa() {
  const model = useAday(KOD);
  return model.aday ? (
    <AdayIcerigi model={model} aday={model.aday} siradakineGec={() => undefined} />
  ) : null;
}

const kisiGonder = (alanlar: { ad: string; unvan?: string; telefon?: string }) =>
  api.POST('/crm/kayit-kisileri', { body: { kayit_turu: 'aday', kayit_kodu: KOD, alanlar } });

const kisisizKart = () =>
  api.POST('/crm/ekler', {
    body: { kayit_turu: 'aday', kayit_kodu: KOD, dosya: '' },
    bodySerializer: () => {
      const form = new FormData();
      form.append('kayit_turu', 'aday');
      form.append('kayit_kodu', KOD);
      form.append('kartvizit', 'true');
      form.append('kart_kimligi', 'kisisiz-kart-1');
      form.append('kart_yuzu', 'on');
      form.append('dosya', new File([new Uint8Array([0xff, 0xd8, 0xff])], 'kart.jpg'));
      return form;
    },
  });

async function ac() {
  yonlendiriciIleCiz(<Sayfa />, { oturum: ornekOturum('ortak'), yol: `/crm/adaylar/${KOD}` });
  return screen.findByRole('region', { name: 'Kişiler' }, { timeout: 15_000 });
}
const satirlar = (bolum: HTMLElement) =>
  within(within(bolum).getByRole('list', { name: 'Kişiler' })).getAllByRole('listitem');
const pencere = (ad: string) => screen.findByRole('dialog', { name: ad });

beforeAll(async () => {
  sunucu.listen({ onUnhandledFrame: 'error' });
  const yerelFormData = (await new Response(new URLSearchParams('a=b')).formData()).constructor;
  vi.stubGlobal('FormData', yerelFormData);
  vi.stubGlobal('File', NodeDosyasi);
  vi.stubGlobal('Blob', NodeBlobu);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
beforeEach(() => ornekRolSec('ortak'));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  istekleriSifirla();
  yapayZekaSifirla();
  kartvizitCevabiSec();
  ornekRolSec('sahip');
});
afterAll(() => {
  sunucu.close();
  vi.unstubAllGlobals();
});

describe('kayıttaki kişiler', () => {
  it('kart çekilerek kişi eklenir, kartı onun satırında durur', async () => {
    kartvizitCevabiSec({
      ad: 'Ege',
      soyad: 'Kartlı',
      unvan: 'Müdür',
      telefonlar: ['+90 555 999 88 77'],
    });
    const k = userEvent.setup();
    const bolum = await ac();
    expect(satirlar(bolum)).toHaveLength(1);
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    const kamera = within(form).getByRole('button', { name: 'Kartın ön yüzünü çekin' });
    await k.upload(
      kamera.previousElementSibling as HTMLInputElement,
      new TarayiciDosyasi(['x'], 'kart.jpg', { type: 'image/jpeg' }),
    );
    await waitFor(() =>
      expect(within(form).getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Ege Kartlı'),
    );
    await new Promise((coz) => setTimeout(coz, 750));
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));

    await waitFor(() => expect(satirlar(bolum)).toHaveLength(2));
    expect(await within(bolum).findByText('Ege Kartlı eklendi.')).toBeInTheDocument();
    const ege = satirlar(bolum)[1] as HTMLElement;
    expect(within(ege).getByText('Müdür')).toBeInTheDocument();
    expect(within(ege).getByRole('link', { name: 'Arayın: Ege Kartlı' })).toHaveAttribute(
      'href',
      'tel:+905559998877',
    );
    expect(
      await within(ege).findByRole('button', { name: 'Ege Kartlı kartvizitini açın' }),
    ).toBeInTheDocument();
  });

  it('ad yazılmadan kaydedilmez, telefonsuz kişi eklenir', async () => {
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    const ad = within(form).getByRole('textbox', { name: 'Ad ve soyad' });
    expect(ad).toHaveFocus();
    expect(ad).toBeInvalid();
    await k.type(ad, 'Ece Telefonsuz{Enter}');
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    await waitFor(() => expect(satirlar(bolum)).toHaveLength(2));
    const ece = satirlar(bolum)[1] as HTMLElement;
    expect(within(ece).getByText('Telefon yok')).toBeInTheDocument();
    expect(within(ece).queryByRole('link', { name: /Arayın/ })).not.toBeInTheDocument();
  });

  it('kayıt olmazsa pencere ve yazılanlar durur, yeniden basınca tek kişi açılır', async () => {
    const anahtarlar: (string | null)[] = [];
    const k = userEvent.setup();
    const bolum = await ac();
    let ilk = true;
    sunucu.use(
      http.post('*/api/v1/crm/kayit-kisileri', ({ request }) => {
        anahtarlar.push(request.headers.get('Idempotency-Key'));
        if (!ilk) return undefined;
        ilk = false;
        return HttpResponse.json({ kod: 'hata', mesaj: 'Sunucu şu an meşgul.' }, { status: 503 });
      }),
    );
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await k.type(within(form).getByRole('textbox', { name: 'Ad ve soyad' }), 'Ege Kartlı');
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    expect(await within(form).findByText('Sunucu şu an meşgul.')).toBeInTheDocument();
    expect(within(form).getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Ege Kartlı');
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    await waitFor(() => expect(satirlar(bolum)).toHaveLength(2));
    expect(new Set(anahtarlar).size).toBe(1);
    expect(anahtarlar[0]).toBeTruthy();
  });

  it('kişisi yazılmamış kart söylenir, okunur ve kişi onayıyla yazılır', async () => {
    kartvizitCevabiSec({ ad: 'Ege', soyad: 'Kartlı', telefonlar: ['+90 555 999 88 77'] });
    await kisisizKart();
    const k = userEvent.setup();
    const bolum = await ac();
    expect(within(bolum).getByText('1 kişinin bilgisini kontrol edin.')).toBeInTheDocument();
    await k.click(within(bolum).getByRole('button', { name: 'Bu karttaki kişiyi yazın' }));
    const form = await pencere('Bu karttaki kişiyi yazın');
    await waitFor(() =>
      expect(within(form).getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('Ege Kartlı'),
    );
    expect(crmDeposu().kisiler.some((x) => x.ad === 'Ege Kartlı')).toBe(false);
    await new Promise((coz) => setTimeout(coz, 750));
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    await waitFor(() =>
      expect(within(bolum).queryByText(/bilgisini kontrol edin/)).not.toBeInTheDocument(),
    );
    // Fotoğraf yeniden gönderilmez.
    const kartlar = crmDeposu().ekler.filter(
      (e) => e.kayit_turu === 'aday' && e.kayit_kodu === KOD && e.kart,
    );
    expect(kartlar).toHaveLength(1);
    expect(
      await within(bolum).findByRole('button', { name: 'Ege Kartlı kartvizitini açın' }),
    ).toBeInTheDocument();
  });

  it('not yazılacak kişi değişir, iletişimi olmayan kişide önce sorulur', async () => {
    await kisiGonder(EGE);
    await kisiGonder({ ad: 'Ece Telefonsuz' });
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişiyi değiştirin' }));
    const form = await pencere('En çok kiminle konuştunuz?');
    await k.click(within(form).getByRole('button', { name: 'Bu kişiyle devam edin' }));
    expect(within(form).getByText('Bir kişi seçin.')).toBeInTheDocument();

    await k.click(within(form).getByRole('radio', { name: 'Ece Telefonsuz' }));
    await k.click(within(form).getByRole('button', { name: 'Bu kişiyle devam edin' }));
    expect(
      within(form).getByText('Ece Telefonsuz için telefon ya da e-posta yazın.'),
    ).toBeInTheDocument();
    await k.click(within(form).getByRole('radio', { name: 'Ege Kartlı' }));
    await k.click(within(form).getByRole('button', { name: 'Bu kişiyle devam edin' }));
    await waitFor(() => expect(satirlar(bolum)[0]).toHaveTextContent('Ege Kartlı'));
    expect(satirlar(bolum)).toHaveLength(3);
    expect(crmDeposu().adaylar.find((a) => a.kod === KOD)?.ad).toBe('Ege Kartlı');
  });

  it('yazamayan rol kişileri görür, ekleme ve değiştirme düğmesi görmez', async () => {
    await kisiGonder(EGE);
    sunucu.use(http.get('*/api/v1/crm/izinler', () => HttpResponse.json({}, { status: 500 })));
    const bolum = await ac();
    expect(satirlar(bolum)).toHaveLength(2);
    expect(within(bolum).queryByRole('button')).not.toBeInTheDocument();
  });
});
