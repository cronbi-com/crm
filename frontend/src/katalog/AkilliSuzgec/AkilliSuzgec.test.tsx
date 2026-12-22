import { describe, expect, it } from 'vitest';
import { adrestekiParcalar, mevcutSuzgec, sonucuDenetle, uyanOneriler } from './denetim';

const sonuc = {
  arama: { durum: 'pasif', tur: 'cozum-ortagi', ay: '2026-10' },
  parcalar: [
    { anahtar: 'durum', deger: 'pasif', etiket: 'Durum: Pasif' },
    { anahtar: 'tur', deger: 'cozum-ortagi', etiket: 'Tür: Çözüm ortağı' },
    { anahtar: 'ay', deger: '2026-10', etiket: 'Ay: Ekim 2026' },
  ],
};

describe('akıllı süzgeç denetimi', () => {
  it('ekranın bilmediği anahtarı atar', () => {
    const d = sonucuDenetle(sonuc, ['tur', 'durum']);
    expect(d.arama).toEqual({ durum: 'pasif', tur: 'cozum-ortagi' });
    expect(d.atilanlar).toEqual(['Ay: Ekim 2026']);
  });

  it('doğrulayıcının kabul etmediği değeri atar', () => {
    const d = sonucuDenetle(sonuc, ['tur', 'durum'], (a) =>
      a.durum === 'etkin' ? a : { tur: a.tur },
    );
    expect(d.arama).toEqual({ tur: 'cozum-ortagi' });
    expect(d.parcalar.map((p) => p.etiket)).toEqual(['Tür: Çözüm ortağı']);
  });

  it('adresten kalkan parçayı göstermez', () => {
    const mevcut = mevcutSuzgec({ durum: 'pasif', sekme: 'kurallar' }, ['tur', 'durum']);
    expect(mevcut).toEqual({ durum: 'pasif' });
    expect(adrestekiParcalar(sonuc.parcalar, mevcut).map((p) => p.anahtar)).toEqual(['durum']);
  });

  it('yazılan metne uyan önerileri döner', () => {
    expect(uyanOneriler(['Pasif ortaklar', 'Etkin ortaklar'], 'PAS')).toEqual(['Pasif ortaklar']);
    expect(uyanOneriler(['A', 'B'], ' ')).toEqual(['A', 'B']);
  });
});
