import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { KonumPortu } from './ortak';

const FRAPPE = 'https://crm.ornek.test';
let simdi: string;
let gidilen: string | null;
let profil: Record<string, unknown>;
let istekler: Array<{ yol: string; govde: string }>;
const konum: KonumPortu = {
  adres: () => simdi,
  git: (adres) => {
    gidilen = adres;
  },
  adresiDegistir: (yol) => {
    simdi = new URL(yol, simdi).href;
  },
};
const json = (govde: unknown, durum = 200) =>
  new Response(JSON.stringify(govde), { status: durum });

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv('VITE_FRAPPE_ADRESI', FRAPPE);
  vi.stubEnv('VITE_FRAPPE_ISTEMCI', 'istemci');
  simdi = 'https://ekran.ornek.test/giris';
  gidilen = null;
  istekler = [];
  profil = { email: 'a@ornek.test', name: 'Ayşe', roles: ['Sales User'] };
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn((girdi: RequestInfo | URL, secenek?: RequestInit) => {
      const yol = new URL(String(girdi)).pathname.split('.').at(-1) ?? '';
      istekler.push({ yol, govde: String(secenek?.body ?? '') });
      if (yol === 'get_token') {
        return Promise.resolve(json({ access_token: 'e', refresh_token: 'y', expires_in: 3600 }));
      }
      return Promise.resolve(json(yol === 'openid_profile' ? profil : {}));
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

const kur = async () => (await import('./frappeOAuth')).frappeOAuthUyarlayicisi(konum);

async function girisiBaslat() {
  sessionStorage.setItem('sp-donus-adresi', '/crm/firsatlar?gorunum=pano');
  void (await kur()).girisYap({ eposta: '', parola: '' });
  await vi.waitFor(() => expect(gidilen).not.toBeNull());
  return new URL(String(gidilen));
}

describe('Frappe OAuth girişi', () => {
  it('PKCE ile gider, kodu bir kez kullanır ve kalınan sayfaya döner', async () => {
    const yetki = await girisiBaslat();
    expect(yetki.origin).toBe(FRAPPE);
    expect(yetki.search).toContain('scope=all%20openid');
    expect(yetki.searchParams.get('code_challenge_method')).toBe('S256');
    expect(yetki.searchParams.get('redirect_uri')).toBe('https://ekran.ornek.test/giris');
    simdi = `https://ekran.ornek.test/giris?code=k&state=${yetki.searchParams.get('state') ?? ''}`;
    const oturum = await (await kur()).mevcutOturum();
    expect(oturum).toMatchObject({ aktifRol: 'operasyon', proje: 'segika' });
    expect(simdi).toBe('https://ekran.ornek.test/crm/firsatlar?gorunum=pano');
    expect(istekler[0]?.govde).toContain('code_verifier=');
  });

  it('durum bilgisi uymayan dönüşü kabul etmez', async () => {
    await girisiBaslat();
    simdi = 'https://ekran.ornek.test/giris?code=k&state=yanlis';
    await expect((await kur()).mevcutOturum()).rejects.toThrow('Giriş doğrulanamadı');
    expect(istekler).toEqual([]);
    expect(simdi).toBe('https://ekran.ornek.test/giris');
  });

  it('CRM rolü olmayan hesabı almaz ve belirteci iptal eder', async () => {
    profil = { ...profil, roles: ['Employee'] };
    const yetki = await girisiBaslat();
    simdi = `https://ekran.ornek.test/giris?code=k&state=${yetki.searchParams.get('state') ?? ''}`;
    await expect((await kur()).mevcutOturum()).rejects.toThrow('CRM izni yok');
    expect(istekler.at(-1)?.yol).toBe('revoke_token');
    expect(sessionStorage.getItem('sp-frappe-belirtec')).toBeNull();
  });

  it('belirteç yoksa oturum kapalıdır', async () => {
    await expect((await kur()).mevcutOturum()).resolves.toBeNull();
    expect(istekler).toEqual([]);
  });
});
