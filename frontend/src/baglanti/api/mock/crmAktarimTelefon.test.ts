/**
 * Kabul cümlesi: "0532 ..." ya da "532 ..." diye yazılan numara "+90" ile tamamlanır. Benzer kayıt bu
 * numarayla aranır. Belirsiz numara tahmin edilmez. Beklenen değerler backend testindekilerle aynıdır.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import { turkiyeNumarasi } from './telefon';

const TAM = '+90 532 123 45 67';
const BELIRSIZ = [
  '123 45 67',
  '1321234567',
  '0049 30 901820',
  '0532 123 45 6',
  '0532 123 45 67 / 0533 123 45 67',
  '0532 123 45 67 dahili 4',
  '5,32E+09',
];
const satirlar = (numaralar: readonly string[]) => [
  ['Ad', 'Telefon'],
  ...numaralar.map((no, i) => [`Telefonlu Kişi ${i}`, no]),
];
const onizle = async (liste: 'aday' | 'kisi', numaralar: readonly string[]) => {
  const { data } = await api.POST('/crm/ice-aktar/onizle', {
    body: {
      liste,
      satirlar: satirlar(numaralar),
      ...(liste === 'aday' ? { kaynak: 'fuar' as const } : {}),
    },
  });
  if (!data) throw new Error('Denetim yanıt vermedi.');
  return data;
};

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('dosyadaki telefon numarası', () => {
  it.each([
    '0532 123 45 67',
    '532 123 45 67',
    '(0532) 123-45-67',
    '0532.123.45.67',
    '90 532 123 45 67',
    '0090 532 123 45 67',
    '5321234567',
    '5321234567.0',
  ])('%s yazımını +90 ile tamamlar', (yazim) => {
    expect(turkiyeNumarasi(yazim)).toBe(TAM);
  });

  it.each([...BELIRSIZ, '', TAM, '+49 30 901820'])('%s yazımına dokunmaz', (yazim) => {
    expect(turkiyeNumarasi(yazim)).toBeNull();
  });

  it.each(['aday', 'kisi'] as const)(
    '%s listesinde tamamlar, sayısını verir, belirsizi ayırır',
    async (liste) => {
      ornekRolSec('ortak');
      const denetim = await onizle(liste, ['0532 123 45 67', '5331234567.0', '+90 534 123 45 67']);
      expect(denetim.satirlar.map((s) => [s.durum, s.telefon])).toEqual([
        ['yeni', TAM],
        ['yeni', '+90 533 123 45 67'],
        ['yeni', '+90 534 123 45 67'],
      ]);
      expect(denetim.tamamlanan_telefon_sayisi).toBe(2);
      const belirsiz = await onizle(liste, BELIRSIZ);
      expect(new Set(belirsiz.satirlar.map((s) => `${s.durum} ${s.cumle}`))).toEqual(
        new Set(['hatali Telefon alanını düzeltin.']),
      );
      expect(belirsiz.tamamlanan_telefon_sayisi).toBe(0);
    },
  );

  it('benzer kaydı tamamlanan numarayla arar', async () => {
    ornekRolSec('ortak');
    await api.POST('/crm/ice-aktar', {
      body: { liste: 'aday', kaynak: 'fuar', satirlar: satirlar(['0532 123 45 67']) },
    });
    expect(crmDeposu().adaylar.at(-1)?.telefon).toBe(TAM);
    const denetim = await onizle('aday', ['5321234567', '0533 123 45 67', '90 533 123 45 67']);
    expect(denetim.satirlar.map((s) => s.cumle)).toEqual([
      'Benzer bir kayıt zaten var.',
      'Bu aday eklenecek.',
      'Bu satır dosyada iki kez var.',
    ]);
  });
});
