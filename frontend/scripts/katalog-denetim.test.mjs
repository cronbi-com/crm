import { describe, expect, it } from 'vitest';
import {
  aiTaniminiDenetle,
  anaParcaliXAlimlari,
  dugmeYeriniDenetle,
  elleKatalogOzniteligi,
  kokuDenetle,
} from './katalog-denetim.mjs';

const gecerli = {
  anlam: 'Bir tutarı cümle içinde gösterir.',
  eylemler: ['acikla', 'sor'],
  uretilebilir: true,
  veriSemasi: { type: 'object', properties: {} },
  akis: false,
};

describe('aiTaniminiDenetle', () => {
  it('geçerli tanımı kabul eder', () => {
    expect(aiTaniminiDenetle(gecerli)).toEqual([]);
  });

  it('eksik ai bölümünü yakalar', () => {
    expect(aiTaniminiDenetle(undefined).length).toBe(1);
  });

  it('bilinmeyen eylemi ve şemasız üretilebilir parçayı yakalar', () => {
    const hatalar = aiTaniminiDenetle({ ...gecerli, eylemler: ['sil'], veriSemasi: {} });
    expect(hatalar.length).toBe(2);
  });

  it('üretilemeyen parçada dolu şemayı yakalar', () => {
    expect(aiTaniminiDenetle({ ...gecerli, uretilebilir: false }).length).toBe(1);
  });
});

describe('kok denetimi', () => {
  it('aiOznitelikleri kullanan ya da bağlamı aktaran kökü kabul eder', () => {
    expect(kokuDenetle("<div {...aiOznitelikleri('x', ai)} />")).toEqual([]);
    expect(kokuDenetle('<VeriTablosu ai={ai} />')).toEqual([]);
  });

  it('elle yazılmış data-katalog özniteliğini yakalar', () => {
    expect(kokuDenetle('<div data-katalog="x" />').length).toBe(1);
    expect(elleKatalogOzniteligi('<div data-katalog="x" />')).toBe(true);
    expect(elleKatalogOzniteligi('// data-katalog="x"\n<div />')).toBe(false);
  });
});

describe('anaParcaliXAlimlari', () => {
  it('ana parçası olan X parçalarını bulur, tür alımlarını atlar', () => {
    const metin = [
      "import { Bubble, Actions as A, type Sources } from '@ant-design/x';",
      "import type { Prompts } from '@ant-design/x';",
      "import { Suggestion } from '@ant-design/x';",
    ].join('\n');
    expect(anaParcaliXAlimlari(metin)).toEqual(['Actions', 'Suggestion']);
  });
});

describe('dugmeYeriniDenetle', () => {
  const tanim = (dugme, ozellikler = { aiDugmesi: 'Düğmeyi kapatır.' }, ad = 'Parca') => ({
    ad,
    ozellikler,
    ai: { eylemler: ['acikla', 'sor', 'rapor'], dugme },
  });
  const alanKodu =
    'aiDugmesi?: boolean; const aiAlan = aiAlani(ai, eylemler, aiDugmesi); <h2 />{aiAlan.dugme}';

  it('düğmeyi çizen alan parçasını kabul eder', () => {
    expect(dugmeYeriniDenetle(tanim('alan'), alanKodu)).toEqual([]);
  });

  it('kayıt alıp düğme çizmeyen alan parçasını yakalar', () => {
    const kod = "<div {...aiOznitelikleri('x', ai)} />";
    expect(dugmeYeriniDenetle(tanim('alan'), kod).length).toBe(2);
  });

  it('düğmeyi hazırlayıp çizmeyen alan parçasını yakalar', () => {
    const kod = 'aiDugmesi?: boolean; const aiAlan = aiAlani(ai, eylemler, aiDugmesi);';
    expect(dugmeYeriniDenetle(tanim('alan'), kod).length).toBe(1);
  });

  it('satır sonundaki yorumu kod saymaz', () => {
    const kod = 'aiDugmesi?: boolean; // aiAlani(ai, e, aiDugmesi) {aiAlan.dugme}';
    expect(dugmeYeriniDenetle(tanim('alan'), kod).length).toBe(2);
  });

  it('kayıt açıklayan parçanın "yok" demesini yakalar', () => {
    expect(dugmeYeriniDenetle(tanim('yok'), '').length).toBe(1);
    expect(dugmeYeriniDenetle(tanim('yok', {}, 'AiDugmesi'), '')).toEqual([]);
  });

  it('satır içi parçanın düğme çizmesini yakalar', () => {
    expect(dugmeYeriniDenetle(tanim('satirIci', {}, 'TutarCumlesi'), alanKodu).length).toBe(1);
  });

  it('listede olmayan parçanın satır içi demesini yakalar', () => {
    expect(dugmeYeriniDenetle(tanim('satirIci', {}, 'KararKarti'), '').length).toBe(1);
    expect(dugmeYeriniDenetle(tanim('satirIci', {}, 'DurumEtiketi'), '')).toEqual([]);
  });

  it('aktaran parçanın kararı aktarmasını ister', () => {
    expect(
      dugmeYeriniDenetle(tanim('aktar'), 'aiDugmesi?: boolean; <A aiDugmesi={aiDugmesi} />'),
    ).toEqual([]);
    expect(dugmeYeriniDenetle(tanim('aktar', {}), '<A />').length).toBe(2);
  });

  it('bilinmeyen yeri yakalar', () => {
    expect(dugmeYeriniDenetle(tanim(undefined), '').length).toBe(1);
  });
});
