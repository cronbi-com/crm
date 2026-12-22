/**
 * Kabul cümlesi: Ortak, ağındaki kişileri seviyeleriyle ve politikanın izin verdiği
 * toplamlarla telefonda bir bakışta görür.
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import type { Rol } from '@/baglanti/oturum';
import { sarmalayici } from '@/test/sarmalayici';
import { useAgEkrani, type AgSatiri } from './useAgEkrani';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function ekran(rol: Rol) {
  ornekRolSec(rol);
  const sonuc = renderHook(() => useAgEkrani(), { wrapper: sarmalayici(rol) });
  await waitFor(() => expect(sonuc.result.current.yukleniyor).toBe(false));
  return sonuc;
}

function bul(satirlar: AgSatiri[], kod: string): AgSatiri | undefined {
  for (const satir of satirlar) {
    if (satir.kod === kod) return satir;
    const altta = bul(satir.altlar, kod);
    if (altta) return altta;
  }
  return undefined;
}

describe('useAgEkrani', () => {
  it('altında kimse olmayan ortak yalnız kendi satırını görür', async () => {
    const { result } = await ekran('ortak');
    const ekranDurumu = result.current;
    expect(ekranDurumu.hata).toBe(false);
    expect(ekranDurumu.cevap).toBe('Altınızda henüz kimse yok.');
    expect(ekranDurumu.politikaAciklamasi).toContain('2 seviye');
    expect(ekranDurumu.satirlar).toHaveLength(1);
    const kendisi = ekranDurumu.satirlar[0];
    expect(kendisi?.kendisi).toBe(true);
    expect(kendisi?.seviyeMetni).toBe('Siz');
    expect(kendisi?.baglanti).toBeNull();
    expect(kendisi?.tutarlar.map((t) => t.kalip)).toEqual([
      'Bu ay {{tutar}} hakediş kazandınız.',
      'Şimdiye kadar {{tutar}} hakediş kazandınız.',
    ]);
    expect(kendisi?.musteriMetni).toMatch(/müşteriniz var\.$|^Henüz müşteriniz yok\.$/);
    expect(kendisi?.gizliMetni).toBeNull();
    expect(ekranDurumu.dahaFazlaVar).toBe(false);
  });

  it('ağ lideri alt ortaklarını seviyeleriyle görür ve müşteri sayıları gizlidir', async () => {
    const { result } = await ekran('ag-lideri');
    const ekranDurumu = result.current;
    expect(ekranDurumu.cevap).toBe('Altınızda 5 kişi var.');
    const kok = ekranDurumu.satirlar[0];
    expect(kok?.kod).toBe('istoc-cozum-03');
    expect(kok?.altlar.map((s) => s.kod).sort()).toEqual([
      'istoc-elci-01',
      'istoc-elci-02',
      'istoc-musteri-01',
    ]);
    const birinci = bul(ekranDurumu.satirlar, 'istoc-elci-01');
    expect(birinci?.seviyeMetni).toBe('1. seviye');
    expect(birinci?.baglanti).toBe('istoc-elci-01');
    expect(birinci?.kendisi).toBe(false);
    expect(birinci?.tutarlar.map((t) => t.kalip)).toEqual([
      'Bu ay {{tutar}} hakediş kazandı.',
      'Şimdiye kadar {{tutar}} hakediş kazandı.',
    ]);
    expect(birinci?.musteriMetni).toBeNull();
    expect(birinci?.gizliMetni).toBe('Bu kişinin müşteri sayısını göremezsiniz.');
    const ikinci = bul(ekranDurumu.satirlar, 'istoc-elci-03');
    expect(ikinci?.seviyeMetni).toBe('2. seviye');
  });

  it('yönetim ekibi bütün ağı görür, alt ağı olanlar önce gelir ve liste parça parça açılır', async () => {
    const { result } = await ekran('sahip');
    expect(result.current.cevap).toBe('Ağda 48 ortak var.');
    expect(result.current.satirlar[0]?.kod).toBe('istoc-cozum-03');
    expect(result.current.satirlar[0]?.seviyeMetni).toBe('1. seviye');
    expect(result.current.satirlar[0]?.kendisi).toBe(false);
    expect(result.current.satirlar[0]?.baglanti).toBe('istoc-cozum-03');
    expect(result.current.satirlar[0]?.altlar[0]?.seviyeMetni).toBe('2. seviye');
    expect(result.current.satirlar).toHaveLength(10);
    expect(result.current.dahaFazlaVar).toBe(true);
    expect(result.current.gosterilenMetni).toBe('En üstteki 42 ortaktan 10 tanesini görüyorsunuz.');
    act(() => result.current.dahaFazlaGoster());
    expect(result.current.satirlar).toHaveLength(20);
  });

  it('sunucu hata verirse hata durumu ve tekrar deneme döner', async () => {
    sunucu.use(
      http.get('*/api/v1/ag', () =>
        HttpResponse.json({ kod: 'sunucu-hatasi', mesaj: 'Sorun var.' }, { status: 500 }),
      ),
    );
    const { result } = await ekran('ortak');
    expect(result.current.hata).toBe(true);
    expect(typeof result.current.tekrarDene).toBe('function');
  });
});
