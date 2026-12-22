// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('ağ örnek API', () => {
  it('ortak kendi türünün politikasını ve yalnız kendi alt ağını alır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/ag');
    expect(data?.dugumler.map((d) => d.ortak_kodu)).toEqual(['istoc-cozum-05']);
    expect(data?.politika.alt_seviye_sayisi).toBe(2);
    expect(data?.dugumler[0]?.tur_adi).toBe('Çözüm ortağı');
    expect(data?.dugumler[0]?.bu_ay_hakedis).not.toBeNull();
  });

  it('ortak başkasının ağ ayrıntısını göremez', async () => {
    ornekRolSec('ortak');
    const hata = await hataAl(
      api.GET('/ag/{ortak_kodu}', { params: { path: { ortak_kodu: 'istoc-elci-01' } } }),
    );
    expect(hata.durum).toBe(403);
  });

  it('ağ lideri 2. seviyedeki ortağı görür ama müşteri adlarını görmez', async () => {
    ornekRolSec('ag-lideri');
    const { data } = await api.GET('/ag/{ortak_kodu}', {
      params: { path: { ortak_kodu: 'istoc-elci-03' } },
    });
    expect(data?.dugum.seviye).toBe(2);
    expect(data?.dugum.musteri_sayisi).toBeNull();
    expect(data?.musteriler).toBeNull();
    expect(data?.dugum.toplam_hakedis).not.toBeNull();
  });

  it('bilinmeyen kod 404 döner', async () => {
    const hata = await hataAl(
      api.GET('/ag/{ortak_kodu}', { params: { path: { ortak_kodu: 'istoc-yok-99' } } }),
    );
    expect(hata.durum).toBe(404);
  });
});
