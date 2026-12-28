import { afterEach, describe, expect, it } from 'vitest';
import { kisiTaslagiYaz, sahaDurumu, sahaSil, yeniTaslak } from '@/baglanti/saha';
import { sahaAc, sahaKapat } from '@/baglanti/saha/depo';
import { crmCihazKayitlari } from './oturum';

const KISI = { proje: 'istoc', eposta: 'deneme@ornek.com' };
afterEach(() => sahaSil());

describe('crmCihazKayitlari', () => {
  it('modül açık değilken de bekleyenleri sayar, silince cihazda kayıt kalmaz', async () => {
    sahaAc(KISI);
    kisiTaslagiYaz('aday:ADY-0001:yeni', {
      zaman: Date.now(),
      istek: { kimlik: 'istek-kimligi-1' },
      taslak: {
        ...yeniTaslak(),
        kisiler: [{ kimlik: 'k1', yuzler: {}, alanlar: { ad: 'Deniz Örnek' } }],
      },
    });
    sahaKapat();
    const kayitlar = crmCihazKayitlari();
    expect(kayitlar.bekleyen).toBe(1);
    await kayitlar.sil();
    expect(crmCihazKayitlari().bekleyen).toBe(0);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('Deniz');
    expect(sahaDurumu().kisiTaslaklari ?? {}).toEqual({});
  });
});
