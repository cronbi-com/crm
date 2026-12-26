/**
 * Kabul cümlesi: Ortak elindeki aday listesini CSV dosyasıyla ekler. Sunucu yeni, benzeri olan ve
 * hatalı satırı ayırır. Yalnız yeni adaylar eklenir.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { EXCEL_TURU, ornekExcelBaytlari } from '../test/ornekExcel';
import { useIceAktarma } from './useIceAktarma';

const ciz = () =>
  hookCiz(useIceAktarma, 'ortak', '/crm/adaylar/ice-aktar', '/crm/adaylar/ice-aktar');
const cizKurum = (rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(() => useIceAktarma('kurum'), rol, '/crm/kurumlar/ice-aktar', '/crm/kurumlar/ice-aktar');
const cizKisi = () =>
  hookCiz(() => useIceAktarma('kisi'), 'ortak', '/crm/kisiler/ice-aktar', '/crm/kisiler/ice-aktar');
const excel = (ad = 'kurumlar.xlsx') => new File([ornekExcelBaytlari()], ad, { type: EXCEL_TURU });
const dosya = (metin: string) => new File([metin], 'adaylar.csv', { type: 'text/csv' });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useIceAktarma', () => {
  it('dosyayı denetletir, sonucu cümleyle söyler ve yeni adayları ekler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    expect(ilk.aktarilabilir).toBe(false);
    await act(() =>
      ilk.dosyaSec(
        dosya(
          'Ad;Kurum;E-posta\r\nDeniz Aktaş;Aktaş Züccaciye;deniz@aktas.test\r\nAyşe Korkmaz;Korkmaz Züccaciye;aday01@ornek.test\r\n;Adsız;',
        ),
      ),
    );
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(denetim.dosyaCumlesi).toBe('"adaylar.csv" dosyasını seçtiniz.');
    expect(denetim.ozet).toEqual([
      '1 aday eklenecek.',
      '1 satırın benzeri var. Bu satırlar eklenmeyecek.',
      '1 satır eksik ya da hatalı. Bu satırlar eklenmeyecek.',
    ]);
    expect(denetim.satirlar.map((s) => s.durumAdi)).toEqual(['Eklenecek', 'Benzeri var', 'Hatalı']);
    expect(denetim.aktarilabilir).toBe(true);
    await act(() => denetim.iceAktar({ kaynak: 'fuar' }));
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.sonuc).toBe('1 adayı eklediniz. 2 satır eklenmedi.');
    expect(sonra.aktarilabilir).toBe(false);
  });

  it('eklenecek satırda sunucunun okuduğu özel alanları gösterir', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    await act(() =>
      ilk.dosyaSec(
        dosya(
          'Ad;Kurum;E-posta;Çalışan sayısı;İlgilendiği paket\r\nDeniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;12,5;mağaza\r\nMurat Kaya;Kaya Hırdavat;murat@kaya.test;on iki;\r\nEce Tan;Tan Bordro;ece@tan.test;;',
        ),
      ),
    );
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(denetim.satirlar.map((s) => [s.durumAdi, s.cumle, s.ozelAlanlar])).toEqual([
      [
        'Eklenecek',
        'Bu aday eklenecek.',
        [
          { etiket: 'Çalışan sayısı', deger: '12.5' },
          { etiket: 'İlgilendiği paket', deger: 'Mağaza' },
        ],
      ],
      ['Hatalı', 'Çalışan sayısı alanını düzeltin.', []],
      ['Eklenecek', 'Bu aday eklenecek.', []],
    ]);
  });

  it('başlığı olmayan dosyada sunucunun cümlesini verir', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    await act(() => ilk.dosyaSec(dosya('İsim;Şirket\r\nA;B')));
    const hatali = await bekle(kayit, (m) => m.dosyaHatasi !== null);
    expect(hatali.dosyaHatasi).toBe('Dosyanın ilk satırında "Ad" ve "Kurum" başlıkları olmalı.');
    expect(hatali.satirlar).toEqual([]);
  });
});

/**
 * Kabul cümlesi: Kullanıcı kişileri ve kurumları da dosyadan ekler. Excel dosyası tarayıcıda yalnız
 * satırlara çevrilir. Satırları sunucu denetler.
 */
describe('useIceAktarma: kişi, kurum ve Excel', () => {
  it('Excel dosyasındaki kurumları denetletir ve ekler', async () => {
    const kayit = cizKurum();
    const ilk = await bekle(kayit, () => true);
    expect(ilk.metinler.dosyaAciklama).toBe(
      'Dosya Excel (.xlsx) ya da CSV olmalı. İlk satır başlıktır: Ad, Sektör, Şehir.',
    );
    await act(() => ilk.dosyaSec(excel()));
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(denetim.dosyaCumlesi).toBe('"kurumlar.xlsx" dosyasını seçtiniz.');
    expect(denetim.ozet).toEqual([
      '1 kurum eklenecek.',
      '1 satırın benzeri var. Bu satırlar eklenmeyecek.',
      '1 satır eksik ya da hatalı. Bu satırlar eklenmeyecek.',
    ]);
    expect(denetim.satirlar.map((s) => [s.ad, s.durumAdi, s.cumle])).toEqual([
      ['Aktaş Züccaciye, Züccaciye, İstanbul', 'Eklenecek', 'Bu kurum eklenecek.'],
      ['Akın Mobilya, Mobilya, Bursa', 'Benzeri var', 'Benzer bir kayıt zaten var.'],
      ['Eksik Kurum, Ankara', 'Hatalı', 'Sektör alanını doldurun.'],
    ]);
    await act(() => denetim.iceAktar({}));
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.sonuc).toBe('1 kurumu eklediniz. 2 satır eklenmedi.');
    expect(sonra.aktarilabilir).toBe(false);
  });

  it('personel kurumları eklerken satış temsilcisini yollar', async () => {
    const kayit = cizKurum('sahip');
    const ilk = await bekle(kayit, () => true);
    await act(() => ilk.dosyaSec(excel()));
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    await act(() => denetim.iceAktar({}));
    const secmeden = await bekle(kayit, (m) => m.hata !== null);
    expect(secmeden.hata).toBe('Satış temsilcisini seçin.');
    await act(() => secmeden.iceAktar({ sahip_kodu: 'istoc-cozum-03' }));
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.sonuc).toMatch(/kurumu eklediniz\./);
  });

  it('CSV dosyasındaki kişileri denetletir ve ekler', async () => {
    const kayit = cizKisi();
    const ilk = await bekle(kayit, () => true);
    expect(ilk.metinler.aktar).toBe('Kişileri ekleyin');
    await act(() =>
      ilk.dosyaSec(
        new File(
          ['Ad;Kurum;Görevi\r\nDeniz Aktaş;Akın Mobilya;Uzman\r\nYabancı;Olmayan Kurum;'],
          'kisiler.csv',
          { type: 'text/csv' },
        ),
      ),
    );
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(denetim.ozet).toEqual([
      '1 kişi eklenecek.',
      '1 satır eksik ya da hatalı. Bu satırlar eklenmeyecek.',
    ]);
    expect(denetim.satirlar[1]?.cumle).toBe(
      '“Olmayan Kurum” adlı kurum kayıtlı değil. Önce kurumu ekleyin.',
    );
    await act(() => denetim.iceAktar({}));
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.sonuc).toBe('1 kişiyi eklediniz. 1 satır eklenmedi.');
  });

  it('Excel dosyasıyla aday da eklenir', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    await act(() => ilk.dosyaSec(excel('adaylar.xlsx')));
    // Bu dosyada "Kurum" başlığı yoktur. Sunucu nedenini söyler.
    const hatali = await bekle(kayit, (m) => m.dosyaHatasi !== null);
    expect(hatali.dosyaHatasi).toBe('Dosyanın ilk satırında "Ad" ve "Kurum" başlıkları olmalı.');
  });

  it('okunamayan Excel dosyasını ve eski .xls dosyasını cümleyle reddeder', async () => {
    const kayit = cizKurum();
    const ilk = await bekle(kayit, () => true);
    await act(() => ilk.dosyaSec(new File(['bozuk'], 'bozuk.xlsx', { type: EXCEL_TURU })));
    const bozuk = await bekle(kayit, (m) => m.dosyaHatasi !== null);
    expect(bozuk.dosyaHatasi).toBe('Dosya okunamadı. Lütfen başka bir dosya seçin.');
    await act(() => bozuk.dosyaSec(new File(['x'], 'eski.xls')));
    const eski = await bekle(kayit, (m) => m.dosyaHatasi?.includes('.xls') === true);
    expect(eski.dosyaHatasi).toBe(
      'Eski Excel dosyası (.xls) okunamaz. Dosyayı .xlsx ya da CSV olarak kaydedin.',
    );
    expect(eski.satirlar).toEqual([]);
  });
});
