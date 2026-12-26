/**
 * Kabul cümlesi: İşletme sahibi ve operasyon otomatik kuralları tek düğmeyle kaydeder.
 * Ekran son çalışmayı sunucunun kaydından yazar. Kaydedilemeyen seçim kaybolmaz.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useOtomatikKurallar } from './useOtomatikKurallar';

const YOL = '/crm/ayarlar/otomatik-kurallar';
const ciz = (rol: Parameters<typeof hookCiz>[1] = 'sahip') =>
  hookCiz(useOtomatikKurallar, rol, YOL, YOL);
type Model = ReturnType<typeof useOtomatikKurallar>;
const kural = (m: Model, kod: string) => m.kurallar.find((k) => k.kod === kod);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useOtomatikKurallar', () => {
  it('her kuralı tam cümleyle verir ve son çalışmayı söyler', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.kurallar).toHaveLength(7);
    expect(kural(m, 'gorev-gecikti')?.cumle).toBe(
      'Görev 3 gün gecikirse CRM yöneticiye haber verir.',
    );
    expect(m.kurallar.every((k) => !k.cumle.includes('{'))).toBe(true);
    expect(kural(m, 'gorev-gunu')?.gun).toBeNull();
    expect(m.gunSecenekleri).toHaveLength(30);
    expect(m.gunSecenekleri[0]).toEqual({ value: '1', label: '1 gün' });
    expect(m.sonCalisma).toMatch(/^Kurallar henüz hiç çalışmadı\./);
    expect(m.degisti).toBe(false);
  });

  it('gün değişince cümle değişir, geri alınan seçim değişiklik sayılmaz ve kayıt kalır', async () => {
    const kayit = ciz('operasyon');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.gunSec('gorev-gecikti', '5'));
    act(() => ilk.acKapat('sorumlu-yok', false));
    act(() => ilk.acKapat('sorumlu-yok', true));
    const secili = await bekle(kayit, (x) => x.degisti);
    expect(kural(secili, 'gorev-gecikti')?.cumle).toContain('Görev 5 gün');
    act(() => secili.kaydet());
    const sonra = await bekle(kayit, (x) => x.sonuc !== null);
    expect([sonra.sonuc, sonra.degisti]).toEqual(['Otomatik kuralları kaydettiniz.', false]);
    expect(kural(sonra, 'gorev-gecikti')?.gun).toBe('5');
  });

  it('kayıt başka yerde değiştiyse nedenini söyler ve seçimi korur', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await api.PUT('/crm/otomatik-kurallar', {
      body: { surum: '0', kurallar: [{ kod: 'aday-aranmadi', acik: true, gun: 2 }] },
    });
    act(() => ilk.acKapat('gorev-gunu', false));
    act(() => kayit.son?.kaydet());
    const sonra = await bekle(
      kayit,
      (x) => x.hata !== null && kural(x, 'aday-aranmadi')?.gun === '2',
    );
    expect(sonra.hata).toMatch(/^Bu kayıt siz bakarken değişti/);
    expect(kural(sonra, 'gorev-gunu')?.acik).toBe(false);
    act(() => kayit.son?.kaydet());
    await bekle(kayit, (x) => x.sonuc !== null && !x.degisti);
  });

  it('yetkisi olmayan rol kuralları göremez', async () => {
    const m = await bekle(ciz('ortak'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('yasak');
  });
});
