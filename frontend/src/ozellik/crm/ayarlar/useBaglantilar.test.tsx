/**
 * Kabul cümlesi: Her kullanıcı kendi e-posta ve takvim hesabını bağlar, eşitler ve kaldırır.
 * İşletme sahibi ayrıca her bağlantının kurulum durumunu görür.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { ornekBaglantiyiOnayla } from '@/baglanti/api/mock/crmBaglanti';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useBaglantilar } from './useBaglantilar';
import { useOrnekBaglantiOnayi } from './useOrnekBaglantiOnayi';

const YOL = '/crm/ayarlar/baglantilar';
const ONAY = '/crm/ayarlar/baglantilar/ornek-onay';
type Rol = Parameters<typeof hookCiz>[1];
const ciz = (rol: Rol = 'ortak') => hookCiz(useBaglantilar, rol, YOL, YOL);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useBaglantilar', () => {
  it('hesapları Google ve Microsoft altında, tek eylemiyle verir', async () => {
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.cumle).toBe('Henüz bağlı hesabınız yok.');
    expect(
      m.gruplar.map((g) => [g.ad, g.satirlar.map((k) => [k.ad, k.durumAdi, k.eylem])]),
    ).toEqual([
      [
        'Google',
        [
          ['Gmail', 'Bağlı değil', 'bagla'],
          ['Google Takvim', 'Bağlı değil', 'bagla'],
          ['Google Kişiler', 'Bağlı değil', 'bagla'],
        ],
      ],
      [
        'Microsoft',
        [
          ['Outlook', 'Bağlı değil', 'bagla'],
          ['Microsoft Takvim', 'Kurulmadı', null],
          ['Microsoft Kişiler', 'Kurulmadı', null],
        ],
      ],
    ]);
    expect(m.kartlar[0]?.cumle).toBe('Müşteri e-postaları kaydın geçmişinde görünür.');
    expect(m.kartlar[3]?.cumle).toBe('Yöneticiniz bu bağlantıyı henüz kurmadı.');
    expect(m.kartlar.every((k) => !k.esitlenebilir && k.adres === null)).toBe(true);
    expect(m.kurulum).toEqual([]);
  });

  it('kurulmamış e-posta satırı çalışanın ekranında yer kaplamaz', async () => {
    crmDeposu().baglantiKurulumu.outlook = false;
    crmDeposu().baglantiKurulumu.gmail = false;
    const m = await bekle(ciz(), (x) => x.durum === 'hazir');
    expect(m.gruplar.map((g) => g.satirlar.map((k) => k.tur))).toEqual([
      ['google-takvim', 'google-kisiler'],
      ['microsoft-takvim', 'microsoft-kisiler'],
    ]);
    // Yönetici kurulum durumunu kendi bölümünde yine görür.
    const sahip = await bekle(ciz('sahip'), (x) => x.durum === 'hazir');
    expect(sahip.kurulum.filter((k) => !k.kuruldu).map((k) => k.tur)).toContain('gmail');
  });

  it('işletme sahibi kurulum durumunu görür, öteki roller görmez', async () => {
    const sahip = await bekle(ciz('sahip'), (x) => x.durum === 'hazir');
    expect(sahip.kurulum.map((k) => [k.ad, k.durumAdi])).toEqual([
      ['Gmail', 'Kuruldu'],
      ['Outlook', 'Kuruldu'],
      ['Google Takvim', 'Kuruldu'],
      ['Microsoft Takvim', 'Kurulmadı'],
      ['Google Kişiler', 'Kuruldu'],
      ['Microsoft Kişiler', 'Kurulmadı'],
    ]);
    expect(sahip.kurulum[3]?.cumle).toBe(
      'Microsoft Takvim bağlantısı kurulmadı. Kurulumu sunucunun ayar sayfasında yapın.',
    );
    const muhasebe = await bekle(ciz('muhasebe'), (x) => x.durum === 'hazir');
    expect(muhasebe.kurulum).toEqual([]);
    expect(muhasebe.kartlar[0]?.eylem).toBe('bagla');
  });

  it('yönetici kişi bağlantısını takvimin ayarıyla tek düğmeyle kurar', async () => {
    crmDeposu().baglantiKurulumu['google-kisiler'] = false;
    const kayit = ciz('sahip');
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    const satir = (x: typeof m) => x.kurulum.find((k) => k.tur === 'google-kisiler');
    expect(satir(m)).toMatchObject({ kuruldu: false, takvimleKurulur: true, donusAdresi: null });
    // Takvimi kurulmamış sağlayıcıda düğme yoktur.
    expect(m.kurulum.filter((k) => k.takvimleKurulur).map((k) => k.tur)).toEqual([
      'google-kisiler',
    ]);
    act(() => m.kur('google-kisiler'));
    const son = await bekle(kayit, (x) => x.sonuc !== null && x.bekleyen === null);
    expect(satir(son)).toMatchObject({ kuruldu: true, takvimleKurulur: false });
    expect(satir(son)?.donusAdresi).toContain('google-kisiler');
    expect(son.sonuc).toBe('Google Kişiler bağlantısı kuruldu. Şimdi dönüş adresini kaydedin.');
  });

  it('bağlama izin sayfasını aynı sekmede açar', async () => {
    const kayit = ciz();
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => m.bagla('gmail'));
    await bekle(kayit, () => kayit.yol() === `${ONAY}?tur=gmail`);
  });

  it('dönüş yolu olarak tarayıcıdaki yolu yollar, şifre ya da belirteç yollamaz', async () => {
    const govdeler: unknown[] = [];
    sunucu.events.on('request:start', ({ request }) => {
      if (request.url.endsWith('/crm/baglantilar/gmail/baslat')) {
        void request
          .clone()
          .json()
          .then((govde: unknown) => govdeler.push(govde));
      }
    });
    const kayit = ciz();
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => m.bagla('gmail'));
    await bekle(kayit, () => kayit.yol().startsWith(ONAY));
    sunucu.events.removeAllListeners();
    expect(govdeler).toEqual([{ donus_yolu: window.location.pathname }]);
  });

  it('kurulmamış bağlantıyı başlatmaz', async () => {
    const kayit = ciz();
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => m.bagla('microsoft-takvim'));
    expect(kayit.son?.bekleyen).toBeNull();
    expect(kayit.yol()).toBe(YOL);
  });

  it('bağlı hesabın adresini ve eşitleme cümlesini yazar, eşitlemeyi ister', async () => {
    const kayit = ciz();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    // Örnek onay sayfasının yaptığı iş: bağlantı başlar ve kullanıcı onaylar.
    act(() => ilk.bagla('gmail'));
    await bekle(kayit, () => kayit.yol().startsWith(ONAY));
    expect(ornekBaglantiyiOnayla('gmail')).toBe(true);

    const yeni = ciz();
    const m = await bekle(yeni, (x) => x.durum === 'hazir' && x.kartlar[0]?.eylem === 'kaldir');
    const gmail = m.kartlar[0];
    expect(gmail).toMatchObject({ durumAdi: 'Bağlı', cumle: null });
    expect(gmail?.adres).toMatch(/.+@.+/);
    expect(gmail?.esitlemeCumlesi).toMatch(/^Son eşitleme 18 Kasım 2026 Çarşamba günü saat /);
    expect(gmail?.esitlenebilir).toBe(true);
    expect(m.cumle).toBe('1 hesabınız bağlı.');

    act(() => m.esitle('gmail'));
    const sonra = await bekle(yeni, (x) => x.sonuc !== null && x.bekleyen === null);
    expect(sonra.sonuc).toBe('Gmail eşitlemesi bitti.');
  });

  it('bağlantıyı iki adımda kaldırır', async () => {
    const hazirlik = ciz();
    const ilk = await bekle(hazirlik, (x) => x.durum === 'hazir');
    act(() => ilk.bagla('google-takvim'));
    await bekle(hazirlik, () => hazirlik.yol().startsWith(ONAY));
    ornekBaglantiyiOnayla('google-takvim');

    const kayit = ciz();
    const m = await bekle(kayit, (x) => x.kartlar[2]?.eylem === 'kaldir');
    act(() => m.kaldirmayiSor('google-takvim'));
    const soruldu = await bekle(kayit, (x) => x.kaldirilacak === 'google-takvim');
    // Kullanıcı vazgeçerse bağlantı durur.
    act(() => soruldu.vazgec());
    const vazgecti = await bekle(kayit, (x) => x.kaldirilacak === null);
    expect(vazgecti.kartlar[2]?.eylem).toBe('kaldir');
    act(() => vazgecti.kaldirmayiSor('google-takvim'));
    await bekle(kayit, (x) => x.kaldirilacak === 'google-takvim');
    act(() => kayit.son?.kaldir());
    const sonra = await bekle(kayit, (x) => x.kartlar[2]?.eylem === 'bagla');
    expect(sonra.sonuc).toBe('Bağlantıyı kaldırdınız. Eşitleme durdu.');
    expect(sonra.kaldirilacak).toBeNull();
  });

  it('eşitleme sürerken bağlantı kaldırılırsa eşitlemeyi beklemez', async () => {
    const hazirlik = ciz();
    const ilk = await bekle(hazirlik, (x) => x.durum === 'hazir');
    act(() => ilk.bagla('gmail'));
    await bekle(hazirlik, () => hazirlik.yol().startsWith(ONAY));
    ornekBaglantiyiOnayla('gmail');
    // Dönüşte ilk eşitleme beklenir. Backend henüz bitirmemiştir, son eşitleme zamanı boştur.
    for (const b of crmDeposu().baglantilar) if (b.tur === 'gmail') b.son_esitleme = null;
    const kayit = hookCiz(useBaglantilar, 'ortak', YOL, `${YOL}?baglanti_sonucu=tamam&tur=gmail`);
    const m = await bekle(kayit, (x) => x.kartlar[0]?.esitleniyor === true);
    act(() => m.kaldirmayiSor('gmail'));
    await bekle(kayit, (x) => x.kaldirilacak === 'gmail');
    act(() => kayit.son?.kaldir());
    const sonra = await bekle(kayit, (x) => x.sonuc !== null && x.bekleyen === null);
    expect(sonra.sonuc).toBe('Bağlantıyı kaldırdınız. Eşitleme durdu.');
    expect(sonra.kartlar[0]?.esitleniyor).toBe(false);
  });

  it('çalışmayan bağlantı yeniden bağlamayı önerir ve eşitlenmez', async () => {
    const m = await bekle(ciz('operasyon'), (x) => x.durum === 'hazir');
    expect(m.kartlar[0]).toMatchObject({
      durumAdi: 'Çalışmıyor',
      eylem: 'yeniden-bagla',
      esitlenebilir: false,
      cumle: 'Gmail bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın.',
    });
  });
});

describe('izin sayfasından dönüş', () => {
  const don = (sorgu: string) => hookCiz(useBaglantilar, 'ortak', YOL, `${YOL}?${sorgu}`);

  it.each([
    ['izin-verilmedi', /onay vermediniz/],
    ['izin-eksik', /bütün kutuları işaretleyin/],
    ['yonetici-onayi', /yöneticisi önce bu uygulamayı onaylamalı/],
    ['baglanamadi', /Bağlantı kurulamadı/],
  ])('%s nedenini söyler ve adresi temizler', async (neden, cumle) => {
    const kayit = don(`baglanti_sonucu=${neden}&tur=google-kisiler`);
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && kayit.yol() === YOL);
    expect(m.donusSorunu).toMatch(cumle);
  });

  it('başarılı dönüşte sorun yazmaz, ilk eşitlemeyi bekler', async () => {
    const kayit = don('baglanti_sonucu=tamam&tur=gmail');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && kayit.yol() === YOL);
    expect(m.donusSorunu).toBeNull();
    expect(m.kartlar[0]?.esitleniyor).toBe(true);
  });

  it('tanınmayan sonucu yok sayar', async () => {
    const kayit = don('baglanti_sonucu=<b>kotu</b>&tur=gmail');
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(m.donusSorunu).toBeNull();
  });
});

describe('useOrnekBaglantiOnayi', () => {
  const cizOnay = (tur: string) =>
    hookCiz(useOrnekBaglantiOnayi, 'ortak', ONAY, `${ONAY}?tur=${tur}`);

  it('başlatılan bağlantıyı onaylar ve bağlantılar ekranına döner', async () => {
    const liste = ciz();
    const ilk = await bekle(liste, (x) => x.durum === 'hazir');
    act(() => ilk.bagla('outlook'));
    await bekle(liste, () => liste.yol().startsWith(ONAY));

    const kayit = cizOnay('outlook');
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(m.ad).toBe('Outlook');
    expect(m.gecerli).toBe(true);
    await act(() => m.onayla());
    await bekle(kayit, () => kayit.yol() === YOL);
    const sonra = await bekle(ciz(), (x) => x.kartlar[1]?.eylem === 'kaldir');
    expect(sonra.kartlar[1]?.durumAdi).toBe('Bağlı');
  });

  it('başlatılmamış bağlantıyı bağlamaz ve nedenini söyler', async () => {
    const kayit = cizOnay('gmail');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.gecerli);
    await act(() => m.onayla());
    const sonra = await bekle(kayit, (x) => x.hata !== null);
    expect(sonra.hata).toBe('Hesap bağlanamadı. Bağlantılar ekranından yeniden başlatın.');
    expect(kayit.yol()).toBe(`${ONAY}?tur=gmail`);
  });

  it('bilinmeyen türde onay düğmesi vermez', async () => {
    const kayit = cizOnay('yahoo');
    const m = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(m.gecerli).toBe(false);
    expect(m.ad).toBeNull();
  });
});
