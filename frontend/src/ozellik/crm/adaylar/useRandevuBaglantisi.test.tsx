/**
 * Kabul cümlesi: Satış temsilcisi adayın randevu bağlantısını tek düğmeyle kopyalar.
 * Pano kapalıysa adres ekranda kalır. İptal edilen bağlantının adresi ekrandan kalkar.
 */
import { act, cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { PanoyaYaz } from '../ortak/panoyaYaz';
import { bekle, hookCiz } from '../test/hookCiz';
import { useRandevuBaglantisi } from './useRandevuBaglantisi';

const YOL = '/crm/adaylar/$adayKodu';
const ciz = (kod: string, panoyaYaz: PanoyaYaz, rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(() => useRandevuBaglantisi(kod, { panoyaYaz }), rol, YOL, `/crm/adaylar/${kod}`);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useRandevuBaglantisi', () => {
  it('bağlantıyı kopyalar, aynı bağlantıyı yeniden verir ve iptal eder', async () => {
    const kopyalar: string[] = [];
    const s = ciz('ADY-0001', async (metin) => {
      kopyalar.push(await metin);
    });
    const ilk = await bekle(s, (x) => !x.bekliyor);
    await act(() => ilk.kopyala());
    const m = await bekle(s, (x) => x.sonuc !== null);
    expect(m.sonuc).toBe(
      'Randevu bağlantısını kopyaladınız. Bağlantıyı müşteriye gönderebilirsiniz.',
    );
    expect(m.baglanti?.cumle).toBe(
      'Bu bağlantı 18 Aralık 2026 Cuma gününe kadar çalışır. O gün de çalışır.',
    );
    expect(m.baglanti?.adres).toBe(kopyalar[0]);
    expect(kopyalar[0]).not.toMatch(/ADY/);
    await act(() => m.kopyala());
    expect(kopyalar[1]).toBe(kopyalar[0]);

    const son = await bekle(s, (x) => !x.bekliyor && x.sonuc !== null);
    act(() => son.iptalEt());
    const bitti = await bekle(s, (x) => x.baglanti === null && x.sonuc !== null);
    expect(bitti.sonuc).toBe('Randevu bağlantısını iptal ettiniz. Eski bağlantı artık açılmaz.');
    expect(crmDeposu().randevuBaglantilari).toHaveLength(0);
  });

  it('çalışan bağlantıyı sayfa açılınca gösterir', async () => {
    const once = ciz('ADY-0001', async (metin) => {
      await metin;
    });
    await act(() => bekle(once, (x) => !x.bekliyor).then((m) => m.kopyala()));
    const ilk = await bekle(once, (x) => x.baglanti !== null);
    cleanup();
    const sonraki = await bekle(
      ciz('ADY-0001', () => Promise.resolve()),
      (x) => x.baglanti !== null,
    );
    expect(sonraki.baglanti).toEqual(ilk.baglanti);
    expect(sonraki.sonuc).toBeNull();
  });

  it('pano kapalıysa adresi gösterir ve elle kopyalamayı söyler', async () => {
    const s = ciz('ADY-0001', () => Promise.reject(new Error('Pano kapalı.')));
    const ilk = await bekle(s, (x) => !x.bekliyor);
    await act(() => ilk.kopyala());
    const m = await bekle(s, (x) => x.hata !== null);
    expect(m.hata).toBe('Bağlantı kopyalanamadı. Adresi elle kopyalayın.');
    expect(m.baglanti?.adres).toContain('/randevu/');
  });

  it('randevu verilemeyen adayda sunucunun cümlesini gösterir', async () => {
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    if (!aday) throw new Error('Örnek aday yok.');
    aday.durum = 'kayip';
    const s = ciz('ADY-0001', async (metin) => {
      await metin;
    });
    const ilk = await bekle(s, (x) => !x.bekliyor);
    await act(() => ilk.kopyala());
    const m = await bekle(s, (x) => x.hata !== null);
    expect(m.hata).toBe('Bu aday için randevu alınamaz. Önce adayın durumunu değiştirin.');
    expect(m.baglanti).toBeNull();
  });
});
