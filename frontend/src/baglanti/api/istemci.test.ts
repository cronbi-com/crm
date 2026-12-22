// @vitest-environment node
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, csrfAyarla, istemciOlustur } from './istemci';
import { sunucu } from './mock/sunucu';
import { oturumDurumunuSifirla } from './mock/oturumDurumu';

const istemci = istemciOlustur('http://localhost/api/v1');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  csrfAyarla(() => null);
  oturumDurumunuSifirla();
});
afterAll(() => sunucu.close());

describe('istemci', () => {
  it('403 yanıtını ApiHatasi olarak fırlatır', async () => {
    sunucu.use(
      http.get('*/api/v1/yonetim/kararlar', () =>
        HttpResponse.json(
          { kod: 'yetki-yok', mesaj: 'Bu sayfayı görme izniniz yok.' },
          { status: 403 },
        ),
      ),
    );
    const hata = await istemci.GET('/yonetim/kararlar').catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(ApiHatasi);
    expect(hata).toMatchObject({
      kod: 'yetki-yok',
      mesaj: 'Bu sayfayı görme izniniz yok.',
      durum: 403,
    });
  });

  it('JSON olmayan hata gövdesinde yalın bir mesaj verir', async () => {
    sunucu.use(http.get('*/api/v1/ozet', () => new HttpResponse('çöktü', { status: 500 })));
    const hata = await istemci.GET('/ozet').catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(ApiHatasi);
    expect(hata).toMatchObject({ kod: 'sunucu-hatasi', durum: 500 });
    expect((hata as ApiHatasi).mesaj).toMatch(/\.$/);
  });

  it('veri değiştiren istekte CSRF başlığını gönderir, okuma isteğinde göndermez', async () => {
    const basliklar: Array<string | null> = [];
    sunucu.use(
      http.all('*/api/v1/oturum', ({ request }) => {
        basliklar.push(request.headers.get('X-Frappe-CSRF-Token'));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    csrfAyarla(() => 'belirtec-1');
    await istemci.GET('/oturum');
    await istemci.DELETE('/oturum');
    expect(basliklar).toEqual([null, 'belirtec-1']);
  });

  it('başarılı yanıtta tipli veriyi döner', async () => {
    const { data } = await istemci.GET('/oturum');
    expect(data?.aktif_rol).toBeDefined();
  });
});
