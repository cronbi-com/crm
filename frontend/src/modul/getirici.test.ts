// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { csrfAyarla, getiriciAyarla, istemciOlustur } from '@/baglanti/api/istemci';
import { getiriciOlustur } from './getirici';

const istemci = istemciOlustur('http://localhost/api/v1');

function yanit(govde: unknown, durum = 200): Response {
  return new Response(JSON.stringify(govde), {
    status: durum,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  getiriciAyarla(null);
  csrfAyarla(() => null);
  vi.unstubAllGlobals();
});

describe('getiriciOlustur', () => {
  it('Frappe biçiminde adresi çevirir, yöntemi, gövdeyi ve CSRF başlığını korur', async () => {
    const gidenler: Request[] = [];
    getiriciAyarla(
      getiriciOlustur({
        api: { tur: 'frappe' },
        getir: (istek) => {
          gidenler.push(istek);
          return Promise.resolve(yanit({ tamam: true }));
        },
      }),
    );
    csrfAyarla(() => 'belirtec-7');

    await istemci.GET('/crm/adaylar', { params: { query: { durum: 'yeni' } } });
    await istemci.POST('/crm/adaylar', { body: { ad: 'Ayşe Demir' } as never });

    const [okuma, yazma] = gidenler;
    expect(okuma?.method).toBe('GET');
    expect(okuma?.url).toBe(
      'http://localhost/api/method/sales_partner_core.rest.yonlendir?yol=crm/adaylar&durum=yeni',
    );
    expect(okuma?.headers.get('X-Frappe-CSRF-Token')).toBeNull();
    expect(yazma?.method).toBe('POST');
    expect(yazma?.url).toBe(
      'http://localhost/api/method/sales_partner_core.rest.yonlendir?yol=crm/adaylar',
    );
    expect(yazma?.headers.get('X-Frappe-CSRF-Token')).toBe('belirtec-7');
    expect(await yazma?.json()).toEqual({ ad: 'Ayşe Demir' });
  });

  it('REST biçiminde varsayılan kökte isteği olduğu gibi gönderir', async () => {
    const gidenler: Request[] = [];
    const getir = getiriciOlustur({
      api: { tur: 'rest' },
      getir: (istek) => {
        gidenler.push(istek);
        return Promise.resolve(yanit({}));
      },
    });
    const istek = new Request('http://localhost/api/v1/oturum');
    await getir(istek);
    expect(gidenler[0]).toBe(istek);
  });

  it('örnek veri isteği tanıyorsa ağa istek gitmez', async () => {
    const ag = vi.fn(() => Promise.resolve(yanit({ kaynak: 'ag' })));
    const getir = getiriciOlustur({
      api: { tur: 'frappe' },
      ornekYanit: () => Promise.resolve(yanit({ kaynak: 'ornek' })),
      getir: ag,
    });
    const sonuc = await getir(new Request('http://localhost/api/v1/crm/adaylar'));
    expect(await sonuc.json()).toEqual({ kaynak: 'ornek' });
    expect(ag).not.toHaveBeenCalled();
  });

  it('örnek veri isteği tanımıyorsa istek çevrilmiş adresle ağa gider', async () => {
    const ag = vi.fn((istek: Request) => Promise.resolve(yanit({ adres: istek.url })));
    const getir = getiriciOlustur({
      api: { tur: 'frappe' },
      ornekYanit: () => Promise.resolve(undefined),
      getir: ag,
    });
    const sonuc = await getir(
      new Request('http://localhost/api/v1/crm/gorevler', { method: 'POST', body: '{"a":1}' }),
    );
    expect(await sonuc.json()).toEqual({
      adres: 'http://localhost/api/method/sales_partner_core.rest.yonlendir?yol=crm/gorevler',
    });
    expect(await ag.mock.calls[0]?.[0].text()).toBe('{"a":1}');
  });
});

describe('getiriciAyarla', () => {
  it('getirici kaldırılınca istemci yeniden tarayıcının fetch işlevini kullanır', async () => {
    const tarayici = vi.fn(() => Promise.resolve(yanit({ kaynak: 'tarayici' })));
    vi.stubGlobal('fetch', tarayici);
    getiriciAyarla(() => Promise.resolve(yanit({ kaynak: 'modul' })));
    expect((await istemci.GET('/oturum')).data).toEqual({ kaynak: 'modul' });
    expect(tarayici).not.toHaveBeenCalled();

    getiriciAyarla(null);
    expect((await istemci.GET('/oturum')).data).toEqual({ kaynak: 'tarayici' });
    expect(tarayici).toHaveBeenCalledTimes(1);
  });
});
