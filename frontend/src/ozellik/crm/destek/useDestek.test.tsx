/**
 * Kabul cümlesi: Ekip destek taleplerini süzer, talebi yanıtlar, durumunu değiştirir ve raporu okur.
 * Süzgeç adreste durur. Sırayı, sayıları, geçişleri ve cümleleri sunucu verir.
 */
import { act } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { bekle, hookCiz } from '../test/hookCiz';
import { useDestekRaporu } from './useDestekRaporu';
import { useHazirYanitlar } from './useHazirYanitlar';
import { useTalep } from './useTalep';
import { useTalepler } from './useTalepler';

type RolAdi = Parameters<typeof hookCiz>[1];
const talepler = (yol = '/crm/destek', rol: RolAdi = 'ortak') =>
  hookCiz(useTalepler, rol, '/crm/destek', yol);
const talep = (kod: string, rol: RolAdi = 'ortak') =>
  hookCiz(() => useTalep(kod), rol, '/crm/destek/$talepKodu', `/crm/destek/${kod}`);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('useTalepler', () => {
  it('özeti cümleyle, talepleri sunucunun sırasıyla ve durum sütunlarıyla verir', async () => {
    const m = await bekle(talepler(), (x) => x.durum === 'hazir');
    expect(m.ozet).toEqual([
      '5 açık talep var.',
      '3 açık talep size atanmış.',
      '3 talep yanıtınızı bekliyor.',
      '1 talebin çözüm süresi geçti.',
    ]);
    expect(m.kartlar.map((k) => k.kod).slice(0, 3)).toEqual(['TLP-0003', 'TLP-0009', 'TLP-0001']);
    expect(m.kartlar[0]).toMatchObject({
      adres: '/crm/destek/TLP-0003',
      durumAdi: 'Açık',
      slaCumlesi: 'Çözüm süresi geçti.',
      bekleyenCumlesi: 'Sıra sizde. Müşteri yanıt bekliyor.',
      sorumluCumlesi: 'Bu talebin sorumlusu yok.',
    });
    expect(m.sutunlar.map((s) => [s.ad, s.sayiCumlesi, s.kartlar.length])).toEqual([
      ['Açık', 'Bu durumda 3 talep var.', 3],
      ['Yanıtlandı', 'Bu durumda 1 talep var.', 1],
      ['Beklemede', 'Bu durumda 1 talep var.', 1],
      ['Çözüldü', 'Bu durumda 1 talep var.', 1],
      ['Kapalı', 'Bu durumda 1 talep var.', 1],
    ]);
    expect(m.gorunum).toBe('tablo');
  });

  it('süzgeç ve görünüm adrese yazılır', async () => {
    const kayit = talepler();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.kapsamSec('atanmamis'));
    const suzuldu = await bekle(kayit, (x) => x.kartlar.length === 1);
    expect(kayit.yol()).toBe('/crm/destek?kapsam=atanmamis');
    expect(suzuldu.sonucCumlesi).toBe('1 talep bulundu.');
    act(() => suzuldu.gorunumSec('pano'));
    const pano = await bekle(kayit, (x) => x.gorunum === 'pano');
    expect(kayit.yol()).toBe('/crm/destek?kapsam=atanmamis&gorunum=pano');
    act(() => pano.temizle());
    await bekle(kayit, (x) => x.kartlar.length === 7);
    expect(kayit.yol()).toBe('/crm/destek?gorunum=pano');
  });

  it('panoda talebi başka duruma taşır, sunucunun ret cümlesini gösterir', async () => {
    const kayit = talepler();
    // Taşıma izni sunucudan gelir. İzin gelmeden kart taşınmaz.
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir' && x.tasinabilir);
    act(() => ilk.tasima.tasi('TLP-0001', 'acik', 'kapali'));
    const ret = await bekle(kayit, (x) => x.tasima.hata !== null);
    expect(ret.tasima.hata).toBe('Talep bu duruma geçemez.');
    act(() => ret.tasima.tasi('TLP-0001', 'acik', 'cozuldu'));
    const tasindi = await bekle(kayit, (x) => x.tasima.sonuc !== null);
    expect(tasindi.tasima.sonuc).toBe('Talebi “Çözüldü” durumuna taşıdınız.');
  });
});

describe('useTalepler: izin ve takvim', () => {
  it('muhasebe panoda kart taşıyamaz ve yalnız okur', async () => {
    const kayit = talepler('/crm/destek?gorunum=pano', 'muhasebe');
    const m = await bekle(kayit, (x) => x.durum === 'hazir' && x.izin.hazir);
    expect(m.tasinabilir).toBe(false);
    expect(m.izin.saltOkur).toBe(true);
    act(() => m.tasima.tasi('TLP-0001', 'acik', 'cozuldu'));
    // İstek gitmez. Bu yüzden sonuç da hata da yazmaz.
    const sonra = await bekle(kayit, (x) => x.durum === 'hazir');
    expect([sonra.tasima.sonuc, sonra.tasima.hata]).toEqual([null, null]);
    expect(sonra.kartlar.find((k) => k.kod === 'TLP-0001')?.durumAdi).toBe('Açık');
  });

  it('takvim dördüncü görünümdür ve adrese yazılır', async () => {
    const kayit = talepler();
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    act(() => ilk.gorunumSec('takvim'));
    const takvim = await bekle(kayit, (x) => x.gorunum === 'takvim');
    expect(kayit.yol()).toBe('/crm/destek?gorunum=takvim');
    expect(takvim.gorunum).toBe('takvim');
  });
});

describe('useTalep', () => {
  it('başlığı, yazışmayı, geçiş düğmelerini ve bağlı kayıtları verir', async () => {
    const m = await bekle(talep('TLP-0002'), (x) => x.durum === 'hazir');
    expect(m.talep).toMatchObject({
      konu: 'Yıllık paket fiyatı',
      durumAdi: 'Yanıtlandı',
      bekleyenCumlesi: 'Sıra müşteride. Müşterinin yanıtı bekleniyor.',
    });
    expect(m.akis.map((a) => [a.tur, a.baslik, a.zamanCumlesi])).toEqual([
      ['musteri', 'Müşteri: Selin Akın', '17 Kasım 2026 Salı, saat 11:30'],
      ['yanit', 'Siz', '17 Kasım 2026 Salı, saat 16:00'],
    ]);
    expect(m.gecisler.map((g) => g.etiket)).toEqual([
      'Talebi beklemeye alın',
      'Talebi çözüldü yapın',
    ]);
    expect(m.baglar.map((b) => b.adres)).toEqual([
      '/crm/kisiler/KSI-0001',
      '/crm/kurumlar/KRM-0001',
      '/crm/firsatlar/FRS-0001',
    ]);
    expect(m.yanitlanabilir).toBe(true);
    expect(m.sorumluSecenekleri).toEqual([]);
  });

  it('hazır yanıtı kutuya yazar, yanıtı gönderir ve durumu değiştirir', async () => {
    const kayit = talep('TLP-0001');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir' && x.yanit.hazirYanitlar.length > 0);
    await act(() => ilk.yanit.hazirYanitSec('HZY-0001'));
    const doldu = await bekle(kayit, (x) => x.yanit.formlar.yanit.anahtar === 1);
    expect(doldu.yanit.formlar.yanit.baslangic.metin).toContain('Merhaba Selin Akın,');
    await act(() => doldu.yanit.gonder('yanit', { metin: 'Sorunu çözdük.' }));
    const gitti = await bekle(kayit, (x) => x.talep?.durumAdi === 'Yanıtlandı');
    expect(gitti.sonuc).toBe(
      'Yanıtınızı gönderim sırasına aldık. Sonuç, yanıtın altında yazar. Talep “Yanıtlandı” oldu.',
    );
    expect(gitti.akis.at(-1)?.metin).toBe(
      'Yanıt e-posta kuyruğuna alındı. Örnek sunucu e-postayı gerçekten göndermez.',
    );
    act(() => gitti.durumDegistir('cozuldu'));
    const cozuldu = await bekle(kayit, (x) => x.talep?.durumAdi === 'Çözüldü');
    expect(cozuldu.sonuc).toBe('Talebin durumunu “Çözüldü” yaptınız.');
    expect(cozuldu.gecisler.map((g) => g.etiket)).toEqual([
      'Talebi kapatın',
      'Talebi yeniden açın',
    ]);
  });

  it('kutuda yazı varsa hazır yanıtı sormadan yazmaz, sona ekler, değiştirir ya da vazgeçer', async () => {
    const kayit = talep('TLP-0001');
    const kutu = () => kayit.son?.yanit.formlar.yanit.baslangic.metin;
    const ilk = await bekle(kayit, (x) => x.yanit.hazirYanitlar.length > 0);
    act(() => ilk.yanit.yazildi('yanit', { metin: 'Elle yazdım. ' }));
    await act(() => ilk.yanit.hazirYanitSec('HZY-0001'));
    const soru = await bekle(kayit, (x) => x.yanit.hazirSoruluyor);
    // Form yeniden kurulmadı. Yazı yerindedir.
    expect(soru.yanit.formlar.yanit.anahtar).toBe(0);
    act(() => soru.yanit.hazirVazgec());
    const vazgecti = await bekle(kayit, (x) => !x.yanit.hazirSoruluyor);
    expect(vazgecti.yanit.formlar.yanit.anahtar).toBe(0);

    await act(() => vazgecti.yanit.hazirYanitSec('HZY-0001'));
    // Soru açıkken yazılan yazı da korunur.
    act(() => kayit.son?.yanit.yazildi('yanit', { metin: 'Elle yazdım. Devam ettim.' }));
    act(() => kayit.son?.yanit.hazirSonunaEkle());
    const eklendi = await bekle(kayit, (x) => x.yanit.formlar.yanit.anahtar === 1);
    expect(kutu()).toMatch(/^Elle yazdım\. Devam ettim\.\n\nMerhaba Selin Akın,/);
    expect(eklendi.sonuc).toBe('Hazır yanıt yazınızın sonuna eklendi. Göndermeden önce okuyun.');

    await act(() => eklendi.yanit.hazirYanitSec('HZY-0001'));
    expect(kayit.son?.yanit.hazirSoruluyor).toBe(true);
    act(() => kayit.son?.yanit.hazirDegistir());
    await bekle(kayit, (x) => x.yanit.formlar.yanit.anahtar === 2);
    expect(kutu()).toMatch(/^Merhaba Selin Akın,/);
  });

  it('çözüldü ile kapandı farkını talebin durumuna göre açıklar', async () => {
    const kayit = talep('TLP-0001');
    const acik = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(acik.durumAciklamasi).toBe(
      'Sorun bitince talebi çözüldü yapın. Kapatma sonraki ayrı adımdır.',
    );
    act(() => acik.durumDegistir('cozuldu'));
    const cozuldu = await bekle(kayit, (x) => x.talep?.durumAdi === 'Çözüldü');
    expect(cozuldu.durumAciklamasi).toMatch(/^Talep çözüldü ama daha kapanmadı\./);
    expect(cozuldu.durumAciklamasi).toContain('“Talebi kapatın”');
    act(() => cozuldu.durumDegistir('kapali'));
    const kapali = await bekle(kayit, (x) => x.gecisler.length === 1);
    expect(kapali.durumAciklamasi).toMatch(/^Talep kapandı\. Kapalı talebe yanıt yazılmaz\./);
  });

  it('çözüm süresinin bittiği anı bilgi satırı olarak verir, çözülen talepte vermez', async () => {
    const acik = await bekle(talep('TLP-0001'), (x) => x.durum === 'hazir');
    expect(acik.bilgiler.at(-1)).toEqual({
      etiket: 'Çözüm süresinin bittiği an',
      deger: '18 Kasım 2026 Çarşamba, saat 16:30',
    });
    const cozuldu = await bekle(talep('TLP-0005'), (x) => x.durum === 'hazir');
    expect(cozuldu.bilgiler.map((b) => b.etiket)).not.toContain('Çözüm süresinin bittiği an');
  });

  it('sahip sorumluyu değiştirir, muhasebe yalnız okur, başka ortağın talebi bulunamaz', async () => {
    const kayit = talep('TLP-0003', 'sahip');
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(ilk.sorumluSecenekleri[0]).toEqual({ value: 'yok', label: 'Sorumlusu yok' });
    await act(() => ilk.duzenle(ilk.duzenlemeDegerleri ?? {}, 'istoc-cozum-05', ilk.surum));
    const atandi = await bekle(kayit, (x) => x.talep?.sorumluKodu === 'istoc-cozum-05');
    expect(atandi.duzenlemeSonucu).toBe('Talebin bilgilerini kaydettiniz.');
    const okur = await bekle(talep('TLP-0003', 'muhasebe'), (x) => x.durum === 'hazir');
    expect([okur.yanitlanabilir, okur.gecisler]).toEqual([false, []]);
    const yok = await bekle(talep('TLP-0007'), (x) => x.durum !== 'yukleniyor');
    expect(yok.durum).toBe('bulunamadi');
  });
});

describe('useDestekRaporu ve useHazirYanitlar', () => {
  it('raporu cümlelerle verir, veri yoksa bunu söyler', async () => {
    const m = await bekle(
      hookCiz(useDestekRaporu, 'ortak', '/crm/destek/rapor', '/crm/destek/rapor'),
      (x) => x.durum === 'hazir',
    );
    expect(m.cumleler).toEqual([
      '5 açık talep var.',
      '2 talep çözüldü ya da kapandı.',
      'İlk yanıtın ortalama süresi 2 saat 45 dakika.',
      'Çözümün ortalama süresi 42 saat 30 dakika.',
      'Çözülen taleplerin %50 kadarı süresinde çözüldü.',
    ]);
    expect(m.kategoriler).toEqual([
      'Satış öncesi soru konusunda 3 talep var.',
      'Satış sonrası destek konusunda 4 talep var.',
    ]);
    expect(m.sorumlular[0]).toMatchObject({ ad: 'Seda Özdemir', acik: 3, cozulen: 2 });
    expect(m.sorumlular[0]?.adres).toBeUndefined();
    // Sorumlusu olmayan talepler son satırdadır ve kendi listesini açar.
    expect(m.sorumlular.at(-1)).toMatchObject({ ad: 'Sorumlusu yok', acik: 1, cozulen: 0 });
    const adres = m.sorumlular.at(-1)?.adres ?? '';
    const acilan = await bekle(
      hookCiz(useTalepler, 'ortak', '/crm/destek', adres),
      (x) => x.toplam !== null,
    );
    expect(acilan.kartlar.map((k) => k.sorumluCumlesi)).toEqual(['Bu talebin sorumlusu yok.']);
    const bos = await bekle(
      hookCiz(useDestekRaporu, 'ag-lideri', '/crm/destek/rapor', '/crm/destek/rapor'),
      (x) => x.durum === 'hazir',
    );
    expect(bos.cumleler).toContain('Henüz çözülen talep yok.');
  });

  it('hazır yanıtı ekler, düzenler ve onayla siler', async () => {
    const yol = '/crm/ayarlar/hazir-yanitlar';
    const kayit = hookCiz(useHazirYanitlar, 'operasyon', yol, yol);
    const ilk = await bekle(kayit, (x) => x.durum === 'hazir');
    expect(ilk.yanitlar.map((y) => [y.baslik, y.konuCumlesi])).toEqual([
      ['Fiyat teklifi gönderildi', 'Satış öncesi soru konusunda kullanılır.'],
      ['Sorun çözüldü', 'Satış sonrası destek konusunda kullanılır.'],
      ['Talebinizi aldık', 'Her konuda kullanılır.'],
    ]);
    await act(() => ilk.kaydet(null, { baslik: 'Teşekkür', icerik: 'Teşekkürler.' }, ''));
    const eklendi = await bekle(kayit, (x) => x.yanitlar.length === 4);
    expect(eklendi.sonuc).toBe('Hazır yanıtı eklediniz.');
    act(() => eklendi.silmeyiSor('HZY-0004'));
    const soruldu = await bekle(kayit, (x) => x.silinecek !== null);
    await act(() => soruldu.sil());
    const silindi = await bekle(kayit, (x) => x.yanitlar.length === 3);
    expect(silindi.sonuc).toBe('“Teşekkür” adlı hazır yanıtı sildiniz.');
    const yasak = await bekle(
      hookCiz(useHazirYanitlar, 'muhasebe', yol, yol),
      (x) => x.durum !== 'yukleniyor',
    );
    expect(yasak.durum).toBe('yasak');
  });
});
