// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';

const api = istemciOlustur('http://localhost/api/v1');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('müşteriler örnek API', () => {
  it('her müşteri için ödenen toplamı ve tanıştırma bitiş gününü verir', async () => {
    ornekRolSec('ag-lideri');
    const { data } = await api.GET('/musteriler');
    const liste = data?.musteriler ?? [];
    expect(liste.length).toBeGreaterThan(0);
    expect(liste.every((m) => typeof m.toplam_odeme === 'number' && m.toplam_odeme >= 0)).toBe(
      true,
    );
    for (const m of liste) {
      if (m.tanistirma_tarihi === null) expect(m.tanistirma_bitis_tarihi).toBeNull();
      else expect((m.tanistirma_bitis_tarihi ?? '') > m.tanistirma_tarihi).toBe(true);
    }
  });

  it('durum süzgecini uygular', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/musteriler', { params: { query: { durum: 'ayrildi' } } });
    expect(data?.musteriler.length).toBeGreaterThan(0);
    expect(data?.musteriler.every((m) => m.durum === 'ayrildi')).toBe(true);
  });

  it('marka elçisinin tanıştırmaları 6 ay sonra biter', async () => {
    const { data } = await api.GET('/musteriler');
    const m = data?.musteriler.find((x) => x.tanistiran_kodu === 'istoc-elci-01');
    expect(m?.tanistirma_tarihi).toBeTruthy();
    const [yil, ay] = (m?.tanistirma_tarihi ?? '').split('-').map(Number);
    const beklenenAy = (((ay ?? 1) - 1 + 6) % 12) + 1;
    expect(Number(m?.tanistirma_bitis_tarihi?.slice(5, 7))).toBe(beklenenAy);
    expect(Number(m?.tanistirma_bitis_tarihi?.slice(0, 4))).toBeGreaterThanOrEqual(yil ?? 0);
  });
});
