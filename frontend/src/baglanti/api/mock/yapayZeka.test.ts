// @vitest-environment node
/**
 * Kabul cümlesi: Örnek API yapay zekâ ayarlarında sunucu gibi davranır. Ayarları yalnız sistem
 * yöneticisi görür ve değiştirir. Anahtarın değeri hiçbir yanıtta dönmez ve depoda tutulmaz.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { oturumDurumunuSifirla, oturumuKapat } from './oturumDurumu';
import { ornekRolSec, ORNEK_ROLLER } from './oturumSecimi';
import { ornekSistemYoneticisiSec } from './oturumYoneticiSecimi';
import { sunucu } from './sunucu';
import { yapayZekaDeposu, yapayZekaSifirla } from './yapayZeka';

const api = istemciOlustur('http://localhost/api/v1');
/** Örnek değer. Gerçek bir anahtar değildir. */
const ORNEK_DEGER = 'ornek-deger-abcd-9876';

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const ayarlar = async () => {
  const { data } = await api.GET('/yapay-zeka/ayarlar');
  if (!data) throw new Error('Ayarlar boş geldi.');
  return data;
};

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  yapayZekaSifirla();
  ornekRolSec('sahip');
  ornekSistemYoneticisiSec(false);
});
afterAll(() => sunucu.close());

describe('yapay zekâ ayarları: yetki', () => {
  it.each(ORNEK_ROLLER)(
    '%s rolü sistem yöneticisi değilse 403 ve sunucunun cümlesini alır',
    async (rol) => {
      ornekRolSec(rol);
      const hata = await hataAl(api.GET('/yapay-zeka/ayarlar'));
      expect(hata.durum).toBe(403);
      expect(hata.kod).toBe('yetki-yok');
      expect(hata.mesaj).toBe('Bu ekranı yalnız sistem yöneticisi açabilir.');
    },
  );

  it('sistem yöneticisi olmayan kullanıcı hiçbir ayar ucunu çağıramaz', async () => {
    const istekler = [
      api.PATCH('/yapay-zeka/ayarlar', { body: { etkin: false } }),
      api.POST('/yapay-zeka/saglayicilar', { body: { kod: 'mistral' } }),
      api.PUT('/yapay-zeka/saglayicilar/sira', {
        body: { sira: ['openai', 'anthropic', 'gemini'] },
      }),
      api.PATCH('/yapay-zeka/saglayicilar/{kod}', {
        params: { path: { kod: 'openai' } },
        body: { etkin: false },
      }),
      api.DELETE('/yapay-zeka/saglayicilar/{kod}', { params: { path: { kod: 'openai' } } }),
      api.POST('/yapay-zeka/saglayicilar/{kod}/anahtarlar', {
        params: { path: { kod: 'openai' } },
        body: { etiket: 'Yeni', api_key: ORNEK_DEGER },
      }),
      api.PATCH('/yapay-zeka/anahtarlar/{kimlik}', {
        params: { path: { kimlik: 'yz-0a1b2c3d4e5f' } },
        body: { etkin: false },
      }),
      api.DELETE('/yapay-zeka/anahtarlar/{kimlik}', {
        params: { path: { kimlik: 'yz-0a1b2c3d4e5f' } },
      }),
      api.POST('/yapay-zeka/anahtarlar/{kimlik}/dene', {
        params: { path: { kimlik: 'yz-0a1b2c3d4e5f' } },
      }),
      api.GET('/yapay-zeka/kullanim'),
      api.GET('/yapay-zeka/gecisler'),
    ];
    for (const istek of istekler) expect((await hataAl(istek)).durum).toBe(403);
    // Reddedilen istek hiçbir şeyi değiştirmedi.
    ornekSistemYoneticisiSec(true);
    const veri = await ayarlar();
    expect(veri.etkin).toBe(true);
    expect(veri.saglayicilar.map((s) => s.kod)).toEqual(['anthropic', 'openai', 'gemini']);
  });

  it('oturum kapalıysa 401 döner', async () => {
    ornekSistemYoneticisiSec(true);
    oturumuKapat();
    expect((await hataAl(api.GET('/yapay-zeka/ayarlar'))).durum).toBe(401);
    expect((await hataAl(api.GET('/yapay-zeka/durum'))).durum).toBe(401);
  });

  it('durum ucunu oturumu açık her rol okur', async () => {
    ornekRolSec('ortak');
    const { data, response } = await api.GET('/yapay-zeka/durum');
    expect(data).toEqual({ kullanilabilir: true, kod: null, cumle: 'Yapay zekâ kullanıma hazır.' });
    expect(response.headers.get('X-Ornek-Veri')).toBe('1');
  });
});

describe('yapay zekâ ayarları: sistem yöneticisi', () => {
  it('üç sağlayıcıyı sırayla, birincili ve her durumdan bir anahtarı görür', async () => {
    ornekSistemYoneticisiSec(true);
    const veri = await ayarlar();
    expect(veri.durum_cumlesi).toBe('Yapay zekâ kullanıma hazır.');
    expect(veri.saglayicilar.map((s) => [s.kod, s.sira, s.birincil])).toEqual([
      ['anthropic', 1, true],
      ['openai', 2, false],
      ['gemini', 3, false],
    ]);
    const cumleler = Object.fromEntries(
      veri.saglayicilar.flatMap((s) => s.anahtarlar).map((a) => [a.etiket, a.durum_cumlesi]),
    );
    expect(cumleler).toEqual({
      'Frappe ekranındaki anahtar': 'Bu anahtar kullanıma hazır.',
      'Ana anahtar': 'Bu anahtar kullanıma hazır.',
      'Yedek anahtar':
        'Bu anahtar kısa süreli sınıra takıldı. Sistem anahtarı 18 Kasım 2026 Çarşamba günü saat 14.05 yeniden dener.',
      'Ekip anahtarı':
        'Bu anahtarın kotası bitti. Sistem anahtarı 1 Aralık 2026 Salı günü yeniden dener.',
      'Eski anahtar': 'Sağlayıcı bu anahtarı kabul etmedi. Anahtarı yenileyin ya da silin.',
      'Deneme anahtarı': 'Bu anahtar kapalı. Sistem bu anahtarı kullanmaz.',
      'Ön ödemeli anahtar':
        'Bu anahtarın kotası ya da bakiyesi bitti. Hesabı doldurun, sonra anahtarı yeniden açın.',
    });
    const frappe = veri.saglayicilar[0]?.anahtarlar[0];
    expect(frappe).toMatchObject({ kimlik: 'flow:anthropic', kaynak: 'frappe-flow' });
    expect(veri.saglayicilar[0]?.kaynaklar).toEqual(['kendi', 'frappe-flow']);
    expect(veri.saglayicilar[0]?.hazir_anahtar_sayisi).toBe(2);
    expect(veri.eklenebilir_saglayicilar.map((s) => s.kod)).toEqual([
      'openrouter',
      'xai',
      'groq',
      'deepseek',
      'mistral',
      'cerebras',
      'azure',
    ]);
    expect(veri.eklenebilir_saglayicilar.filter((s) => s.adres_gerekli).map((s) => s.kod)).toEqual([
      'azure',
    ]);
  });

  it('anahtarın değerini hiçbir yanıtta dönmez ve depoda tutmaz', async () => {
    ornekSistemYoneticisiSec(true);
    const { data: eklenen, response } = await api.POST(
      '/yapay-zeka/saglayicilar/{kod}/anahtarlar',
      {
        params: { path: { kod: 'openai' } },
        body: { etiket: 'Yeni anahtar', api_key: ORNEK_DEGER },
      },
    );
    expect(response.status).toBe(201);
    expect(eklenen).toMatchObject({ etiket: 'Yeni anahtar', son_dort: '9876', durum: 'hazir' });
    const { data: yenilenen } = await api.PATCH('/yapay-zeka/anahtarlar/{kimlik}', {
      params: { path: { kimlik: eklenen?.kimlik ?? '' } },
      body: { api_key: `${ORNEK_DEGER}-5432` },
    });
    expect(yenilenen?.son_dort).toBe('5432');
    const hepsi = JSON.stringify([eklenen, yenilenen, await ayarlar(), yapayZekaDeposu()]);
    expect(hepsi).not.toContain(ORNEK_DEGER);
    expect(hepsi).not.toContain('api_key');
  });

  it('geçersiz değeri ve aynı etiketi sunucunun cümlesiyle reddeder', async () => {
    ornekSistemYoneticisiSec(true);
    const ekle = (body: { etiket: string; api_key: string }) =>
      hataAl(
        api.POST('/yapay-zeka/saglayicilar/{kod}/anahtarlar', {
          params: { path: { kod: 'openai' } },
          body,
        }),
      );
    expect(await ekle({ etiket: 'Kısa', api_key: 'kisa' })).toMatchObject({
      durum: 400,
      kod: 'anahtar-gecersiz',
      mesaj: 'Anahtar boşluksuz olmalı ve 8 ile 500 harf arasında olmalı.',
    });
    expect(await ekle({ etiket: ' ', api_key: ORNEK_DEGER })).toMatchObject({
      durum: 400,
      kod: 'etiket-gecersiz',
    });
    expect(await ekle({ etiket: 'Ekip anahtarı', api_key: ORNEK_DEGER })).toMatchObject({
      durum: 409,
      kod: 'etiket-var',
      mesaj: 'Bu sağlayıcıda aynı etiketle başka bir anahtar var.',
    });
  });

  it('bilinen sağlayıcıya ilk anahtar eklenince sağlayıcı kendiliğinden eklenir', async () => {
    ornekSistemYoneticisiSec(true);
    await api.POST('/yapay-zeka/saglayicilar/{kod}/anahtarlar', {
      params: { path: { kod: 'mistral' } },
      body: { etiket: 'İlk anahtar', api_key: ORNEK_DEGER },
    });
    const veri = await ayarlar();
    expect(veri.saglayicilar.at(-1)).toMatchObject({ kod: 'mistral', ad: 'Mistral', sira: 4 });
    const bilinmeyen = await hataAl(
      api.POST('/yapay-zeka/saglayicilar/{kod}/anahtarlar', {
        params: { path: { kod: 'bilinmeyen' } },
        body: { etiket: 'İlk anahtar', api_key: ORNEK_DEGER },
      }),
    );
    expect(bilinmeyen).toMatchObject({ durum: 404, kod: 'saglayici-yok' });
  });

  it('sırayı yazar ve ilk açık sağlayıcıyı birincil yapar', async () => {
    ornekSistemYoneticisiSec(true);
    const { data } = await api.PUT('/yapay-zeka/saglayicilar/sira', {
      body: { sira: ['gemini', 'anthropic', 'openai'] },
    });
    expect(data?.saglayicilar.map((s) => [s.kod, s.birincil])).toEqual([
      ['gemini', true],
      ['anthropic', false],
      ['openai', false],
    ]);
    const { data: kapali } = await api.PATCH('/yapay-zeka/saglayicilar/{kod}', {
      params: { path: { kod: 'gemini' } },
      body: { etkin: false },
    });
    expect(kapali?.saglayicilar.find((s) => s.birincil)?.kod).toBe('anthropic');
    const eksik = await hataAl(
      api.PUT('/yapay-zeka/saglayicilar/sira', { body: { sira: ['gemini', 'anthropic'] } }),
    );
    expect(eksik).toMatchObject({
      durum: 400,
      kod: 'sira-gecersiz',
      mesaj: 'Sıra listesi bütün sağlayıcıları birer kez taşımalı.',
    });
  });

  it('Frappe ekranındaki anahtarı değiştirmez ve silmez, yalnız yeniden açar', async () => {
    ornekSistemYoneticisiSec(true);
    const yol = { params: { path: { kimlik: 'flow:anthropic' } } };
    const cumle =
      "Bu anahtar Frappe ekranında yönetilir. Değişikliği Frappe'nin sağlayıcı ekranında yapın.";
    for (const body of [{ etkin: false }, { api_key: ORNEK_DEGER }, { etiket: 'Başka' }]) {
      const ret = await hataAl(api.PATCH('/yapay-zeka/anahtarlar/{kimlik}', { ...yol, body }));
      expect(ret).toMatchObject({ durum: 409, kod: 'frappe-anahtari', mesaj: cumle });
    }
    const silme = await hataAl(api.DELETE('/yapay-zeka/anahtarlar/{kimlik}', yol));
    expect(silme).toMatchObject({ durum: 409, kod: 'frappe-anahtari', mesaj: cumle });
    const { data } = await api.PATCH('/yapay-zeka/anahtarlar/{kimlik}', {
      ...yol,
      body: { yeniden_ac: true },
    });
    expect(data).toMatchObject({ kimlik: 'flow:anthropic', durum: 'hazir' });
  });

  it('tükenen anahtarı yeniden açar ve dener', async () => {
    ornekSistemYoneticisiSec(true);
    const yol = { params: { path: { kimlik: 'yz-2c3d4e5f6a7b' } } };
    const { data: once } = await api.POST('/yapay-zeka/anahtarlar/{kimlik}/dene', yol);
    expect(once).toMatchObject({
      tamam: false,
      sinif: 'kota-bitti',
      cumle: 'Anahtarın kotası ya da bakiyesi bitti.',
    });
    const { data: acilan } = await api.PATCH('/yapay-zeka/anahtarlar/{kimlik}', {
      ...yol,
      body: { yeniden_ac: true },
    });
    expect(acilan).toMatchObject({
      durum: 'hazir',
      durum_cumlesi: 'Bu anahtar kullanıma hazır.',
      son_hata_cumlesi: null,
    });
    const { data: sonra } = await api.POST('/yapay-zeka/anahtarlar/{kimlik}/dene', yol);
    expect(sonra).toMatchObject({
      tamam: true,
      sinif: null,
      cumle: 'Anahtar çalışıyor. Sağlayıcı deneme isteğini yanıtladı.',
      model: 'gpt-6-luna',
    });
  });

  it('anahtarı olan sağlayıcıyı silmez, anahtarsız sağlayıcıyı siler', async () => {
    ornekSistemYoneticisiSec(true);
    const yol = { params: { path: { kod: 'gemini' } } };
    const ret = await hataAl(api.DELETE('/yapay-zeka/saglayicilar/{kod}', yol));
    expect(ret).toMatchObject({
      durum: 409,
      kod: 'anahtar-var',
      mesaj: 'Bu sağlayıcının anahtarları var. Önce anahtarları silin.',
    });
    for (const kimlik of ['yz-4e5f6a7b8c9d', 'yz-5f6a7b8c9d0e']) {
      const { response } = await api.DELETE('/yapay-zeka/anahtarlar/{kimlik}', {
        params: { path: { kimlik } },
      });
      expect(response.status).toBe(204);
    }
    expect((await api.DELETE('/yapay-zeka/saglayicilar/{kod}', yol)).response.status).toBe(204);
    const veri = await ayarlar();
    expect(veri.saglayicilar.map((s) => s.kod)).toEqual(['anthropic', 'openai']);
    expect(veri.eklenebilir_saglayicilar.map((s) => s.kod)).toContain('gemini');
  });

  it('ana şalteri ve günlük sınırları değiştirir, yanlış sınırı reddeder', async () => {
    ornekSistemYoneticisiSec(true);
    const { data } = await api.PATCH('/yapay-zeka/ayarlar', {
      body: { etkin: false, gunluk_kullanici_siniri: 40 },
    });
    expect(data).toMatchObject({
      etkin: false,
      gunluk_kullanici_siniri: 40,
      kullanilabilir: false,
      durum_kodu: 'kapali',
      durum_cumlesi: 'Bu sitede yapay zekâ kapalı.',
    });
    const ret = await hataAl(
      api.PATCH('/yapay-zeka/ayarlar', { body: { gunluk_proje_siniri: 1_000_001 } }),
    );
    expect(ret).toMatchObject({
      durum: 400,
      kod: 'sinir-gecersiz',
      mesaj: 'Günlük sınır 0 ile 1000000 arasında bir tam sayı olmalı. 0 sınırı kaldırır.',
    });
  });

  it('hazır anahtar kalmayınca ve sağlayıcı kalmayınca doğru cümleyi yazar', async () => {
    ornekSistemYoneticisiSec(true);
    const depo = yapayZekaDeposu();
    for (const anahtar of depo.anahtarlar) anahtar.durum = 'gecersiz';
    expect(await ayarlar()).toMatchObject({
      kullanilabilir: false,
      durum_kodu: 'hepsi-kullanilamaz',
      durum_cumlesi: 'Yapay zekâ şu anda kullanılamıyor.',
    });
    depo.saglayicilar = [];
    depo.anahtarlar = [];
    const bos = await ayarlar();
    expect(bos).toMatchObject({
      durum_kodu: 'ayar-yok',
      durum_cumlesi: 'Bu sitede yapay zekâ henüz bağlanmadı.',
      saglayicilar: [],
    });
    expect(bos.eklenebilir_saglayicilar).toHaveLength(10);
  });

  it('adresi gereken sağlayıcıyı adressiz eklemez', async () => {
    ornekSistemYoneticisiSec(true);
    const ret = await hataAl(api.POST('/yapay-zeka/saglayicilar', { body: { kod: 'azure' } }));
    expect(ret).toMatchObject({
      durum: 400,
      kod: 'saglayici-gecersiz',
      mesaj: 'Sağlayıcının adresi `https://` ile başlamalı.',
    });
    const { data, response } = await api.POST('/yapay-zeka/saglayicilar', {
      body: { kod: 'azure', taban_adres: 'https://ornek.openai.azure.com/openai/v1' },
    });
    expect(response.status).toBe(201);
    expect(data?.saglayicilar.at(-1)).toMatchObject({ kod: 'azure', ad: 'Azure (Microsoft)' });
    const ikinci = await hataAl(api.POST('/yapay-zeka/saglayicilar', { body: { kod: 'openai' } }));
    expect(ikinci).toMatchObject({ durum: 409, kod: 'saglayici-var' });
  });

  it('kullanım özetini ve geçişleri cümleleriyle verir', async () => {
    ornekSistemYoneticisiSec(true);
    const { data: kullanim } = await api.GET('/yapay-zeka/kullanim', {
      params: { query: { gun_sayisi: 7 } },
    });
    expect(kullanim).toMatchObject({
      gun_sayisi: 7,
      baslangic: '2026-11-12',
      toplam: { istek: 63, yanitlanan: 59 },
      cumle: 'Son 7 günde 63 deneme yapıldı.',
    });
    const { data: birGun } = await api.GET('/yapay-zeka/kullanim', {
      params: { query: { gun_sayisi: 1 } },
    });
    expect(birGun?.cumle).toBe('Son 1 günde 44 deneme yapıldı.');
    const { data: gecisler } = await api.GET('/yapay-zeka/gecisler');
    expect(gecisler).toMatchObject({ toplam: 3, sayfa: 1, sayfa_boyutu: 50 });
    expect(gecisler?.gecisler?.map((g) => g.cumle)).toEqual([
      'Anahtar kısa süreli sınıra takıldı. İstek “Yedek anahtar” (Claude (Anthropic)) anahtarından “Ana anahtar” (Claude (Anthropic)) anahtarına geçti.',
      'Sağlayıcı anahtarı kabul etmedi. “Eski anahtar” (ChatGPT (OpenAI)) anahtarından sonra hazır anahtar kalmadı.',
      'Anahtarın kotası ya da bakiyesi bitti. İstek “Ekip anahtarı” (ChatGPT (OpenAI)) anahtarından “Eski anahtar” (ChatGPT (OpenAI)) anahtarına geçti.',
    ]);
    const depo = yapayZekaDeposu();
    depo.kullanim = [];
    depo.gecisler = [];
    expect((await api.GET('/yapay-zeka/kullanim')).data).toMatchObject({
      kalemler: [],
      cumle: 'Bu günlerde yapay zekâ isteği yok.',
    });
    expect((await api.GET('/yapay-zeka/gecisler')).data).toMatchObject({ toplam: 0, gecisler: [] });
  });
});
