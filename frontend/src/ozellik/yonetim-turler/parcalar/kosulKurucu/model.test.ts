/**
 * Kabul cümlesi: Yönetici koşulu adım adım kurar. Kurulan koşul JSONLogic olarak kaydedilir.
 * Aynı JSONLogic yeniden açılınca aynı koşul görünür. Desteklenmeyen biçim düzenlenmez.
 */
import { describe, expect, it } from 'vitest';
import {
  degiskenleriOku,
  islecleriSec,
  jsonLogicDuzenleyiciMi,
  jsonLogictenModel,
  kosuluDene,
  modelHatalari,
  modeldenJsonLogic,
} from './model';
import { ORNEK_DEGISKENLER, ORNEK_KOSUL_SEMASI, TOHUM_KOSUL } from './testVerisi';

/** Desteklenen biçimi modele çevirir. Desteklenmezse testi düşürür. */
function kesinModel(jsonLogic: unknown) {
  const model = jsonLogictenModel(jsonLogic);
  if (!model) throw new Error('Model okunamadı.');
  return model;
}

describe('degiskenleriOku', () => {
  it('x-degiskenler listesini okur', () => {
    const degiskenler = degiskenleriOku(ORNEK_KOSUL_SEMASI);
    expect(degiskenler.map((d) => d.ad)).toEqual([
      'ortak_turu',
      'katki',
      'tiklamadan_satisa_gun',
      'musteri_yasi_ay',
      'aylik_tahsilat',
    ]);
    expect(degiskenler[2]).toMatchObject({ tur: 'sayi', birim: 'gün' });
  });

  it('bozuk girdide boş liste ya da yalnız geçerli öğeleri verir', () => {
    expect(degiskenleriOku(null)).toEqual([]);
    expect(degiskenleriOku({ 'x-degiskenler': 'yok' })).toEqual([]);
    expect(
      degiskenleriOku({
        'x-degiskenler': [{ ad: 'a', etiket: 'A', tur: 'bilinmez' }, { ad: 'b' }, 3],
      }),
    ).toEqual([]);
  });
});

describe('jsonLogicDuzenleyiciMi', () => {
  it('yalnız x-duzenleyici jsonlogic ise doğrudur', () => {
    expect(jsonLogicDuzenleyiciMi(ORNEK_KOSUL_SEMASI)).toBe(true);
    expect(jsonLogicDuzenleyiciMi({ type: 'object' })).toBe(false);
    expect(jsonLogicDuzenleyiciMi(undefined)).toBe(false);
  });
});

describe('jsonLogictenModel ve modeldenJsonLogic', () => {
  it('tohum değeri modele çevirir ve aynı JSONLogic olarak geri yazar', () => {
    const model = jsonLogictenModel(TOHUM_KOSUL);
    expect(model).toEqual({
      baglac: 'and',
      satirlar: [
        { degisken: 'ortak_turu', islec: '==', deger: 'marka-elcisi' },
        { degisken: 'tiklamadan_satisa_gun', islec: '<=', deger: 120 },
      ],
    });
    expect(modeldenJsonLogic(kesinModel(TOHUM_KOSUL))).toEqual(TOHUM_KOSUL);
  });

  it('tek satırı ve/veya sarmalı olmadan yazar ve okur', () => {
    const tek = { '>=': [{ var: 'aylik_tahsilat' }, 50000] };
    const model = jsonLogictenModel(tek);
    expect(model).toEqual({
      baglac: 'and',
      satirlar: [{ degisken: 'aylik_tahsilat', islec: '>=', deger: 50000 }],
    });
    expect(modeldenJsonLogic(kesinModel(tek))).toEqual(tek);
  });

  it('veya grubunu korur', () => {
    const veya = {
      or: [{ '==': [{ var: 'katki' }, 'kapatir'] }, { '<': [{ var: 'musteri_yasi_ay' }, 6] }],
    };
    const model = jsonLogictenModel(veya);
    expect(model?.baglac).toBe('or');
    expect(modeldenJsonLogic(kesinModel(veya))).toEqual(veya);
  });

  it('boş değerli satırı da gidiş dönüşte korur', () => {
    const model = {
      baglac: 'and' as const,
      satirlar: [{ degisken: 'katki', islec: '!=' as const, deger: null }],
    };
    expect(jsonLogictenModel(modeldenJsonLogic(model))).toEqual(model);
  });

  it('iç içe grup, bilinmeyen işlem ve ters sırayı desteklemez', () => {
    expect(
      jsonLogictenModel({
        and: [{ or: [{ '==': [{ var: 'katki' }, 'kapatir'] }] }],
      }),
    ).toBeNull();
    expect(jsonLogictenModel({ in: [{ var: 'katki' }, ['kapatir']] })).toBeNull();
    expect(jsonLogictenModel({ '==': [5, { var: 'katki' }] })).toBeNull();
    expect(jsonLogictenModel({ '==': [{ var: 'katki' }, 'a'], '!=': [] })).toBeNull();
    expect(jsonLogictenModel('metin')).toBeNull();
    expect(jsonLogictenModel(null)).toBeNull();
  });
});

describe('islecleriSec', () => {
  it('seçim alanında yalnız eşittir ve eşit değil verir', () => {
    expect(islecleriSec('secim')).toEqual(['==', '!=']);
  });

  it('sayı ve tutar alanında altı karşılaştırmayı verir', () => {
    expect(islecleriSec('sayi')).toEqual(['==', '!=', '<', '<=', '>', '>=']);
    expect(islecleriSec('tutar')).toEqual(['==', '!=', '<', '<=', '>', '>=']);
  });
});

describe('modelHatalari', () => {
  it('geçerli tohum modelde hata yoktur', () => {
    expect(modelHatalari(kesinModel(TOHUM_KOSUL), ORNEK_DEGISKENLER)).toEqual([]);
  });

  it('boş değeri, boş listeyi ve uymayan karşılaştırmayı söyler', () => {
    expect(
      modelHatalari(
        { baglac: 'and', satirlar: [{ degisken: 'katki', islec: '==', deger: null }] },
        ORNEK_DEGISKENLER,
      ),
    ).toEqual(['1. koşulun değerini girin.']);
    expect(modelHatalari({ baglac: 'and', satirlar: [] }, ORNEK_DEGISKENLER)).toEqual([
      'En az bir koşul ekleyin.',
    ]);
    expect(
      modelHatalari(
        {
          baglac: 'or',
          satirlar: [
            { degisken: 'katki', islec: '==', deger: 'kapatir' },
            { degisken: 'katki', islec: '<', deger: 'kapatir' },
            { degisken: 'yok', islec: '==', deger: 1 },
            { degisken: 'katki', islec: '==', deger: 'baska' },
          ],
        },
        ORNEK_DEGISKENLER,
      ),
    ).toEqual([
      '2. koşulun karşılaştırması bu alana uymuyor. Başka bir karşılaştırma seçin.',
      '3. koşulda bilinmeyen bir alan var. Listeden bir alan seçin.',
      '4. koşulun değeri listede yok. Listeden bir değer seçin.',
    ]);
  });
});

describe('kosuluDene', () => {
  it('tohum koşulu doğru ve yanlış örneklerle dener', () => {
    expect(kosuluDene(TOHUM_KOSUL, { ortak_turu: 'marka-elcisi', tiklamadan_satisa_gun: 90 })).toBe(
      true,
    );
    expect(
      kosuluDene(TOHUM_KOSUL, { ortak_turu: 'marka-elcisi', tiklamadan_satisa_gun: 121 }),
    ).toBe(false);
    expect(kosuluDene(TOHUM_KOSUL, { ortak_turu: 'bayi', tiklamadan_satisa_gun: 10 })).toBe(false);
  });

  it('veya grubunda bir koşul yeterlidir', () => {
    const veya = {
      or: [{ '>': [{ var: 'aylik_tahsilat' }, 1000] }, { '!=': [{ var: 'katki' }, 'tanistir'] }],
    };
    expect(kosuluDene(veya, { aylik_tahsilat: 500, katki: 'kapatir' })).toBe(true);
    expect(kosuluDene(veya, { aylik_tahsilat: 500, katki: 'tanistir' })).toBe(false);
    expect(kosuluDene(veya, { aylik_tahsilat: 1500, katki: 'tanistir' })).toBe(true);
  });

  it('desteklenmeyen işlemde null verir', () => {
    expect(kosuluDene({ in: [{ var: 'katki' }, ['a']] }, {})).toBeNull();
    expect(kosuluDene({ and: [{ map: [] }] }, {})).toBeNull();
  });
});
