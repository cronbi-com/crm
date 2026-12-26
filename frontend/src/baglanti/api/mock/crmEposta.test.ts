// @vitest-environment node
/**
 * Kabul cümlesi: Ortak adayına tanıtım e-postası, fırsatına fiyatlı teklif gönderir. Alıcıyı, metni ve
 * eki sunucu hazırlar. Gönderim ayarlarını yalnız işletme sahibi görür. Gizli anahtar yanıtta yer almaz.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { adayGruplari, crmDeposu, crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

async function hataDurumu(istek: Promise<unknown>): Promise<number | undefined> {
  try {
    await istek;
    return undefined;
  } catch (hata) {
    return hata instanceof ApiHatasi ? hata.durum : -1;
  }
}

const tanitim = (kayit_kodu: string, alanlar: Record<string, unknown> = {}) => ({
  tur: 'tanitim' as const,
  kayit_turu: 'aday' as const,
  kayit_kodu,
  alanlar: { kitle: 'mali-musavir', ...alanlar },
});
const teklif = (teklif_kodu: string, kayit_kodu = 'FRS-0001') => ({
  tur: 'teklif' as const,
  kayit_turu: 'firsat' as const,
  kayit_kodu,
  teklif_kodu,
  alanlar: {},
});

describe('CRM örnek API: e-posta seçenekleri ve önizleme', () => {
  it('kitleleri, kartları, ürünleri ve form şemasını verir', async () => {
    ornekRolSec('ortak');
    const { data } = await api.GET('/crm/eposta/secenekler');
    expect(data?.kitleler.map((k) => k.kod)).toEqual([
      'mali-musavir',
      'ik-yonetici',
      'ik-calisan',
      'muhasebe-muduru',
    ]);
    expect(data?.kartlar).toHaveLength(10);
    expect(data?.urunler).toHaveLength(7);
    expect(data?.en_cok_kart).toBe(3);
    expect(data?.gonderim_hazir).toBe(true);
    const sema = await api.GET('/crm/sema/{form}', { params: { path: { form: 'eposta' } } });
    const alanlar = (sema.data?.sema as { properties: Record<string, Record<string, unknown>> })
      .properties;
    // Metinler formda yazılmaz. Kullanıcı onları e-postanın üstünde değiştirir.
    expect(alanlar).not.toHaveProperty('konu');
    expect(alanlar).not.toHaveProperty('giris');
    expect(alanlar.kartlar).toMatchObject({ type: 'array', maxItems: 3 });
  });

  it('tanıtım e-postasını adayın adıyla ve kurumuyla hazırlar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/eposta/onizle', { body: tanitim('ADY-0001') });
    expect(data).toMatchObject({
      konu: 'Müşterilerinizin SGK teşvikleri tek panelde',
      alici_adi: 'Ayşe Korkmaz',
      alici_adresi: 'aday01@ornek.test',
      ekler: [],
      belge_html: null,
    });
    expect(data?.html).toContain('Sayın Ayşe Korkmaz,');
    expect(data?.html).toContain('Bu notu Korkmaz Züccaciye için hazırladık.');
    expect(data?.duz_metin).toContain('Sayın Ayşe Korkmaz,');
    expect(data?.html).not.toMatch(/<script|<style|class=/);
  });

  it('kullanıcının yazdığı metni kaçışlar ve en çok üç kart koyar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/eposta/onizle', {
      body: tanitim('ADY-0001', {
        konu: 'Kısa not',
        giris: '<b>Merhaba</b>\nİkinci satır',
        kartlar: ['tesvik', 'vizite', 'iskur'],
        talep: true,
      }),
    });
    expect(data?.konu).toBe('Kısa not');
    expect(data?.html).toContain('&lt;b&gt;Merhaba&lt;/b&gt;');
    expect(data?.html).toContain('Segika hakkında bilgi istediğiniz için teşekkür ederiz.');
    expect(data?.html.match(/data-bolum="kart"/g)).toHaveLength(3);
    expect(
      await hataDurumu(
        api.POST('/crm/eposta/onizle', {
          body: tanitim('ADY-0001', { kartlar: ['tesvik', 'vizite', 'iskur', 'kimlik'] }),
        }),
      ),
    ).toBe(400);
  });

  it('teklif e-postasına özeti ve PDF ekini koyar, belgeyi resmî biçimde hazırlar', async () => {
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/eposta/onizle', { body: teklif('TKL-0001') });
    expect(data?.alici_adi).toBe('Selin Akın');
    expect(data?.alici_adresi).toBe('kisi01@ornek.test');
    expect(data?.konu).toBe('Fiyat teklifiniz (TKL-0001)');
    expect(data?.ekler).toEqual([
      {
        ad: 'Teklif-TKL-0001.pdf',
        tur: 'application/pdf',
        aciklama: 'Teklif belgesi PDF olarak eklenir.',
      },
    ]);
    expect(data?.html).toContain('115.200 ₺');
    expect(data?.belge_html).toContain('Akın Mobilya');
    expect(data?.belge_html).toContain('Genel toplam');
    expect(data?.belge_html).toContain('Sayın Selin Akın,');
    // Teklif 10 Kasım günü hazırlandı ve 30 Kasım gününe kadar geçerli: süre 20 gündür.
    expect(data?.belge_html).toContain('Geçerlilik süresi');
    expect(data?.belge_html).toContain('20 gün');
    expect(data?.belge_html).toContain('Son geçerlilik günü');
    expect(data?.belge_html).toContain('30 Kasım 2026 Pazartesi günü');
  });

  it('görülemeyen kaydı, eksik teklifi ve adresi olmayan adayı reddeder', async () => {
    ornekRolSec('ortak');
    const onizle = (body: Sema<'CrmEpostaIstegi'>) =>
      hataDurumu(api.POST('/crm/eposta/onizle', { body }));
    expect(await onizle(tanitim('ADY-0008'))).toBe(404);
    expect(await onizle(teklif('TKL-0002'))).toBe(404);
    expect(await onizle(teklif('TKL-0001', 'FRS-0002'))).toBe(404);
    expect(
      await onizle({ tur: 'teklif', kayit_turu: 'firsat', kayit_kodu: 'FRS-0001', alanlar: {} }),
    ).toBe(400);
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001');
    if (aday) aday.eposta = null;
    expect(await onizle(tanitim('ADY-0001'))).toBe(409);
  });
});

describe('CRM örnek API: e-posta gönderimi', () => {
  it('tanıtım e-postasını kuyruğa alır, geçmişe yazar ve aynı anahtarla iki kez göndermez', async () => {
    ornekRolSec('ortak');
    const gonder = () =>
      api.POST('/crm/eposta/gonder', {
        body: tanitim('ADY-0001'),
        params: { header: { 'Idempotency-Key': 'deneme-1' } },
      });
    const ilk = await gonder();
    expect(ilk.response.status).toBe(202);
    expect(ilk.data).toMatchObject({ kod: 'EPG-0001', durum: 'kuyrukta' });
    expect(ilk.data?.cumle).toBe(
      'E-postayı gönderim kuyruğuna aldık. Örnek sunucu e-postayı gerçekten göndermez.',
    );
    const ikinci = await gonder();
    expect(ikinci.data?.kod).toBe('EPG-0001');
    const aday = (await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0001' } } }))
      .data;
    const epostalar = aday?.hareketler.filter((h) => h.tur === 'eposta') ?? [];
    expect(epostalar).toHaveLength(1);
    expect(epostalar[0]?.cumle).toBe('E-posta gönderdiniz.');
  });

  it('taslak teklifi gönderince teklifi gönderildi yapar', async () => {
    ornekRolSec('ortak');
    const yeni = await api.POST('/crm/teklifler', {
      body: {
        firsat_kodu: 'FRS-0001',
        alanlar: { para_birimi: 'TRY', kalemler: [{ urun_kodu: 'URN-0001', miktar: 1 }] },
      },
    });
    const kod = yeni.data?.kod ?? '';
    expect(yeni.data?.durum).toBe('taslak');
    const sonuc = await api.POST('/crm/eposta/gonder', { body: teklif(kod) });
    expect(sonuc.data?.durum).toBe('kuyrukta');
    const guncel = await api.GET('/crm/teklifler/{kod}', { params: { path: { kod } } });
    expect(guncel.data?.durum).toBe('gonderildi');
  });

  it('ayarlar eksikse göndermez ve bunu seçeneklerde söyler', async () => {
    ornekRolSec('sahip');
    const ayar = (await api.GET('/crm/eposta/ayarlar')).data;
    await api.PUT('/crm/eposta/ayarlar', {
      body: {
        alanlar: { ...ayar?.alanlar, gonderim_yolu: 'mailgun-api' },
        surum: ayar?.surum ?? '',
      },
    });
    ornekRolSec('ortak');
    expect((await api.GET('/crm/eposta/secenekler')).data?.gonderim_hazir).toBe(false);
    expect(await hataDurumu(api.POST('/crm/eposta/gonder', { body: tanitim('ADY-0001') }))).toBe(
      409,
    );
  });

  it('örnek sunucu PDF üretmez, başka ortağın teklifini göstermez', async () => {
    ornekRolSec('ortak');
    const pdf = (kod: string) =>
      hataDurumu(
        api.GET('/crm/teklifler/{kod}/pdf', { params: { path: { kod } }, parseAs: 'blob' }),
      );
    expect(await pdf('TKL-0001')).toBe(501);
    expect(await pdf('TKL-0002')).toBe(404);
  });
});

describe('CRM örnek API: gönderen adresi', () => {
  it('kullanıcının adresi gönderen alan adındaysa e-postayı kullanıcı adına gönderir', async () => {
    ornekRolSec('ortak');
    const oturum = (await api.GET('/oturum')).data;
    const alanAdi = oturum?.kullanici.eposta.split('@')[1] ?? '';
    ornekRolSec('sahip');
    const ayar = (await api.GET('/crm/eposta/ayarlar')).data;
    await api.PUT('/crm/eposta/ayarlar', {
      body: {
        alanlar: { ...ayar?.alanlar, gonderen_adresi: `satis@${alanAdi}` },
        surum: ayar?.surum ?? '',
      },
    });
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/eposta/onizle', { body: tanitim('ADY-0001') });
    expect(data?.gonderen).toBe(`${oturum?.kullanici.ad} <${oturum?.kullanici.eposta}>`);
    expect(data?.yanit_adresi).toBe(oturum?.kullanici.eposta);
  });

  it('alan adı farklıysa sabit adresten gönderir ve yanıtı kullanıcıya yönlendirir', async () => {
    ornekRolSec('sahip');
    const ayar = (await api.GET('/crm/eposta/ayarlar')).data;
    await api.PUT('/crm/eposta/ayarlar', {
      body: {
        alanlar: { ...ayar?.alanlar, gonderen_adresi: 'satis@baska-alan.test' },
        surum: ayar?.surum ?? '',
      },
    });
    ornekRolSec('ortak');
    const oturum = (await api.GET('/oturum')).data;
    const { data } = await api.POST('/crm/eposta/onizle', { body: tanitim('ADY-0001') });
    expect(data?.gonderen).toBe('Segika <satis@baska-alan.test>');
    expect(data?.yanit_adresi).toBe(oturum?.kullanici.eposta);
  });

  it('ayar sabit adres diyorsa her zaman sabit adresten gönderir', async () => {
    ornekRolSec('sahip');
    const ayar = (await api.GET('/crm/eposta/ayarlar')).data;
    await api.PUT('/crm/eposta/ayarlar', {
      body: { alanlar: { ...ayar?.alanlar, gonderen_kisi: 'sabit' }, surum: ayar?.surum ?? '' },
    });
    ornekRolSec('ortak');
    const { data } = await api.POST('/crm/eposta/onizle', { body: tanitim('ADY-0001') });
    expect(data?.gonderen).toBe('Segika <satis@ornek.test>');
    expect(data?.yanit_adresi).toBe('satis@ornek.test');
  });
});

describe('CRM örnek API: e-posta ayarları', () => {
  it('ayarları yalnız işletme sahibine verir', async () => {
    for (const rol of ['ortak', 'muhasebe'] as const) {
      ornekRolSec(rol);
      expect(await hataDurumu(api.GET('/crm/eposta/ayarlar'))).toBe(403);
      expect(await hataDurumu(api.POST('/crm/eposta/ayarlar/sina'))).toBe(403);
    }
  });

  it('uç noktalarını ayarlardan türetir ve gizli anahtarı yanıtta vermez', async () => {
    ornekRolSec('sahip');
    const { data } = await api.GET('/crm/eposta/ayarlar');
    expect(data?.api_anahtari_var).toBe(false);
    expect(data?.hazir).toBe(true);
    expect(data?.alanlar).not.toHaveProperty('api_anahtari');
    expect(data?.uc_noktalari.map((u) => [u.yontem, u.adres])).toContainEqual([
      'POST',
      'https://api.mailgun.net/v3/mg.ornek.test/messages',
    ]);
    const yeni = await api.PUT('/crm/eposta/ayarlar', {
      body: {
        alanlar: {
          ...data?.alanlar,
          api_tabani: 'https://api.eu.mailgun.net',
          alan_adi: 'mg.segika.test',
          api_anahtari: 'key-cok-gizli',
        },
        surum: data?.surum ?? '',
      },
    });
    expect(yeni.data?.api_anahtari_var).toBe(true);
    expect(JSON.stringify(yeni.data)).not.toContain('key-cok-gizli');
    expect(yeni.data?.uc_noktalari.map((u) => u.adres)).toContain(
      'https://api.eu.mailgun.net/v3/mg.segika.test/messages',
    );
    expect(
      await hataDurumu(
        api.PUT('/crm/eposta/ayarlar', {
          body: { alanlar: { ...data?.alanlar }, surum: data?.surum ?? '' },
        }),
      ),
    ).toBe(409);
    expect(
      await hataDurumu(
        api.PUT('/crm/eposta/ayarlar', {
          body: {
            alanlar: { ...data?.alanlar, gonderen_adresi: 'adres-degil' },
            surum: yeni.data?.surum ?? '',
          },
        }),
      ),
    ).toBe(400);
  });

  it('bağlantıyı sınar ve anahtar yoksa Mailgun adımını atlar', async () => {
    ornekRolSec('sahip');
    const { data } = await api.POST('/crm/eposta/ayarlar/sina');
    expect(data?.basarili).toBe(true);
    expect(data?.adimlar.map((a) => [a.kod, a.durum])).toEqual([
      ['gonderen', 'gecti'],
      ['hesap', 'gecti'],
      ['mailgun-api', 'atlandi'],
    ]);
  });
});

describe('CRM örnek API: kullanıcının imzası', () => {
  it('iskonto yoksa belgede iskonto sütunu ve satırı olmaz, iskonto varsa ikisi de olur', async () => {
    ornekRolSec('ortak');
    const iskontosuz = await api.POST('/crm/eposta/onizle', { body: teklif('TKL-0001') });
    expect(iskontosuz.data?.belge_html).toContain('Birim fiyat');
    expect(iskontosuz.data?.belge_html).not.toContain('İskonto');
    const yeni = await api.POST('/crm/teklifler', {
      body: {
        firsat_kodu: 'FRS-0001',
        alanlar: {
          para_birimi: 'TRY',
          kalemler: [{ urun_kodu: 'URN-0002', miktar: 2, iskonto_yuzdesi: 10 }],
        },
      },
    });
    const iskontolu = await api.POST('/crm/eposta/onizle', {
      body: teklif(yeni.data?.kod ?? ''),
    });
    expect(iskontolu.data?.belge_html).toContain('>İskonto</th>');
    expect(iskontolu.data?.belge_html).toContain('%10');
    expect(iskontolu.data?.belge_html).toContain('>İskonto</td>');
  });

  it('teklif belgesine oturumdaki kullanıcının adını, unvanını, e-postasını ve telefonunu yazar', async () => {
    ornekRolSec('ortak');
    const oturum = (await api.GET('/oturum')).data;
    const imza = (await api.GET('/crm/eposta/imza')).data;
    expect(imza).toMatchObject({ ad: oturum?.kullanici.ad, eposta: oturum?.kullanici.eposta });
    const yeni = await api.PUT('/crm/eposta/imza', {
      body: { alanlar: { unvan: 'Kıdemli satış danışmanı', telefon: '0 (532) 000 00 00' } },
    });
    expect(yeni.data).toMatchObject({
      unvan: 'Kıdemli satış danışmanı',
      telefon: '0 (532) 000 00 00',
    });
    const { data } = await api.POST('/crm/eposta/onizle', { body: teklif('TKL-0001') });
    for (const metin of [
      oturum?.kullanici.ad ?? '',
      'Kıdemli satış danışmanı',
      oturum?.kullanici.eposta ?? '',
      '0 (532) 000 00 00',
    ]) {
      expect(data?.belge_html).toContain(metin);
    }
    expect(data?.html).toContain('Kıdemli satış danışmanı');
  });

  it('adı ve görünen e-postayı tek tek kaydeder, boş alan hazır değere döner', async () => {
    ornekRolSec('ortak');
    const hesap = (await api.GET('/oturum')).data?.kullanici;
    const kaydet = async (alanlar: Record<string, string>) =>
      (await api.PUT('/crm/eposta/imza', { body: { alanlar } })).data;
    await kaydet({ unvan: 'Kıdemli satış danışmanı' });
    expect(await kaydet({ ad: 'Seda Akın', eposta: 'seda@ornek.test' })).toMatchObject({
      ad: 'Seda Akın',
      eposta: 'seda@ornek.test',
      unvan: 'Kıdemli satış danışmanı',
    });
    const { data } = await api.POST('/crm/eposta/onizle', { body: tanitim('ADY-0001') });
    expect(data?.html).toContain('mailto:seda@ornek.test');
    // Yalnız görünen adres değişir. Gönderen ve yanıt adresi hesabın adresidir.
    expect(`${data?.gonderen} ${data?.yanit_adresi}`).not.toContain('seda@ornek.test');
    expect(await kaydet({ ad: '', eposta: '' })).toMatchObject({
      ad: hesap?.ad,
      eposta: hesap?.eposta,
      unvan: 'Kıdemli satış danışmanı',
    });
    expect(
      await hataDurumu(
        api.PUT('/crm/eposta/imza', { body: { alanlar: { eposta: 'adres değil' } } }),
      ),
    ).toBe(400);
  });

  it('bir kullanıcının imzası başka kullanıcının belgesine yazılmaz', async () => {
    ornekRolSec('ortak');
    await api.PUT('/crm/eposta/imza', {
      body: { alanlar: { unvan: 'Ortak unvanı', telefon: '0 500 000 00 01' } },
    });
    ornekRolSec('sahip');
    const { data } = await api.POST('/crm/eposta/onizle', { body: teklif('TKL-0001') });
    expect(data?.belge_html).not.toContain('Ortak unvanı');
    expect((await api.GET('/crm/eposta/imza')).data?.unvan).not.toBe('Ortak unvanı');
  });

  it('çok uzun unvanı reddeder', async () => {
    ornekRolSec('ortak');
    expect(
      await hataDurumu(
        api.PUT('/crm/eposta/imza', { body: { alanlar: { unvan: 'x'.repeat(200) } } }),
      ),
    ).toBe(400);
  });
});

describe('CRM örnek API: şablonun üstünde değişen metin ve taslak', () => {
  const metinler = { selam: 'Merhaba <b>Ayşe</b>,', 'kart:tesvik:baslik': 'Yeni başlık' };
  const hedef = { tur: 'tanitim', kayit_turu: 'aday', kayit_kodu: 'ADY-0001' } as const;
  const taslakOku = async () =>
    (await api.GET('/crm/eposta/taslak', { params: { query: hedef } })).data;

  it('değişen metni kaçışlayarak yazar, konunun anahtarını ve düzenleme belgesini verir', async () => {
    ornekRolSec('ortak');
    const ilk = (await api.POST('/crm/eposta/onizle', { body: tanitim('ADY-0001') })).data;
    expect(ilk?.konu_anahtari).toBe('kitle:mali-musavir:konu');
    const { data } = await api.POST('/crm/eposta/onizle', {
      body: {
        ...tanitim('ADY-0001', { kartlar: ['tesvik'] }),
        metinler: { ...metinler, [ilk?.konu_anahtari ?? '']: 'Yeni konu' },
      },
    });
    expect(data?.konu).toBe('Yeni konu');
    for (const belge of [data?.html, data?.duzenleme_html]) {
      expect(belge).toContain('Merhaba &lt;b&gt;Ayşe&lt;/b&gt;,');
      expect(belge).toContain('Yeni başlık');
    }
    // İşaretler yalnız düzenleme belgesindedir. Müşteriye giden e-postada iç anahtar kalmaz.
    expect(data?.duzenleme_html).toContain('data-metin="selam"');
    expect(data?.html).not.toContain('data-metin');
  });

  it('aynı anahtarla değişen metni ve eski önizlemeyi göndermez', async () => {
    ornekRolSec('ortak');
    const govde = tanitim('ADY-0001');
    const gonder = (degisen: object) =>
      api.POST('/crm/eposta/gonder', {
        params: { header: { 'Idempotency-Key': 'icerik-1' } },
        body: { ...govde, ...degisen },
      });
    const izi = (await api.POST('/crm/eposta/onizle', { body: govde })).data?.kaynak_izi;
    await expect(gonder({ kaynak_izi: 'eski' })).rejects.toMatchObject({ kod: 'onizleme-eski' });
    expect((await gonder({ kaynak_izi: izi })).data?.kod).toBe('EPG-0001');
    await expect(gonder({ metinler: { selam: 'Merhaba,' } })).rejects.toMatchObject({
      kod: 'onceki-gonderildi',
    });
  });

  it('uzun ve bozuk metni reddeder', async () => {
    ornekRolSec('ortak');
    const bozuklar: Record<string, string>[] = [
      { selam: 'x'.repeat(401) },
      { 'Kötü anahtar': 'x' },
    ];
    for (const bozuk of bozuklar) {
      const govde = { ...tanitim('ADY-0001'), metinler: bozuk };
      expect(await hataDurumu(api.POST('/crm/eposta/onizle', { body: govde }))).toBe(400);
      expect(await hataDurumu(api.PUT('/crm/eposta/taslak', { body: govde }))).toBe(400);
    }
  });

  it('taslak kullanıcıya ve kayda özeldir, e-posta gidince silinir', async () => {
    ornekRolSec('ortak');
    const govde = { ...tanitim('ADY-0001', { talep: true }), metinler };
    await api.PUT('/crm/eposta/taslak', { body: govde });
    expect(await taslakOku()).toEqual({
      alanlar: { kitle: 'mali-musavir', talep: true },
      metinler,
    });
    ornekRolSec('sahip');
    expect(await taslakOku()).toEqual({ alanlar: {}, metinler: {} });
    ornekRolSec('ortak');
    expect(
      await hataDurumu(
        api.GET('/crm/eposta/taslak', { params: { query: { ...hedef, kayit_kodu: 'ADY-0008' } } }),
      ),
    ).toBe(404);
    await api.POST('/crm/eposta/gonder', {
      params: { header: { 'Idempotency-Key': 'taslak-1' } },
      body: { ...tanitim('ADY-0001', { kitle: 'mali-musavir' }), metinler },
    });
    expect(await taslakOku()).toEqual({ alanlar: {}, metinler: {} });
  });
});

describe('kısa e-posta, CC, BCC ve dosya', () => {
  const kisa = (ek: object = {}) => ({
    tur: 'kisa' as const,
    kayit_turu: 'aday' as const,
    kayit_kodu: 'ADY-0001',
    alanlar: {},
    metinler: { 'kisa:konu': 'Yarınki arama', 'kisa:govde': 'Merhaba,\n\nBir.\nİki <b>.' },
    ...ek,
  });
  const durumu = (ek: object) => hataDurumu(api.POST('/crm/eposta/gonder', { body: kisa(ek) }));

  it('düz metni satırlarıyla ve imzayla hazırlar, adayın e-posta durumunu değiştirmez', async () => {
    const { data } = await api.POST('/crm/eposta/onizle', { body: kisa() });
    expect(data?.html).toContain('Bir.<br>İki &lt;b&gt;.</td>');
    expect(data?.html).not.toContain('<svg');
    expect(data?.html).toContain('Bu e-postaları almak istemiyorsanız');
    const onceki = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001')?.gruplar;
    await api.POST('/crm/eposta/gonder', { body: kisa() });
    expect(crmDeposu().adaylar.find((a) => a.kod === 'ADY-0001')?.gruplar).toEqual(onceki);
  });

  it('boş metni, bozuk adresi, görülmeyen dosyayı ve aranmak istemeyen adresi reddeder', async () => {
    expect(await durumu({ metinler: { 'kisa:konu': 'a' } })).toBe(400);
    expect(await durumu({ cc: ['yok'] })).toBe(400);
    expect(await durumu({ bcc: ['a@ornek.test\nBcc: x@ornek.test'] })).toBe(400);
    expect(await durumu({ ekler: ['EK-9999'] })).toBe(404);
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002');
    if (!aday?.eposta) throw new Error('Örnek aday yok.');
    aday.gruplar = { ...adayGruplari(aday), arama: 'aramayin' };
    expect(await durumu({ cc: [aday.eposta] })).toBe(400);
    expect(await durumu({ kayit_kodu: 'ADY-0002' })).toBe(409);
    expect(await durumu({ cc: ['cc@ornek.test'], bcc: ['bcc@ornek.test'] })).toBeUndefined();
  });

  it('taslak adresleri saklar ve tanıtım taslağına karışmaz', async () => {
    const icerik = { alanlar: {}, metinler: { 'kisa:govde': 'Merhaba' }, cc: ['cc@ornek.test'] };
    await api.PUT('/crm/eposta/taslak', { body: { ...kisa(), ...icerik } });
    const oku = async (tur: 'kisa' | 'tanitim') =>
      (
        await api.GET('/crm/eposta/taslak', {
          params: { query: { tur, kayit_turu: 'aday', kayit_kodu: 'ADY-0001' } },
        })
      ).data;
    expect(await oku('kisa')).toEqual(icerik);
    expect(await oku('tanitim')).toEqual({ alanlar: {}, metinler: {} });
  });
});
