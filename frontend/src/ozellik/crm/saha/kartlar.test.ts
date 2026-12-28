/**
 * Kabul cümlesi: İki kartın bilgisi birbirine karışmaz. Sistem emin değilse kişiye tek soru sorar.
 */
import { describe, expect, it } from 'vitest';
import { KART_OKUNMADI } from '@/baglanti/api/mock/kartvizit';
import type { KartBilgisi, SahaKisisi } from '@/baglanti/saha';
import {
  firmaAnahtari,
  firmaKumeleri,
  kalaniYaz,
  kartSorusu,
  okunanlariYaz,
  ortakFirma,
  soruyuCevapla,
  yuzuKoy,
} from './kartlar';

const CEP = '+90 555 010 20 30';
const SABIT = '+90 212 555 01 02';
const oku = (bilgi: Partial<KartBilgisi>): KartBilgisi => ({
  ...KART_OKUNMADI,
  okundu: true,
  ...bilgi,
});
const yuz = (sonuc?: Partial<KartBilgisi>) => ({
  foto: 'f',
  deneme: 1,
  ...(sonuc ? { okuma: 'okundu' as const, sonuc: oku(sonuc) } : { okuma: 'bekliyor' as const }),
});
const kart = (kimlik: string, on: Partial<KartBilgisi>, arka?: Partial<KartBilgisi>): SahaKisisi =>
  okunanlariYaz({
    kimlik,
    alanlar: {},
    yuzler: { on: yuz(on), ...(arka ? { arka: yuz(arka) } : {}) },
  });
const EGE = { ad: 'Ege', soyad: 'Örnek', kurum: 'Örnek Mobilya', telefonlar: [SABIT, CEP] };

describe('kartın bilgisi', () => {
  it('cep numarası seçili gelir, öteki numara da durur', () => {
    const k = kart('bir', EGE);
    expect(k.alanlar).toMatchObject({ ad: 'Ege Örnek', telefon: CEP, kurum_adi: 'Örnek Mobilya' });
    expect(k.telefonlar).toEqual([SABIT, CEP]);
  });

  it('arka yüz yalnız boş alanları doldurur ve ön yüzü bekler', () => {
    const arka = yuz({
      ad: 'Dr. Ege',
      soyad: 'ÖRNEK',
      kurum: 'Başka Ad',
      eposta: 'ege@ornek.test',
    });
    const bekleyen = okunanlariYaz({ kimlik: 'bir', alanlar: {}, yuzler: { on: yuz(), arka } });
    expect(bekleyen.alanlar).toEqual({});
    const biten = okunanlariYaz({ ...bekleyen, yuzler: { on: yuz(EGE), arka } });
    expect(biten.alanlar).toMatchObject({ kurum_adi: 'Örnek Mobilya', eposta: 'ege@ornek.test' });
  });

  it('yazılan ve imlecin durduğu alana dokunmaz', () => {
    const k = okunanlariYaz(
      { kimlik: 'bir', alanlar: { ad: 'Elle Yazılan' }, yuzler: { on: yuz(EGE) } },
      'telefon',
    );
    expect(k.alanlar).toMatchObject({ ad: 'Elle Yazılan', kurum_adi: 'Örnek Mobilya' });
    expect(k.alanlar.telefon).toBeUndefined();
    expect(kalaniYaz(k).alanlar.telefon).toBe(CEP);
  });

  it('ön yüz yeniden çekilince eski kartın bilgisi gider, arka yüz yeniden işlenir', () => {
    const k = yuzuKoy(kart('bir', EGE, { eposta: 'ege@ornek.test' }), 'on', 'yeni');
    expect(k.alanlar).toMatchObject({ ad: '', eposta: '' });
    expect(k.yuzler).toMatchObject({ on: { deneme: 2 }, arka: { islendi: false } });
  });
});

describe('"Bu iki fotoğraf aynı kişinin mi?" sorusu', () => {
  it('arka yüzde başka ad okunursa hiçbir alan dolmaz', () => {
    const k = kart('bir', EGE, { ad: 'Ece', soyad: 'Kartlı', eposta: 'ece@ornek.test' });
    expect(k.alanlar.eposta).toBeUndefined();
    const soru = kartSorusu([k]);
    if (!soru) throw new Error('soru yok');
    expect(soruyuCevapla([k], soru, true, 'yeni').kisiler[0]?.alanlar).toMatchObject({
      ad: 'Ege Örnek',
      eposta: 'ece@ornek.test',
    });
    const { kisiler, cevap } = soruyuCevapla([k], soru, false, 'yeni');
    expect(kisiler.map((x) => x.alanlar.ad)).toEqual(['Ege Örnek', 'Ece Kartlı']);
    expect(kisiler[0]?.yuzler.arka).toBeUndefined();
    expect(kartSorusu(kisiler, [cevap])).toBeNull();
  });

  it('adsız kart önceki kartın arka yüzü olabilir', () => {
    const kisiler = [kart('bir', EGE), kart('iki', { adres: 'İstoç 5. Ada' })];
    const soru = kartSorusu(kisiler);
    expect(soru).toMatchObject({ tur: 'kart', ilk: { kimlik: 'bir' }, ikinci: { kimlik: 'iki' } });
    if (!soru) return;
    const sonuc = soruyuCevapla(kisiler, soru, true, 'yeni').kisiler;
    expect(sonuc).toHaveLength(1);
    expect(sonuc[0]).toMatchObject({ kartEki: 'İstoç 5. Ada', yuzler: { arka: { foto: 'f' } } });
  });

  it('aynı cep sorulur, ortak firma numarası ve okunmayan kart sorulmaz', () => {
    const ayni = [kart('bir', EGE), kart('iki', { ad: 'E.', telefonlar: [CEP] })];
    expect(kartSorusu(ayni)?.ikinci.kimlik).toBe('iki');
    const ortak = [
      kart('bir', { ad: 'Ege', telefonlar: [SABIT] }),
      kart('iki', { ad: 'Ece', telefonlar: [SABIT] }),
    ];
    expect(kartSorusu(ortak)).toBeNull();
    const okunan = { kimlik: 'uc', alanlar: {}, yuzler: { on: yuz() } };
    expect(kartSorusu([...ortak, okunan])).toBeNull();
  });
});

describe('firma', () => {
  it('büyük harf ve şirket eki fark sayılmaz', () => {
    const adlar = ['Örnek Mobilya', 'ÖRNEK MOBİLYA LTD. ŞTİ.', 'Örnek Mobilya San. ve Tic. A.Ş.'];
    expect(new Set(adlar.map(firmaAnahtari)).size).toBe(1);
    expect(firmaAnahtari('A.Ş.')).not.toBe('');
  });

  it('kartlar firmaya göre ayrılır, firması okunmayan kart öncekiyle kalır', () => {
    const kisiler = [
      kart('bir', EGE),
      kart('iki', { ad: 'Ece' }),
      kart('uc', { ad: 'Efe', kurum: 'Başka Firma' }),
      kart('dort', { ad: 'Ela', kurum: 'ÖRNEK MOBİLYA A.Ş.' }),
    ];
    expect(firmaKumeleri(kisiler).map((k) => [k.kurum, k.kisiler.map((x) => x.kimlik)])).toEqual([
      ['Örnek Mobilya', ['bir', 'iki', 'dort']],
      ['Başka Firma', ['uc']],
    ]);
    expect(ortakFirma({}, kisiler)).toBe('Örnek Mobilya');
    expect(ortakFirma({ kurum_adi: '' }, kisiler)).toBe('');
  });
});
