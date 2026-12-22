/**
 * Kabul cümlesi: Sahip her sürümün durumunu ve yürürlük tarihini cümleyle okur.
 */
import { describe, expect, it } from 'vitest';
import { surumEtiketi, yururlukCumlesi } from './surumBilgisi';

describe('sürüm bilgisi', () => {
  it('yürürlük tarihini duruma göre cümleyle yazar', () => {
    expect(yururlukCumlesi('yururlukte', '2024-05-01')).toBe(
      'Bu sürüm 1 Mayıs 2024 Çarşamba gününden beri geçerli.',
    );
    expect(yururlukCumlesi('onayli', '2027-01-01')).toBe(
      'Bu sürüm 1 Ocak 2027 Cuma günü yürürlüğe girecek.',
    );
    expect(yururlukCumlesi('taslak', '2027-01-01')).toBe(
      'Bu taslak yayınlanırsa 1 Ocak 2027 Cuma günü yürürlüğe girer.',
    );
    expect(yururlukCumlesi('taslak', null)).toBe('Yürürlük tarihi henüz seçilmedi.');
    expect(yururlukCumlesi('eski', '2024-05-01')).toBe('Bu sürüm artık geçerli değil.');
  });

  it('durumu katalog etiketine eşler', () => {
    expect(surumEtiketi('taslak')).toEqual({ durum: 'taslak' });
    expect(surumEtiketi('onayli')).toEqual({ durum: 'onayli' });
    expect(surumEtiketi('yururlukte')).toEqual({ durum: 'onayli', metin: 'Yürürlükte' });
    expect(surumEtiketi('eski')).toEqual({ durum: 'kapandi', metin: 'Eski' });
  });
});
