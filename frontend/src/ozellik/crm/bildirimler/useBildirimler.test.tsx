/**
 * Kabul cümlesi: Kullanıcı okunmamış ve okunmuş bildirimlerini ayrı görür. Bildirimi tek tek ya da
 * toplu okundu yapar. Her bildirim kaydının adresini taşır.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useBildirimler } from './useBildirimler';

const YOL = '/crm/bildirimler';
const ciz = (rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(useBildirimler, rol, YOL, YOL);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useBildirimler', () => {
  it('okunmamış ve okunmuş bildirimleri tür adı, gün ve kayıt adresiyle verir', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.cumle).toBe('5 okunmamış bildiriminiz var.');
    expect(m.okunmamis).toHaveLength(5);
    expect(m.okunmamis[0]).toMatchObject({
      turAdi: 'Hatırlatma',
      cumle: '“Sözleşme taslağını gönderin.” görevinin günü bugün.',
      gun: '18 Kasım 2026 Çarşamba',
      adres: '/crm/firsatlar/FRS-0003',
    });
    expect(m.okunmus.map((b) => [b.turAdi, b.adres])).toEqual([['Atama', '/crm/adaylar/ADY-0005']]);
    expect(m.bos).toBe(false);
  });

  it('bildirimi okundu yapar ve sayıyı yeniler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.okunduYap(ilk.okunmamis[0]?.kod ?? ''));
    const sonra = await bekle(kayit, (x) => x.okunmamis.length === 4);
    expect(sonra.cumle).toBe('4 okunmamış bildiriminiz var.');
    expect(sonra.okunmus).toHaveLength(2);
    expect(sonra.sonuc).toBe('Bildirimi okundu yaptınız.');
  });

  it('bütün bildirimleri okundu yapar', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.tumunuOku());
    const sonra = await bekle(kayit, (x) => x.okunmamis.length === 0);
    expect(sonra.cumle).toBe('Okunmamış bildiriminiz yok.');
    expect(sonra.okunmus).toHaveLength(6);
    expect(sonra.sonuc).toBe('Bütün bildirimleri okundu yaptınız.');
  });

  it('bildirimi olmayan kullanıcıya boş olduğunu söyler', async () => {
    const m = await bekle(ciz('sahip'), (x) => x.durum === 'hazir');
    expect(m.bos).toBe(true);
    expect(m.cumle).toBe('Okunmamış bildiriminiz yok.');
  });
});

describe('useBildirimler: müşteri yanıtı', () => {
  it('müşterinin yanıtını kendi türüyle gösterir ve okunmamış sayısına ekler', async () => {
    const { musteriMesajiEkle } = await import('@/baglanti/api/mock/crmDestek');
    const kayit = ciz();
    const ilk = await bekle(kayit, (m) => m.durum === 'hazir');
    const once = ilk.okunmamis.length;
    musteriMesajiEkle('TLP-0002', 'Bir sorum daha var.');
    act(() => ilk.tekrarDene());
    const sonra = await bekle(kayit, (m) => m.okunmamis.length === once + 1);
    expect(sonra.okunmamis[0]).toMatchObject({
      turAdi: 'Müşteri yanıtı',
      cumle: 'Müşteri “Yıllık paket fiyatı” talebine yanıt yazdı.',
      adres: '/crm/destek/TLP-0002',
    });
  });
});
