/**
 * Kabul cümlesi: Kişi kartın fotoğrafını çeker, boş alanlar dolar ve kaydetmeden önce görür.
 * Kişinin yazdığı alan değişmez. Okuma olmazsa elle giriş aynen sürer.
 */
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse, delay } from 'msw';
import { Blob as NodeBlobu, File as NodeDosyasi } from 'node:buffer';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { istekleriSifirla } from '@/baglanti/api/mock/crmTekrar';
import { KART_OKUNMADI, kartvizitCevabiSec } from '@/baglanti/api/mock/kartvizit';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yapayZekaDeposu, yapayZekaSifirla } from '@/baglanti/api/mock/yapayZeka';
import { sahaDurumu, sahaSil, taslakYaz, useSahaEsitleme } from '@/baglanti/saha';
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

class NodeOkuyucusu {
  result: string | null = null;
  onload: (() => void) | null = null;
  readAsDataURL(veri: NodeBlobu) {
    void veri.arrayBuffer().then((baytlar) => {
      this.result = `data:${veri.type};base64,${Buffer.from(baytlar).toString('base64')}`;
      this.onload?.();
    });
  }
}

const TarayiciDosyasi = File;
beforeAll(async () => {
  sunucu.listen({ onUnhandledFrame: 'error' });
  // jsdom sınıflarını Node fetch çok parçalı gövdeye çeviremez. Node'un kendi sınıfları kullanılır.
  const yerelFormData = (await new Response(new URLSearchParams('a=b')).formData()).constructor;
  vi.stubGlobal('FormData', yerelFormData);
  vi.stubGlobal('File', NodeDosyasi);
  vi.stubGlobal('Blob', NodeBlobu);
  // jsdom okuyucusu Node'un `Blob` sınıfını tanımaz. Fotoğrafı aynı sınıfı bilen okuyucu okur.
  vi.stubGlobal('FileReader', NodeOkuyucusu);
});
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
afterAll(() => {
  sunucu.close();
  vi.unstubAllGlobals();
});

const alan = (ad: string) => screen.findByRole('textbox', { name: ad });
const dugme = (ad: string) => screen.findByRole('button', { name: ad });

type Kullanici = ReturnType<typeof userEvent.setup>;

function ac(kapali = false): Kullanici {
  if (kapali) yapayZekaDeposu().etkin = false;
  yonlendiriciIleCiz(<Sayfa />, { oturum: ornekOturum('ortak'), yol: '/crm/hizli-kayit' });
  return userEvent.setup();
}

/** Kişi düğmeye dokunur ve fotoğrafı çeker. */
async function cek(k: Kullanici, ad: string) {
  const basilan = await dugme(ad);
  await waitFor(() => expect(basilan).not.toHaveClass('ant-btn-loading'));
  await k.click(basilan);
  const girdi = basilan.previousElementSibling as HTMLInputElement;
  await k.upload(girdi, new TarayiciDosyasi(['x'], 'kart.jpg', { type: 'image/jpeg' }));
}

const ILK = 'Kartın ön yüzünü çekin';
const EKLE = 'Aynı firmadan kart ekleyin';

/** Tek kart çekilir ve bilgileri açılır. */
async function karttaDur(kapali = false) {
  const k = ac(kapali);
  if (!kapali) await screen.findByText(/yapay zekâ hizmetine gider/);
  await cek(k, ILK);
  await screen.findByRole('heading', { level: 2, name: 'Kartın arkası dolu mu?' });
  await k.click(await dugme('Bilgileri kontrol edin'));
  await alan('Ad ve soyad');
  return k;
}

/** Her okuma sıradaki kartı verir. */
function sirayla(kartlar: object[]) {
  let sira = 0;
  sunucu.use(
    http.post(UC, () =>
      HttpResponse.json({
        ...KART_OKUNMADI,
        okundu: true,
        uretim: 'model',
        uretim_nedeni: null,
        ...kartlar[Math.min(sira++, kartlar.length - 1)],
      }),
    ),
  );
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

const soru = (ad: string) => screen.findByRole('heading', { level: 2, name: ad });
const secenek = (ad: string | RegExp) => screen.findByRole('radio', { name: ad });

describe('tek kart', () => {
  it('alanlar dolar, işaretlenir ve kişi görmeden kayıt açılmaz', async () => {
    const birak = beklet();
    const k = await karttaDur();
    // Saat durur. Yavaş makinede de alanlar "yeni dolmuş" sayılır.
    const saat = vi.spyOn(performance, 'now').mockReturnValue(10_000);
    birak();
    await waitFor(async () => expect(await alan('Ad ve soyad')).toHaveValue('Ege Kartlı'));
    // Alanlar o anda doldu. Aynı anda gelen dokunuş sayılmaz.
    (await dugme('Müşteriyi kaydedin')).click();
    expect(sahaDurumu().isler).toEqual([]);
    expect(await alan('Ad ve soyad')).toHaveValue('Ege Kartlı');
    expect(await alan('Telefon')).toHaveValue('555 999 88 77');
    expect(await alan('Firma İsteğe bağlı')).toHaveValue('Kart Firması');
    expect(await alan('Görevi')).toHaveValue('Müdür');
    expect(await alan('E-posta')).toHaveValue('ege@ornek.test');
    expect(screen.getAllByText('Karttan okundu.')).toHaveLength(5);
    expect(await alan('Ad ve soyad')).toHaveAccessibleDescription('Karttan okundu.');

    // Kişi değeri düzeltince işaret kalkar.
    await k.type(await alan('Ad ve soyad'), 'oğlu');
    expect(screen.getAllByText('Karttan okundu.')).toHaveLength(4);
    saat.mockReturnValue(11_000);
    await k.click(await dugme('Müşteriyi kaydedin'));
    await soru('Ne konuştunuz?');
    const aday = crmDeposu().adaylar.at(-1);
    expect(aday).toMatchObject({
      ad: 'Ege Kartlıoğlu',
      kurum_adi: 'Kart Firması',
      telefon: '+90 555 999 88 77',
    });
    await waitFor(() =>
      expect(crmDeposu().ekler.at(-1)).toMatchObject({
        kayit_kodu: aday?.kod,
        kart: { yuz: 'on', ana: true },
      }),
    );
  });

  it('birden çok numarada cep seçili gelir, öteki numara tek dokunuşla seçilir', async () => {
    kartvizitCevabiSec({ ...KART, telefonlar: ['+90 212 555 01 02', '+90 555 999 88 77'] });
    const k = await karttaDur();
    await waitFor(async () => expect(await secenek('+90 555 999 88 77')).toBeChecked());
    await k.click(await secenek('+90 212 555 01 02'));
    expect(sahaDurumu().taslak?.kisiler[0]?.alanlar.telefon).toBe('+90 212 555 01 02');
  });

  it('okuma sürerken yazılan alan değişmez', async () => {
    const birak = beklet();
    const k = await karttaDur();
    expect(await screen.findByText('Kart okunuyor. İsterseniz siz yazın.')).toBeInTheDocument();
    await k.type(await alan('Ad ve soyad'), 'Benim Yazdığım');
    birak();
    await waitFor(async () => expect(await alan('Firma İsteğe bağlı')).toHaveValue('Kart Firması'));
    expect(await alan('Ad ve soyad')).toHaveValue('Benim Yazdığım');
  });

  it('imlecin durduğu boş alan, imleç çıkınca dolar', async () => {
    const birak = beklet();
    const k = await karttaDur();
    await k.click(await alan('Ad ve soyad'));
    birak();
    await waitFor(async () => expect(await alan('Firma İsteğe bağlı')).toHaveValue('Kart Firması'));
    expect(await alan('Ad ve soyad')).toHaveValue('');
    await k.tab();
    expect(await alan('Ad ve soyad')).toHaveValue('Ege Kartlı');
  });

  it('uymayan alan boş kalır ve kontrol ister', async () => {
    kartvizitCevabiSec({ ...KART, eposta: '', kontrol: ['eposta'] });
    const k = await karttaDur();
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
    await k.click(await dugme('Bunları nota ekleyin'));
    expect(screen.getByText(/Nota eklendi/)).toBeInTheDocument();
    expect(sahaDurumu().taslak?.notMetni).toBe('İstoç 5. Ada, kart.ornek.test');
  });

  it('telefon ve e-posta yoksa kaydetmeden önce sorulur', async () => {
    kartvizitCevabiSec({ ad: 'Ege', soyad: 'Kartlı' });
    const k = await karttaDur();
    await waitFor(async () => expect(await alan('Ad ve soyad')).toHaveValue('Ege Kartlı'));
    await k.click(await dugme('Devam edin'));
    expect(screen.getByText('Ege Kartlı için telefon ya da e-posta yazın.')).toBeInTheDocument();
    expect(await alan('Telefon')).toHaveFocus();
    expect(sahaDurumu().isler).toEqual([]);
  });

  it.each([
    ['sunucu hatası', () => HttpResponse.json({ kod: 'x', mesaj: 'x' }, { status: 500 })],
    ['kopan bağlantı', () => HttpResponse.error()],
  ])('%s elle girişi durdurmaz', async (_ad, cevap) => {
    sunucu.use(http.post(UC, cevap));
    const k = await karttaDur();
    expect(await screen.findByText('Kart okunamadı. Bilgileri siz yazın.')).toBeInTheDocument();
    await k.type(await alan('Ad ve soyad'), 'Elle Yazılan');
    await k.type(await alan('Telefon'), '5559998877');
    await k.click(await dugme('Müşteriyi kaydedin'));
    await soru('Ne konuştunuz?');
  });

  it('istek sınırı dolunca sunucunun cümlesi görünür', async () => {
    const mesaj = 'Bu saat çok kart okuttunuz. Bilgileri elle yazın.';
    sunucu.use(
      http.post(UC, () => HttpResponse.json({ kod: 'cok-istek', mesaj }, { status: 429 })),
    );
    await karttaDur();
    expect(await screen.findByText(mesaj)).toBeInTheDocument();
  });

  it('bulanık kart bir kez yeniden çekilir, sonra kişi yazar', async () => {
    kartvizitCevabiSec({});
    const k = ac();
    await cek(k, ILK);
    expect(await screen.findByText('Yazılar okunmuyor.')).toBeInTheDocument();
    await cek(k, 'Yeniden çekin');
    expect(await screen.findByText('Yazılar okunmuyor. Bilgileri siz yazın.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yeniden çekin' })).not.toBeInTheDocument();
  });

  it('fotoğrafta birden çok kart varsa kartlar tek tek istenir', async () => {
    kartvizitCevabiSec({ cok_kart: true });
    const k = ac();
    await cek(k, ILK);
    expect(
      await screen.findByText('Bu fotoğrafta birden çok kart var. Kartları tek tek çekin.'),
    ).toBeInTheDocument();
  });

  it.each(['kapali', 'cevrimdisi'] as const)('%s iken fotoğraf gönderilmez', async (hal) => {
    sunucu.use(
      http.post(UC, () => {
        istekler.push(1);
        return HttpResponse.json(KART_OKUNMADI);
      }),
    );
    const k = ac(hal === 'kapali');
    await dugme(ILK);
    if (hal === 'cevrimdisi') vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await cek(k, ILK);
    const cumle =
      hal === 'kapali'
        ? 'Kart okuma açık değil. Bilgileri siz yazın.'
        : 'İnternet yok. Kartlar bu telefonda saklandı.';
    expect(await screen.findByText(cumle)).toBeInTheDocument();
    expect(istekler).toEqual([]);
  });

  it('kayıtlı müşteri seçilince çekilen kart o kayda gider', async () => {
    const kayitli = crmDeposu().adaylar.find((a) => a.sahip_kodu === 'istoc-cozum-05');
    if (!kayitli) throw new Error('örnek aday yok');
    kayitli.eposta = 'tek-kayit@ornek.test';
    kartvizitCevabiSec({ ad: 'Başka', soyad: 'Ad', eposta: kayitli.eposta });
    const k = await karttaDur();
    await waitFor(async () => expect(await alan('Ad ve soyad')).toHaveValue('Başka Ad'));
    await delay(750);
    await k.click(await dugme('Müşteriyi kaydedin'));
    await k.click(await dugme('Bu kayda devam edin'));
    await soru('Ne konuştunuz?');
    const { isler, musteriler } = sahaDurumu();
    const foto = isler.find((i) => i.govde.tur === 'foto');
    expect(musteriler[foto?.musteri ?? '']?.kod).toBe(kayitli.kod);
    // Reddedilen ikinci kayıt sıradan çıkar, "kaydedilemedi" uyarısı kalmaz.
    expect(isler.some((i) => i.govde.tur === 'aday')).toBe(false);
  });
});

describe('birden çok kart', () => {
  const UC_KART = [
    { ad: 'Ege', soyad: 'Kartlı', kurum: 'Örnek Mobilya', telefonlar: ['+90 555 010 20 31'] },
    {
      ad: 'Ece',
      soyad: 'Örnek',
      kurum: 'ÖRNEK MOBİLYA LTD. ŞTİ.',
      telefonlar: ['+90 555 010 20 32'],
    },
    { ad: 'Deniz', soyad: 'Örnek', kurum: 'Örnek Mobilya', eposta: 'deniz@ornek.test' },
  ];
  async function ucKart(kartlar: object[]) {
    sirayla(kartlar);
    const k = ac();
    await cek(k, ILK);
    await soru('Kartın arkası dolu mu?');
    await waitFor(() => expect(sahaDurumu().taslak?.kisiler[0]?.yuzler.on?.islendi).toBe(true));
    for (const sayi of [2, 3]) {
      await cek(k, EKLE);
      await soru(`${sayi} kart çektiniz`);
      await waitFor(() =>
        expect(sahaDurumu().taslak?.kisiler[sayi - 1]?.yuzler.on?.okuma).toBe('okundu'),
      );
    }
    await k.click(await dugme('Bilgileri kontrol edin'));
    return k;
  }

  it('üç kart tek müşteri ve üç kişi olur, sonra kişi değiştirilir', async () => {
    const k = await ucKart(UC_KART);
    await soru('3 kişinin bilgisi doğru mu?');
    expect(screen.getByText('Telefon yok')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem').map((s) => s.dataset.kisi)).toEqual(
      sahaDurumu().taslak?.kisiler.map((x) => x.kimlik),
    );
    await delay(750);
    // Öteki kişide eksik telefon engel olmaz.
    await k.click(await dugme('Devam edin'));
    await soru('En çok kiminle konuştunuz?');
    for (const r of screen.getAllByRole('radio')) expect(r).not.toBeChecked();
    await k.click(await dugme('3 kişiyi kaydedin'));
    expect(screen.getByText('Bir kişi seçin.')).toBeInTheDocument();
    await k.click(await secenek('Ece Örnek'));
    const { adaylar } = crmDeposu();
    const once = adaylar.length;
    await k.click(await dugme('3 kişiyi kaydedin'));
    await soru('Ne konuştunuz?');
    expect(screen.getByText('3 kişi kaydedildi.')).toBeInTheDocument();
    expect(screen.getByText('Ece Örnek için')).toBeInTheDocument();
    await waitFor(() => expect(sahaDurumu().isler.every((i) => i.durum === 'bitti')).toBe(true));
    expect(adaylar).toHaveLength(once + 1);
    const kod = adaylar.at(-1)?.kod;
    expect(adaylar.at(-1)).toMatchObject({ ad: 'Ece Örnek', kurum_adi: 'Örnek Mobilya' });
    expect(crmDeposu().ekler.filter((e) => e.kayit_kodu === kod)).toHaveLength(3);

    await k.click(await dugme('Kişiyi değiştirin'));
    expect(await secenek('Ece Örnek')).toBeChecked();
    await k.click(await secenek('Deniz Örnek'));
    await k.click(await dugme('Bu kişiyle devam edin'));
    expect(await screen.findByText('Deniz Örnek için')).toBeInTheDocument();
    await waitFor(() => expect(adaylar.at(-1)?.ad).toBe('Deniz Örnek'));
    expect(adaylar).toHaveLength(once + 1);
  });

  it('gönderilmiş kişinin bilgisi değişirse düzeltme aynı kişiye yazılır', async () => {
    const k = await ucKart(UC_KART);
    await soru('3 kişinin bilgisi doğru mu?');
    await delay(750);
    await k.click(await dugme('Devam edin'));
    await k.click(await secenek('Ece Örnek'));
    await k.click(await dugme('3 kişiyi kaydedin'));
    await soru('Ne konuştunuz?');
    await waitFor(() => expect(sahaDurumu().isler.every((i) => i.durum === 'bitti')).toBe(true));
    const { kisiler } = crmDeposu();
    const once = kisiler.length;
    expect(kisiler.find((x) => x.ad === 'Deniz Örnek')).toBeDefined();

    // Kullanıcı kontrol ekranına döner ve öteki kişinin görevini yazar.
    const deniz = sahaDurumu().taslak?.kisiler.find((x) => x.alanlar.ad === 'Deniz Örnek');
    const son = sahaDurumu().taslak;
    if (!son || !deniz) throw new Error('Kişi taslakta yok.');
    await k.click(await dugme('Geri dönün'));
    const taslak = sahaDurumu().taslak ?? son;
    act(() =>
      taslakYaz({
        ...taslak,
        kisiler: taslak.kisiler.map((x) =>
          x.kimlik === deniz.kimlik ? { ...x, alanlar: { ...x.alanlar, unvan: 'Usta' } } : x,
        ),
      }),
    );
    await k.click(await dugme('Devam edin'));
    await k.click(await secenek('Ece Örnek'));
    await k.click(await dugme('Bu kişiyle devam edin'));
    await soru('Ne konuştunuz?');
    await waitFor(() =>
      expect(kisiler.find((x) => x.ad === 'Deniz Örnek')).toMatchObject({ unvan: 'Usta' }),
    );
    expect(kisiler).toHaveLength(once);
  });

  it('ayrı firmalar ayrı müşteri olur, sıradaki firma özette yazar', async () => {
    const [bir, iki] = UC_KART;
    const k = await ucKart([bir ?? {}, iki ?? {}, { ...UC_KART[2], kurum: 'Başka Firma' }]);
    await soru('Kartlar 2 ayrı firmadan.');
    await k.click(await dugme('Ayrı ayrı kaydedin'));
    await soru('2 kişinin bilgisi doğru mu?');
    await delay(750);
    await k.click(await dugme('Doğru, devam edin'));
    await k.click(await secenek('Ege Kartlı'));
    await k.click(await dugme('2 kişiyi kaydedin'));
    await soru('Ne konuştunuz?');
    await k.click(await dugme('Randevu yok, bitirin'));
    expect(await screen.findByText('Sıradaki firma: Başka Firma (1 kaldı)')).toBeInTheDocument();
    await k.click(await dugme('Sıradaki firmaya geçin'));
    expect(await alan('Ad ve soyad')).toHaveValue('Deniz Örnek');
    expect(await alan('Firma İsteğe bağlı')).toHaveValue('Başka Firma');
  });

  it('aynı kişinin iki kartı tek soruyla birleşir', async () => {
    const [bir] = UC_KART;
    const k = await ucKart([bir ?? {}, { ...bir, eposta: 'ege@ornek.test' }, UC_KART[1] ?? {}]);
    await soru('Bu iki fotoğraf aynı kişinin mi?');
    await k.click(await dugme('Evet, aynı kişi'));
    await soru('2 kişinin bilgisi doğru mu?');
    expect(sahaDurumu().taslak?.kisiler[0]).toMatchObject({
      alanlar: { ad: 'Ege Kartlı', eposta: 'ege@ornek.test' },
      yuzler: { arka: { deneme: 1 } },
    });
  });

  it('kart okunmadıysa kişi resimden seçilir, yalnız onun bilgisi istenir', async () => {
    const k = ac(true);
    await cek(k, ILK);
    await soru('Kartın arkası dolu mu?');
    await cek(k, EKLE);
    await soru('2 kart çektiniz');
    await k.click(await dugme('Bilgileri kontrol edin'));
    await soru('En çok kiminle konuştunuz?');
    await k.click(await secenek('2. kart'));
    await k.click(await dugme('Devam edin'));
    await soru('Bu kişinin adını ve numarasını yazın');
    await k.type(await alan('Ad ve soyad'), 'Ece Örnek');
    await k.type(await alan('Telefon'), '5550102032');
    await k.click(await dugme('Devam edin'));
    await soru('Ne konuştunuz?');
    const kod = crmDeposu().adaylar.at(-1)?.kod;
    await waitFor(() =>
      expect(crmDeposu().ekler.filter((e) => e.kayit_kodu === kod)).toHaveLength(2),
    );
  });
});
