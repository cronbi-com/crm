/**
 * Kabul cümlesi: Ortak, bir alt ortağın ne getirdiğini, politikanın izin verdiği kadar görür.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import type { Rol } from '@/baglanti/oturum';
import { sarmalayici } from '@/test/sarmalayici';
import { useAgOrtagiEkrani } from './useAgOrtagiEkrani';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function ekran(rol: Rol, kod: string) {
  ornekRolSec(rol);
  const sonuc = renderHook(() => useAgOrtagiEkrani(kod), { wrapper: sarmalayici(rol) });
  await waitFor(() => expect(sonuc.result.current.yukleniyor).toBe(false));
  return sonuc.result.current;
}

describe('useAgOrtagiEkrani', () => {
  it('ağ lideri 2. seviyedeki ortağın toplamlarını görür, müşterilerini görmez', async () => {
    const e = await ekran('ag-lideri', 'istoc-elci-03');
    expect(e.yetkiYok).toBe(false);
    expect(e.ad).toBe('Serkan Koç');
    expect(e.turMetni).toBe('Bu kişi “Marka elçisi” türünde bir ortak.');
    expect(e.seviyeMetni).toBe('Bu kişi ağınızın 2. seviyesinde.');
    expect(e.tutarGizliMetni).toBeNull();
    expect(e.tutarlar.map((t) => t.kalip)).toEqual([
      'Şimdiye kadar {{tutar}} hakediş kazandı.',
      'Bu ay {{tutar}} hakediş kazandı.',
    ]);
    expect(e.aylar.length).toBeGreaterThan(0);
    expect(e.aylar[0]?.kalip).toMatch(/^\S+ \d{4} ayında \{\{tutar\}\} hakediş kazandı\.$/);
    const aySirasi = e.aylar.map((a) => a.ay);
    expect(aySirasi).toEqual([...aySirasi].sort().reverse());
    expect(e.aylarMetni).toBeNull();
    expect(e.musteriler).toEqual([]);
    expect(e.musteriMetni).toBe('Bu bilgiyi göremezsiniz.');
  });

  it('ortak başkasının ayrıntısını açarsa yetki yok durumu döner', async () => {
    const e = await ekran('ortak', 'istoc-elci-01');
    expect(e.yetkiYok).toBe(true);
    expect(e.hata).toBe(false);
  });

  it('bilinmeyen kod bulunamadı durumu döner', async () => {
    const e = await ekran('sahip', 'istoc-yok-99');
    expect(e.bulunamadi).toBe(true);
    expect(e.hata).toBe(false);
  });

  it('yönetim ekibi her ortağın müşterilerini görür ve seviye cümlesi çizilmez', async () => {
    const e = await ekran('sahip', 'istoc-cozum-02');
    expect(e.seviyeMetni).toBeNull();
    expect(e.tutarlar).toHaveLength(2);
    expect(e.musteriMetni).toMatch(/^\d+ müşterisi var\.$|^Henüz müşterisi yok\.$/);
    expect(Array.isArray(e.musteriler)).toBe(true);
  });

  it('ortak kendi kaydını açarsa cümleler size göre yazılır', async () => {
    const e = await ekran('ortak', 'istoc-cozum-05');
    expect(e.seviyeMetni).toBe('Bu sizin kaydınız.');
    expect(e.tutarlar[0]?.kalip).toBe('Şimdiye kadar {{tutar}} hakediş kazandınız.');
  });
});
