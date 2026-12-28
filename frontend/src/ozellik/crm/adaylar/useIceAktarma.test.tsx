/**
 * Kabul cümlesi: Ortak elindeki aday listesini CSV dosyasıyla ekler. Sunucu yeni, benzeri olan ve
 * hatalı satırı ayırır. Yalnız yeni adaylar eklenir.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { api } from '@/baglanti/api';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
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

  it('kaç telefon numarasının +90 ile tamamlandığını söyler', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    await act(() =>
      ilk.dosyaSec(dosya('Ad;Telefon\r\nBir Kişi;0532 123 45 67\r\nİki Kişi;5331234567\r\n')),
    );
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(denetim.ozet).toEqual(['2 aday eklenecek.', '2 telefon numarasını +90 ile tamamladık.']);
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
    await act(() => ilk.dosyaSec(dosya('Renk;Boy\r\nA;B')));
    const hatali = await bekle(kayit, (m) => m.eslemeHatasi !== null);
    expect(hatali.eslemeHatasi).toBe('“Ad” alanı için bir sütun seçin.');
    expect(hatali.sutunCumlesi).toBe('Dosyada 2 sütun var. Şu sütunları tanımadık: Renk, Boy.');
    expect(hatali.satirlar).toEqual([]);
    // Kullanıcı sütunu seçince denetim yeniden yapılır.
    act(() => hatali.sutunSec(1, 'ad'));
    const duzelen = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(duzelen.eslemeHatasi).toBeNull();
    expect(duzelen.satirlar[0]?.ad).toBe('A');
  });

  it('yaygın başlıkları önerir, seçimi değişen sütunu yeniden denetletir', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    await act(() =>
      ilk.dosyaSec(dosya('İsim;Firma;Mail;Kod\r\nDeniz Aktaş;Aktaş Züccaciye;deniz@aktas.test;X1')),
    );
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(denetim.sutunlar.map((s) => [s.etiket, s.secilen, s.not !== null])).toEqual([
      ['“İsim” sütunu', 'ad', true],
      ['“Firma” sütunu', 'kurum_adi', true],
      ['“Mail” sütunu', 'eposta', true],
      ['“Kod” sütunu', '-', true],
    ]);
    expect(denetim.sutunCumlesi).toBe('Dosyada 4 sütun var. Şu sütunları tanımadık: Kod.');
    act(() => denetim.sutunSec(4, 'ad'));
    const cift = await bekle(kayit, (m) => m.eslemeHatasi !== null);
    expect(cift.eslemeHatasi).toBe('“Ad” alanını iki sütun için seçtiniz. Birini değiştirin.');
    expect(cift.aktarilabilir).toBe(false);
    act(() => cift.sutunSec(4, '-'));
    await bekle(kayit, (m) => m.aktarilabilir);
  });

  it('500 satırdan büyük dosyayı arka planda aktarır ve sonucu gösterir', async () => {
    const satirlar = Array.from({ length: 501 }, (_, i) => `Kişi ${i};Firma ${i};k${i}@buyuk.test`);
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    await act(() => ilk.dosyaSec(dosya(['Ad;Kurum;E-posta', ...satirlar, ';Adsız;'].join('\r\n'))));
    const denetim = await bekle(kayit, (m) => m.aktarilabilir);
    expect(denetim.ozet[0]).toBe(
      'Dosyada 502 satır var. İlk 500 satırı denetledik. Kalan satırlar aktarım sırasında denetlenir.',
    );
    // Önce 20 satır görünür. Kullanıcı isterse kalanını açar.
    expect([denetim.satirlar.length, denetim.kalanSatirlar]).toEqual([
      20,
      'Kalan 480 satırı gösterin',
    ]);
    act(() => denetim.hepsiniGoster());
    await bekle(kayit, (m) => m.satirlar.length === 500 && m.kalanSatirlar === null);
    await act(() => denetim.iceAktar({ kaynak: 'fuar' }));
    const suren = await bekle(kayit, (m) => m.is.is !== null);
    expect(suren.is.suruyor).toBe(true);
    expect(suren.satirlar).toEqual([]);
    const biten = await bekle(kayit, (m) => m.is.is?.bitti === true, 10_000);
    expect(biten.is.is).toMatchObject({
      cumle: '501 adayı eklediniz. 1 satır eklenmedi.',
      yuzde: 100,
      baslik: '“adaylar.csv” dosyasını aktardınız.',
    });
    expect(biten.is.is?.sorunlar.map((s) => s.baslik)).toEqual(['502. satır']);
    // Sayfaya yeniden giren kullanıcı son aktarımı görür.
    const yeniden = ciz();
    expect((await bekle(yeniden, (m) => m.is.is !== null)).is.is?.bitti).toBe(true);
  }, 20_000);

  it('yarıda kalan aktarımı kullanıcının isteğiyle sürdürür', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    const satirlar = Array.from({ length: 501 }, (_, i) => `Kişi ${i};k${i}@buyuk.test`);
    await act(() => ilk.dosyaSec(dosya(['Ad;Mail', ...satirlar].join('\n'))));
    const denetim = await bekle(kayit, (m) => m.aktarilabilir);
    await act(() => denetim.iceAktar({ kaynak: 'fuar' }));
    await bekle(kayit, (m) => m.is.suruyor);
    const [kaydi] = crmDeposu().aktarimlar;
    if (!kaydi) throw new Error('Aktarım başlamadı.');
    kaydi.durum = 'durdu';
    const duran = await bekle(kayit, (m) => m.is.is?.durdu === true, 10_000);
    expect(duran.is.is?.durumAdi).toBe('Yarıda kaldı');
    act(() => duran.is.devamEt());
    const biten = await bekle(kayit, (m) => m.is.is?.bitti === true, 10_000);
    expect(biten.is.is?.cumle).toBe('501 adayı eklediniz. 0 satır eklenmedi.');
  }, 30_000);

  it('yarıda kalan aktarımı onayla bırakır, sonra yeni dosya seçilir', async () => {
    ornekRolSec('ortak');
    await api.POST('/crm/ice-aktar/isler', {
      body: {
        liste: 'aday',
        kaynak: 'fuar',
        satirlar: [
          ['Ad', 'E-posta'],
          ['Bir Kişi', 'bir@yarim.test'],
        ],
      },
    });
    const [kaydi] = crmDeposu().aktarimlar;
    if (!kaydi) throw new Error('Aktarım başlamadı.');
    kaydi.durum = 'durdu';
    const kayit = ciz();
    const duran = await bekle(kayit, (m) => m.is.is?.durdu === true);
    expect(duran.is.birakmaSorusu).toBe(false);
    act(() => duran.is.birakmayiSor());
    const soruldu = await bekle(kayit, (m) => m.is.birakmaSorusu);
    // Vazgeçen kullanıcının aktarımı yerinde kalır.
    act(() => soruldu.is.vazgec());
    const vazgecti = await bekle(kayit, (m) => !m.is.birakmaSorusu);
    expect(kaydi.durum).toBe('durdu');
    act(() => vazgecti.is.birakmayiSor());
    const yeniden = await bekle(kayit, (m) => m.is.birakmaSorusu);
    await act(() => yeniden.is.birak());
    const birakti = await bekle(kayit, (m) => m.is.is?.birakildi === true);
    expect(birakti.is).toMatchObject({ suruyor: false, birakmaSorusu: false, yeniBasladi: true });
    expect(birakti.is.is).toMatchObject({
      durumAdi: 'Bırakıldı',
      cumle: 'Aktarımı bıraktınız. Hiç kayıt eklenmedi. Dosyanın satırları silindi.',
    });
  }, 20_000);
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
      'Dosya Excel (.xlsx) ya da CSV olmalı. İlk satırda sütunların başlıkları bulunur. Ad, Sektör ve Şehir sütunları zorunludur.',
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

  it('Excel dosyasıyla aday da denetlenir', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, () => true);
    await act(() => ilk.dosyaSec(excel('adaylar.xlsx')));
    // Bu dosyada iletişim bilgisi yoktur. Sütunlar tanınır, eksiği sunucu satır satır söyler.
    const denetim = await bekle(kayit, (m) => m.satirlar.length > 0);
    expect(denetim.sutunlar[0]?.etiket).toBe('“Ad” sütunu');
    expect(denetim.aktarilabilir).toBe(false);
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
