/**
 * Kabul cümlesi:
 * Ekran bir AI eylemini yalnız sunucuda karşılığı varsa açar.
 * Karşılığı olmayan eylem kapalıdır ve nedeni yazılıdır.
 * Her bağlam verinin kaynağını ve zamanını taşır.
 */
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { ayTalepleriAi, kaynakAi, odemeAi, odemeYiliAi, VERI_URETIMI, yalnizBaglam } from './ai';

/** Çeviri yerine anahtarı ve değerleri döner. Böylece test metne değil karara bakar. */
const t = ((anahtar: string, deger?: Record<string, unknown>) =>
  deger ? `${anahtar} ${JSON.stringify(deger)}` : anahtar) as unknown as TFunction;

const ZAMAN = '2026-12-23T10:15:00';
const ODEME = { no: 'OT-2026-10-0001', ay: '2026-10', ortakAdi: 'Ayşe Ünal' };

describe('ödemeler AI bağlamları', () => {
  it('ödeme satırı üç eylemi de açar ve kaynağı taşır', () => {
    const ai = odemeAi(t, ODEME, false, { veriZamani: ZAMAN });
    expect(ai.nesne).toEqual({ tur: 'odeme', kimlik: 'OT-2026-10-0001' });
    expect(ai.eylemler).toEqual(['acikla', 'sor', 'rapor']);
    expect(ai.yasakEylemler).toBeUndefined();
    expect(ai.uretim).toBe(VERI_URETIMI);
    expect(ai.veriZamani).toBe(ZAMAN);
    expect(ai.konu).toContain('aciklama:konu.odeme');
  });

  it('yönetim ekibinde konu ortağın adını da söyler, tutarı söylemez', () => {
    const ai = odemeAi(t, ODEME, true, { veriZamani: ZAMAN });
    expect(ai.konu).toContain('aciklama:konu.ortakOdeme');
    expect(ai.konu).toContain('Ayşe Ünal');
    expect(ai.konu).not.toMatch(/\d+[.,]\d{2}/);
  });

  it('yıl özeti soruyu ve raporu açar, açıklamayı nedeniyle kapatır', () => {
    const ai = odemeYiliAi(t, 2026, ZAMAN);
    expect(ai.nesne).toEqual({ tur: 'odeme-yili', kimlik: '2026' });
    expect(ai.eylemler).toEqual(['sor', 'rapor']);
    expect(ai.yasakEylemler).toEqual([{ eylem: 'acikla', neden: 'odemeler:ai.ozetAciklamasiYok' }]);
    expect(ai.uretim).toBe(VERI_URETIMI);
    expect(ai.veriZamani).toBe(ZAMAN);
  });

  it('ayın talep özeti soruyu ve raporu açar, açıklamayı nedeniyle kapatır', () => {
    const ai = ayTalepleriAi(t, '2026-10', ZAMAN);
    expect(ai.nesne).toEqual({ tur: 'odeme-ozeti', kimlik: '2026-10' });
    expect(ai.eylemler).toEqual(['sor', 'rapor']);
    expect(ai.yasakEylemler).toEqual([{ eylem: 'acikla', neden: 'odemeler:ai.ozetAciklamasiYok' }]);
    expect(ai.konu).toContain('odemeler:ai.ayTalepleri');
  });

  it('kaydı olmayan parça yalnız kaynağı ve zamanı taşır', () => {
    expect(kaynakAi(ZAMAN)).toEqual({ uretim: VERI_URETIMI, veriZamani: ZAMAN });
    expect(kaynakAi(undefined).nesne).toBeUndefined();
  });

  it('alanın içindeki parça aynı kaydı taşır ama eylem sunmaz', () => {
    const ic = yalnizBaglam(odemeYiliAi(t, 2026, ZAMAN));
    expect(ic.nesne).toEqual({ tur: 'odeme-yili', kimlik: '2026' });
    expect(ic.eylemler).toEqual([]);
    expect(ic.yasakEylemler).toEqual([]);
    expect(ic.veriZamani).toBe(ZAMAN);
  });
});
