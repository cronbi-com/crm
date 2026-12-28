// @vitest-environment node
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ApiHatasi, csrfAyarla, EN_UZUN_YAZMA_MS, getiriciAyarla, istemciOlustur } from './istemci';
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

  it('internet yokken yazma isteği hiç gitmez ve nedeni hemen söylenir', async () => {
    let giden = 0;
    sunucu.use(
      http.post('*/api/v1/crm/notlar', () => {
        giden += 1;
        return HttpResponse.json({ kod: 'NOT-1' });
      }),
    );
    vi.stubGlobal('navigator', { onLine: false });
    const hata = await istemci
      .POST('/crm/notlar', { body: { kayit_turu: 'aday', kayit_kodu: 'ADY-0001', metin: 'a' } })
      .catch((e: unknown) => e);
    vi.unstubAllGlobals();
    expect(hata).toMatchObject({ kod: 'internet-yok', durum: 0 });
    expect(giden).toBe(0);
  });

  it('yanıt hiç gelmezse yazma isteği sonsuza dek beklemez', async () => {
    vi.useFakeTimers();
    getiriciAyarla(() => new Promise<Response>(() => undefined));
    const sonuc = istemci
      .DELETE('/crm/notlar/{kod}', { params: { path: { kod: 'N' } } })
      .catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(EN_UZUN_YAZMA_MS);
    getiriciAyarla(null);
    vi.useRealTimers();
    expect(await sonuc).toMatchObject({ name: 'TimeoutError' });
  });
});
