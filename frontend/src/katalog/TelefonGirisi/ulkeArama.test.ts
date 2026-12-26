import { describe, expect, it } from 'vitest';
import { ulkeAra } from './ulkeArama';
import { ULKELER } from './ulkeler';
import { ULKE_SOZLERI } from './ulkeSozleri';

const ilk = (soz: string) => ulkeAra(soz).ulkeler[0]?.iso;

describe('ülke araması', () => {
  it.each([
    'Türkiye',
    'turkiye',
    'TÜRKİYE',
    'TURKIYE',
    'Turkey',
    'tr',
    'TR',
    'try',
    'tur',
    'türk',
    '90',
    '+90',
    '0090',
    't',
    'trkiye',
    'tukiye',
    'turkye',
    'türkyie',
    'turkei',
    'kktc',
    'kuzey kıbrıs',
  ])('"%s" yazınca Türkiye en üstte çıkar', (soz) => {
    expect(ilk(soz)).toBe('TR');
    expect(ulkeAra(soz).bulundu).toBe(true);
  });

  it.each([
    ['almanya', 'DE'],
    ['germany', 'DE'],
    ['almnya', 'DE'],
    ['de', 'DE'],
    ['deutschland', 'DE'],
    ['ingiltere', 'GB'],
    ['uk', 'GB'],
    ['england', 'GB'],
    ['amerika', 'US'],
    ['usa', 'US'],
    ['abd', 'US'],
    ['+1', 'US'],
    ['44', 'GB'],
    ['rusya', 'RU'],
    ['azerbeycan', 'AZ'],
    ['irak', 'IQ'],
    ['iran', 'IR'],
    ['hollanda', 'NL'],
    ['tunus', 'TN'],
    ['dubai', 'AE'],
    ['deu', 'DE'],
    ['D', 'DE'],
    ['münih', 'DE'],
    ['alman', 'DE'],
    ['fransız', 'FR'],
    ['gbr', 'GB'],
    ['sterlin', 'GB'],
    ['gbp', 'GB'],
    ['londra', 'GB'],
    ['ingiliz', 'GB'],
    ['u.s.a.', 'US'],
    ['usd', 'US'],
    ['dolar', 'US'],
    ['$', 'US'],
    ['new york', 'US'],
    ['rub', 'RU'],
    ['ruble', 'RU'],
    ['Россия', 'RU'],
    ['moskova', 'RU'],
    ['ksa', 'SA'],
    ['arabistan', 'SA'],
    ['riyal', 'SA'],
    ['السعودية', 'SA'],
    ['bih', 'BA'],
    ['bosna', 'BA'],
    ['slo', 'SI'],
    ['bakü', 'AZ'],
    ['manat', 'AZ'],
    ['azn', 'AZ'],
    ['españa', 'ES'],
    ['ελλάδα', 'GR'],
    ['yunan', 'GR'],
    ['atina', 'GR'],
    ['jpy', 'JP'],
    ['yen', 'JP'],
    ['日本', 'JP'],
    ['çin', 'CN'],
    ['china', 'CN'],
    ['chf', 'CH'],
    ['isviçre', 'CH'],
    ['kahire', 'EG'],
    ['uae', 'AE'],
    ['dirhem', 'AE'],
    ['bağdat', 'IQ'],
    ['erbil', 'IQ'],
    ['tiflis', 'GE'],
    ['rks', 'XK'],
    ['kosova', 'XK'],
    ['kıbrıs', 'CY'],
    ['kore', 'KR'],
    ['pln', 'PL'],
    ['zloti', 'PL'],
  ])('"%s" yazınca doğru ülke en üstte çıkar', (soz, iso) => {
    expect(ilk(soz)).toBe(iso);
  });

  it('euro yazınca euro kullanan ülkeler çıkar', () => {
    const kodlar = ulkeAra('euro').ulkeler.map((u) => u.iso);
    expect(kodlar).toEqual(expect.arrayContaining(['DE', 'FR', 'IT', 'NL', 'ES', 'GR', 'BG']));
    expect(kodlar).not.toContain('TR');
  });

  it('dolar kodunda ABD önce gelir, dolar kullanan öteki ülkeler alfabe sırasındadır', () => {
    const adlar = ulkeAra('usd').ulkeler.map((u) => u.ad);
    expect(adlar[0]).toBe('Amerika Birleşik Devletleri');
    expect(adlar.slice(1)).toEqual([...adlar.slice(1)].sort((a, b) => a.localeCompare(b, 'tr')));
  });

  it('her ülke kendi adı, kısaltması ve telefon koduyla bulunur', () => {
    for (const ulke of ULKELER) {
      expect(ilk(ulke.iso), ulke.iso).toBe(ulke.iso);
      for (const soz of [ulke.ad, ULKE_SOZLERI.get(ulke.iso)?.uclu ?? '']) {
        expect(ilk(soz), soz).toBe(ulke.iso);
      }
      expect(ulkeAra(`+${ulke.kod}`).ulkeler).toContain(ulke);
      for (const para of ULKE_SOZLERI.get(ulke.iso)?.paralar ?? []) {
        expect(ulkeAra(para).ulkeler, para).toContain(ulke);
      }
    }
  });

  it.each(['gibigegege', 'qqqq', '999999'])(
    '"%s" hiçbir ülkeye uymaz, Türkiye yine görünür',
    (soz) => {
      const sonuc = ulkeAra(soz);
      expect(sonuc.bulundu).toBe(false);
      expect(sonuc.ulkeler.map((u) => u.iso)).toContain('TR');
    },
  );

  it('boş aramada bütün ülkeler görünür, Türkiye en üsttedir', () => {
    const { ulkeler, bulundu } = ulkeAra('  ');
    expect(bulundu).toBe(true);
    expect(ulkeler.length).toBeGreaterThan(200);
    expect(ulkeler[0]?.iso).toBe('TR');
  });
});
