/**
 * Kabul cümlesi: Her kullanıcı telefon takvimini kendisi açar, adresini kopyalar, yeniler ve kapatır.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { PanoyaYaz } from '../ortak/panoyaYaz';
import { bekle, hookCiz } from '../test/hookCiz';
import { useTelefonTakvimi } from './useTelefonTakvimi';

const YOL = '/crm/ayarlar/baglantilar';
type Rol = Parameters<typeof hookCiz>[1];
const ciz = (rol: Rol = 'ortak', panoyaYaz: PanoyaYaz = async () => undefined) =>
  hookCiz(() => useTelefonTakvimi({ panoyaYaz }), rol, YOL, YOL);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useTelefonTakvimi', () => {
  it.each(['sahip', 'muhasebe', 'operasyon', 'ag-lideri', 'ortak'] as const)(
    '%s rolü takvimini yönetici kurulumu olmadan açar',
    async (rol) => {
      const s = ciz(rol);
      const once = await bekle(s, (x) => x.durum === 'hazir');
      expect([once.acik, once.etiket.metin, once.adres]).toEqual([false, 'Kapalı', null]);
      act(() => once.ac());
      const sonra = await bekle(s, (x) => x.acik && x.sonuc !== null);
      expect(sonra.etiket.metin).toBe('Hazır');
      expect(sonra.iphoneAdresi).toMatch(/^webcal:\/\/.+\.ics$/);
      expect(new URL(sonra.googleAdresi ?? '').searchParams.get('cid')).toBe(sonra.iphoneAdresi);
      expect(new URL(sonra.outlookAdresi ?? '').searchParams.get('url')).toBe(sonra.adres);
    },
  );

  it('adresi kopyalar, pano kapalıysa ne yapılacağını söyler', async () => {
    const pano = vi.fn<PanoyaYaz>().mockResolvedValueOnce(undefined);
    pano.mockRejectedValueOnce(new Error('Pano kapalı.'));
    const s = ciz('ortak', pano);
    const once = await bekle(s, (x) => x.durum === 'hazir');
    act(() => once.ac());
    const acik = await bekle(s, (x) => x.acik && !x.bekliyor);
    act(() => acik.kopyala());
    expect((await bekle(s, (x) => x.sonuc === 'Takvim adresini kopyaladınız.')).hata).toBeNull();
    await expect(pano.mock.calls[0]?.[0]).resolves.toBe(acik.adres);
    act(() => acik.kopyala());
    const hatali = await bekle(s, (x) => x.hata !== null);
    expect(hatali.hata).toBe('Adres kopyalanamadı. Adresi elle kopyalayın.');
  });

  it('yenileme ve kapatma önce sorar, sonra yapar', async () => {
    const s = ciz();
    const once = await bekle(s, (x) => x.durum === 'hazir');
    act(() => once.ac());
    const acik = await bekle(s, (x) => x.acik && !x.bekliyor);
    act(() => acik.sor('yenile'));
    const soruldu = await bekle(s, (x) => x.soru === 'yenile');
    expect(soruldu.adres).toBe(acik.adres);
    act(() => soruldu.onayla());
    const yeni = await bekle(s, (x) => x.adres !== acik.adres && x.soru === null);
    expect(yeni.sonuc).toBe('Yeni adresiniz hazır. Eski adres artık çalışmaz.');
    act(() => yeni.sor('kapat'));
    act(() => s.son?.vazgec());
    expect(s.son?.acik).toBe(true);
    act(() => s.son?.sor('kapat'));
    const kapat = await bekle(s, (x) => x.soru === 'kapat');
    act(() => kapat.onayla());
    expect((await bekle(s, (x) => !x.acik && x.soru === null)).adres).toBeNull();
  });
});
