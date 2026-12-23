import { afterEach, describe, expect, it, vi } from 'vitest';
import { donusAdresiniAl } from '../donusAdresi';
import { GIRIS_HATA_KODLARI } from '../girisHatalari';
import { OturumHatasi, OTURUM_HATA_KODLARI } from '../port';
import { frappeOturumUyarlayicisi } from './frappeSession';

const telOturum = {
  kullanici: { ad: 'Ayşe Yılmaz', eposta: 'ayse@ornek.test' },
  roller: ['ortak'],
  aktif_rol: 'ortak',
  ortak_kodu: 'ORT-001',
  proje: 'istoc',
  csrf_belirteci: 'bellek-belirteci',
};

function yanit(durum: number, govde?: unknown): Response {
  return new Response(govde === undefined ? null : JSON.stringify(govde), {
    status: durum,
    headers: govde === undefined ? {} : { 'Content-Type': 'application/json' },
  });
}

type CagriKaydi = { adres: string; secenek: RequestInit | undefined };

function sahteFetch(...yanitlar: Response[]): { fetchFn: typeof fetch; cagrilar: CagriKaydi[] } {
  const cagrilar: CagriKaydi[] = [];
  const fetchFn = vi.fn((girdi: RequestInfo | URL, secenek?: RequestInit) => {
    cagrilar.push({ adres: String(girdi), secenek });
    const siradaki = yanitlar.shift();
    if (!siradaki) throw new Error('Beklenmeyen istek');
    return Promise.resolve(siradaki);
  }) as unknown as typeof fetch;
  return { fetchFn, cagrilar };
}

function basliklar(secenek: RequestInit | undefined): Headers {
  return new Headers(secenek?.headers);
}

afterEach(() => {
  delete (window as { csrf_token?: string }).csrf_token;
  document.head.querySelectorAll('meta[name="csrf-token"]').forEach((m) => m.remove());
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/');
});

describe('frappeOturumUyarlayicisi: session user', () => {
  it('reads the session user from /api/v1/oturum and maps it to the port model', async () => {
    const { fetchFn, cagrilar } = sahteFetch(yanit(200, telOturum));
    const port = frappeOturumUyarlayicisi({ fetchFn });
    await expect(port.mevcutOturum()).resolves.toEqual({
      kullanici: { ad: 'Ayşe Yılmaz', eposta: 'ayse@ornek.test' },
      roller: ['ortak'],
      aktifRol: 'ortak',
      ortakKodu: 'ORT-001',
      proje: 'istoc',
    });
    expect(cagrilar[0]?.adres).toBe('/api/v1/oturum');
    expect(cagrilar[0]?.secenek?.method).toBe('GET');
    expect(cagrilar[0]?.secenek?.credentials).toBe('include');
    expect(basliklar(cagrilar[0]?.secenek).has('X-Frappe-CSRF-Token')).toBe(false);
  });

  it('keeps the CSRF token from the session response in memory only', async () => {
    const { fetchFn } = sahteFetch(yanit(200, telOturum));
    const port = frappeOturumUyarlayicisi({ fetchFn });
    expect(port.csrfBelirteci()).toBeNull();
    await port.mevcutOturum();
    expect(port.csrfBelirteci()).toBe('bellek-belirteci');
    const depolar = JSON.stringify({ ...window.localStorage, ...window.sessionStorage });
    expect(depolar).not.toContain('bellek-belirteci');
  });

  it('falls back to the token Frappe wrote into the page', () => {
    (window as { csrf_token?: string }).csrf_token = 'sayfa-belirteci';
    const { fetchFn } = sahteFetch();
    expect(frappeOturumUyarlayicisi({ fetchFn }).csrfBelirteci()).toBe('sayfa-belirteci');
  });

  it('falls back to the csrf-token meta tag', () => {
    const meta = document.createElement('meta');
    meta.name = 'csrf-token';
    meta.content = 'meta-belirteci';
    document.head.appendChild(meta);
    const { fetchFn } = sahteFetch();
    expect(frappeOturumUyarlayicisi({ fetchFn }).csrfBelirteci()).toBe('meta-belirteci');
  });

  it('uses the given base addresses', async () => {
    const { fetchFn, cagrilar } = sahteFetch(
      yanit(200, { message: 'Logged In' }),
      yanit(200, telOturum),
    );
    const port = frappeOturumUyarlayicisi({ fetchFn, tabanAdres: '/x/api', frappeAdresi: '/f' });
    await port.girisYap({ eposta: 'ayse@ornek.test', parola: 'ornek-parola' });
    expect(cagrilar.map((c) => c.adres)).toEqual(['/f/api/method/login', '/x/api/oturum']);
  });

  it('returns null on 401 and remembers the page the user was on', async () => {
    window.history.replaceState(null, '', '/hakedis/2026-11?tur=cozum-ortagi');
    const { fetchFn } = sahteFetch(yanit(401, { kod: 'oturum-yok', mesaj: 'Oturum açık değil.' }));
    await expect(frappeOturumUyarlayicisi({ fetchFn }).mevcutOturum()).resolves.toBeNull();
    expect(donusAdresiniAl()).toBe('/hakedis/2026-11?tur=cozum-ortagi');
  });

  it('does not remember the login page itself', async () => {
    window.history.replaceState(null, '', '/giris');
    const { fetchFn } = sahteFetch(yanit(401));
    await frappeOturumUyarlayicisi({ fetchFn }).mevcutOturum();
    expect(donusAdresiniAl()).toBeNull();
  });

  it('forgets the CSRF token when the session is gone', async () => {
    const { fetchFn } = sahteFetch(yanit(200, telOturum), yanit(401));
    const port = frappeOturumUyarlayicisi({ fetchFn });
    await port.mevcutOturum();
    await port.mevcutOturum();
    expect(port.csrfBelirteci()).toBeNull();
  });

  it.each([
    ['an unknown active role', { ...telOturum, aktif_rol: 'patron' }],
    ['an unknown role in the list', { ...telOturum, roller: ['ortak', 'misafir'] }],
    ['an active role outside the list', { ...telOturum, aktif_rol: 'sahip' }],
    ['a malformed project code', { ...telOturum, proje: 'Başka Proje' }],
    ['a missing project code', { ...telOturum, proje: undefined }],
    ['a missing user', { ...telOturum, kullanici: null }],
  ])('rejects %s', async (_ad, govde) => {
    const { fetchFn } = sahteFetch(yanit(200, govde));
    const hata = await frappeOturumUyarlayicisi({ fetchFn })
      .mevcutOturum()
      .catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(OturumHatasi);
    expect((hata as OturumHatasi).kod).toBe(OTURUM_HATA_KODLARI.gecersizYanit);
  });

  it('uses a plain Turkish message when the error body is unreadable', async () => {
    const { fetchFn } = sahteFetch(new Response('<html>', { status: 500 }));
    const hata = await frappeOturumUyarlayicisi({ fetchFn })
      .mevcutOturum()
      .catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(OTURUM_HATA_KODLARI.sunucuHatasi);
    expect((hata as OturumHatasi).durum).toBe(500);
    expect((hata as OturumHatasi).mesaj).toMatch(/\S/);
  });

  it('turns a network failure into OturumHatasi', async () => {
    const fetchFn = vi.fn(() =>
      Promise.reject(new TypeError('Failed to fetch')),
    ) as unknown as typeof fetch;
    const hata = await frappeOturumUyarlayicisi({ fetchFn })
      .mevcutOturum()
      .catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(OTURUM_HATA_KODLARI.baglantiYok);
  });
});

describe('frappeOturumUyarlayicisi: login', () => {
  it('posts usr and pwd to /api/method/login, then reads the session user', async () => {
    const { fetchFn, cagrilar } = sahteFetch(
      yanit(200, { message: 'Logged In', home_page: '/app', full_name: 'Ayşe Yılmaz' }),
      yanit(200, telOturum),
    );
    const port = frappeOturumUyarlayicisi({ fetchFn });
    const oturum = await port.girisYap({ eposta: ' ayse@ornek.test ', parola: 'ornek-parola' });
    expect(oturum.aktifRol).toBe('ortak');
    const giris = cagrilar[0];
    expect(giris?.adres).toBe('/api/method/login');
    expect(giris?.secenek?.method).toBe('POST');
    expect(giris?.secenek?.credentials).toBe('include');
    expect(basliklar(giris?.secenek).get('Content-Type')).toBe('application/json');
    expect(JSON.parse(String(giris?.secenek?.body))).toEqual({
      usr: 'ayse@ornek.test',
      pwd: 'ornek-parola',
    });
    expect(cagrilar[1]?.adres).toBe('/api/v1/oturum');
    expect(port.csrfBelirteci()).toBe('bellek-belirteci');
  });

  it('sends the known CSRF token with the login request', async () => {
    (window as { csrf_token?: string }).csrf_token = 'sayfa-belirteci';
    const { fetchFn, cagrilar } = sahteFetch(yanit(200, {}), yanit(200, telOturum));
    await frappeOturumUyarlayicisi({ fetchFn }).girisYap({ eposta: 'a@ornek.test', parola: 'x' });
    expect(basliklar(cagrilar[0]?.secenek).get('X-Frappe-CSRF-Token')).toBe('sayfa-belirteci');
  });

  it.each([
    [401, GIRIS_HATA_KODLARI.girisHatali],
    [403, GIRIS_HATA_KODLARI.girisHatali],
    [417, GIRIS_HATA_KODLARI.girisHatali],
    [429, GIRIS_HATA_KODLARI.cokDeneme],
    [500, OTURUM_HATA_KODLARI.sunucuHatasi],
    [502, OTURUM_HATA_KODLARI.sunucuHatasi],
  ])('maps Frappe status %i to the error code %s', async (durum, kod) => {
    const { fetchFn } = sahteFetch(
      yanit(durum, { message: 'Invalid Login. Try again.', exc_type: 'AuthenticationError' }),
    );
    const hata = await frappeOturumUyarlayicisi({ fetchFn })
      .girisYap({ eposta: 'a@ornek.test', parola: 'x' })
      .catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(OturumHatasi);
    expect((hata as OturumHatasi).kod).toBe(kod);
    expect((hata as OturumHatasi).durum).toBe(durum);
    expect((hata as OturumHatasi).mesaj).not.toMatch(/Invalid Login/);
  });

  it('says the session could not be opened when no session exists after login', async () => {
    const { fetchFn } = sahteFetch(yanit(200, { message: 'Logged In' }), yanit(401));
    const hata = await frappeOturumUyarlayicisi({ fetchFn })
      .girisYap({ eposta: 'a@ornek.test', parola: 'x' })
      .catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(GIRIS_HATA_KODLARI.oturumAcilamadi);
  });

  it('turns a network failure during login into OturumHatasi', async () => {
    const fetchFn = vi.fn(() =>
      Promise.reject(new TypeError('Failed to fetch')),
    ) as unknown as typeof fetch;
    const hata = await frappeOturumUyarlayicisi({ fetchFn })
      .girisYap({ eposta: 'a@ornek.test', parola: 'x' })
      .catch((e: unknown) => e);
    expect((hata as OturumHatasi).kod).toBe(OTURUM_HATA_KODLARI.baglantiYok);
  });
});

describe('frappeOturumUyarlayicisi: logout', () => {
  it('posts to /api/method/logout with the in-memory CSRF token, then forgets it', async () => {
    const { fetchFn, cagrilar } = sahteFetch(yanit(200, telOturum), yanit(200, {}));
    const port = frappeOturumUyarlayicisi({ fetchFn });
    await port.mevcutOturum();
    await expect(port.cikisYap()).resolves.toBeUndefined();
    const cikis = cagrilar[1];
    expect(cikis?.adres).toBe('/api/method/logout');
    expect(cikis?.secenek?.method).toBe('POST');
    expect(cikis?.secenek?.credentials).toBe('include');
    expect(basliklar(cikis?.secenek).get('X-Frappe-CSRF-Token')).toBe('bellek-belirteci');
    expect(port.csrfBelirteci()).toBeNull();
  });

  it('treats 401 as already logged out', async () => {
    const { fetchFn } = sahteFetch(yanit(401));
    await expect(frappeOturumUyarlayicisi({ fetchFn }).cikisYap()).resolves.toBeUndefined();
  });

  it('reports a server error during logout', async () => {
    const { fetchFn } = sahteFetch(yanit(500));
    await expect(frappeOturumUyarlayicisi({ fetchFn }).cikisYap()).rejects.toBeInstanceOf(
      OturumHatasi,
    );
  });
});
