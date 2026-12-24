/**
 * Kabul cümlesi: Ortak adayına tanıtım e-postasını önizler ve gönderir. Alıcıyı ve metni sunucu
 * hazırlar. İşletme sahibi e-posta ayarlarını görür, kaydeder ve bağlantıyı sınar.
 */
import { act } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useEpostaAyarlari } from './useEpostaAyarlari';
import { useEpostaGonderimi, type EpostaHedefi } from './useEpostaGonderimi';

const gonderim = (hedef: EpostaHedefi | null, rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(() => useEpostaGonderimi(hedef, true), rol, '/crm/eposta', '/crm/eposta');
const ayarlar = (rol: Parameters<typeof hookCiz>[1]) =>
  hookCiz(useEpostaAyarlari, rol, '/crm/ayarlar/eposta', '/crm/ayarlar/eposta');

const ADAY: EpostaHedefi = { tur: 'tanitim', kayitTuru: 'aday', kayitKodu: 'ADY-0001' };

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useEpostaGonderimi', () => {
  it('alıcıyı ve hazır metni sunucudan alır, kitle değişince önizlemeyi yeniler', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    expect(ilk.durum).toBe('hazir');
    expect(ilk.form).toBe('eposta');
    expect(ilk.aliciCumlesi).toBe(
      'E-posta Ayşe Korkmaz adlı kişiye gidecek. Adresi aday01@ornek.test.',
    );
    expect(ilk.onizleme?.konu).toBe('Müşterilerinizin SGK teşvikleri tek panelde');
    act(() => ilk.degis({ kitle: 'ik-calisan', konu: '', kartlar: [] }));
    const sonra = await bekle(
      kayit,
      (m) => m.onizleme?.konu === 'Sağlık raporu ve İŞKUR işleri için kısa bir not',
    );
    expect(sonra.onizlemeHatasi).toBeNull();
  });

  it('projenin hazır metni yoksa beklemez, sunucunun cümlesini gösterir', async () => {
    const cumle = 'Bu projenin teklif belgesi ve e-posta metni henüz hazır değil.';
    sunucu.use(
      http.get('*/api/v1/crm/eposta/secenekler', () =>
        HttpResponse.json({
          kitleler: [],
          kartlar: [],
          urunler: [],
          en_cok_kart: 3,
          gonderim_hazir: false,
          gonderim_cumlesi: cumle,
        }),
      ),
      http.post('*/api/v1/crm/eposta/onizle', () =>
        HttpResponse.json({ kod: 'hazir-metin-yok', mesaj: cumle }, { status: 409 }),
      ),
    );
    const m = await bekle(gonderim(ADAY), (x) => x.onizlemeHatasi !== null);
    expect(m.durum).toBe('hazir');
    expect(m.hazir).toBe(false);
    expect(m.onizleme).toBeNull();
    expect(m.onizlemeHatasi).toBe(cumle);
  });

  it('sunucu bir alanı reddedince son önizleme kalır, alan düzelince uyarı kalkar', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    const cumle = 'Randevu gününü seçin.';
    sunucu.use(
      http.post('*/api/v1/crm/eposta/onizle', () =>
        HttpResponse.json({ kod: 'alan-gecersiz', mesaj: cumle }, { status: 400 }),
      ),
      http.post('*/api/v1/crm/eposta/gonder', () =>
        HttpResponse.json({ kod: 'alan-gecersiz', mesaj: cumle }, { status: 400 }),
      ),
    );
    act(() => ilk.degis({ randevu_saati: '14:30' }));
    const hatali = await bekle(kayit, (m) => m.onizlemeHatasi !== null);
    expect(hatali.onizlemeHatasi).toBe(cumle);
    expect(hatali.durum).toBe('hazir');
    expect(hatali.onizleme).toEqual(ilk.onizleme);
    // Aynı cümle iki kez yazılmaz.
    await act(() => hatali.gonder());
    expect(kayit.son?.hata).toBeNull();
    expect(kayit.son?.gonderildi).toBe(false);
    sunucu.resetHandlers();
    act(() => hatali.degis({ kitle: 'ik-calisan' }));
    const sonra = await bekle(
      kayit,
      (m) => m.onizleme?.konu === 'Sağlık raporu ve İŞKUR işleri için kısa bir not',
    );
    expect(sonra.onizlemeHatasi).toBeNull();
  });

  it('e-postayı gönderir, sonucu cümleyle söyler ve ikinci kez göndermez', async () => {
    const kayit = gonderim(ADAY);
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    await act(() => ilk.gonder());
    const sonra = await bekle(kayit, (m) => m.sonuc !== null);
    expect(sonra.sonuc).toBe(
      'E-postayı gönderim kuyruğuna aldık. Örnek sunucu e-postayı gerçekten göndermez.',
    );
    expect(sonra.gonderildi).toBe(true);
  });

  it('teklif e-postasında eki ve belge önizlemesini verir', async () => {
    const kayit = gonderim({
      tur: 'teklif',
      kayitTuru: 'firsat',
      kayitKodu: 'FRS-0001',
      teklifKodu: 'TKL-0001',
    });
    const m = await bekle(kayit, (x) => x.onizleme !== null);
    expect(m.form).toBe('eposta-teklif');
    expect(m.onizleme?.ekler.map((ek) => ek.ad)).toEqual(['Teklif-TKL-0001.pdf']);
    expect(m.onizleme?.belge_html).toContain('Genel toplam');
  });

  it('başka ortağın adayını bulunamadı sayar, hedef yokken bekler', async () => {
    const yok = await bekle(
      gonderim({ ...ADAY, kayitKodu: 'ADY-0008' }),
      (m) => m.durum !== 'yukleniyor',
    );
    expect(yok.durum).toBe('bulunamadi');
    expect((await bekle(gonderim(null), () => true)).durum).toBe('yukleniyor');
  });
});

describe('useEpostaGonderimi: imza', () => {
  it('kullanıcı imzasını kaydeder ve teklif belgesi yeni imzayı taşır', async () => {
    const kayit = gonderim({
      tur: 'teklif',
      kayitTuru: 'firsat',
      kayitKodu: 'FRS-0001',
      teklifKodu: 'TKL-0001',
    });
    const ilk = await bekle(kayit, (m) => m.onizleme !== null);
    await act(() =>
      ilk.imza.kaydet({ unvan: 'Kıdemli satış danışmanı', telefon: '0 (532) 000 00 00' }),
    );
    const sonra = await bekle(
      kayit,
      (m) => m.onizleme?.belge_html?.includes('Kıdemli satış danışmanı') ?? false,
    );
    expect(sonra.imza.sonuc).toBe('İmzanızı kaydettiniz.');
    expect(sonra.imza.baslangic).toEqual({
      unvan: 'Kıdemli satış danışmanı',
      telefon: '0 (532) 000 00 00',
    });
    expect(sonra.onizleme?.belge_html).toContain('0 (532) 000 00 00');
  });
});

describe('useEpostaAyarlari', () => {
  it('ayarları, anahtar durumunu ve uç noktalarını verir', async () => {
    const m = await bekle(ayarlar('sahip'), (x) => x.durum !== 'yukleniyor');
    expect(m.durum).toBe('hazir');
    expect(m.durumCumlesi).toBe('E-posta gönderimi hazır.');
    expect(m.anahtarCumleleri).toEqual([
      'Mailgun API anahtarı kayıtlı değil.',
      'Mailgun bildirim imza anahtarı kayıtlı değil.',
    ]);
    expect(m.ucNoktalari).toHaveLength(5);
    expect(m.baslangic).not.toHaveProperty('api_anahtari');
  });

  it('kaydedilemezse nedenini söyler ve formu yeniden kurmaz', async () => {
    sunucu.use(
      http.put('*/crm/eposta/ayarlar', () =>
        HttpResponse.json({ kod: 'hata', mesaj: 'Ayarlar kaydedilemedi.' }, { status: 500 }),
      ),
    );
    const kayit = ayarlar('sahip');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() => ilk.kaydet({ ...ilk.baslangic, gonderen_adi: 'Yeni ad' }));
    const sonra = await bekle(kayit, (x) => x.hata !== null);
    expect(sonra.hata).toBeTruthy();
    expect(sonra.sonuc).toBeNull();
    // Form anahtarı değişirse form yeniden kurulur ve yazılanlar silinir.
    expect(sonra.formSurumu).toBe(ilk.formSurumu);
  });

  it('ayarı kaydeder ve bağlantıyı sınar', async () => {
    const kayit = ayarlar('sahip');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    await act(() => ilk.kaydet({ ...ilk.baslangic, api_anahtari: 'key-gizli' }));
    const sonra = await bekle(kayit, (x) => x.sonuc !== null);
    expect(sonra.sonuc).toBe('Ayarları kaydettiniz.');
    expect(sonra.anahtarCumleleri[0]).toBe('Mailgun API anahtarı kayıtlı.');
    act(() => sonra.sina());
    const sinanmis = await bekle(kayit, (x) => x.sinama !== null);
    expect(sinanmis.sinama?.cumle).toBe('Bağlantı sınaması geçti.');
    expect(sinanmis.sinama?.adimlar.map((a) => a.durumAdi)).toEqual(['Geçti', 'Geçti', 'Geçti']);
  });

  it('işletme sahibi olmayan kullanıcıya ayarları göstermez', async () => {
    expect((await bekle(ayarlar('ortak'), (x) => x.durum !== 'yukleniyor')).durum).toBe('yasak');
  });
});
