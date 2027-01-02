/**
 * Kabul cümlesi: Kaydın sayfasında bütün kişiler görünür. Kişi eklenir, kartı açılır ve
 * not yazılacak kişi değişir.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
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
import { fotoOku, sahaDurumu, sahaSil } from '@/baglanti/saha';
import { sahaAc, sahaKapat, sekmeleriEsitle } from '@/baglanti/saha/depo';
import { ornekOturum } from '@/test/sahteOturum';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { AdayIcerigi } from '../../adaylar/AdayIcerigi';
import { useAday } from '../../adaylar/useAday';
import { kaynakSatiri } from '../../test/akis';

/** Fotoğrafın küçülmesi sürer. Test bitince bırakır. */
const kucultme = vi.hoisted(() => ({ bekle: Promise.resolve() }));
vi.mock('../../saha/fotograf', () => ({
  fotografiKucult: async () => {
    await kucultme.bekle;
    return new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
  },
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
  // Kişiler, adımın altındaki kaynak satırında durur.
  return kaynakSatiri('Kişiler ve kartvizitler');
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
  sahaSil();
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
      await within(ege).findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' }),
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

  const KISI = { proje: 'istoc', eposta: 'deneme@ornek.com' };
  const kartCek = async (k: ReturnType<typeof userEvent.setup>, form: HTMLElement) => {
    const kamera = within(form).getByRole('button', { name: 'Kartın ön yüzünü çekin' });
    await k.upload(
      kamera.previousElementSibling as HTMLInputElement,
      new TarayiciDosyasi(['x'], 'kart.jpg', { type: 'image/jpeg' }),
    );
    await within(form).findByRole('button', { name: 'Kartı açın' });
    await new Promise((coz) => setTimeout(coz, 750));
  };
  const cekilenFoto = () =>
    Object.values(sahaDurumu().kisiTaslaklari ?? {})[0]?.taslak.kisiler[0]?.yuzler.on?.foto ?? '';

  it('oturum kapanınca yazılan kişi ve kartı durur, aynı kişi kaldığı yerden sürdürür', async () => {
    kartvizitCevabiSec({ ad: 'Ege', soyad: 'Kartlı', telefonlar: ['+90 555 999 88 77'] });
    sahaAc(KISI);
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await kartCek(k, form);
    await k.type(within(form).getByRole('textbox', { name: 'Görevi' }), 'Satın alma');
    const foto = cekilenFoto();
    sunucu.use(
      http.post('*/api/v1/crm/kayit-kisileri', () =>
        HttpResponse.json({ kod: 'oturum', mesaj: 'Oturumunuz kapandı.' }, { status: 401 }),
      ),
    );
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    await within(form).findByText('Oturumunuz kapandı.');
    // Uygulamada oturum koruması ekranı kaldırır ve depoyu kapatır.
    cleanup();
    sahaKapat();
    expect(await fotoOku(foto)).not.toBeNull();
    sunucu.resetHandlers();

    sahaAc(KISI);
    const yeniBolum = await ac();
    expect(within(yeniBolum).getByText(/^Yarım kalan bir kişi var\./)).toBeInTheDocument();
    await k.click(within(yeniBolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const yeniForm = await pencere('Kişi ekleyin');
    expect(within(yeniForm).getByText('Yarım kalan kaydınız açıldı.')).toBeInTheDocument();
    expect(within(yeniForm).getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue(
      'Ege Kartlı',
    );
    expect(within(yeniForm).getByRole('textbox', { name: 'Görevi' })).toHaveValue('Satın alma');
    await k.click(within(yeniForm).getByRole('button', { name: 'Kişiyi kaydedin' }));
    await waitFor(() => expect(satirlar(yeniBolum)).toHaveLength(2));
    // Kayıt bitince cihazda ne yazı ne fotoğraf kalır.
    await waitFor(() => expect(sahaDurumu().kisiTaslaklari ?? {}).toEqual({}));
    expect(crmDeposu().ekler.filter((e) => e.kayit_kodu === KOD && e.kart)).toHaveLength(1);
    await waitFor(async () => expect(await fotoOku(foto)).toBeNull());
  });

  it('kişi vazgeçince önce sorulur, sonra yazı ve fotoğraf silinir', async () => {
    kartvizitCevabiSec({ ad: 'Ege', soyad: 'Kartlı', telefonlar: [] });
    sahaAc(KISI);
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    expect(within(form).queryByRole('button', { name: /silin$/ })).toBeNull();
    await kartCek(k, form);
    const foto = cekilenFoto();
    await k.click(within(form).getByRole('button', { name: 'Kartı silin' }));
    // Kişi hiçbir şey yazmadı. Soru yalnız kartı söyler.
    within(form).getByText('Kartın fotoğrafı ve karttan okunan bilgi silinir. Bunlar geri gelmez.');
    await k.click(within(form).getByRole('button', { name: 'Silmeyin' }));
    expect(await fotoOku(foto)).not.toBeNull();
    await k.click(within(form).getByRole('button', { name: 'Kartı silin' }));
    await k.click(within(form).getByRole('button', { name: 'Evet, silin' }));
    expect(await within(bolum).findByText('Kart silindi.')).toHaveFocus();
    expect(sahaDurumu().kisiTaslaklari ?? {}).toEqual({});
    await waitFor(async () => expect(await fotoOku(foto)).toBeNull());
    expect(satirlar(bolum)).toHaveLength(1);
  });

  it('yalnız yazı varsa silme sorusu fotoğraftan söz etmez', async () => {
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await k.type(within(form).getByRole('textbox', { name: 'Ad ve soyad' }), 'Ege');
    await k.click(within(form).getByRole('button', { name: 'Yazdıklarınızı silin' }));
    expect(within(form).getByText('Yazdıklarınız silinir. Bunlar geri gelmez.')).toBeVisible();
  });

  it('fotoğraf hazırlanırken kaydetme bekler, kayıt sürerken kart değişmez', async () => {
    sahaAc(KISI);
    const k = userEvent.setup();
    const bolum = await ac();
    let kucult: () => void = () => undefined;
    kucultme.bekle = new Promise<void>((coz) => {
      kucult = coz;
    });
    let birak: () => void = () => undefined;
    const bekle = new Promise<void>((coz) => {
      birak = coz;
    });
    let istek = 0;
    sunucu.use(
      http.post('*/api/v1/crm/kayit-kisileri', async () => {
        istek += 1;
        await bekle;
        return undefined;
      }),
    );
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    const ad = within(form).getByRole('textbox', { name: 'Ad ve soyad' });
    await k.type(ad, 'Ege Kartlı');
    const kaydet = within(form).getByRole('button', { name: 'Kişiyi kaydedin' });
    await k.upload(
      within(form).getByRole('button', { name: 'Kartın ön yüzünü çekin' })
        .previousElementSibling as HTMLInputElement,
      new TarayiciDosyasi(['x'], 'kart.jpg', { type: 'image/jpeg' }),
    );
    expect(within(form).getByText('Fotoğraf hazırlanıyor. Biraz bekleyin.')).toBeInTheDocument();
    expect(kaydet).toBeDisabled();
    await k.type(ad, '{Enter}');
    expect(istek).toBe(0);
    kucult();
    kucultme.bekle = Promise.resolve();
    const kartiAc = await within(form).findByRole('button', { name: 'Kartı açın' });
    await waitFor(() => expect(kaydet).toBeEnabled());
    await new Promise((coz) => setTimeout(coz, 750));
    await k.click(kaydet);
    await waitFor(() => expect(istek).toBe(1));
    // Kart açılır ama çekme ve silme düğmesi yoktur.
    await k.click(kartiAc);
    // jsdom'da antd bütün pencerelere aynı kimliği verir. Pencere başlığından bulunur.
    const kart = (await screen.findByText('Kart fotoğrafı')).closest<HTMLElement>('[role=dialog]');
    if (!kart) throw new Error('Kart penceresi açılmadı.');
    expect(within(kart).queryByRole('button', { name: /silin|çekin/i })).toBeNull();
    birak();
    await within(bolum).findByText('Ege Kartlı eklendi.');
    expect(crmDeposu().ekler.filter((e) => e.kayit_kodu === KOD && e.kart)).toHaveLength(1);
  });

  it('kart çekilmeden kaydedilirken çekme düğmesi kapalıdır', async () => {
    const k = userEvent.setup();
    const bolum = await ac();
    sunucu.use(http.post('*/api/v1/crm/kayit-kisileri', () => new Promise<undefined>(() => {})));
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await k.type(within(form).getByRole('textbox', { name: 'Ad ve soyad' }), 'Ege Kartlı');
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    await waitFor(() =>
      expect(within(form).getByRole('button', { name: 'Kartın ön yüzünü çekin' })).toBeDisabled(),
    );
    expect(within(form).getByRole('button', { name: 'Pencereyi kapatın' })).toBeDisabled();
  });

  it('öteki sekmede biten kişi bu sekmede de kapanır, geri yazılmaz', async () => {
    sahaAc(KISI);
    const birak = sekmeleriEsitle();
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await k.type(within(form).getByRole('textbox', { name: 'Ad ve soyad' }), 'Ege Kartlı');
    const depo = `sp:saha:${KISI.proje}:${KISI.eposta}`;
    const hali = JSON.parse(window.localStorage.getItem(depo) ?? '{}') as {
      kisiTaslaklari: Record<string, { istek: { kimlik: string } }>;
    };
    // İstek kimliği gönderilmeden önce taslakla birlikte durur. Öteki sekme de onu gönderir.
    expect(Object.values(hali.kisiTaslaklari)[0]?.istek.kimlik).toMatch(/^[A-Za-z0-9-]{8,80}$/);
    act(() => {
      window.localStorage.removeItem(depo);
      window.dispatchEvent(new StorageEvent('storage', { key: depo, newValue: null }));
    });
    expect(
      await within(bolum).findByText('Bu kişi öteki sekmede kaydedildi ya da silindi.'),
    ).toHaveFocus();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Kişi ekleyin' })).toBeNull());
    expect(window.localStorage.getItem(depo)).toBeNull();
    // Yeni kişi yeni bir kimlikle başlar.
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const yeni = await pencere('Kişi ekleyin');
    expect(within(yeni).getByRole('textbox', { name: 'Ad ve soyad' })).toHaveValue('');
    await k.type(within(yeni).getByRole('textbox', { name: 'Ad ve soyad' }), 'Ece');
    expect(window.localStorage.getItem(depo)).not.toContain(
      Object.values(hali.kisiTaslaklari)[0]?.istek.kimlik,
    );
    birak();
  });

  it('yanıt kaybolunca bilgi düzeltilirse aynı kişi düzelir, ikinci kişi açılmaz', async () => {
    const k = userEvent.setup();
    const bolum = await ac();
    const asil = globalThis.fetch;
    let kopar = true;
    const fetchTaklidi = vi.spyOn(globalThis, 'fetch').mockImplementation(async (istek, ayar) => {
      const yanit = await asil(istek, ayar);
      const adres = istek instanceof Request ? istek.url : String(istek);
      if (!kopar || !adres.includes('/crm/kayit-kisileri')) return yanit;
      kopar = false;
      throw new TypeError('Failed to fetch');
    });
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    const ad = within(form).getByRole('textbox', { name: 'Ad ve soyad' });
    await k.type(ad, 'Ege Kartlı');
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    expect(
      await within(form).findByText(
        'Yanıt gelmedi. Kişi kaydedilmiş olabilir. Yeniden kaydedin, ikinci kişi açılmaz.',
      ),
    ).toBeInTheDocument();
    await k.click(within(form).getByRole('button', { name: 'Yazdıklarınızı silin' }));
    expect(within(form).getByText(/^Kişi kaydedilmiş olabilir\./)).toBeInTheDocument();
    await k.click(within(form).getByRole('button', { name: 'Silmeyin' }));
    await k.type(ad, 'oğlu');
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    await within(bolum).findByText(/^Ege Kartlıoğlu (eklendi|kaydedildi)\.$/);
    expect(crmDeposu().kisiler.filter((x) => x.ad.startsWith('Ege Kartlı'))).toMatchObject([
      { ad: 'Ege Kartlıoğlu' },
    ]);
    fetchTaklidi.mockRestore();
  });

  it('kişi kaydolup fotoğraf gitmezse alanlar kilitlenir, ikinci kişi açılmaz', async () => {
    kartvizitCevabiSec({ ad: 'Ege', soyad: 'Kartlı', telefonlar: ['+90 555 999 88 77'] });
    sahaAc(KISI);
    let kisiIstegi = 0;
    let bozuk = true;
    sunucu.use(
      http.post('*/api/v1/crm/kayit-kisileri', () => {
        kisiIstegi += 1;
        return undefined;
      }),
      http.post('*/api/v1/crm/ekler', () =>
        bozuk ? HttpResponse.json({ kod: 'hata', mesaj: 'Olmadı.' }, { status: 503 }) : undefined,
      ),
    );
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await kartCek(k, form);
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    expect(
      await within(form).findByText(/^Kişi kaydedildi\. Fotoğraf gitmedi\./),
    ).toBeInTheDocument();
    const ad = within(form).getByRole('textbox', { name: 'Ad ve soyad' });
    await k.type(ad, ' Değişen');
    expect(ad).toHaveValue('Ege Kartlı');
    expect(ad).toHaveAttribute('readonly');
    expect(within(form).queryByRole('button', { name: 'Kişiyi kaydedin' })).toBeNull();

    // Oturum bu sırada kapanıp açılsa da kişi ikinci kez gönderilmez.
    cleanup();
    sahaKapat();
    sahaAc(KISI);
    const yeniBolum = await ac();
    await k.click(within(yeniBolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const yeniForm = await pencere('Kişi ekleyin');
    bozuk = false;
    await k.click(within(yeniForm).getByRole('button', { name: 'Fotoğrafı yeniden gönderin' }));
    await waitFor(() => expect(sahaDurumu().kisiTaslaklari ?? {}).toEqual({}));
    expect(kisiIstegi).toBe(1);
    expect(crmDeposu().kisiler.filter((x) => x.ad.startsWith('Ege Kartlı'))).toHaveLength(1);
    expect(crmDeposu().ekler.filter((e) => e.kayit_kodu === KOD && e.kart)).toHaveLength(1);
  });

  it('fotoğraf cihazda duruyorsa fotoğrafsız bitirmeden önce sorulur', async () => {
    kartvizitCevabiSec({ ad: 'Ege', soyad: 'Kartlı', telefonlar: ['+90 555 999 88 77'] });
    sahaAc(KISI);
    sunucu.use(
      http.post('*/api/v1/crm/ekler', () =>
        HttpResponse.json({ kod: 'hata', mesaj: 'Olmadı.' }, { status: 503 }),
      ),
    );
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await kartCek(k, form);
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    const bitir = await within(form).findByRole('button', { name: 'Fotoğrafsız bitirin' });
    await k.click(bitir);
    expect(
      await within(form).findByText(
        'Kartın fotoğrafı kayda gitmedi. Şimdi bitirirseniz fotoğraf silinir ve geri gelmez.',
      ),
    ).toBeInTheDocument();
    expect(sahaDurumu().kisiTaslaklari ?? {}).not.toEqual({});
    await k.click(within(form).getByRole('button', { name: 'Silmeyin' }));
    await k.click(within(form).getByRole('button', { name: 'Fotoğrafsız bitirin' }));
    await k.click(await within(form).findByRole('button', { name: 'Fotoğrafı silin' }));
    await waitFor(() => expect(sahaDurumu().kisiTaslaklari ?? {}).toEqual({}));
  });

  it('kişi zaten kayıtlıysa yazılmayan bilgiyi adıyla söyler ve kişiye götürür', async () => {
    const { data } = await kisiGonder(EGE);
    const k = userEvent.setup();
    const bolum = await ac();
    await k.click(within(bolum).getByRole('button', { name: 'Kişi ekleyin' }));
    const form = await pencere('Kişi ekleyin');
    await k.type(within(form).getByRole('textbox', { name: 'Ad ve soyad' }), EGE.ad);
    await k.type(within(form).getByRole('textbox', { name: 'Telefon' }), '5559998877');
    await k.type(within(form).getByRole('textbox', { name: 'Görevi' }), 'Satın alma');
    await k.click(within(form).getByRole('button', { name: 'Kişiyi kaydedin' }));
    expect(
      await within(bolum).findByText('Ege Kartlı zaten kayıtlıydı. Bu kayda bağlandı.'),
    ).toBeInTheDocument();
    expect(within(bolum).getByText('Görevi: Satın alma')).toBeInTheDocument();
    expect(within(bolum).queryByText(/^Telefon: /)).toBeNull();
    expect(
      within(bolum).getByRole('link', { name: 'Bilgiyi düzeltmek için kaydı açın' }),
    ).toHaveAttribute('href', `/crm/kisiler/${data?.kisi.kod ?? ''}`);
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
      await within(bolum).findByRole('button', { name: 'Kartviziti açın: Ege Kartlı' }),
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
    // Kalan tek düğme satırı açıp kapatır.
    expect(bolum.querySelectorAll('button:not([aria-expanded])')).toHaveLength(0);
  });
});
