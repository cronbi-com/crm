// @vitest-environment node
/**
 * Kabul cümlesi: Sahip ve operasyon görebildiği her kaydı siler ve geri alır.
 * Ortak yalnız kendi notunu, görüşmesini ve kendisinin açtığı görevi siler.
 * Kayıt, notu, görevi, görüşmesi ve dosyasıyla birlikte gider ve aynı kodla geri gelir.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';

const api = istemciOlustur('http://localhost/api/v1');
beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function hatasi(istek: Promise<unknown>): Promise<string> {
  const sonuc = await istek.catch((e: unknown) => e);
  return sonuc instanceof ApiHatasi ? `${sonuc.durum} ${sonuc.kod}` : 'hata yok';
}
const yol = (kod: string) => ({ params: { path: { kod } } });
const silYolu = (kod: string, surum = '1') => ({ params: { path: { kod }, query: { surum } } });
const aday = (kod: string) => api.GET('/crm/adaylar/{kod}', yol(kod));
const adaySil = (kod: string, surum = '1') => api.DELETE('/crm/adaylar/{kod}', silYolu(kod, surum));
const geriAl = (silinen_kod: string) =>
  api.POST('/crm/silinenler/{silinen_kod}/geri-al', { params: { path: { silinen_kod } } });
const silinenler = async () => (await api.GET('/crm/silinenler')).data;

describe('CRM örnek API: kayıt silme', () => {
  it('operasyon adayı siler ve bağlı parçalarıyla aynı kodla geri alır', async () => {
    ornekRolSec('operasyon');
    const once = (await aday('ADY-0002')).data;
    const on = (await api.GET('/crm/adaylar/{kod}/silme-onizleme', yol('ADY-0002'))).data;
    expect(on?.silinebilir).toBe(true);
    expect(on?.engel).toBeNull();
    expect(on?.birlikte_silinecekler).toEqual([
      { ad: 'not', sayi: 2 },
      { ad: 'görev', sayi: 2 },
      { ad: 'görüşme', sayi: 1 },
    ]);

    const silinen = (await adaySil('ADY-0002')).data;
    expect(silinen?.tur).toBe('adaylar');
    expect(await hatasi(aday('ADY-0002'))).toBe('404 kayit-yok');
    expect(crmDeposu().gorevler.some((g) => g.kayit_kodu === 'ADY-0002')).toBe(false);
    const liste = await silinenler();
    expect(liste?.toplam).toBe(1);
    expect(liste?.satirlar[0]).toMatchObject({
      tur_adi: 'Aday',
      ad: silinen?.ad,
      geri_alinabilir: true,
      engel: null,
    });

    const geri = (await geriAl(silinen?.silinen_kod ?? '')).data;
    expect(geri).toEqual({
      tur: 'adaylar',
      kod: 'ADY-0002',
      cumle: `“${silinen?.ad}” geri alındı.`,
    });
    expect((await aday('ADY-0002')).data).toEqual(once);
    expect((await silinenler())?.toplam).toBe(0);
  });

  it('kapanacak randevuyu sayar ve geri alınca ne olacağını yazar', async () => {
    const randevu = { aday_kodu: 'ADY-0002', sahip_kodu: 'istoc-cozum-05' };
    crmDeposu().randevular.push({ ...randevu, tarih: '2026-11-25', saat: '10:00' });
    const on = (await api.GET('/crm/adaylar/{kod}/silme-onizleme', yol('ADY-0002'))).data;
    expect(on?.birlikte_silinecekler.at(-1)).toEqual({ ad: 'randevu', sayi: 1 });
    expect(on?.cumle).toMatch(
      /ve 1 görüşme silinecek\. Müşteriyle verilen 1 randevu kapanacak\. Kaydı geri alırsanız randevu yeniden açılır\. Saat geçtiyse ya da dolduysa açılmaz\.$/,
    );
  });

  it('saati geçen randevuyu geri açmaz ve bunu söyler', async () => {
    crmDeposu().randevular.push({
      aday_kodu: 'ADY-0002',
      sahip_kodu: 'istoc-cozum-05',
      tarih: '2026-11-02',
      saat: '10:00',
    });
    const silinen = (await adaySil('ADY-0002')).data;
    const geri = (await geriAl(silinen?.silinen_kod ?? '')).data;
    expect(geri?.cumle).toMatch(
      /geri alındı\. 1 randevunun saati geçti ya da doldu\. O randevu açılmadı\. Müşteriye yeni bir saat verin\.$/,
    );
    expect(crmDeposu().randevular).toEqual([]);
  });

  it('bekleyen e-postayı durdurur, geri alınca nedenini yazar', async () => {
    const depo = crmDeposu();
    depo.eposta.gonderimler.push({
      kod: 'GND-TEST',
      durum: 'kuyrukta',
      zaman: '2026-11-18T10:00:00+03:00',
      kayit_turu: 'aday',
      kayit_kodu: 'ADY-0002',
      anahtar: null,
    });
    const on = (await api.GET('/crm/adaylar/{kod}/silme-onizleme', yol('ADY-0002'))).data;
    expect(on?.cumle).toMatch(/Sırada bekleyen 1 e-posta gitmeyecek\.$/);
    const silinen = (await adaySil('ADY-0002')).data;
    expect(depo.eposta.gonderimler.some((g) => g.kod === 'GND-TEST')).toBe(false);
    await geriAl(silinen?.silinen_kod ?? '');
    expect(depo.eposta.gonderimler.find((g) => g.kod === 'GND-TEST')).toMatchObject({
      durum: 'hata',
      neden: 'silindi',
    });
  });

  it('fırsatı silinen adayın engeli nedenini söyler', async () => {
    const aday_ = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002');
    if (!aday_) throw new Error('Aday yok');
    aday_.durum = 'donustu';
    const on = (await api.GET('/crm/adaylar/{kod}/silme-onizleme', yol('ADY-0002'))).data;
    expect(on?.engel).toMatch(/o fırsat silindi\. Fırsat geri alınırsa bu adaya bağlanır/);
  });

  it('kişide kalıcı engeli önce söyler', async () => {
    const depo = crmDeposu();
    const oku = async () =>
      (await api.GET('/crm/kisiler/{kod}/silme-onizleme', yol('KSI-0001'))).data?.engel;
    const firsat = depo.firsatlar.find((f) => f.kisi_kodu === 'KSI-0001');
    if (!firsat) throw new Error('Kişinin fırsatı yok');
    depo.firsatlar = [firsat];
    firsat.asama = 'gorusme' as typeof firsat.asama;
    for (const t of depo.teklifler) if (t.firsat_kodu === firsat.kod) t.durum = 'gonderildi';
    const giden = depo.teklifler.filter((t) => t.firsat_kodu === firsat.kod).length;
    expect(giden).toBeGreaterThan(0);
    expect(await oku()).toBe(
      `Bu kişinin gönderilmiş ya da karara bağlanmış ${giden} teklifi var. Teklif kanıttır, bu kayıt silinmez. Yanlış bilgi varsa kaydı düzeltin.`,
    );
    depo.teklifler = [];
    expect(await oku()).toMatch(/1 açık fırsatı var\. Önce fırsatı kapatın/);
    firsat.asama = 'kazanildi';
    expect(await oku()).toMatch(/1 kazanılan fırsatı var\. Satış geçmişi/);
  });

  it.each([
    ['gonderildi', 'gönderilmiş'],
    ['kabul', 'karara bağlanmış'],
  ] as const)('%s teklifi olan fırsatta çıkmaz yol göstermez', async (durum, soz) => {
    const depo = crmDeposu();
    const teklif = depo.teklifler.find((t) =>
      depo.firsatlar.some(
        (f) => f.kod === t.firsat_kodu && !['kazanildi', 'kaybedildi'].includes(f.asama),
      ),
    );
    if (!teklif) throw new Error('Açık fırsatın teklifi yok');
    for (const t of depo.teklifler) if (t.firsat_kodu === teklif.firsat_kodu) t.durum = 'taslak';
    const oku = async () =>
      (await api.GET('/crm/firsatlar/{kod}/silme-onizleme', yol(teklif.firsat_kodu))).data?.engel;
    expect(await oku()).toMatch(/Önce teklifi silin\.$/);
    teklif.durum = durum;
    expect(await oku()).toBe(
      `Bu fırsatın ${soz} teklifi var. Bu fırsat silinmez. Satış olmadıysa fırsatı “Kaybedildi” yapın.`,
    );
  });

  it('eski sürümle silmez', async () => {
    expect(await hatasi(adaySil('ADY-0002', '0'))).toBe('409 surum-eski');
    expect((await aday('ADY-0002')).data?.aday.kod).toBe('ADY-0002');
  });

  it('engeli olan kaydı silmez ve ne yapılacağını yazar', async () => {
    const teklif = (await api.GET('/crm/teklifler/{kod}/silme-onizleme', yol('TKL-0001'))).data;
    expect(teklif?.silinebilir).toBe(false);
    expect(teklif?.engel).toContain('gönderildi');
    const firsat = (await api.GET('/crm/firsatlar/{kod}/silme-onizleme', yol('FRS-0007'))).data;
    expect(firsat?.engel).toContain('Önce teklifi silin');
    const urun = (await api.GET('/crm/urunler/{kod}/silme-onizleme', yol('URN-0002'))).data;
    expect(urun?.engel).toContain('satıştan kaldırın');
    const kurum = (await api.GET('/crm/kurumlar/{kod}/silme-onizleme', yol('KRM-0001'))).data;
    expect(kurum?.engel).toContain('Teklif kanıttır');
    expect(await hatasi(api.DELETE('/crm/teklifler/{kod}', silYolu('TKL-0001')))).toBe(
      '409 silinemez',
    );
    expect(await hatasi(api.DELETE('/crm/firsatlar/{kod}', silYolu('FRS-0004')))).toBe(
      '409 silinemez',
    );
  });

  it('taslak teklifi, ürünü ve destek talebini siler', async () => {
    await api.DELETE('/crm/teklifler/{kod}', silYolu('TKL-0002'));
    const talep = crmDeposu().talepler[0];
    if (!talep) throw new Error('Örnek talep yok');
    const mesajlar = crmDeposu().talepMesajlari.length;
    const silinen = await api.DELETE('/crm/destek/talepler/{kod}', silYolu(talep.kod, talep.surum));
    expect(crmDeposu().talepMesajlari.length).toBeLessThan(mesajlar);
    await geriAl(silinen.data?.silinen_kod ?? '');
    expect(crmDeposu().talepMesajlari.length).toBe(mesajlar);
    expect((await silinenler())?.satirlar.map((s) => s.tur)).toEqual(['teklifler']);
  });

  it('ortak kaydı silemez, yalnız kendi açtığı görevi siler', async () => {
    ornekRolSec('ortak');
    expect(await hatasi(adaySil('ADY-0002'))).toBe('403 silemez');
    expect(await hatasi(api.DELETE('/crm/gorevler/{kod}', silYolu('GRV-0001')))).toBe(
      '403 silemez',
    );
    const on = (await api.GET('/crm/gorevler/{kod}/silme-onizleme', yol('GRV-0001'))).data;
    expect(on?.engel).toContain('siz açmadınız');
    const gorev = await api.POST('/crm/gorevler', {
      body: {
        kayit_turu: 'aday',
        kayit_kodu: 'ADY-0002',
        alanlar: { baslik: 'Kataloğu gönderin.', bitis_tarihi: '2026-11-20' },
      },
    });
    const kod = gorev.data?.kod ?? '';
    const silinen = await api.DELETE('/crm/gorevler/{kod}', silYolu(kod));
    expect(silinen.data?.tur).toBe('gorevler');
    expect(await hatasi(api.GET('/crm/silinenler'))).toBe('403 yetki-yok');
    // Silen kişi kendi işini geri alabilir. Listeyi görmesi gerekmez.
    expect((await geriAl(silinen.data?.silinen_kod ?? '')).data?.kod).toBe(kod);
  });

  it('muhasebe ve müşteri desteği silemez', async () => {
    ornekRolSec('muhasebe');
    expect(await hatasi(adaySil('ADY-0002'))).toBe('403 salt-okur');
    ornekRolSec('destek');
    expect(await hatasi(adaySil('ADY-0002'))).toBe('403 silemez');
  });

  it('bilinmeyen silme kodu 404 döner', async () => {
    expect(await hatasi(geriAl('SLN-9999'))).toBe('404 kayit-yok');
  });
});

describe('CRM örnek API: not ve görüşme', () => {
  const notDuzelt = (kod: string, metin: string, surum = '1') =>
    api.PATCH('/crm/notlar/{kod}', { ...yol(kod), body: { metin, surum } });

  it('ortak kendi notunu düzeltir, siler ve başkasınınkini değiştiremez', async () => {
    ornekRolSec('ortak');
    const notlar = (await aday('ADY-0002')).data?.notlar ?? [];
    expect(notlar.map((n) => [n.duzenlenebilir, n.silinebilir, n.surum])).toEqual([
      [true, true, '1'],
      [true, true, '1'],
    ]);
    const yeni = (await notDuzelt('NOT-0001', 'Fiyat listesini istedi.')).data;
    expect([yeni?.metin, yeni?.surum]).toEqual(['Fiyat listesini istedi.', '2']);
    expect(await hatasi(notDuzelt('NOT-0001', 'Eski sürüm.'))).toBe('409 surum-eski');
    expect(await hatasi(notDuzelt('NOT-0001', '  ', '2'))).toBe('400 not-bos');
    await api.DELETE('/crm/notlar/{kod}', silYolu('NOT-0001', '2'));
    expect((await aday('ADY-0002')).data?.notlar.map((n) => n.kod)).toEqual(['NOT-0002']);
    crmDeposu().notlar.push({
      kod: 'NOT-0900',
      kayit_turu: 'aday',
      kayit_kodu: 'ADY-0002',
      metin: 'Yönetimin notu.',
      yazan_kodu: 'istoc-cozum-05',
      personel_adi: 'Yönetici',
      personel_eposta: 'baska@ornek.test',
      tarih: '2026-11-18',
      saat: '09:00',
    });
    expect(await hatasi(notDuzelt('NOT-0900', 'Olmaz.'))).toBe('403 not-baskasinin');
    expect(await hatasi(api.DELETE('/crm/notlar/{kod}', silYolu('NOT-0900')))).toBe('403 silemez');
  });

  it('görüşmeyi düzeltir ve siler, sistem olayını değiştirmez', async () => {
    ornekRolSec('operasyon');
    const alanlar = { tur: 'toplanti', ozet: 'Mağazada buluştuk.' };
    const duzelt = (kod: string) =>
      api.PATCH('/crm/hareketler/{kod}', { ...yol(kod), body: { alanlar, surum: '1' } });
    const yeni = (await duzelt('HRK-0003')).data;
    expect([yeni?.tur, yeni?.ozet, yeni?.surum]).toEqual(['toplanti', 'Mağazada buluştuk.', '2']);
    expect(await hatasi(duzelt('HRK-0004'))).toBe('409 sistem-olayi');
    expect(await hatasi(api.DELETE('/crm/hareketler/{kod}', silYolu('HRK-0004')))).toBe(
      '409 sistem-olayi',
    );
    const silinen = await api.DELETE('/crm/hareketler/{kod}', silYolu('HRK-0003', '2'));
    expect(silinen.data?.tur).toBe('hareketler');
  });

  it('özeti olmayan görüşmeyi penceredeki cümleyle anar', async () => {
    const olay = crmDeposu().hareketler.find((h) => h.kod === 'HRK-0003');
    expect(olay).toBeDefined();
    if (!olay) return;
    olay.tur = 'arama';
    delete olay.ozet;
    const ayrinti = (await aday(olay.kayit_kodu)).data;
    const pencere = ayrinti?.hareketler.find((h) => h.kod === olay.kod)?.cumle ?? '';
    expect(pencere).toMatch(/ telefonla görüştü\.$/);
    const silinen = (await api.DELETE('/crm/hareketler/{kod}', silYolu(olay.kod))).data;
    expect([silinen?.ad, silinen?.cumle]).toEqual([pencere, `“${pencere}” silindi.`]);
    expect((await silinenler())?.satirlar[0]?.ad).toBe(pencere);
    const geri = (await geriAl(silinen?.silinen_kod ?? '')).data;
    expect(geri?.cumle).toBe(`“${pencere}” geri alındı.`);
  });

  it('kendi görüşmesini silen kişinin adı listede yazar', async () => {
    ornekRolSec('ortak');
    const olay = crmDeposu().hareketler.find((h) => h.kod === 'HRK-0003');
    expect(olay).toBeDefined();
    if (!olay) return;
    olay.tur = 'arama';
    delete olay.ozet;
    const silinen = (await api.DELETE('/crm/hareketler/{kod}', silYolu(olay.kod))).data;
    expect(silinen?.ad).toBe('Telefonla görüştünüz.');
    ornekRolSec('sahip');
    expect((await silinenler())?.satirlar[0]?.ad).toMatch(/ telefonla görüştü\.$/);
  });

  it('kaydı da silinen not tek başına geri gelmez', async () => {
    const not = await api.DELETE('/crm/notlar/{kod}', silYolu('NOT-0001'));
    await adaySil('ADY-0002');
    const satir = (await silinenler())?.satirlar.find((s) => s.tur === 'notlar');
    expect(satir?.geri_alinabilir).toBe(false);
    expect(satir?.engel).toContain('Önce');
    expect(await hatasi(geriAl(not.data?.silinen_kod ?? ''))).toBe('409 geri-alinamaz');
  });
});

describe('CRM örnek API: özel alan silme', () => {
  it('açık alanı ve dolu alanı silmez, boş ve kapalı alanı siler', async () => {
    const ekle = await api.POST('/crm/ozel-alanlar', {
      body: { alanlar: { etiket: 'Bayi numarası', tur: 'metin' } },
    });
    const anahtar = ekle.data?.anahtar ?? '';
    const alanYolu = { params: { path: { anahtar } } };
    const sil = () => api.DELETE('/crm/ozel-alanlar/{anahtar}', alanYolu);
    expect(await hatasi(sil())).toBe('409 alan-acik');
    await api.PATCH('/crm/ozel-alanlar/{anahtar}', {
      ...alanYolu,
      body: { etkin: false, surum: '1' },
    });
    const kayit = crmDeposu().adaylar[0];
    if (!kayit) throw new Error('Örnek aday yok');
    kayit.ozel[anahtar] = '12';
    expect(await hatasi(sil())).toBe('409 alan-dolu');
    kayit.ozel = {};
    expect((await sil()).data?.tur).toBe('ozel-alanlar');
    expect(crmDeposu().ozelAlanlar.some((a) => a.anahtar === anahtar)).toBe(false);
  });
});
