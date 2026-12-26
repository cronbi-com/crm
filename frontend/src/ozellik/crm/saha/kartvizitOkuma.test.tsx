/**
 * Kabul cümlesi: Kişi kartın fotoğrafını çeker, boş alanlar dolar ve kaydetmeden önce görür.
 * Kişinin yazdığı alan değişmez. Okuma olmazsa elle giriş aynen sürer.
 */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { istekleriSifirla } from '@/baglanti/api/mock/crmTekrar';
import { KART_OKUNMADI, kartvizitCevabiSec } from '@/baglanti/api/mock/kartvizit';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yapayZekaDeposu, yapayZekaSifirla } from '@/baglanti/api/mock/yapayZeka';
import { sahaDurumu, sahaSil, useSahaEsitleme } from '@/baglanti/saha';
import { ornekOturum } from '@/test/sahteOturum';
import { yonlendiriciIleCiz } from '@/test/cizim';
import HizliKayitSayfasi from './HizliKayitSayfasi';

vi.mock('./fotograf', () => ({
  fotografiKucult: () =>
    Promise.resolve(new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' })),
}));

const UC = '*/api/v1/yapay-zeka/kartvizit';
const KART = {
  ad: 'Ege',
  soyad: 'Kartlı',
  unvan: 'Müdür',
  kurum: 'Kart Firması',
  telefonlar: ['+90 555 999 88 77'],
  eposta: 'ege@ornek.test',
  adres: 'İstoç 5. Ada',
  site: 'kart.ornek.test',
};
const istekler: unknown[] = [];

function Sayfa() {
  useSahaEsitleme();
  return <HizliKayitSayfasi />;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => ornekRolSec('ortak'));
afterEach(() => {
  sunucu.resetHandlers();
  sahaSil();
  oturumDurumunuSifirla();
  crmSifirla();
  istekleriSifirla();
  yapayZekaSifirla();
  kartvizitCevabiSec();
  ornekRolSec('sahip');
  istekler.length = 0;
  vi.restoreAllMocks();
});
afterAll(() => sunucu.close());

const alan = (ad: string) => screen.findByRole('textbox', { name: ad });
const dugme = (ad: string) => screen.findByRole('button', { name: ad });

async function karttaDur(e: { kapali?: boolean; eposta?: boolean } = {}) {
  const k = userEvent.setup();
  if (e.kapali) yapayZekaDeposu().etkin = false;
  yonlendiriciIleCiz(<Sayfa />, { oturum: ornekOturum('ortak'), yol: '/crm/hizli-kayit' });
  if (e.eposta) {
    await k.click(await dugme('Numara yok, e-posta yazın'));
    await k.type(await alan('E-posta adresi'), 'yeni@ornek.test');
  } else
    await k.type(await screen.findByRole('textbox', { name: /Telefon numarası/ }), '5550102030');
  await k.click(await dugme('Devam edin'));
  await alan('Ad ve soyad');
  if (!e.kapali) await screen.findByText(/yapay zekâ hizmetine gider/);
  return k;
}

async function fotografSec(k: ReturnType<typeof userEvent.setup>) {
  // Kişi önce düğmeye dokunur. İmleç o an açık alandan çıkar.
  await k.click(screen.getByRole('button', { name: /fotoğrafını çekin|Yeniden çekin/ }));
  const girdi = document.querySelector<HTMLInputElement>('input[type="file"]');
  await k.upload(girdi as HTMLInputElement, new File(['x'], 'kart.jpg', { type: 'image/jpeg' }));
}

/** Okuma isteği `birak` çağrılana kadar bekler. */
function beklet() {
  let birak: () => void = () => undefined;
  const bekle = new Promise<void>((coz) => (birak = coz));
  sunucu.use(
    http.post(UC, async () => {
      await bekle;
      return HttpResponse.json({
        ...KART_OKUNMADI,
        ...KART,
        okundu: true,
        uretim: 'model',
        uretim_nedeni: null,
      });
    }),
  );
  return () => birak();
}

describe('kartvizit okuma', () => {
  it('boş alanlar dolar, işaretlenir ve gizli alanlar açılır', async () => {
    kartvizitCevabiSec(KART);
    const k = await karttaDur();
    await fotografSec(k);
    await waitFor(async () => expect(await alan('Ad ve soyad')).toHaveValue('Ege Kartlı'));
    expect(await alan('Firma İsteğe bağlı')).toHaveValue('Kart Firması');
    expect(await alan('Görevi')).toHaveValue('Müdür');
    expect(await alan('E-posta')).toHaveValue('ege@ornek.test');
    expect(screen.getByText('Kart okundu. Dolan alanları kontrol edin.')).toBeInTheDocument();
    expect(screen.getAllByText('Karttan okundu.')).toHaveLength(4);
    expect(await alan('Ad ve soyad')).toHaveAccessibleDescription('Karttan okundu.');
    // İlk adımda yazılan numara karttaki numarayla değişmez. Okuma kayıt açmaz.
    expect(sahaDurumu().taslak?.telefon).toBe('+90 555 010 20 30');
    expect(sahaDurumu().isler).toEqual([]);

    // Kişi değeri düzeltince işaret kalkar.
    await k.type(await alan('Ad ve soyad'), 'oğlu');
    expect(screen.getAllByText('Karttan okundu.')).toHaveLength(3);
    // Alanlar yeni dolduysa ilk dokunuş sayılmaz. Kişi önce dolan alanları görür.
    await delay(750);
    await k.click(await dugme('Müşteriyi kaydedin'));
    expect(await screen.findByText('Ne konuştunuz?')).toBeInTheDocument();
    expect(crmDeposu().adaylar.at(-1)).toMatchObject({
      ad: 'Ege Kartlıoğlu',
      kurum_adi: 'Kart Firması',
      telefon: '+90 555 010 20 30',
    });
  });

  it('kapatılan alanlar karttan dolunca yeniden açılır', async () => {
    kartvizitCevabiSec(KART);
    const k = await karttaDur();
    await k.click(await dugme('Diğer bilgileri yazın'));
    await k.click(await dugme('Diğer bilgileri gizleyin'));
    await fotografSec(k);
    await waitFor(async () => expect(await alan('Görevi')).toHaveValue('Müdür'));
  });

  it('dolan alan görülmeden kayıt açılmaz', async () => {
    kartvizitCevabiSec(KART);
    const k = await karttaDur();
    await fotografSec(k);
    await waitFor(async () => expect(await alan('Ad ve soyad')).toHaveValue('Ege Kartlı'));
    (await dugme('Müşteriyi kaydedin')).click();
    expect(sahaDurumu().isler).toEqual([]);
  });

  it('okuma sürerken yazılan alan değişmez', async () => {
    const birak = beklet();
    const k = await karttaDur();
    await fotografSec(k);
    expect(await screen.findByText(/Kart okunuyor/)).toBeInTheDocument();
    await k.type(await alan('Ad ve soyad'), 'Benim Yazdığım');
    birak();
    await waitFor(async () => expect(await alan('Firma İsteğe bağlı')).toHaveValue('Kart Firması'));
    expect(await alan('Ad ve soyad')).toHaveValue('Benim Yazdığım');
  });

  it('imlecin durduğu boş alan, imleç çıkınca dolar', async () => {
    const birak = beklet();
    const k = await karttaDur();
    await fotografSec(k);
    await k.click(await alan('Ad ve soyad'));
    birak();
    await waitFor(async () => expect(await alan('Firma İsteğe bağlı')).toHaveValue('Kart Firması'));
    expect(await alan('Ad ve soyad')).toHaveValue('');
    await k.tab();
    expect(await alan('Ad ve soyad')).toHaveValue('Ege Kartlı');
  });

  it('kaydedilen forma geç gelen cevap yazılmaz', async () => {
    const birak = beklet();
    const k = await karttaDur();
    await fotografSec(k);
    await k.type(await alan('Ad ve soyad'), 'Benim Yazdığım');
    await k.click(await dugme('Müşteriyi kaydedin'));
    expect(await screen.findByText('Ne konuştunuz?')).toBeInTheDocument();
    birak();
    await delay(50);
    expect(sahaDurumu().taslak?.kart).toEqual({ ad: 'Benim Yazdığım' });
  });

  it('e-postayla başlayan kayıtta karttaki numara dolar', async () => {
    kartvizitCevabiSec(KART);
    const k = await karttaDur({ eposta: true });
    await fotografSec(k);
    expect(await screen.findByDisplayValue('555 999 88 77')).toBeInTheDocument();
    expect(sahaDurumu().taslak?.eposta).toBe('yeni@ornek.test');
  });

  it('uymayan alan boş kalır ve kontrol ister', async () => {
    kartvizitCevabiSec({ ...KART, eposta: '', kontrol: ['eposta'] });
    const k = await karttaDur();
    await fotografSec(k);
    await waitFor(async () => expect(await alan('Ad ve soyad')).toHaveValue('Ege Kartlı'));
    const eposta = await alan('E-posta');
    expect(eposta).toHaveValue('');
    expect(eposta).toHaveAccessibleDescription(/Kontrol edin/);
    await k.type(eposta, 'a');
    expect(screen.queryByText(/tam okunamadı/)).not.toBeInTheDocument();
  });

  it('adres ve internet adresi yalnız kişi isterse nota gider', async () => {
    kartvizitCevabiSec(KART);
    const k = await karttaDur();
    await fotografSec(k);
    await k.click(await dugme('Bunları nota ekleyin'));
    expect(screen.getByText(/Nota eklendi/)).toBeInTheDocument();
    expect(sahaDurumu().taslak?.notMetni).toBe('İstoç 5. Ada, kart.ornek.test');
  });

  it('örnek API kartı okumuş gibi yapmaz', async () => {
    const k = await karttaDur();
    await fotografSec(k);
    expect(await screen.findByText(/Örnek veride kart okunmaz/)).toBeInTheDocument();
    expect(await alan('Ad ve soyad')).toHaveValue('');
  });

  it.each([
    ['sunucu hatası', () => HttpResponse.json({ kod: 'x', mesaj: 'x' }, { status: 500 })],
    ['kopan bağlantı', () => HttpResponse.error()],
  ])('%s elle girişi durdurmaz', async (_ad, cevap) => {
    sunucu.use(http.post(UC, cevap));
    const k = await karttaDur();
    await fotografSec(k);
    expect(await screen.findByText('Kart okunamadı. Bilgileri elle yazın.')).toBeInTheDocument();
    await k.type(await alan('Ad ve soyad'), 'Elle Yazılan');
    await k.click(await dugme('Müşteriyi kaydedin'));
    expect(await screen.findByText('Ne konuştunuz?')).toBeInTheDocument();
  });

  it('istek sınırı dolunca sunucunun cümlesi görünür', async () => {
    const mesaj = 'Bu saat çok kart okuttunuz. Bilgileri elle yazın.';
    sunucu.use(
      http.post(UC, () => HttpResponse.json({ kod: 'cok-istek', mesaj }, { status: 429 })),
    );
    const k = await karttaDur();
    await fotografSec(k);
    expect(await screen.findByText(mesaj)).toBeInTheDocument();
  });

  it.each(['kapali', 'cevrimdisi'] as const)('%s iken fotoğraf gönderilmez', async (hal) => {
    sunucu.use(
      http.post(UC, () => {
        istekler.push(1);
        return HttpResponse.json(KART_OKUNMADI);
      }),
    );
    const k = await karttaDur({ kapali: hal === 'kapali' });
    if (hal === 'cevrimdisi') vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    else expect(screen.queryByText(/yapay zekâ/)).not.toBeInTheDocument();
    await fotografSec(k);
    const cumle = hal === 'kapali' ? /Kart okuma açık değil/ : /İnternet yok. Bilgileri elle/;
    expect(await screen.findByText(cumle)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Kartvizitin fotoğrafı' })).toBeInTheDocument();
    expect(istekler).toEqual([]);
  });

  it('kayıtlı müşteri seçilince çekilen kart o kayda gider', async () => {
    const kayitli = crmDeposu().adaylar.find((a) => a.sahip_kodu === 'istoc-cozum-05');
    if (kayitli) kayitli.eposta = 'tek-kayit@ornek.test';
    if (!kayitli?.eposta) throw new Error('e-postalı örnek aday yok');
    const k = await karttaDur({ kapali: true });
    await k.type(await alan('Ad ve soyad'), 'Başka Ad');
    await k.click(await dugme('Diğer bilgileri yazın'));
    await k.type(await alan('E-posta'), kayitli.eposta);
    await fotografSec(k);
    await screen.findByRole('img', { name: 'Kartvizitin fotoğrafı' });
    await k.click(await dugme('Müşteriyi kaydedin'));
    await k.click(await dugme('Bu kayda devam edin'));
    await screen.findByText('Ne konuştunuz?');
    const { isler, musteriler } = sahaDurumu();
    const foto = isler.find((i) => i.govde.tur === 'foto');
    expect(musteriler[foto?.musteri ?? '']?.kod).toBe(kayitli.kod);
    // Reddedilen ikinci kayıt sıradan çıkar, "kaydedilemedi" uyarısı kalmaz.
    expect(isler.some((i) => i.govde.tur === 'aday')).toBe(false);
  });
});
