import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  ORNEK_OTURUM_KAPALI_ANAHTARI,
  ORNEK_PAROLA,
  ornekKisiler,
  ornekOturumuSifirla,
} from './oturum';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import { ortakHaritasi } from './veri';

const KOK = 'http://localhost:3000';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  ornekOturumuSifirla();
  ornekRolSec('sahip');
  window.sessionStorage.clear();
  window.localStorage.clear();
});
afterAll(() => sunucu.close());

function girisYap(usr: string, pwd = ORNEK_PAROLA): Promise<Response> {
  return fetch(`${KOK}/api/method/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ usr, pwd }),
  });
}

async function oturumOku(): Promise<{ durum: number; govde: Record<string, unknown> | null }> {
  const yanit = await fetch(`${KOK}/api/v1/oturum`);
  const govde = (await yanit.json().catch(() => null)) as Record<string, unknown> | null;
  return { durum: yanit.status, govde };
}

describe('örnek kişiler', () => {
  it('lists the four staff roles, the network leader and one partner per partner type', () => {
    const kisiler = ornekKisiler();
    expect(kisiler.map((k) => k.kimlik)).toEqual([
      'sahip',
      'muhasebe',
      'operasyon',
      'destek',
      'ag-lideri',
      'ortak-cozum-ortagi',
      'ortak-kadrolu-uzman',
      'ortak-mevcut-musteri',
      'ortak-marka-elcisi',
    ]);
    const ortaklar = kisiler.filter((k) => k.rol === 'ortak');
    expect(ortaklar).toHaveLength(4);
    for (const kisi of ortaklar) {
      expect(kisi.ortakKodu).not.toBeNull();
      const ortak = ortakHaritasi.get(kisi.ortakKodu ?? '');
      expect(ortak?.tur).toBe(kisi.turKodu);
      expect(ortak?.eposta).toBe(kisi.eposta);
      expect(kisi.turAdi).toBe(ortak?.tur_adi);
    }
  });

  it('uses only test addresses, never real ones', () => {
    for (const kisi of ornekKisiler()) {
      expect(kisi.eposta).toMatch(/\.test$/);
    }
  });
});

describe('Frappe giriş uçları (örnek)', () => {
  it('logs in with a sample identity and answers like Frappe', async () => {
    const yanit = await girisYap('muhasebe@ornek.test');
    expect(yanit.status).toBe(200);
    expect(await yanit.json()).toMatchObject({ message: 'Logged In' });
    const { govde } = await oturumOku();
    expect(govde?.aktif_rol).toBe('muhasebe');
    expect(govde?.csrf_belirteci).toEqual(expect.any(String));
  });

  it('accepts the form-encoded body Frappe also accepts', async () => {
    const yanit = await fetch(`${KOK}/api/method/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ usr: 'operasyon@ornek.test', pwd: ORNEK_PAROLA }).toString(),
    });
    expect(yanit.status).toBe(200);
    expect((await oturumOku()).govde?.aktif_rol).toBe('operasyon');
  });

  it.each(['ortak-kadrolu-uzman', 'ortak-marka-elcisi', 'ortak-mevcut-musteri'])(
    'shows the app as the %s partner',
    async (kimlik) => {
      const kisi = ornekKisiler().find((k) => k.kimlik === kimlik);
      await girisYap(kisi?.eposta ?? '');
      const { govde } = await oturumOku();
      expect(govde?.aktif_rol).toBe('ortak');
      expect(govde?.ortak_kodu).toBe(kisi?.ortakKodu);
      const ozet = await fetch(`${KOK}/api/v1/profil`);
      expect(ozet.status).toBe(200);
    },
  );

  it('logs in as the network leader with both roles', async () => {
    const kisi = ornekKisiler().find((k) => k.kimlik === 'ag-lideri');
    await girisYap(kisi?.eposta ?? '');
    const { govde } = await oturumOku();
    expect(govde?.aktif_rol).toBe('ag-lideri');
    expect(govde?.roller).toEqual(['ag-lideri', 'ortak']);
  });

  it('answers 401 like Frappe for an unknown e-mail', async () => {
    const yanit = await girisYap('kimse@ornek.test');
    expect(yanit.status).toBe(401);
    expect(await yanit.json()).toMatchObject({ exc_type: 'AuthenticationError' });
  });

  it('answers 401 when the password is empty or wrong', async () => {
    expect((await girisYap('muhasebe@ornek.test', '')).status).toBe(401);
    expect((await girisYap('muhasebe@ornek.test', 'yanlis-parola')).status).toBe(401);
  });

  it('answers 429 for the sample "too many attempts" identity', async () => {
    expect((await girisYap('cok-deneme@ornek.test')).status).toBe(429);
  });

  it('logout needs the CSRF token, then closes the session', async () => {
    await girisYap('muhasebe@ornek.test');
    const { govde } = await oturumOku();

    const belirtecsiz = await fetch(`${KOK}/api/method/logout`, { method: 'POST' });
    expect(belirtecsiz.status).toBe(400);
    expect((await oturumOku()).durum).toBe(200);

    const cikis = await fetch(`${KOK}/api/method/logout`, {
      method: 'POST',
      headers: { 'X-Frappe-CSRF-Token': String(govde?.csrf_belirteci) },
    });
    expect(cikis.status).toBe(200);
    expect((await oturumOku()).durum).toBe(401);
    // Örnek oturum sekme yenilense de kapalı kalır.
    expect(window.sessionStorage.getItem(ORNEK_OTURUM_KAPALI_ANAHTARI)).toBe('1');
  });

  it('a new login clears the closed mark', async () => {
    window.sessionStorage.setItem(ORNEK_OTURUM_KAPALI_ANAHTARI, '1');
    await girisYap('muhasebe@ornek.test');
    expect(window.sessionStorage.getItem(ORNEK_OTURUM_KAPALI_ANAHTARI)).toBeNull();
  });
});
