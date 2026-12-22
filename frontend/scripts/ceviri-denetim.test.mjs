// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  anahtarlariBul,
  anahtarlariDuzlestir,
  ceviriDenetle,
  calistir,
} from './ceviri-denetim.mjs';

const ceviriler = {
  ortak: { uygulama: { ad: 'Satış Ortaklığı' }, sayac_one: 'Bir kayıt', sayac_other: 'Kayıtlar' },
  hakedis: {
    rotalar: { 'hakedis-ay': { baslik: 'Ayın hakedişi', soru: 'Bu ay ne kazandınız?' } },
    kullanilmayan: 'Bu metin kullanılmıyor.',
  },
  hata: { rotalar: { 'hata-404': { baslik: 'Sayfa yok', soru: 'Ne yapabilirsiniz?' } } },
};

const adresler = [{ kimlik: 'hakedis-ay', ozellik: 'hakedis' }];
const ozellikler = ['hakedis', 'hata'];
const hepsiVar = () => true;

function denetimYap(kaynaklar, ek = {}) {
  return ceviriDenetle({
    ceviriler,
    kaynaklar,
    adresler,
    ozellikler,
    dosyaVarMi: hepsiVar,
    ...ek,
  });
}

describe('anahtarlariDuzlestir', () => {
  it('iç içe anahtarları noktayla birleştirir', () => {
    expect(anahtarlariDuzlestir(ceviriler.hakedis)).toEqual([
      'rotalar.hakedis-ay.baslik',
      'rotalar.hakedis-ay.soru',
      'kullanilmayan',
    ]);
  });
});

describe('anahtarlariBul', () => {
  it('t(), i18nKey ve şablon anahtarlarını bulur', () => {
    const metin = [
      "t('ortak:uygulama.ad')",
      't("hakedis:rotalar.hakedis-ay.baslik")',
      '<Trans i18nKey="hata:rotalar.hata-404.soru" />',
      't(`${adres.ozellik}:rotalar.${adres.kimlik}.baslik`)',
      't(`ortak:${ad}`)',
      'i18n.t(`ortak:uygulama.ad`)',
    ].join('\n');
    const sonuc = anahtarlariBul(metin);
    expect(sonuc.anahtarlar.map((a) => a.anahtar)).toEqual([
      'ortak:uygulama.ad',
      'hakedis:rotalar.hakedis-ay.baslik',
      'hata:rotalar.hata-404.soru',
      'ortak:uygulama.ad',
    ]);
    expect(sonuc.sablonlar.map((s) => s.izinli)).toEqual([true, false]);
  });

  it('başka adla biten işlevleri saymaz', () => {
    expect(anahtarlariBul("format('ortak:yok')").anahtarlar).toEqual([]);
  });
});

describe('ceviriDenetle', () => {
  it('iyi örnekte hata vermez', () => {
    const sonuc = denetimYap([
      {
        dosya: 'src/ozellik/hakedis/index.tsx',
        metin: "t('ortak:uygulama.ad'); t('ortak:sayac', { count: 2 })",
      },
    ]);
    expect(sonuc.hatalar).toEqual([]);
    expect(sonuc.uyarilar.some((u) => u.includes('hakedis:kullanilmayan'))).toBe(true);
  });

  it('eksik anahtarı hata sayar', () => {
    const sonuc = denetimYap([{ dosya: 'src/a.tsx', metin: "t('ortak:uygulama.yok')" }]);
    expect(sonuc.hatalar).toHaveLength(1);
    expect(sonuc.hatalar[0]).toContain('ortak:uygulama.yok');
  });

  it('ad alanı olmayan ve bilinmeyen ad alanlı anahtarı hata sayar', () => {
    const sonuc = denetimYap([
      { dosya: 'src/a.tsx', metin: "t('uygulama.ad'); t('bilinmeyen:x')" },
    ]);
    expect(sonuc.hatalar).toHaveLength(2);
  });

  it('izinsiz şablon anahtarını hata sayar', () => {
    const sonuc = denetimYap([{ dosya: 'src/a.tsx', metin: 't(`ortak:${ad}`)' }]);
    expect(sonuc.hatalar).toHaveLength(1);
  });

  it('adres başlığı ve sorusu eksikse hata verir', () => {
    const sonuc = denetimYap([], {
      adresler: [...adresler, { kimlik: 'hakedis-aylar', ozellik: 'hakedis' }],
    });
    expect(sonuc.hatalar).toEqual([
      expect.stringContaining('hakedis:rotalar.hakedis-aylar.baslik'),
      expect.stringContaining('hakedis:rotalar.hakedis-aylar.soru'),
    ]);
  });

  it('404 başlığı eksikse hata verir', () => {
    const sonuc = denetimYap([], { ceviriler: { ...ceviriler, hata: {} } });
    expect(sonuc.hatalar.some((h) => h.includes('hata:rotalar.hata-404.baslik'))).toBe(true);
  });

  it('özelliğin çeviri dosyası ya da sayfası yoksa hata verir', () => {
    const sonuc = denetimYap([], {
      ozellikler: ['hakedis', 'hata', 'ag'],
      dosyaVarMi: (yol) => !yol.includes('/ag'),
    });
    expect(sonuc.hatalar).toEqual([
      expect.stringContaining('src/ceviri/tr/ag.json'),
      expect.stringContaining('src/ozellik/ag/index.tsx'),
    ]);
  });
});

describe('calistir', () => {
  it('depodaki gerçek dosyalarla çalışır ve sonuç döndürür', async () => {
    const sonuc = await calistir();
    expect(Array.isArray(sonuc.hatalar)).toBe(true);
    expect(Array.isArray(sonuc.uyarilar)).toBe(true);
  });
});
