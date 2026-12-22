// @vitest-environment node
/**
 * Kabul cümlesi: Aday, kişi ve kurum listesi pano, huni ve özet tabloyla açılır.
 * Grupları, sayıları ve oranları sunucu hesaplar ve yalnız görünen kayıtları sayar.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
const gruplar = async (liste: 'aday' | 'kisi' | 'kurum') =>
  (await api.GET('/crm/gruplar', { params: { query: { liste } } })).data;
const sayim = async (liste: 'aday' | 'kurum') =>
  (await api.GET('/crm/sayim', { params: { query: { liste } } })).data;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: liste görünümleri', () => {
  it('adayları duruma, kişileri kuruma, kurumları şehre göre gruplar', async () => {
    ornekRolSec('ortak');
    const aday = await gruplar('aday');
    expect(aday?.toplam).toBe(7);
    expect(aday?.gruplar.map((g) => [g.kod, g.ad, g.sayi])).toEqual([
      ['yeni', 'Yeni', 2],
      ['gorusuluyor', 'Görüşülüyor', 3],
      ['uygun', 'Uygun', 1],
      ['kayip', 'Kayıp', 1],
      ['donustu', 'Fırsata dönüştü', 0],
    ]);
    expect(aday?.gruplar[2]?.kayit_kodlari).toEqual(['ADY-0003']);
    const kisi = await gruplar('kisi');
    expect(kisi?.gruplar.map((g) => [g.ad, g.sayi])).toEqual([
      ['Akın Mobilya', 2],
      ['Demirtaş Lojistik', 1],
      ['Poyraz Gıda', 1],
      ['Yıldız Tekstil', 1],
      ['Kurumu olmayanlar', 1],
    ]);
    const kurum = await gruplar('kurum');
    expect(kurum?.gruplar.map((g) => [g.ad, g.sayi])).toEqual([
      ['Bursa', 1],
      ['Denizli', 1],
      ['İstanbul', 1],
      ['İzmir', 1],
    ]);
    ornekRolSec('sahip');
    expect((await gruplar('aday'))?.toplam).toBe(12);
    const gecersiz = await api
      .GET('/crm/gruplar', { params: { query: { liste: 'firsat' as 'aday' } } })
      .catch((e: unknown) => e);
    expect(gecersiz instanceof ApiHatasi && gecersiz.durum).toBe(400);
  });

  it('aday hunisinde sayıları ve geçiş oranlarını verir, kayıp adayı ilk adımda sayar', async () => {
    ornekRolSec('ortak');
    const huni = (await api.GET('/crm/aday-hunisi')).data;
    expect(huni?.adimlar.map((a) => [a.kod, a.ad, a.ulasan_sayisi, a.gecis_orani])).toEqual([
      ['yeni', 'Yeni', 7, null],
      ['gorusuluyor', 'Görüşülüyor', 4, 0.5714],
      ['uygun', 'Uygun', 1, 0.25],
      ['donustu', 'Fırsata dönüştü', 0, 0],
    ]);
    expect([huni?.kayip_sayisi, huni?.donusum_orani]).toEqual([1, 0]);
    await api.POST('/crm/adaylar/{kod}/donustur', {
      params: { path: { kod: 'ADY-0003' } },
      body: { alanlar: { firsat_adi: 'Şahin paket', tutar: 1000 }, surum: '1' },
    });
    const sonra = (await api.GET('/crm/aday-hunisi')).data;
    expect(sonra?.adimlar.at(-1)).toMatchObject({ ulasan_sayisi: 1, gecis_orani: 1 });
    expect(sonra?.donusum_orani).toBe(0.1429);
  });

  it('adayları kaynak ve duruma, kurumları sektör ve şehre göre sayar', async () => {
    ornekRolSec('ortak');
    const aday = await sayim('aday');
    expect([aday?.satir_basligi, aday?.sutun_basligi, aday?.toplam]).toEqual([
      'Kaynak',
      'Durum',
      7,
    ]);
    expect(aday?.sutunlar.map((s) => s.ad)).toEqual([
      'Yeni',
      'Görüşülüyor',
      'Uygun',
      'Kayıp',
      'Fırsata dönüştü',
    ]);
    expect(aday?.satirlar.map((s) => [s.ad, s.hucreler.map((h) => h.sayi), s.toplam])).toEqual([
      ['Web formu', [2, 0, 0, 0, 0], 2],
      ['Tavsiye', [0, 1, 0, 1, 0], 2],
      ['Fuar', [0, 1, 1, 0, 0], 2],
      ['Telefon', [0, 1, 0, 0, 0], 1],
    ]);
    expect(aday?.sutun_toplamlari.map((h) => h.sayi)).toEqual([2, 3, 1, 1, 0]);
    const kurum = await sayim('kurum');
    expect([kurum?.satir_basligi, kurum?.sutun_basligi, kurum?.toplam]).toEqual([
      'Sektör',
      'Şehir',
      4,
    ]);
    expect(kurum?.satirlar.find((s) => s.ad === 'Mobilya')?.toplam).toBe(1);
  });

  it('aday takvimi yalnız aday görevlerini gösterir', async () => {
    ornekRolSec('ortak');
    const hepsi = (await api.GET('/crm/takvim', { params: { query: { ay: '2026-11' } } })).data;
    const aday = (
      await api.GET('/crm/takvim', { params: { query: { ay: '2026-11', kayit_turu: 'aday' } } })
    ).data;
    const turler = aday?.gunler.flatMap((g) => g.olaylar.map((o) => o.kayit_turu)) ?? [];
    expect(turler.length).toBe(5);
    expect(new Set(turler)).toEqual(new Set(['aday']));
    expect(aday?.olay_sayisi).toBe(5);
    expect(hepsi?.olay_sayisi).toBeGreaterThan(5);
  });
});
