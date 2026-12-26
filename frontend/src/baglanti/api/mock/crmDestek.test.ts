// @vitest-environment node
/**
 * Kabul cümlesi: Ekip destek taleplerini görür, yanıtlar, durumunu değiştirir ve raporunu okur.
 * Kimin hangi talebi gördüğünü, sırayı, çözüm süresini ve izin verilen geçişi sunucu belirler.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmDeposu, crmSifirla } from './crm';
import { musteriMesajiEkle } from './crmDestek';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');
type Sorgu = {
  durum?: Sema<'CrmTalepDurumu'>;
  kapsam?: 'hepsi' | 'benim' | 'atanmamis';
  oncelik?: Sema<'CrmTalepOnceligi'>;
  ara?: string;
};

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const liste = async (query: Sorgu = {}) =>
  (await api.GET('/crm/destek/talepler', { params: { query } })).data;
const talep = (kod: string) => api.GET('/crm/destek/talepler/{kod}', { params: { path: { kod } } });
const degistir = (kod: string, body: Sema<'CrmTalepGuncelleme'>) =>
  api.PATCH('/crm/destek/talepler/{kod}', { params: { path: { kod } }, body });
const yanitla = (kod: string, tur: 'yanit' | 'ic-not', metin: string) =>
  api.POST('/crm/destek/talepler/{kod}/yanitlar', {
    params: { path: { kod } },
    body: { tur, metin },
  });
const ac = (alanlar: Record<string, unknown>) =>
  api.POST('/crm/destek/talepler', { body: { alanlar } });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: destek talepleri, görünürlük ve liste', () => {
  it('ortak kendisine atanan, kayıtlarına bağlı ve e-postası eşleşen talepleri sırayla görür', async () => {
    ornekRolSec('ortak');
    const veri = await liste();
    // Önce bizden yanıt bekleyenler, içlerinde süresi geçen en üstte. Sonra süresi yaklaşan.
    expect(veri?.talepler.map((t) => [t.kod, t.bekleyen, t.sla_durumu])).toEqual([
      ['TLP-0003', 'biz', 'gecti'],
      ['TLP-0009', 'biz', 'zamaninda'],
      ['TLP-0001', 'biz', 'zamaninda'],
      ['TLP-0002', 'musteri', 'yaklasiyor'],
      ['TLP-0004', 'musteri', 'zamaninda'],
      ['TLP-0005', 'yok', 'yok'],
      ['TLP-0006', 'yok', 'yok'],
    ]);
    expect(veri?.ozet).toEqual({
      acik_sayisi: 5,
      bana_atanan_sayisi: 3,
      yanit_bekleyen_sayisi: 3,
      sla_gecen_sayisi: 1,
    });
    expect(veri?.durumlar.map((d) => [d.kod, d.ad, d.sayi])).toEqual([
      ['acik', 'Açık', 3],
      ['yanitlandi', 'Yanıtlandı', 1],
      ['beklemede', 'Beklemede', 1],
      ['cozuldu', 'Çözüldü', 1],
      ['kapali', 'Kapalı', 1],
    ]);
    expect(veri?.talepler[0]).toMatchObject({
      konu: 'Stok sayımı yanlış çıkıyor',
      durum_adi: 'Açık',
      oncelik_adi: 'Acil',
      kategori_adi: 'Satış sonrası destek',
      kurum_adi: 'Akın Mobilya',
      sorumlu_kodu: null,
      sla_cumlesi: 'Çözüm süresi geçti.',
      acik: true,
    });
    expect(veri?.talepler[2]?.sla_cumlesi).toBe(
      'Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 16:30’da doluyor.',
    );
    expect(veri?.talepler[5]?.sla_cumlesi).toBe('Bu talep çözüldü.');
    expect((await hataAl(talep('TLP-0007'))).durum).toBe(404);
    expect((await hataAl(talep('TLP-0010'))).durum).toBe(404);
  });

  it('yönetim ekibi bütün talepleri, ağ lideri kendi taleplerini görür', async () => {
    for (const rol of ['sahip', 'operasyon', 'muhasebe'] as const) {
      ornekRolSec(rol);
      expect((await liste())?.talepler).toHaveLength(10);
    }
    ornekRolSec('ag-lideri');
    expect((await liste())?.talepler.map((t) => t.kod).sort()).toEqual(['TLP-0007', 'TLP-0008']);
  });

  it('duruma, kapsama, önceliğe ve aramaya göre süzer. Durum sayıları durum süzgecinden önce sayılır', async () => {
    ornekRolSec('ortak');
    const acik = await liste({ durum: 'acik' });
    expect(acik?.talepler.map((t) => t.kod)).toEqual(['TLP-0003', 'TLP-0009', 'TLP-0001']);
    expect(acik?.durumlar.map((d) => d.sayi)).toEqual([3, 1, 1, 1, 1]);
    const benim = await liste({ kapsam: 'benim' });
    expect(benim?.talepler.map((t) => t.kod).sort()).toEqual([
      'TLP-0001',
      'TLP-0002',
      'TLP-0004',
      'TLP-0005',
      'TLP-0006',
    ]);
    expect(benim?.durumlar.map((d) => d.sayi)).toEqual([1, 1, 1, 1, 1]);
    expect((await liste({ kapsam: 'atanmamis' }))?.talepler.map((t) => t.kod)).toEqual([
      'TLP-0003',
    ]);
    expect((await liste({ oncelik: 'yuksek' }))?.talepler.map((t) => t.kod)).toEqual(['TLP-0001']);
    expect((await liste({ ara: 'STOK SAYIMI' }))?.talepler.map((t) => t.kod)).toEqual(['TLP-0003']);
    expect((await liste({ ara: 'selin akın' }))?.talepler.length).toBeGreaterThan(0);
    expect((await liste({ ara: 'tlp-0004' }))?.talepler.map((t) => t.kod)).toEqual(['TLP-0004']);
    expect((await hataAl(liste({ durum: 'yok' as Sorgu['durum'] }))).durum).toBe(400);
  });

  it('müşterinin e-postasıyla ve telefonuyla bulur, göremediği kişinin telefonuyla bulmaz', async () => {
    const kodlar = async (ara: string) => (await liste({ ara }))?.talepler.map((t) => t.kod) ?? [];
    const kayit = crmDeposu().talepler.find((t) => t.kod === 'TLP-0001');
    const kisi = crmDeposu().kisiler.find((k) => k.kod === kayit?.kisi_kodu);
    if (!kayit?.musteri_eposta || !kisi) throw new Error('örnek talep yok');
    kisi.telefon = '+90 532 765 43 21';
    ornekRolSec('ortak');
    expect(await kodlar(kayit.musteri_eposta.toLocaleUpperCase('tr'))).toContain('TLP-0001');
    // Telefonun yazımı önemsizdir. Kural öteki listelerdeki kuraldır.
    for (const ara of ['0532 765 43 21', '(532) 765-4321', '905327654321', '765 43 21']) {
      expect(await kodlar(ara)).toContain('TLP-0001');
    }
    expect(await kodlar('0532 765 43 22')).toEqual([]);
    kisi.sahip_kodu = 'istoc-cozum-03';
    expect(await kodlar('0532 765 43 21')).toEqual([]);
  });

  it('listede toplu atama için kişileri yalnız atayabilen kullanıcıya verir', async () => {
    ornekRolSec('sahip');
    expect((await liste())?.sorumlular.map((s) => s.ad)).toContain('Seda Özdemir');
    for (const rol of ['ortak', 'muhasebe'] as const) {
      ornekRolSec(rol);
      expect((await liste())?.sorumlular).toEqual([]);
    }
  });
});

describe('CRM örnek API: destek talebi, ayrıntı ve değişiklik', () => {
  it('akışı eskiden yeniye verir, geçişleri ve atanabilecek kişileri söyler', async () => {
    ornekRolSec('ortak');
    const veri = (await talep('TLP-0002')).data;
    expect(veri?.akis.map((m) => [m.tur, m.siz])).toEqual([
      ['musteri', false],
      ['yanit', true],
    ]);
    expect(veri?.aciklama).toBe(veri?.akis[0]?.metin);
    expect(veri?.sonraki_durumlar).toEqual(['beklemede', 'cozuldu']);
    expect(veri?.yanitlanabilir).toBe(true);
    // Ortak atama yapamaz. Bu yüzden liste boştur.
    expect(veri?.sorumlular).toEqual([]);
    ornekRolSec('sahip');
    const sahip = (await talep('TLP-0002')).data;
    expect(sahip?.sorumlular.map((s) => s.ad)).toContain('Seda Özdemir');
    expect(sahip?.sorumlular.map((s) => s.ad)).not.toContain('Elif Aksoy');
    ornekRolSec('muhasebe');
    expect((await talep('TLP-0002')).data).toMatchObject({ yanitlanabilir: false, sorumlular: [] });
  });

  it('yalnız izin verilen geçişi yapar, eski sürümü reddeder ve akışa olay yazar', async () => {
    ornekRolSec('ortak');
    expect((await hataAl(degistir('TLP-0001', { durum: 'kapali', surum: '1' }))).durum).toBe(409);
    expect((await hataAl(degistir('TLP-0001', { durum: 'yanitlandi', surum: '1' }))).durum).toBe(
      409,
    );
    expect((await hataAl(degistir('TLP-0001', { durum: 'cozuldu', surum: 'eski' }))).durum).toBe(
      409,
    );
    const cozum = await degistir('TLP-0001', { durum: 'cozuldu', surum: '1' });
    expect(cozum.data?.talep).toMatchObject({
      durum: 'cozuldu',
      bekleyen: 'yok',
      sla_durumu: 'yok',
      acik: false,
    });
    expect(cozum.data?.sonraki_durumlar).toEqual(['kapali', 'acik']);
    expect(cozum.data?.akis.at(-1)).toMatchObject({
      tur: 'olay',
      metin: 'Seda Özdemir durumu “Çözüldü” yaptı.',
    });
    // Çözülen talep bağlı kişinin geçmişine yazılır.
    const kisi = await api.GET('/crm/kisiler/{kod}', { params: { path: { kod: 'KSI-0001' } } });
    expect(kisi.data?.hareketler[0]).toMatchObject({
      tur: 'destek',
      cumle: 'Destek talebini çözdünüz.',
      ozet: 'Fatura ekranı açılmıyor',
    });
    const oncelik = await degistir('TLP-0003', { oncelik: 'yuksek', surum: '1' });
    expect(oncelik.data?.talep).toMatchObject({ oncelik: 'yuksek', sla_durumu: 'zamaninda' });
  });

  it('atamayı yalnız sahip, operasyon ve ağ lideri yapar. Atanan kişiye bildirim gider', async () => {
    ornekRolSec('ortak');
    const yasak = await hataAl(
      degistir('TLP-0003', { sorumlu_kodu: 'istoc-cozum-05', surum: '1' }),
    );
    expect(yasak.durum).toBe(403);
    ornekRolSec('sahip');
    const gecersiz = await hataAl(degistir('TLP-0003', { sorumlu_kodu: 'yok', surum: '1' }));
    expect(gecersiz.durum).toBe(400);
    const atama = await degistir('TLP-0003', { sorumlu_kodu: 'istoc-cozum-05', surum: '1' });
    expect(atama.data?.talep).toMatchObject({
      sorumlu_kodu: 'istoc-cozum-05',
      sorumlu_adi: 'Seda Özdemir',
    });
    expect(atama.data?.akis.at(-1)?.metin).toBe('Murat Bey talebi Seda Özdemir adlı kişiye atadı.');
    const bosaltma = await degistir('TLP-0003', {
      sorumlu_kodu: null,
      surum: atama.data?.talep.surum ?? '',
    });
    expect(bosaltma.data?.talep.sorumlu_kodu).toBeNull();
    ornekRolSec('ortak');
    const bildirim = (await api.GET('/crm/bildirimler')).data?.okunmamis[0];
    expect(bildirim).toMatchObject({
      tur: 'talep',
      kayit_turu: 'talep',
      kayit_kodu: 'TLP-0003',
      cumle: 'Murat Bey “Stok sayımı yanlış çıkıyor” talebini size atadı.',
    });
  });

  it('muhasebe hiçbir talebi değiştiremez', async () => {
    ornekRolSec('muhasebe');
    expect((await hataAl(degistir('TLP-0001', { durum: 'cozuldu', surum: '1' }))).durum).toBe(403);
    expect((await hataAl(yanitla('TLP-0001', 'ic-not', 'Not.'))).durum).toBe(403);
    expect((await hataAl(ac({ konu: 'a', aciklama: 'b', kategori: 'satis-oncesi' }))).durum).toBe(
      403,
    );
    expect((await hataAl(api.GET('/crm/destek/hazir-yanitlar'))).durum).toBe(403);
  });
});

describe('CRM örnek API: destek talebi, yanıt ve iç not', () => {
  it('yanıt talebi yanıtlandı yapar, metindeki HTML etiketini temizler ve göndermediğini söyler', async () => {
    ornekRolSec('ortak');
    const yanit = await yanitla(
      'TLP-0001',
      'yanit',
      '<b>Merhaba</b>, sorunu <script>x</script>çözdük.',
    );
    expect(yanit.response.status).toBe(201);
    expect(yanit.data?.talep).toMatchObject({ durum: 'yanitlandi', bekleyen: 'musteri' });
    const son = yanit.data?.akis.slice(-2) ?? [];
    expect(son[0]).toMatchObject({ tur: 'yanit', siz: true, metin: 'Merhaba, sorunu çözdük.' });
    expect(son[1]).toMatchObject({
      tur: 'olay',
      metin: 'Yanıt e-posta kuyruğuna alındı. Örnek sunucu e-postayı gerçekten göndermez.',
    });
    expect((await hataAl(yanitla('TLP-0001', 'yanit', '   '))).durum).toBe(400);
  });

  it('kapalı talebe ve e-postası olmayan müşteriye yanıt yazmaz, iç nota izin verir', async () => {
    ornekRolSec('ortak');
    const kapali = await hataAl(yanitla('TLP-0006', 'yanit', 'Merhaba.'));
    expect([kapali.durum, kapali.kod]).toEqual([409, 'talep-kapali']);
    const not = await yanitla('TLP-0006', 'ic-not', 'Müşteri telefonla aradı.');
    expect(not.data?.talep.durum).toBe('kapali');
    expect(not.data?.akis.at(-1)).toMatchObject({ tur: 'ic-not', siz: true });
    const epostasiz = await hataAl(yanitla('TLP-0003', 'yanit', 'Merhaba.'));
    expect([epostasiz.durum, epostasiz.kod]).toEqual([409, 'eposta-yok']);
    // E-posta ayarı eksikse yanıt gitmez. Kural e-posta gönderimiyle aynıdır.
    crmDeposu().eposta.alanlar.gonderen_adresi = '';
    expect((await hataAl(yanitla('TLP-0001', 'yanit', 'Merhaba.'))).durum).toBe(409);
  });

  it('müşteri yazınca talep açılır, sıra bize geçer ve sorumluya bildirim gider', async () => {
    musteriMesajiEkle('TLP-0002', 'Teşekkürler. Bir sorum daha var.');
    ornekRolSec('ortak');
    const veri = (await talep('TLP-0002')).data;
    expect(veri?.talep).toMatchObject({ durum: 'acik', bekleyen: 'biz' });
    expect(veri?.akis.at(-1)).toMatchObject({ tur: 'musteri', siz: false });
    const once = (await api.GET('/crm/bildirimler/sayi')).data?.okunmamis_sayisi ?? 0;
    expect((await api.GET('/crm/bildirimler')).data?.okunmamis[0]).toMatchObject({
      // Müşteri yanıtının kendi bildirim türü vardır.
      tur: 'musteri-yaniti',
      kayit_turu: 'talep',
      kayit_kodu: 'TLP-0002',
      cumle: 'Müşteri “Yıllık paket fiyatı” talebine yanıt yazdı.',
    });
    // Her yeni müşteri yanıtı menüdeki sayıyı bir artırır.
    musteriMesajiEkle('TLP-0002', 'Bir şey daha soracağım.');
    expect((await api.GET('/crm/bildirimler/sayi')).data?.okunmamis_sayisi).toBe(once + 1);
  });
});

describe('CRM örnek API: destek talebi açma, hazır yanıt ve rapor', () => {
  it('ortak talep açar, talep ona atanır ve bağlı kayıtlarda görünür', async () => {
    ornekRolSec('ortak');
    const sema = (await api.GET('/crm/sema/{form}', { params: { path: { form: 'destek-talep' } } }))
      .data?.sema as { required: string[]; properties: Record<string, { enum?: string[] }> };
    expect(sema.required).toEqual(['konu', 'aciklama', 'kategori']);
    expect(sema.properties.kisi_kodu?.enum).toContain('KSI-0001');
    expect(sema.properties.aday_kodu?.enum).not.toContain('ADY-0008');
    const eksik = await hataAl(ac({ konu: 'Soru', aciklama: 'Metin', kategori: 'satis-oncesi' }));
    expect([eksik.durum, eksik.mesaj]).toEqual([
      400,
      'Müşterinin e-posta adresini yazın ya da e-postası olan bir kişi seçin.',
    ]);
    const gizli = await hataAl(
      ac({ konu: 'Soru', aciklama: 'Metin', kategori: 'satis-oncesi', aday_kodu: 'ADY-0008' }),
    );
    expect(gizli.durum).toBe(400);
    const yeni = await ac({
      konu: 'Kurulum günü',
      aciklama: 'Kurulum hangi gün yapılır?',
      kategori: 'satis-oncesi',
      firsat_kodu: 'FRS-0001',
      kisi_kodu: 'KSI-0001',
    });
    expect(yeni.response.status).toBe(201);
    expect(yeni.data?.talep).toMatchObject({
      kod: 'TLP-0011',
      durum: 'acik',
      oncelik: 'orta',
      musteri_adi: 'Selin Akın',
      musteri_eposta: 'kisi01@ornek.test',
      kurum_kodu: 'KRM-0001',
      sorumlu_kodu: 'istoc-cozum-05',
      bekleyen: 'biz',
    });
    const firsat = await api.GET('/crm/firsatlar/{kod}', { params: { path: { kod: 'FRS-0001' } } });
    expect(firsat.data?.destek_talepleri?.map((t) => t.kod)).toEqual(['TLP-0011', 'TLP-0002']);
    expect(firsat.data?.hareketler[0]).toMatchObject({
      tur: 'destek',
      cumle: 'Destek talebi açtınız.',
    });
    const aday = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0001' } } });
    // ADY-0001 adayına bağ yoktur. Talep e-posta eşleşmesiyle gelir.
    expect(aday.data?.destek_talepleri?.map((t) => t.kod)).toEqual(['TLP-0009']);
    ornekRolSec('sahip');
    const atanmamis = await ac({
      konu: 'Genel soru',
      aciklama: 'Fiyat listesi var mı?',
      kategori: 'satis-oncesi',
      musteri_eposta: 'yeni@ornek.test',
    });
    expect(atanmamis.data?.talep).toMatchObject({
      sorumlu_kodu: null,
      musteri_adi: 'yeni@ornek.test',
    });
  });

  it('sorumlusu olmayan talebi yalnız ilk basan üzerine alır', async () => {
    const ustlen = (kod: string) =>
      api.POST('/crm/destek/talepler/{kod}/ustlen', { params: { path: { kod } } });
    ornekRolSec('ortak');
    expect((await talep('TLP-0003')).data?.ustlenilebilir).toBe(true);
    const { data } = await ustlen('TLP-0003');
    expect(data?.talep.sorumlu_kodu).toBe('istoc-cozum-05');
    expect(data?.ustlenilebilir).toBe(false);
    expect(data?.akis.at(-1)?.metin).toBe('Seda Özdemir talebi üzerine aldı.');
    // İkinci basış bir şey değiştirmez.
    expect((await ustlen('TLP-0003')).data?.akis.length).toBe(data?.akis.length);
    ornekRolSec('sahip');
    expect(await hataAl(ustlen('TLP-0003'))).toMatchObject({
      durum: 409,
      kod: 'talep-ustlenilmis',
    });
    ornekRolSec('muhasebe');
    expect((await hataAl(ustlen('TLP-0003'))).durum).toBe(403);
    ornekRolSec('ortak');
    expect((await hataAl(ustlen('TLP-0007'))).durum).toBe(404);
  });

  it('yanıt dosya taşır ve talebi çözüldü yapar', async () => {
    ornekRolSec('ortak');
    const form = new FormData();
    form.append('kayit_turu', 'talep');
    form.append('kayit_kodu', 'TLP-0001');
    form.append('dosya', new File(['metin'], 'kilavuz.txt'));
    const ek = await api.POST('/crm/ekler', {
      body: { kayit_turu: 'talep', kayit_kodu: 'TLP-0001', dosya: '' },
      bodySerializer: () => form,
    });
    const surum = (await talep('TLP-0001')).data?.talep.surum ?? '';
    const gonder = (kod: string, body: Sema<'CrmTalepYaniti'>) =>
      api.POST('/crm/destek/talepler/{kod}/yanitlar', { params: { path: { kod } }, body });
    const temel = { tur: 'yanit' as const, metin: 'Ektedir.', ekler: [ek.data?.kod ?? ''] };
    expect((await hataAl(gonder('TLP-0002', temel))).kod).toBe('ek-bulunamadi');
    expect((await hataAl(gonder('TLP-0001', { ...temel, tur: 'ic-not' }))).kod).toBe(
      'ek-ic-notta-yok',
    );
    expect((await hataAl(gonder('TLP-0001', { ...temel, coz: true }))).kod).toBe('surum-eski');
    const { data } = await gonder('TLP-0001', { ...temel, coz: true, surum });
    expect(data?.talep.durum).toBe('cozuldu');
    expect(data?.akis.at(-3)?.ekler).toEqual(['kilavuz.txt']);
    expect(data?.akis.at(-1)?.metin).toBe('Seda Özdemir durumu “Çözüldü” yaptı.');
  });

  it('hazır yanıtı sahip ve operasyon yönetir, herkes talebe göre doldurur', async () => {
    ornekRolSec('ortak');
    const yanitlar = (await api.GET('/crm/destek/hazir-yanitlar')).data?.hazir_yanitlar ?? [];
    expect(yanitlar.length).toBeGreaterThanOrEqual(2);
    const dolu = await api.GET('/crm/destek/hazir-yanitlar/{kod}/doldur', {
      params: { path: { kod: 'HZY-0001' }, query: { talep: 'TLP-0001' } },
    });
    expect(dolu.data?.metin).toBe(
      'Merhaba Selin Akın,\nTLP-0001 numaralı talebinizi aldık. Kısa sürede dönüş yapacağız.\nSeda Özdemir',
    );
    const yasak = api.POST('/crm/destek/hazir-yanitlar', {
      body: { alanlar: { baslik: 'Yeni', icerik: 'Metin' } },
    });
    expect((await hataAl(yasak)).durum).toBe(403);
    ornekRolSec('operasyon');
    const yeni = await api.POST('/crm/destek/hazir-yanitlar', {
      body: { alanlar: { baslik: 'Teşekkür', icerik: 'Teşekkürler {musteri_adi}.' } },
    });
    expect(yeni.data).toMatchObject({ kod: 'HZY-0004', baslik: 'Teşekkür', kategori: null });
    const eski = api.PATCH('/crm/destek/hazir-yanitlar/{kod}', {
      params: { path: { kod: 'HZY-0004' } },
      body: { alanlar: { baslik: 'Teşekkür notu', icerik: 'Sağ olun.' }, surum: 'eski' },
    });
    expect((await hataAl(eski)).durum).toBe(409);
    const guncel = await api.PATCH('/crm/destek/hazir-yanitlar/{kod}', {
      params: { path: { kod: 'HZY-0004' } },
      body: { alanlar: { baslik: 'Teşekkür notu', icerik: 'Sağ olun.' }, surum: '1' },
    });
    expect(guncel.data?.baslik).toBe('Teşekkür notu');
    const silme = await api.DELETE('/crm/destek/hazir-yanitlar/{kod}', {
      params: { path: { kod: 'HZY-0004' } },
    });
    expect(silme.response.status).toBe(204);
  });

  it('rapor görünen talepler üzerinden hesaplanır', async () => {
    ornekRolSec('ortak');
    const rapor = (await api.GET('/crm/destek/rapor')).data;
    expect(rapor).toMatchObject({
      acik_sayisi: 5,
      cozulen_sayisi: 2,
      ilk_yanit_dakika: 165,
      cozum_saat: 42.5,
      sla_uyum_orani: 0.5,
    });
    expect(rapor?.kategoriler).toEqual([
      { kod: 'satis-oncesi', ad: 'Satış öncesi soru', sayi: 3 },
      { kod: 'satis-sonrasi', ad: 'Satış sonrası destek', sayi: 4 },
    ]);
    expect(rapor?.sorumlular[0]).toMatchObject({
      ad: 'Seda Özdemir',
      acik_sayisi: 3,
      cozulen_sayisi: 2,
      sla_gecen_sayisi: 0,
    });
    // Satırların toplamı özetteki sayılara eşittir. Sorumlusu olmayan talepler son satırdadır.
    for (const rol of ['ortak', 'sahip'] as const) {
      ornekRolSec(rol);
      const veri = (await api.GET('/crm/destek/rapor')).data;
      const topla = (alan: 'acik_sayisi' | 'cozulen_sayisi') =>
        veri?.sorumlular.reduce((toplam, s) => toplam + s[alan], 0);
      expect(topla('acik_sayisi')).toBe(veri?.acik_sayisi);
      expect(topla('cozulen_sayisi')).toBe(veri?.cozulen_sayisi);
      expect(veri?.kategoriler.reduce((toplam, k) => toplam + k.sayi, 0)).toBe(
        (veri?.acik_sayisi ?? 0) + (veri?.cozulen_sayisi ?? 0),
      );
      expect(veri?.sorumlular.at(-1)).toMatchObject({ kod: null, ad: 'Sorumlusu yok' });
    }
    ornekRolSec('ag-lideri');
    const bos = (await api.GET('/crm/destek/rapor')).data;
    expect([bos?.cozum_saat, bos?.sla_uyum_orani]).toEqual([null, null]);
  });
});

describe('CRM örnek API: çözüm süresinin bittiği an ve talep takvimi', () => {
  it('açık talebe çözüm süresinin bittiği anı verir, çözülen talepte boş bırakır', async () => {
    ornekRolSec('ortak');
    const talepler = (await liste())?.talepler ?? [];
    const an = (kod: string) => talepler.find((t) => t.kod === kod)?.cozum_bitis_zamani;
    // Yüksek öncelik 8 saattir. Talep 18 Kasım 2026 Çarşamba günü saat 08:30'da açıldı.
    expect(an('TLP-0001')).toBe('2026-11-18T16:30:00+03:00');
    // Süresi geçen talep de bittiği anı verir.
    expect(an('TLP-0003')).toBe('2026-11-18T09:00:00+03:00');
    expect(an('TLP-0004')).toBe('2026-11-19T10:00:00+03:00');
    expect(an('TLP-0005')).toBeNull();
    expect(an('TLP-0006')).toBeNull();
    const tek = (await talep('TLP-0001')).data?.talep;
    expect(tek?.sla_cumlesi).toBe(
      'Çözüm süresi 18 Kasım 2026 Çarşamba günü saat 16:30’da doluyor.',
    );
    expect(tek?.cozum_bitis_zamani).toBe('2026-11-18T16:30:00+03:00');
  });

  it('talep takvimi açık talepleri çözüm süresinin bittiği günde gösterir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/takvim', {
      params: { query: { ay: '2026-11', kayit_turu: 'talep' } },
    });
    expect(data?.olay_sayisi).toBe(5);
    const dolu = (data?.gunler ?? []).filter((g) => g.olaylar.length > 0);
    expect(dolu.map((g) => [g.tarih, g.olaylar.map((o) => o.kayit_kodu)])).toEqual([
      ['2026-11-18', ['TLP-0001', 'TLP-0002', 'TLP-0003']],
      ['2026-11-19', ['TLP-0004', 'TLP-0009']],
    ]);
    expect(dolu[0]?.olaylar[0]).toEqual({
      kimlik: 'TLP-0001',
      tur: 'talep-bitis',
      baslik: 'Çözüm süresi saat 16:30’da doluyor.',
      kayit_turu: 'talep',
      kayit_kodu: 'TLP-0001',
      kayit_adi: 'Fatura ekranı açılmıyor',
    });
    expect(dolu[0]?.olaylar[2]?.baslik).toBe('Çözüm süresi saat 09:00’da doldu.');
    // Ortak takvim talepleri göstermez. Talep yalnız kendi takvimindedir.
    const ortak = (await api.GET('/crm/takvim', { params: { query: { ay: '2026-11' } } })).data;
    expect(
      (ortak?.gunler ?? []).flatMap((g) => g.olaylar).some((o) => o.tur === 'talep-bitis'),
    ).toBe(false);
  });

  it('talep çözülünce takvimden çıkar', async () => {
    ornekRolSec('ortak');
    await degistir('TLP-0001', { durum: 'cozuldu', surum: '1' });
    const { data } = await api.GET('/crm/takvim', {
      params: { query: { ay: '2026-11', kayit_turu: 'talep' } },
    });
    expect(data?.olay_sayisi).toBe(4);
  });
});
