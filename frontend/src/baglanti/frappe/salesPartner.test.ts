import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const FRAPPE = 'https://sunucu.ornek.test';
const EKRAN = 'https://ekran.ornek.test';
type Giden = { adres: string; secenek: RequestInit; basliklar: Headers; govde: string };
let gidenler: Giden[];
let yanitlar: Array<() => Response>;

const json =
  (govde: unknown, durum = 200) =>
  () =>
    new Response(JSON.stringify(govde), { status: durum });

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_FRAPPE_ADRESI', FRAPPE);
  vi.stubEnv('VITE_FRAPPE_ISTEMCI', 'istemci');
  sessionStorage.setItem(
    'sp-frappe-belirtec',
    JSON.stringify({ erisim: 'ilk', yenileme: 'y', bitis: Date.now() + 3_600_000 }),
  );
  gidenler = [];
  yanitlar = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((adres: string, secenek: RequestInit = {}) => {
      if (adres.endsWith('get_token')) {
        return Promise.resolve(json({ access_token: 'yeni', expires_in: 3600 })());
      }
      const ham = secenek.body;
      gidenler.push({
        adres,
        secenek,
        basliklar: new Headers(secenek.headers),
        govde: ham instanceof ArrayBuffer ? new TextDecoder().decode(ham) : '',
      });
      const siradaki = yanitlar.shift();
      return siradaki ? Promise.resolve(siradaki()) : Promise.reject(new TypeError('ağ yok'));
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

const getirici = async () => (await import('./salesPartner')).salesPartnerGetirici;

describe('Sales Partner getiricisi', () => {
  it('adresi Frappe yöntemine çevirir, belirteci ekler ve çerez göndermez', async () => {
    yanitlar = [json({ adaylar: [] })];
    await (
      await getirici()
    )(new Request(`${EKRAN}/api/v1/crm/adaylar?durum=yeni&ara=a%26b`));
    expect(gidenler[0]?.adres).toBe(
      `${FRAPPE}/api/method/sales_partner_core.rest.yonlendir?yol=crm/adaylar&durum=yeni&ara=a%26b`,
    );
    expect(gidenler[0]?.basliklar.get('Authorization')).toBe('Bearer ilk');
    expect(gidenler[0]?.secenek.credentials).toBe('omit');
  });

  it('yazma isteğinin gövdesini korur, CSRF başlığını göndermez', async () => {
    yanitlar = [json({})];
    await (
      await getirici()
    )(
      new Request(`${EKRAN}/api/v1/crm/adaylar/A-1`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'X-Frappe-CSRF-Token': 'c' },
        body: '{"ad":"Ayşe"}',
      }),
    );
    expect(gidenler[0]?.secenek.method).toBe('PATCH');
    expect(gidenler[0]?.govde).toBe('{"ad":"Ayşe"}');
    expect(gidenler[0]?.basliklar.has('X-Frappe-CSRF-Token')).toBe(false);
    expect(gidenler[0]?.basliklar.get('Content-Type')).toBe('application/json');
  });

  it('401 gelirse belirteci bir kez yeniler ve aynı gövdeyi yeniden gönderir', async () => {
    yanitlar = [json({}, 401), json({ tamam: true })];
    const yanit = await (
      await getirici()
    )(new Request(`${EKRAN}/api/v1/crm/notlar`, { method: 'POST', body: '{"metin":"x"}' }));
    expect(yanit.ok).toBe(true);
    expect(gidenler.map((g) => g.basliklar.get('Authorization'))).toEqual([
      'Bearer ilk',
      'Bearer yeni',
    ]);
    expect(gidenler.map((g) => g.govde)).toEqual(['{"metin":"x"}', '{"metin":"x"}']);
  });

  it('ikinci 401 oturumu kapatır', async () => {
    yanitlar = [json({}, 401), json({}, 401)];
    const yanit = await (await getirici())(new Request(`${EKRAN}/api/v1/ozet`));
    expect(yanit.status).toBe(401);
    expect(sessionStorage.getItem('sp-frappe-belirtec')).toBeNull();
  });

  it('bağlantı koparsa yazmada sonucun belirsiz olduğunu söyler', async () => {
    const getir = await getirici();
    await expect(getir(new Request(`${EKRAN}/api/v1/ozet`))).rejects.toMatchObject({
      kod: 'baglanti-yok',
    });
    await expect(
      getir(new Request(`${EKRAN}/api/v1/crm/notlar`, { method: 'POST', body: '{}' })),
    ).rejects.toMatchObject({ kod: 'sonuc-belirsiz' });
    expect(gidenler).toHaveLength(2);
  });
});

describe('Sales Partner oturumu', () => {
  const oku = async () =>
    (await import('../oturum/uyarlayicilar/salesPartnerOturumu')).salesPartnerOturumu();

  it('rolü ve projeyi sunucudan alır', async () => {
    yanitlar = [
      json({
        kullanici: { ad: 'Ayşe', eposta: 'a@ornek.test' },
        roller: ['ortak'],
        aktif_rol: 'ortak',
        ortak_kodu: 'segika-01',
        proje: 'segika',
        csrf_belirteci: 'c',
      }),
    ];
    await expect(oku()).resolves.toMatchObject({ aktifRol: 'ortak', ortakKodu: 'segika-01' });
  });

  it('izni olmayan hesapta oturum vermez, sunucu hatasını olduğu gibi söyler', async () => {
    yanitlar = [json({ kod: 'profil-yok', mesaj: 'Profil yok.' }, 403)];
    await expect(oku()).resolves.toBeNull();
    yanitlar = [json({ kod: 'bakim', mesaj: 'Bakım var.' }, 503)];
    await expect(oku()).rejects.toMatchObject({ kod: 'bakim', durum: 503 });
  });
});

describe('Sales Partner kipinde açık bölümler', () => {
  it('destek yalnız ayarla açılır, asistan ve öteki bölümler açıktır', async () => {
    vi.stubEnv('VITE_ARKA_UC', 'sales-partner');
    let kip = await import('../kip');
    expect(
      ['asistan', 'bugun', 'hakedis-aylar', 'ag', 'crm-kullanicilar'].every(kip.adresEtkinMi),
    ).toBe(true);
    expect(kip.ASISTAN_ACIK).toBe(true);
    expect(['crm-destek', 'crm-destek-rapor'].some(kip.adresEtkinMi)).toBe(false);
    vi.resetModules();
    vi.stubEnv('VITE_DESTEK', 'acik');
    kip = await import('../kip');
    expect(kip.adresEtkinMi('crm-destek')).toBe(true);
  });

  it('hazır Frappe CRM sitesinde asistan kapalıdır', async () => {
    vi.stubEnv('VITE_ARKA_UC', 'frappe-crm');
    const kip = await import('../kip');
    expect([kip.ASISTAN_ACIK, kip.adresEtkinMi('asistan')]).toEqual([false, false]);
  });
});
