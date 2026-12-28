import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Sahte Frappe sitesi. Yalnız bağlayıcının kullandığı uçları tanır. */
const FRAPPE = 'https://crm.ornek.test';
type Satir = Record<string, unknown>;
let kayitlar: Record<string, Satir[]>;
let yazilan: Array<{ yontem: string; yol: string; govde: Satir }>;
let yazmaYaniti: (() => Response) | null;
let roller: string[];

const json = (govde: unknown, durum = 200) =>
  new Response(JSON.stringify(govde), { status: durum });

function sahteFrappe(girdi: RequestInfo | URL, secenek?: RequestInit): Promise<Response> {
  const adres = new URL(String(girdi));
  const yontem = secenek?.method ?? 'GET';
  if (adres.origin !== FRAPPE) throw new Error(`Beklenmeyen adres: ${adres.href}`);
  if (adres.pathname.endsWith('openid_profile')) {
    return Promise.resolve(json({ email: 'a@ornek.test', name: 'Ayşe Can', roles: roller }));
  }
  if (adres.pathname.endsWith('get_users')) {
    const kisiler = [{ name: 'a@ornek.test', full_name: 'Ayşe Can' }];
    return Promise.resolve(json({ message: [kisiler, kisiler] }));
  }
  if (adres.pathname.includes('.oauth2.')) return Promise.resolve(json({}));
  const [tur = '', ad] = adres.pathname
    .replace('/api/resource/', '')
    .split('/')
    .map(decodeURIComponent);
  const liste = (kayitlar[tur] ??= []);
  if (yontem === 'GET') {
    return Promise.resolve(json({ data: ad ? liste.find((k) => k.name === ad) : liste }));
  }
  const govde = JSON.parse(String(secenek?.body)) as Satir;
  yazilan.push({ yontem, yol: `${tur}/${ad ?? ''}`, govde });
  if (yazmaYaniti) return Promise.resolve(yazmaYaniti());
  const an = '2026-12-23 11:00:00';
  if (yontem === 'POST') {
    const yeni = {
      ...govde,
      name: govde.organization_name ?? `${tur}-1`,
      creation: an,
      modified: an,
    };
    liste.push(yeni);
    return Promise.resolve(json({ data: yeni }));
  }
  const eski = liste.find((k) => k.name === ad) ?? {};
  Object.assign(eski, govde, { modified: an });
  return Promise.resolve(json({ data: eski }));
}

async function kur() {
  vi.resetModules();
  const { frappeOAuthUyarlayicisi } = await import('../oturum/uyarlayicilar/frappeOAuth');
  const { frappeGetirici } = await import('./getirici');
  await frappeOAuthUyarlayicisi().mevcutOturum();
  return async (yontem: string, yol: string, govde?: unknown) => {
    const yanit = await frappeGetirici(
      new Request(`http://localhost/api/v1${yol}`, {
        method: yontem,
        body: govde ? JSON.stringify(govde) : undefined,
      }),
    );
    return { durum: yanit.status, govde: (await yanit.json()) as Record<string, never> };
  };
}

beforeEach(() => {
  vi.stubEnv('VITE_ARKA_UC', 'frappe-crm');
  vi.stubEnv('VITE_FRAPPE_ADRESI', FRAPPE);
  vi.stubEnv('VITE_FRAPPE_ISTEMCI', 'istemci');
  vi.stubEnv('VITE_FRAPPE_GONDEREN', 'satis@mg.ornek.test');
  vi.stubGlobal('fetch', vi.fn(sahteFrappe));
  sessionStorage.setItem(
    'sp-frappe-belirtec',
    JSON.stringify({ erisim: 'deneme', yenileme: null, bitis: Date.now() + 3_600_000 }),
  );
  yazilan = [];
  yazmaYaniti = null;
  roller = ['Sales Manager'];
  kayitlar = {
    'CRM Lead Status': [
      { name: 'New', type: 'Open', position: 1 },
      { name: 'Contacted', type: 'Ongoing', position: 2 },
    ],
    'CRM Lead': [
      {
        name: 'CRM-LEAD-2026-00001',
        lead_name: 'Gerçek Aday',
        status: 'New',
        creation: '2026-12-20 10:00:00',
        modified: '2026-12-20 10:00:00',
      },
    ],
  };
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  sessionStorage.clear();
  localStorage.clear();
});

describe('Frappe getiricisi', () => {
  it('yalnız Frappe kayıtlarını verir, örnek veri karışmaz', async () => {
    const iste = await kur();
    const adaylar = await iste('GET', '/crm/adaylar');
    expect(adaylar.govde.adaylar).toMatchObject([
      { kod: 'CRM-LEAD-2026-00001', ad: 'Gerçek Aday' },
    ]);
    for (const [yol, alan] of [
      ['firsatlar', 'firsatlar'],
      ['kisiler', 'kisiler'],
      ['kurumlar', 'kurumlar'],
      ['gorevler', 'gorevler'],
    ] as const) {
      expect((await iste('GET', `/crm/${yol}`)).govde[alan]).toEqual([]);
    }
  });

  it('filtre penceresinin alanlarını ve kayıt sayılarını verir', async () => {
    const iste = await kur();
    expect((await iste('GET', '/crm/liste-alanlari?liste=aday')).durum).toBe(200);
    const ozet = await iste('GET', '/crm/liste-ozeti?liste=aday');
    expect(ozet).toMatchObject({ durum: 200, govde: { liste: 'aday', toplam: 1 } });
  });

  it('kaydı arar ve son bakılanları yalnız bu tarayıcıda saklar', async () => {
    const iste = await kur();
    const bulunan = await iste('GET', '/crm/ara?q=ger%C3%A7ek');
    expect(bulunan.govde.sonuclar).toMatchObject([{ kod: 'CRM-LEAD-2026-00001', tur: 'aday' }]);
    const bak = { kayit_turu: 'aday', kayit_kodu: 'CRM-LEAD-2026-00001' };
    expect((await iste('POST', '/crm/son-bakilanlar', bak)).durum).toBe(200);
    const yeniden = await kur();
    expect((await yeniden('GET', '/crm/son-bakilanlar')).govde.kayitlar).toMatchObject([
      { kod: 'CRM-LEAD-2026-00001', ad: 'Gerçek Aday' },
    ]);
    // Tarayıcıda yalnız kod durur. Müşterinin adı saklanmaz.
    expect(JSON.stringify({ ...localStorage })).not.toContain('Gerçek Aday');
    expect(yazilan).toEqual([]);
  });

  it('kayıtlı görünümü yalnız bu tarayıcıda saklar, ekibe açtırmaz', async () => {
    const iste = await kur();
    const yol = '/crm/kayitli-gorunumler';
    const govde = { liste: 'aday', ad: 'Fuar adayları', ayar: { ara: 'fuar' } };
    expect((await iste('POST', yol, govde)).durum).toBe(201);
    expect((await iste('POST', yol, { ...govde, ad: 'Ekip', ekip: true })).durum).toBe(403);
    const yeniden = await kur();
    expect((await yeniden('GET', `${yol}?liste=aday`)).govde).toMatchObject({
      paylasabilir: false,
      gorunumler: [{ ad: 'Fuar adayları', ekip: false }],
    });
    // Toplu işlemin Frappe CRM'de karşılığı yoktur. Uç kapalıdır.
    expect((await iste('POST', '/crm/toplu-islemler', {})).durum).toBe(404);
    expect(yazilan).toEqual([]);
  });

  it('yeni kişiyi ve yeni kurumu Frappe CRM kaydı olarak açar', async () => {
    kayitlar['CRM Industry'] = [{ name: 'Mobilya' }];
    const iste = await kur();
    const sema = await iste('GET', '/crm/sema/kurum');
    expect(Object.keys((sema.govde.sema as { properties: object }).properties)).toEqual([
      'ad',
      'sektor',
    ]);
    const kurum = await iste('POST', '/crm/kurumlar', {
      alanlar: { ad: 'Örnek Kurum', sektor: 'Mobilya' },
    });
    expect(kurum).toMatchObject({ durum: 201, govde: { kurum: { ad: 'Örnek Kurum' } } });
    const { kod } = kurum.govde.kurum as { kod: string };
    const kisi = await iste('POST', '/crm/kisiler', {
      alanlar: { ad: 'Yeni Kişi', eposta: 'yeni@ornek.test', kurum_kodu: kod },
    });
    expect(kisi.durum).toBe(201);
    expect(yazilan.map((y) => [y.yol, y.govde.organization_name ?? y.govde.company_name])).toEqual([
      ['CRM Organization/', 'Örnek Kurum'],
      ['Contact/', 'Örnek Kurum'],
    ]);
  });

  it('karşılığı olmayan uçları kapatır ve hiçbir şey yazmaz', async () => {
    const iste = await kur();
    expect((await iste('GET', '/crm/teklifler')).durum).toBe(404);
    expect((await iste('GET', '/hakedis')).durum).toBe(404);
    expect((await iste('DELETE', '/crm/adaylar/CRM-LEAD-2026-00001')).durum).toBe(404);
    expect((await iste('POST', '/crm/birlestir', {})).durum).toBe(404);
    expect(yazilan).toEqual([]);
  });

  it('durum değişikliğini sürümle yazar ve yeni kaydı döner', async () => {
    const iste = await kur();
    const yanit = await iste('PATCH', '/crm/adaylar/CRM-LEAD-2026-00001', {
      durum: 'gorusuluyor',
      surum: '2026-12-20 10:00:00',
    });
    expect(yanit.govde.aday).toMatchObject({ durum: 'gorusuluyor', surum: '2026-12-23 11:00:00' });
    expect(yazilan).toEqual([
      {
        yontem: 'PUT',
        yol: 'CRM Lead/CRM-LEAD-2026-00001',
        govde: { status: 'Contacted', modified: '2026-12-20 10:00:00' },
      },
    ]);
  });

  it('fırsatın temsilcisini Frappe kaydına yazar', async () => {
    kayitlar['CRM Deal Status'] = [{ name: 'Qualification', type: 'Open', position: 1 }];
    kayitlar['CRM Deal'] = [
      {
        name: 'CRM-DEAL-2026-00001',
        lead_name: 'Gerçek Fırsat',
        status: 'Qualification',
        creation: '2026-12-20 10:00:00',
        modified: '2026-12-20 10:00:00',
      },
    ];
    const iste = await kur();
    const yanit = await iste('PATCH', '/crm/firsatlar/CRM-DEAL-2026-00001', {
      sahip_kodu: 'segika-a@ornek.test',
      surum: '2026-12-20 10:00:00',
    });
    expect(yanit).toMatchObject({
      durum: 200,
      govde: { firsat: { sahip_kodu: 'segika-a@ornek.test' } },
    });
    expect(yazilan).toEqual([
      {
        yontem: 'PUT',
        yol: 'CRM Deal/CRM-DEAL-2026-00001',
        govde: { deal_owner: 'a@ornek.test', modified: '2026-12-20 10:00:00' },
      },
    ]);
  });

  it('eski sürümü Frappe’ye göndermeden reddeder', async () => {
    const iste = await kur();
    const yanit = await iste('PATCH', '/crm/adaylar/CRM-LEAD-2026-00001', {
      durum: 'gorusuluyor',
      surum: 'eski',
    });
    expect(yanit.durum).toBe(409);
    expect(yazilan).toEqual([]);
  });

  it('Frappe reddederse nedenini söyler ve ekrandaki kayıt değişmez', async () => {
    const iste = await kur();
    const ileti = JSON.stringify([JSON.stringify({ message: 'Alan <b>zorunlu</b>' })]);
    yazmaYaniti = () => json({ exc_type: 'ValidationError', _server_messages: ileti }, 417);
    const yanit = await iste('PATCH', '/crm/adaylar/CRM-LEAD-2026-00001', {
      durum: 'gorusuluyor',
      surum: '2026-12-20 10:00:00',
    });
    expect(yanit).toMatchObject({
      durum: 400,
      govde: { mesaj: 'Frappe CRM kaydı kabul etmedi: Alan zorunlu' },
    });
    const { govde } = await iste('GET', '/crm/adaylar/CRM-LEAD-2026-00001');
    expect(govde.aday).toMatchObject({ durum: 'yeni' });
  });

  it('kayıt yazılıp ekran yenilenemezse kullanıcı yeniden göndermemesi gerektiğini okur', async () => {
    const iste = await kur();
    await iste('GET', '/crm/adaylar');
    vi.stubGlobal(
      'fetch',
      vi.fn((girdi: RequestInfo | URL, secenek?: RequestInit) =>
        yazilan.length > 0 ? Promise.reject(new TypeError('ağ yok')) : sahteFrappe(girdi, secenek),
      ),
    );
    const yanit = await iste('PATCH', '/crm/adaylar/CRM-LEAD-2026-00001', {
      durum: 'gorusuluyor',
      surum: '2026-12-20 10:00:00',
    });
    expect(yazilan).toHaveLength(1);
    expect(yanit).toMatchObject({ durum: 409, govde: { kod: 'kismi-kayit' } });
  });

  it.each([
    ['yeni açılan kurum geri silinir', [], ['CRM Organization/', 'CRM Lead/', 'DELETE Yeni Kurum']],
    ['var olan kuruma dokunulmaz', [{ name: 'Yeni Kurum' }], ['CRM Lead/']],
  ])('aday reddedilirse %s', async (_ad, kurumlar, beklenen) => {
    kayitlar['CRM Organization'] = kurumlar;
    kayitlar['CRM Lead Source'] = [{ name: 'Exhibition' }];
    const adimlar: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((girdi: RequestInfo | URL, secenek?: RequestInit) => {
        const yol = decodeURIComponent(new URL(String(girdi)).pathname);
        if (secenek?.method === 'DELETE') {
          adimlar.push(`DELETE ${yol.split('/').at(-1) ?? ''}`);
          return Promise.resolve(json({ data: 'ok' }));
        }
        if (secenek?.method === 'POST' && yol.startsWith('/api/resource/')) {
          adimlar.push(`${yol.replace('/api/resource/', '')}/`);
          if (yol.endsWith('CRM Lead')) return Promise.resolve(json({}, 417));
        }
        return sahteFrappe(girdi, secenek);
      }),
    );
    const iste = await kur();
    const yanit = await iste('POST', '/crm/adaylar', {
      alanlar: {
        ad: 'Deneme Kişi',
        kurum_adi: 'Yeni Kurum',
        telefon: '+905551112233',
        kaynak: 'fuar',
        sahip_kodu: 'segika-a@ornek.test',
      },
    });
    expect(yanit.durum).toBe(400);
    expect(adimlar).toEqual(beklenen);
  });

  describe('e-posta', () => {
    const istek = {
      tur: 'tanitim',
      kayit_turu: 'aday',
      kayit_kodu: 'CRM-LEAD-2026-00001',
      alanlar: { kitle: 'mali-musavir', konu: 'Deneme konusu' },
    };
    /** `make` ucunun yanıtını verir ve gönderilen iletileri toplar. */
    function postaSunucusu(yanit: Satir) {
      const iletiler: Satir[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((girdi: RequestInfo | URL, secenek?: RequestInit) => {
          if (!String(girdi).endsWith('communication.email.make')) {
            return sahteFrappe(girdi, secenek);
          }
          iletiler.push(JSON.parse(String(secenek?.body)) as Satir);
          return Promise.resolve(json({ message: yanit }));
        }),
      );
      return iletiler;
    }
    async function kurVeGonder(onizle = true) {
      const { frappeGetirici } = await import('./getirici');
      if (onizle) {
        await frappeGetirici(
          new Request('http://localhost/api/v1/crm/eposta/onizle', {
            method: 'POST',
            body: JSON.stringify(istek),
          }),
        );
      }
      const yanit = await frappeGetirici(
        new Request('http://localhost/api/v1/crm/eposta/gonder', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'anahtar-1' },
          body: JSON.stringify(istek),
        }),
      );
      return { durum: yanit.status, govde: (await yanit.json()) as Satir };
    }
    beforeEach(() => {
      const aday = kayitlar['CRM Lead']?.[0];
      if (aday) aday.email = 'musteri@ornek.test';
    });

    it('önizlemedeki e-postayı kayda bağlı ve bir kez gönderir, geçmişe yazar', async () => {
      const iletiler = postaSunucusu({ name: 'ileti-1', emails_not_sent_to: '' });
      const iste = await kur();
      const onizleme = await iste('POST', '/crm/eposta/onizle', istek);
      expect(onizleme.govde).toMatchObject({
        gonderen: 'Ayşe Can <satis@mg.ornek.test>',
        yanit_adresi: 'a@ornek.test',
      });
      expect(iletiler).toEqual([]);
      expect((await kurVeGonder()).durum).toBe(202);
      expect((await kurVeGonder()).govde.kod).toBe('ileti-1');
      expect(iletiler).toHaveLength(1);
      expect(iletiler[0]).toMatchObject({
        doctype: 'CRM Lead',
        name: 'CRM-LEAD-2026-00001',
        recipients: 'musteri@ornek.test',
        subject: 'Deneme konusu',
        send_email: 1,
      });
      expect(String(iletiler[0]?.content)).toMatch(/^<table/);
      expect(yazilan.map((y) => [y.yol, y.govde.title])).toEqual([['FCRM Note/', 'E-posta']]);
    });

    it('alıcı e-posta istemiyorsa gönderildi demez', async () => {
      postaSunucusu({ name: 'ileti-1', emails_not_sent_to: 'musteri@ornek.test' });
      await kur();
      expect(await kurVeGonder()).toMatchObject({
        durum: 409,
        govde: { kod: 'alici-istemiyor' },
      });
      expect(yazilan).toEqual([]);
    });

    it.each([
      ['bağlantı koparsa', () => Promise.reject(new TypeError('ağ'))],
      ['ağ geçidi hata verirse', () => Promise.resolve(json({}, 504))],
      ['sunucu hata verirse', () => Promise.resolve(json({}, 500))],
      ['yanıt yarıda kesilirse', () => Promise.resolve(new Response('{"mess'))],
    ])('%s aynı e-postayı ikinci kez göndermez', async (_ad, yanitVer) => {
      let gonderim = 0;
      vi.stubGlobal(
        'fetch',
        vi.fn((girdi: RequestInfo | URL, secenek?: RequestInit) => {
          if (!String(girdi).endsWith('communication.email.make')) {
            return sahteFrappe(girdi, secenek);
          }
          gonderim += 1;
          return yanitVer();
        }),
      );
      await kur();
      for (let i = 0; i < 2; i += 1) {
        expect(await kurVeGonder()).toMatchObject({
          durum: 409,
          govde: { kod: 'sonuc-belirsiz' },
        });
      }
      expect(gonderim).toBe(1);
    });

    it('önizlemeden sonra alıcı değişirse göndermez', async () => {
      const iletiler = postaSunucusu({ name: 'ileti-1', emails_not_sent_to: '' });
      const iste = await kur();
      await iste('POST', '/crm/eposta/onizle', istek);
      const aday = kayitlar['CRM Lead']?.[0];
      if (aday) aday.email = 'baska@ornek.test';
      expect(await kurVeGonder(false)).toMatchObject({
        durum: 409,
        govde: { kod: 'onizleme-eski' },
      });
      expect(iletiler).toEqual([]);
      expect((await kurVeGonder()).durum).toBe(202);
      expect(iletiler[0]).toMatchObject({ recipients: 'baska@ornek.test' });
    });

    it('taslağı bu tarayıcıda saklar, e-posta gidince siler', async () => {
      const iletiler = postaSunucusu({ name: 'ileti-1', emails_not_sent_to: '' });
      const iste = await kur();
      const { tur, kayit_turu, kayit_kodu } = istek;
      const adres = `/crm/eposta/taslak?${new URLSearchParams({ tur, kayit_turu, kayit_kodu }).toString()}`;
      expect((await iste('GET', adres)).govde).toEqual({ alanlar: {}, metinler: {} });
      const metinler = { selam: 'Merhaba,' };
      expect((await iste('PUT', '/crm/eposta/taslak', { ...istek, metinler })).durum).toBe(200);
      expect((await iste('GET', adres)).govde).toMatchObject({ metinler });
      expect(yazilan).toEqual([]);
      expect((await kurVeGonder()).durum).toBe(202);
      expect(iletiler).toHaveLength(1);
      expect((await iste('GET', adres)).govde).toEqual({ alanlar: {}, metinler: {} });
    });

    it('gönderen adresi tanımlı değilse göndermez', async () => {
      vi.stubEnv('VITE_FRAPPE_GONDEREN', '');
      const iletiler = postaSunucusu({});
      const iste = await kur();
      expect((await iste('GET', '/crm/eposta/secenekler')).govde.gonderim_hazir).toBe(false);
      expect((await kurVeGonder()).durum).toBe(409);
      expect(iletiler).toEqual([]);
    });
  });

  it('uzun listede parça arasında kayıt silinse de öteki kayıtlar atlanmaz', async () => {
    const an = '2026-12-20 10:00:00';
    const ad = (i: number) => `CRM-LEAD-${String(i).padStart(5, '0')}`;
    const adaylar = Array.from({ length: 5003 }, (_, i) => ({
      name: ad(i),
      lead_name: `Aday ${i}`,
      status: 'New',
      creation: an,
      modified: an,
    }));
    let okuma = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn((girdi: RequestInfo | URL, secenek?: RequestInit) => {
        const adres = new URL(String(girdi));
        if (decodeURIComponent(adres.pathname) !== '/api/resource/CRM Lead') {
          return sahteFrappe(girdi, secenek);
        }
        const suzgec = JSON.parse(adres.searchParams.get('filters') ?? '[]') as string[][];
        const alt = suzgec.find(([alan]) => alan === 'name')?.[2] ?? '';
        const bas = Number(adres.searchParams.get('limit_start') ?? 0);
        const data = adaylar.filter((a) => a.name >= alt).slice(bas, bas + 5000);
        okuma += 1;
        if (okuma === 1) adaylar.shift();
        return Promise.resolve(json({ data }));
      }),
    );
    const iste = await kur();
    expect((await iste('GET', `/crm/adaylar/${ad(5000)}`)).durum).toBe(200);
    expect(okuma).toBe(2);
  });

  it('satış ekibine başkasına atama yetkisi vermez', async () => {
    roller = ['Sales User'];
    const iste = await kur();
    expect((await iste('GET', '/crm/izinler')).govde).toMatchObject({ sorumlu_atayabilir: false });
    const { govde } = await iste('GET', '/crm/sema/aday');
    const sema = govde.sema as { properties: Record<string, unknown> };
    expect(sema.properties.sahip_kodu).toMatchObject({ enum: ['segika-a@ornek.test'] });
  });
});
