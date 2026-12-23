// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Oturum adresini uyarlayıcının gerçekten gönderdiği istekten okur. */
async function oturumAdresi(bicim: string): Promise<string> {
  vi.resetModules();
  vi.stubEnv('VITE_API_BICIMI', bicim);
  const getir = vi.fn<typeof fetch>(() => Promise.resolve(new Response('{}', { status: 401 })));
  vi.stubGlobal('fetch', getir);
  const { oturumPortu } = await import('./secim');
  await oturumPortu.mevcutOturum().catch(() => null);
  const ilk = getir.mock.calls[0]?.[0];
  return ilk instanceof Request ? ilk.url : String(ilk);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('oturum uyarlayıcısının adresi', () => {
  it('REST biçiminde /api/v1 kullanır', async () => {
    expect(await oturumAdresi('')).toBe('/api/v1/oturum');
  });

  it('Frappe biçiminde nginx kuralı istemeyen yönteme gider', async () => {
    expect(await oturumAdresi('frappe')).toBe(
      '/api/method/sales_partner_core.rest.yonlendir?yol=/oturum',
    );
  });
});
