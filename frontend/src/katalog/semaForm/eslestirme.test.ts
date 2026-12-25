import { describe, expect, it } from 'vitest';
import { alanTuruBelirle, KONTROL_ESLEMESI } from './eslestirme';
import type { JsonSema } from './sema';

describe('alanTuruBelirle', () => {
  const durumlar: [JsonSema, string][] = [
    [{ type: 'string' }, 'metin'],
    [{ type: 'string', format: 'email' }, 'eposta'],
    [{ type: 'string', format: 'uri' }, 'adres'],
    [{ type: 'string', format: 'date' }, 'tarih'],
    [{ type: 'string', format: 'password' }, 'parola'],
    [{ type: 'string', format: 'cok-satir' }, 'cokSatir'],
    [{ type: 'string', format: 'telefon' }, 'telefon'],
    [{ type: 'string', enum: ['a', 'b'] }, 'secim'],
    [{ enum: ['a', 'b'] }, 'secim'],
    [{ type: ['string', 'null'] }, 'metin'],
    [{ type: 'number' }, 'sayi'],
    [{ type: 'integer' }, 'tamSayi'],
    [{ type: 'boolean' }, 'evetHayir'],
    [{ type: 'array', items: { type: 'string', enum: ['a'] } }, 'cokluSecim'],
    [{ type: 'array', items: { type: 'object', properties: {} } }, 'liste'],
    [{ type: 'array', items: { type: 'string' } }, 'liste'],
    [{ type: 'object', properties: {} }, 'nesne'],
    [{ type: 'gizem' }, 'bilinmeyen'],
    [{}, 'bilinmeyen'],
  ];

  it.each(durumlar)('%j şeması %s türüne eşlenir', (sema, beklenen) => {
    expect(alanTuruBelirle(sema)).toBe(beklenen);
  });

  it('her alan türünün onaylı bir antd kontrolü vardır', () => {
    expect(KONTROL_ESLEMESI.tarih).toBe('DatePicker');
    expect(KONTROL_ESLEMESI.secim).toBe('Select');
    expect(KONTROL_ESLEMESI.liste).toBe('Form.List');
    expect(KONTROL_ESLEMESI.nesne).toBe('fieldset');
  });
});
