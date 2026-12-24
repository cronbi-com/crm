import i18n from 'i18next';
import { describe, expect, it } from 'vitest';
import {
  anahtarDurumAdi,
  anahtarDurumu,
  genelEtiket,
  sinirCumlesi,
  siraTasi,
  sonDortMetni,
  zamanMetni,
} from './model';

const t = i18n.t.bind(i18n);

describe('yapay zekâ ekranının saf yardımcıları', () => {
  it('kapalı anahtarı durumundan bağımsız "Kapalı" yazar', () => {
    expect(anahtarDurumu({ durum: 'hazir', etkin: false })).toBe('kapali');
    expect(anahtarDurumu({ durum: 'tukendi', etkin: true })).toBe('tukendi');
    expect(
      (['hazir', 'bekliyor', 'tukendi', 'gecersiz', 'kapali'] as const).map((d) =>
        anahtarDurumAdi(t, d),
      ),
    ).toEqual(['Hazır', 'Bekliyor', 'Tükendi', 'Geçersiz', 'Kapalı']);
  });

  it('genel durumu kelimeyle etiketler', () => {
    expect(genelEtiket(t, null).metin).toBe('Hazır');
    expect(genelEtiket(t, 'kapali').metin).toBe('Kapalı');
    expect(genelEtiket(t, 'ayar-yok').metin).toBe('Bağlı değil');
    expect(genelEtiket(t, 'hepsi-kullanilamaz').metin).toBe('Kullanılamıyor');
  });

  it('anahtarın yalnız son dört harfini yazar', () => {
    expect(sonDortMetni(t, '1111')).toBe('•••• 1111');
    expect(sonDortMetni(t, '')).toBe('Bu anahtarın son dört harfi yok.');
  });

  it('sıfır sınırı "sınır yok" diye söyler', () => {
    expect(sinirCumlesi(t, 'proje', 0)).toBe('Projelerin günlük sınırı yok.');
    expect(sinirCumlesi(t, 'proje', 1500)).toBe('Bir proje günde en çok 1.500 istek yapar.');
    expect(sinirCumlesi(t, 'kullanici', 0)).toBe('Kullanıcıların günlük sınırı yok.');
    expect(sinirCumlesi(t, 'kullanici', 40)).toBe('Bir kullanıcı günde en çok 40 istek yapar.');
  });

  it('sunucunun anını gün adı ve saatle yazar, okunamayan anı uydurmaz', () => {
    expect(zamanMetni(t, '2026-11-18 13:55:02')).toBe('18 Kasım 2026 Çarşamba günü saat 13.55');
    expect(zamanMetni(t, '2026-12-23T09:05:00+03:00')).toBe(
      '23 Aralık 2026 Çarşamba günü saat 09.05',
    );
    expect(zamanMetni(t, null)).toBeNull();
    expect(zamanMetni(t, 'dün')).toBeNull();
  });

  it('sağlayıcıyı bir sıra taşır', () => {
    const kodlar = ['anthropic', 'openai', 'gemini'];
    expect(siraTasi(kodlar, 'openai', -1)).toEqual(['openai', 'anthropic', 'gemini']);
    expect(siraTasi(kodlar, 'openai', 1)).toEqual(['anthropic', 'gemini', 'openai']);
    expect(siraTasi(kodlar, 'anthropic', -1)).toBeNull();
    expect(siraTasi(kodlar, 'gemini', 1)).toBeNull();
    expect(siraTasi(kodlar, 'yok', 1)).toBeNull();
    expect(kodlar).toEqual(['anthropic', 'openai', 'gemini']);
  });
});
