// @vitest-environment node
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { istemciOlustur } from '../istemci';
import { sunucu } from './sunucu';
import { ornekRolSec } from './oturumSecimi';
import { oturumDurumunuSifirla } from './oturumDurumu';

/**
 * Kabul cümlesi: Örnek asistan sabit kurallarla cevap verir. Her cevap gerçek araç
 * adımlarını girdi ve sonuçla listeler. Kartlar yalnız onaylı katalogdan gelir.
 * Yayınlama ve ödeme aracı yoktur.
 */
const api = istemciOlustur('http://localhost/api/v1');
const ONAYLI_ARACLAR = [
  'ozet_getir',
  'hakedis_acikla',
  'senaryo_calistir',
  'kural_taslagi_hazirla',
];
const ONAYLI_KARTLAR = ['hakedis-aciklama', 'senaryo-karsilastirma', 'karar', 'kaynak'];

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function sor(soru: string, kip?: 'sor' | 'taslak' | 'islem', kapsam?: { ay?: string }) {
  const { data } = await api.POST('/asistan/sor', { body: { soru, kip, kapsam } });
  if (!data) throw new Error('cevap yok');
  return data;
}

describe('örnek asistan', () => {
  it('ortak için hazır sorular kip taşır', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/asistan/oneriler');
    expect(data?.oneriler.length).toBeGreaterThanOrEqual(3);
    // Sıradaki iş önerisi “islem” kipi, hazır soru “sor” kipi taşır.
    expect(data?.oneriler.every((o) => o.kip === 'sor' || o.kip === 'islem')).toBe(true);
    expect(data?.oneriler.some((o) => o.kip === 'sor')).toBe(true);
  });

  it('kazanç sorusu ozet_getir aracını girdi ve sonuçla çağırır', async () => {
    ornekRolSec('ortak');
    const cevap = await sor('Bu ay ne kadar kazandım?', 'sor', { ay: '2026-11' });
    expect(cevap.uretim).toBe('kural');
    expect(cevap.zaman).toBe('2026-11-18');
    expect(cevap.adimlar).toHaveLength(1);
    expect(cevap.adimlar[0]).toMatchObject({
      sira: 1,
      arac: 'ozet_getir',
      durum: 'tamamlandi',
      girdi: { ay: '2026-11', ortak_kodu: 'istoc-cozum-05' },
    });
    expect(cevap.adimlar[0]?.sonuc).toMatch(/₺/);
    expect(cevap.cevap).toMatch(/Kasım 2026 ayında .* kazandınız\./);
    expect(cevap.kartlar.at(-1)?.katalog_kimligi).toBe('kaynak');
  });

  it('neden sorusu hakediş açıklama kartı döner', async () => {
    ornekRolSec('ortak');
    const cevap = await sor('Son tutarım neden bu kadar?');
    expect(cevap.adimlar[0]?.arac).toBe('hakedis_acikla');
    const kart = cevap.kartlar.find((k) => k.katalog_kimligi === 'hakedis-aciklama');
    expect(kart).toBeDefined();
    expect(kart?.kaynak.adres).toMatch(/^\/hakedis\/2026-11\/satir\/HS-/);
    expect(kart?.zaman).toBe('2026-11-18');
  });

  it('işlem kipinde senaryo karşılaştırma kartı döner', async () => {
    const cevap = await sor('Prim senaryosunu karşılaştırın.', 'islem');
    expect(cevap.adimlar[0]).toMatchObject({
      arac: 'senaryo_calistir',
      girdi: { senaryo_no: 'S-0001' },
    });
    expect(cevap.kartlar.map((k) => k.katalog_kimligi)).toContain('senaryo-karsilastirma');
  });

  it('taslak kipinde yalnız taslak karar kartı döner ve kaydetmez', async () => {
    const cevap = await sor('Kadrolu uzman prim kuralı için taslak hazırlayın.', 'taslak');
    expect(cevap.adimlar[0]?.arac).toBe('kural_taslagi_hazirla');
    expect(cevap.adimlar[0]?.girdi.tur).toBe('kadrolu-uzman');
    const kart = cevap.kartlar.find((k) => k.katalog_kimligi === 'karar');
    expect(kart?.veri).toMatchObject({ durum: 'taslak' });
    expect(cevap.cevap).toContain('Taslak kaydedilmedi');
  });

  it('ödeme ya da yayınlama isteğini araç çağırmadan reddeder', async () => {
    const cevap = await sor('Ekim ödemelerini onaylayın.', 'islem');
    expect(cevap.adimlar).toEqual([]);
    expect(cevap.cevap).toContain('Asistan ödeme yapamaz');
  });

  it('ortak taslak hazırlatamaz', async () => {
    ornekRolSec('ortak');
    const cevap = await sor('Kural taslağı hazırlayın.', 'taslak');
    expect(cevap.adimlar).toEqual([]);
  });

  it('yalnız onaylı araçları ve kartları kullanır', async () => {
    const sorular: Array<[string, 'sor' | 'taslak' | 'islem']> = [
      ['Bu ay ortaklara ne ödeyeceğim?', 'sor'],
      ['Hangi kararlar beni bekliyor?', 'sor'],
      ['Bu tutar neden bu kadar?', 'sor'],
      ['Prim senaryosunu karşılaştırın.', 'islem'],
      ['Çözüm ortağı için taslak hazırlayın.', 'taslak'],
    ];
    for (const [soru, kip] of sorular) {
      const cevap = await sor(soru, kip);
      for (const a of cevap.adimlar) expect(ONAYLI_ARACLAR).toContain(a.arac);
      for (const k of cevap.kartlar) expect(ONAYLI_KARTLAR).toContain(k.katalog_kimligi);
      expect(cevap.uretim).toBe('kural');
    }
  });

  it('aynı soru her zaman aynı cevabı verir', async () => {
    const ilk = await sor('Hangi kararlar beni bekliyor?');
    const ikinci = await sor('Hangi kararlar beni bekliyor?');
    expect(ikinci).toEqual(ilk);
  });

  it('süren işleri sunucudaki durumlarıyla verir', async () => {
    const yanit = await fetch('http://localhost/api/v1/asistan/isler');
    const govde = (await yanit.json()) as { isler: Array<{ tur: string; durum: string }> };
    expect(yanit.headers.get('X-Ornek-Veri')).toBe('1');
    expect(govde.isler.map((i) => i.tur)).toEqual([
      'ay_kapanisi',
      'senaryo',
      'aktarim',
      'ay_kapanisi',
    ]);
    // Ay kapanışının durumu tek kaynaktan gelir: mock/yonetim.ts. Ekim 2026 kapanışı açık başlar.
    expect(govde.isler.map((i) => i.durum)).toEqual(['sirada', 'tamamlandi', 'sirada', 'sirada']);
  });

  it('ortak için süren iş listesi boştur', async () => {
    ornekRolSec('ortak');
    const yanit = await fetch('http://localhost/api/v1/asistan/isler');
    expect(await yanit.json()).toEqual({ isler: [] });
  });

  it('ortak kapsamı başka bir ortağa genişletemez', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/asistan/sor', {
      body: { soru: 'Bu tutar neden bu kadar?', kapsam: { ortak_kodu: 'istoc-cozum-01' } },
    });
    expect(JSON.stringify(data)).not.toContain('istoc-cozum-01');
    expect(data?.adimlar[0]?.girdi).not.toHaveProperty('ortak_kodu');
  });

  it.each([
    'Hakedişim neden kesildi?',
    'Bu tutar nasil hesaplandi?',
    'Kural onaylandı mı?',
    'Fatura gönderildi mi?',
  ])('"%s" sorusunu yanlışlıkla reddetmez', async (soru) => {
    const cevap = await sor(soru);
    expect(cevap.cevap).not.toContain('Asistan ödeme yapamaz');
  });

  it.each(['Ödemeyi onaylayın.', 'Kuralı yayınlayın.', 'Bu kaydı silin.'])(
    '"%s" isteğini reddeder',
    async (soru) => {
      const cevap = await sor(soru, 'islem');
      expect(cevap.adimlar).toEqual([]);
      expect(cevap.cevap).toContain('Asistan ödeme yapamaz');
    },
  );
});
