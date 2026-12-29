// @vitest-environment node
/**
 * Kabul cümlesi: İşletme sahibi projenin kullanıcılarını yönetir ve denetim kaydını okur.
 * Sunucu son sahibi korur ve her yazma işlemini denetim kaydına yazar.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ApiHatasi, istemciOlustur } from '../istemci';
import { crmSifirla } from './crm';
import { oturumDurumunuSifirla } from './oturumDurumu';
import { ornekRolSec } from './oturumSecimi';
import { sunucu } from './sunucu';
import type { Sema } from './tipler';

const api = istemciOlustur('http://localhost/api/v1');

async function hataAl(istek: Promise<unknown>): Promise<ApiHatasi> {
  const sonuc = await istek.catch((e: unknown) => e);
  if (!(sonuc instanceof ApiHatasi)) throw new Error('ApiHatasi bekleniyordu');
  return sonuc;
}

const kullanicilar = async () => (await api.GET('/crm/kullanicilar')).data;
const kullaniciDegistir = (kod: string, body: Sema<'CrmKullaniciGuncelleme'>) =>
  api.PATCH('/crm/kullanicilar/{kod}', { params: { path: { kod } }, body });
const denetim = async (
  query: { eylem?: Sema<'CrmDenetimEylemi'>; kullanici?: string; sayfa?: number } = {},
) => (await api.GET('/crm/denetim-kaydi', { params: { query } })).data;

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('CRM örnek API: kullanıcılar', () => {
  it('işletme sahibine kullanıcıları rolüyle ve durumuyla verir, başkasına vermez', async () => {
    const veri = await kullanicilar();
    expect(veri?.cumle).toBe('Projede 8 kullanıcı var. 1 kullanıcının hesabı kapalı.');
    expect(veri?.kullanicilar.map((k) => [k.ad, k.rol_adi, k.durum_adi, k.siz])).toEqual([
      ['Derya Acar', 'Müşteri desteği', 'Etkin', false],
      ['Elif Aksoy', 'Muhasebe', 'Etkin', false],
      ['Kerem Polat', 'Operasyon', 'Etkin', false],
      ['Murat Bey', 'Sahip', 'Etkin', true],
      ['Seda Özdemir', 'Ortak', 'Etkin', false],
      ['Sibel Şahin', 'Ağ lideri', 'Etkin', false],
      ['Sinan Koç', 'Ortak', 'Kapalı', false],
      ['Zeynep Doğan', 'Ortak', 'Etkin', false],
    ]);
    expect(veri?.kullanicilar[0]?.rol_secenekleri.map((s) => s.kod)).toEqual([
      'sahip',
      'muhasebe',
      'operasyon',
      'destek',
    ]);
    expect(veri?.kullanicilar[4]?.rol_secenekleri.map((s) => s.kod)).toEqual([
      'ortak',
      'ag-lideri',
    ]);
    for (const rol of ['muhasebe', 'operasyon', 'ortak'] as const) {
      ornekRolSec(rol);
      expect((await hataAl(kullanicilar())).durum).toBe(403);
      expect(
        (await hataAl(kullaniciDegistir('KLN-0002', { rol: 'sahip', surum: '1' }))).durum,
      ).toBe(403);
    }
  });

  it('rolü değiştirir, hesabı kapatır ve açar. Eski sürümü ve uygunsuz rolü reddeder', async () => {
    const rol = await kullaniciDegistir('KLN-0002', { rol: 'operasyon', surum: '1' });
    expect(rol.data).toMatchObject({ rol: 'operasyon', rol_adi: 'Operasyon' });
    expect((await hataAl(kullaniciDegistir('KLN-0002', { rol: 'sahip', surum: '1' }))).durum).toBe(
      409,
    );
    const uygunsuz = await hataAl(kullaniciDegistir('KLN-0007', { rol: 'sahip', surum: '1' }));
    expect([uygunsuz.durum, uygunsuz.mesaj]).toEqual([400, 'Bu kullanıcıya bu rol verilemez.']);
    const kapatma = await kullaniciDegistir('KLN-0007', { durum: 'kapali', surum: '1' });
    expect(kapatma.data).toMatchObject({ durum: 'kapali', durum_adi: 'Kapalı' });
    const acma = await kullaniciDegistir('KLN-0007', {
      durum: 'etkin',
      surum: kapatma.data?.surum ?? '',
    });
    expect(acma.data?.durum_adi).toBe('Etkin');
    expect(
      (await hataAl(kullaniciDegistir('KLN-9999', { durum: 'kapali', surum: '1' }))).durum,
    ).toBe(404);
    expect((await hataAl(kullaniciDegistir('KLN-0003', { surum: '1' }))).durum).toBe(400);
  });

  it('son sahibin rolünü değiştirmez ve hesabını kapatmaz', async () => {
    const rol = await hataAl(kullaniciDegistir('KLN-0001', { rol: 'muhasebe', surum: '1' }));
    expect([rol.durum, rol.kod, rol.mesaj]).toEqual([
      409,
      'son-sahip',
      'Projede en az bir etkin sahip kalmalı. Önce başka bir kullanıcıyı sahip yapın.',
    ]);
    expect((await hataAl(kullaniciDegistir('KLN-0001', { durum: 'kapali', surum: '1' }))).kod).toBe(
      'son-sahip',
    );
    await kullaniciDegistir('KLN-0002', { rol: 'sahip', surum: '1' });
    const sonra = await kullaniciDegistir('KLN-0001', { rol: 'muhasebe', surum: '1' });
    expect(sonra.data?.rol_adi).toBe('Muhasebe');
  });
});

describe('CRM örnek API: denetim kaydı', () => {
  it('değişen bilginin eski ve yeni değerini okunacak hâliyle verir', async () => {
    const kod = 'ADY-0005';
    const params = { path: { kod } };
    const ayrinti = (await api.GET('/crm/adaylar/{kod}', { params })).data;
    if (!ayrinti) throw new Error('Aday yok');
    const eskiTelefon = ayrinti.aday.telefon;
    await api.PATCH('/crm/adaylar/{kod}', {
      params,
      body: {
        surum: ayrinti.aday.surum,
        mukerrer_onayi: true,
        alanlar: {
          ...ayrinti.form_degerleri,
          telefon: '0532 000 00 99',
          kaynak: 'fuar',
          ihtiyac: 'Yeni ihtiyaç',
        },
      },
    });
    const satir = (await denetim())?.kayitlar[0];
    expect(satir?.degisiklikler).toContainEqual({
      alan: 'Telefon',
      eski: eskiTelefon,
      yeni: expect.stringContaining('532') as string,
    });
    expect(satir?.degisiklikler.find((d) => d.alan === 'Aday nereden geldi?')?.yeni).toBe('Fuar');
    expect(satir?.degisiklikler.every((d) => d.eski !== d.yeni)).toBe(true);
  });

  it('her satırda değişiklik listesi vardır, değişiklik yoksa liste boştur', async () => {
    const veri = await denetim({ sayfa: 3 });
    expect(veri?.kayitlar.every((k) => Array.isArray(k.degisiklikler))).toBe(true);
    expect(veri?.kayitlar.some((k) => k.degisiklikler.length === 0)).toBe(true);
    await kullaniciDegistir('KLN-0002', { rol: 'operasyon', surum: '1' });
    expect((await denetim())?.kayitlar[0]?.degisiklikler).toEqual([
      { alan: 'Rolü', eski: 'Muhasebe', yeni: 'Operasyon' },
    ]);
  });

  it('işletme sahibine yeni kaydı önce verir ve kayıtları sayfalar', async () => {
    const veri = await denetim();
    expect(veri).toMatchObject({ toplam: 30, sayfa: 1, sayfa_sayisi: 3 });
    expect(veri?.cumle).toBe('30 kayıt bulundu. 3 sayfanın 1. sayfasındasınız.');
    expect(veri?.kayitlar).toHaveLength(10);
    const zamanlar = veri?.kayitlar.map((k) => k.zaman) ?? [];
    expect([...zamanlar].sort().reverse()).toEqual(zamanlar);
    expect(veri?.kayitlar[0]).toMatchObject({
      yapan_adi: 'Kerem Polat',
      eylem: 'kayit-degisikligi',
      eylem_adi: 'Kayıt değişikliği',
      cumle: 'Kerem Polat “Gül Aydın” adlı adayı Seda Özdemir adlı sorumluya atadı.',
      kayit_kodu: 'ADY-0005',
      kayit_adi: 'Gül Aydın',
    });
    expect(veri?.eylemler.map((e) => e.kod)).toEqual([
      'kayit-ekleme',
      'kayit-degisikligi',
      'birlestirme',
      'silme',
      'ice-aktarma',
      'disa-aktarma',
      'eposta',
      'dosya',
      'ayar',
      'kullanici',
      'odeme',
    ]);
    expect(veri?.kullanicilar.map((k) => k.ad)).toEqual([
      'Kerem Polat',
      'Murat Bey',
      'Seda Özdemir',
      'Sibel Şahin',
      'Zeynep Doğan',
    ]);
    const son = await denetim({ sayfa: 3 });
    expect(son?.kayitlar).toHaveLength(10);
    expect(son?.cumle).toBe('30 kayıt bulundu. 3 sayfanın 3. sayfasındasınız.');
    // Olmayan sayfa son sayfayı getirir.
    expect((await denetim({ sayfa: 99 }))?.sayfa).toBe(3);
    for (const rol of ['muhasebe', 'ortak'] as const) {
      ornekRolSec(rol);
      expect((await hataAl(denetim())).durum).toBe(403);
    }
  });

  it('işlem türüne ve kullanıcıya göre süzer', async () => {
    const ayar = await denetim({ eylem: 'ayar' });
    expect(ayar?.kayitlar.map((k) => k.cumle)).toEqual([
      'Murat Bey e-posta ayarlarını değiştirdi.',
    ]);
    expect(ayar?.cumle).toBe('1 kayıt bulundu. 1 sayfanın 1. sayfasındasınız.');
    const sibel = await denetim({ kullanici: 'istoc-cozum-03' });
    expect(sibel?.toplam).toBe(2);
    expect(sibel?.kayitlar.every((k) => k.yapan_adi === 'Sibel Şahin')).toBe(true);
    const bos = await denetim({ eylem: 'odeme' });
    expect([bos?.toplam, bos?.cumle]).toEqual([0, 'Bu süzgece uyan kayıt yok.']);
    const gecersiz = api.GET('/crm/denetim-kaydi', {
      params: { query: { eylem: 'yok' as Sema<'CrmDenetimEylemi'> } },
    });
    expect((await hataAl(gecersiz)).durum).toBe(400);
  });

  it('her yazma işlemini kim yaptıysa onun adıyla kaydeder', async () => {
    ornekRolSec('ortak');
    await api.POST('/crm/adaylar', {
      body: {
        alanlar: {
          ad: 'Zeki Demir',
          kurum_adi: 'Demir Nalbur',
          kaynak: 'fuar',
          eposta: 'zeki@demir.test',
        },
      },
    });
    await api.PATCH('/crm/adaylar/{kod}', {
      params: { path: { kod: 'ADY-0001' } },
      body: { durum: 'gorusuluyor', surum: '1' },
    });
    await api.PATCH('/crm/firsatlar/{kod}', {
      params: { path: { kod: 'FRS-0002' } },
      body: { asama: 'teklif', surum: '1' },
    });
    await api.PATCH('/crm/kurumlar/{kod}', {
      params: { path: { kod: 'KRM-0002' } },
      body: { ust_kurum_kodu: 'KRM-0001', surum: '1' },
    });
    await api.PATCH('/crm/teklifler/{kod}', {
      params: { path: { kod: 'TKL-0001' } },
      body: { durum: 'kabul', surum: '1' },
    });
    const ek = await api.POST('/crm/ekler', {
      body: { kayit_turu: 'aday', kayit_kodu: 'ADY-0002', dosya: '' },
      bodySerializer: () => {
        const form = new FormData();
        form.append('kayit_turu', 'aday');
        form.append('kayit_kodu', 'ADY-0002');
        form.append('dosya', new File(['%PDF'], 'liste.pdf'));
        return form;
      },
    });
    await api.DELETE('/crm/ekler/{kod}', { params: { path: { kod: ek.data?.kod ?? '' } } });
    await api.GET('/crm/disa-aktar', { params: { query: { tur: 'kisi' } }, parseAs: 'text' });
    await api.POST('/crm/ice-aktar', {
      body: {
        csv: 'Ad;Kurum;E-posta\r\nDeniz Aktaş;Aktaş Züccaciye;deniz@aktas.test\r\n',
        kaynak: 'fuar',
      },
    });
    await api.POST('/crm/eposta/gonder', {
      body: {
        tur: 'tanitim',
        kayit_turu: 'aday',
        kayit_kodu: 'ADY-0001',
        alanlar: { kitle: 'mali-musavir' },
      },
      params: { header: { 'Idempotency-Key': 'denetim-1' } },
    });
    ornekRolSec('sahip');
    await api.POST('/crm/ozel-alanlar', { body: { alanlar: { etiket: 'Bölge', tur: 'metin' } } });
    await kullaniciDegistir('KLN-0002', { rol: 'operasyon', surum: '1' });
    await kullaniciDegistir('KLN-0007', { durum: 'kapali', surum: '1' });
    await api.POST('/crm/birlestir', {
      body: { kayit_turu: 'kurum', kaynak_kodu: 'KRM-0009', hedef_kodu: 'KRM-0005' },
    });
    const veri = await denetim();
    expect(veri?.toplam).toBe(44);
    const yeni = [...((await denetim({ sayfa: 2 }))?.kayitlar ?? [])]
      .reverse()
      .slice(-4)
      .concat([...(veri?.kayitlar ?? [])].reverse())
      .map((k) => [k.eylem, k.cumle]);
    expect(yeni).toEqual([
      ['kayit-ekleme', 'Seda Özdemir “Zeki Demir” adlı aday kaydını ekledi.'],
      [
        'kayit-degisikligi',
        'Seda Özdemir “Ayşe Korkmaz” adlı adayın durumunu “Görüşülüyor” yaptı.',
      ],
      [
        'kayit-degisikligi',
        'Seda Özdemir “Demirtaş Lojistik başlangıç paketi” adlı fırsatı “Teklif” aşamasına taşıdı.',
      ],
      [
        'kayit-degisikligi',
        'Seda Özdemir “Demirtaş Lojistik” adlı kurumun üst kurumunu değiştirdi.',
      ],
      [
        'kayit-degisikligi',
        'Seda Özdemir TKL-0001 numaralı teklifin durumunu “Kabul edildi” yaptı.',
      ],
      ['dosya', 'Seda Özdemir “Mehmet Öztürk” kaydına “liste.pdf” dosyasını ekledi.'],
      ['dosya', 'Seda Özdemir “Mehmet Öztürk” kaydından “liste.pdf” dosyasını sildi.'],
      ['disa-aktarma', 'Seda Özdemir kişi listesini dışa aktardı.'],
      ['ice-aktarma', 'Seda Özdemir dosyadan 1 aday ekledi.'],
      ['eposta', 'Seda Özdemir “Ayşe Korkmaz” kaydına gidecek e-postayı gönderim sırasına aldı.'],
      ['ayar', 'Murat Bey “Bölge” adlı özel alanı ekledi.'],
      ['kullanici', 'Murat Bey Elif Aksoy adlı kullanıcının rolünü “Operasyon” yaptı.'],
      ['kullanici', 'Murat Bey Seda Özdemir adlı kullanıcının hesabını kapattı.'],
      [
        'birlestirme',
        'Murat Bey iki kurum kaydını “Ege Ambalaj” adlı kayıtta birleştirdi. Silinen kaydın kodu KRM-0009.',
      ],
    ]);
  });
});

describe('CRM örnek API: rol tablosu', () => {
  it('muhasebe kayıtları yalnız okur ama teklifin durumunu değiştirir', async () => {
    ornekRolSec('muhasebe');
    const okuma = await api.GET('/crm/adaylar/{kod}', { params: { path: { kod: 'ADY-0001' } } });
    expect(okuma.data?.aday.kod).toBe('ADY-0001');
    const yazmalar = [
      api.POST('/crm/adaylar', {
        body: {
          alanlar: {
            ad: 'Zeki Demir',
            kurum_adi: 'Demir Nalbur',
            kaynak: 'fuar',
            eposta: 'zeki@demir.test',
          },
        },
      }),
      api.PATCH('/crm/adaylar/{kod}', {
        params: { path: { kod: 'ADY-0001' } },
        body: { durum: 'uygun', surum: '1' },
      }),
      api.PATCH('/crm/firsatlar/{kod}', {
        params: { path: { kod: 'FRS-0002' } },
        body: { asama: 'teklif', surum: '1' },
      }),
      api.PATCH('/crm/kurumlar/{kod}', {
        params: { path: { kod: 'KRM-0002' } },
        body: { ust_kurum_kodu: 'KRM-0001', surum: '1' },
      }),
      api.POST('/crm/gorevler', {
        body: {
          kayit_turu: 'aday',
          kayit_kodu: 'ADY-0001',
          alanlar: { baslik: 'Arayın.', bitis_tarihi: '2026-11-20' },
        },
      }),
      api.PATCH('/crm/gorevler/{kod}', {
        params: { path: { kod: 'GRV-0001' } },
        body: { durum: 'tamamlandi', surum: '1' },
      }),
      api.POST('/crm/notlar', {
        body: { kayit_turu: 'kisi', kayit_kodu: 'KSI-0001', metin: 'Not.' },
      }),
      api.POST('/crm/ice-aktar', { body: { csv: 'Ad;Kurum\r\nA;B\r\n', kaynak: 'fuar' } }),
    ];
    for (const istek of yazmalar) {
      const hata = await hataAl(istek);
      expect([hata.durum, hata.kod, hata.mesaj]).toEqual([
        403,
        'salt-okur',
        'Muhasebe rolü bu kaydı değiştiremez. Kaydı yalnız okuyabilir.',
      ]);
    }
    const teklif = await api.PATCH('/crm/teklifler/{kod}', {
      params: { path: { kod: 'TKL-0001' } },
      body: { durum: 'kabul', surum: '1' },
    });
    expect(teklif.data?.durum).toBe('kabul');
  });

  it('operasyon kayıt değiştirir ve dosya siler ama birleştiremez', async () => {
    ornekRolSec('operasyon');
    const degisiklik = await api.PATCH('/crm/adaylar/{kod}', {
      params: { path: { kod: 'ADY-0001' } },
      body: { durum: 'uygun', surum: '1' },
    });
    expect(degisiklik.data?.aday.durum).toBe('uygun');
    const birlestirme = await hataAl(
      api.POST('/crm/birlestir', {
        body: { kayit_turu: 'kurum', kaynak_kodu: 'KRM-0009', hedef_kodu: 'KRM-0005' },
      }),
    );
    expect([birlestirme.durum, birlestirme.mesaj]).toEqual([
      403,
      'Operasyon rolü kayıt birleştiremez.',
    ]);
    const silme = await api.DELETE('/crm/ekler/{kod}', { params: { path: { kod: 'EKL-0001' } } });
    expect(silme.response.status).toBe(204);
  });
});

describe('CRM örnek API: kullanıcı daveti', () => {
  const davet = (alanlar: Record<string, unknown>) =>
    api.POST('/crm/kullanicilar', { body: { alanlar } });
  const form = async () =>
    (await api.GET('/crm/sema/{form}', { params: { path: { form: 'kullanici-davet' } } })).data;

  it('davet formunun şemasını verir: ad, e-posta ve rol', async () => {
    const sema = (await form())?.sema as {
      required?: string[];
      properties?: Record<string, { title?: string; format?: string; enum?: string[] }>;
    };
    expect(sema.required).toEqual(['ad', 'eposta', 'rol']);
    expect(Object.keys(sema.properties ?? {})).toEqual(['ad', 'eposta', 'rol']);
    expect(sema.properties?.eposta?.format).toBe('email');
    expect(sema.properties?.rol?.enum).toEqual(['sahip', 'muhasebe', 'operasyon', 'destek']);
  });

  it('sahip kullanıcıyı davet eder, kullanıcı bekliyor durumuyla açılır ve denetime yazılır', async () => {
    const once = await kullanicilar();
    expect(once?.davet_edilebilir).toBe(true);
    expect(once?.sinir_cumlesi).toBe(
      'Planınız 10 kullanıcıya izin verir. 3 kullanıcı daha davet edebilirsiniz.',
    );
    const yanit = await davet({ ad: 'Deniz Yurt', eposta: 'Deniz@Ornek.test', rol: 'operasyon' });
    expect(yanit.response.status).toBe(201);
    expect(yanit.data).toMatchObject({
      kod: 'KLN-0009',
      ad: 'Deniz Yurt',
      eposta: 'deniz@ornek.test',
      rol: 'operasyon',
      rol_adi: 'Operasyon',
      durum: 'bekliyor',
      durum_adi: 'Davet bekliyor',
      siz: false,
    });
    const sonra = await kullanicilar();
    expect(sonra?.cumle).toBe(
      'Projede 9 kullanıcı var. 1 kullanıcının hesabı kapalı. 1 kullanıcı daveti bekliyor.',
    );
    expect(sonra?.sinir_cumlesi).toBe(
      'Planınız 10 kullanıcıya izin verir. 2 kullanıcı daha davet edebilirsiniz.',
    );
    const kayit = (await denetim({ eylem: 'kullanici' }))?.kayitlar[0];
    expect(kayit?.cumle).toBe(
      'Murat Bey Deniz Yurt adlı kullanıcıyı “Operasyon” rolüyle davet etti.',
    );
  });

  it('eksik alanı, bozuk e-postayı, tanımadığı rolü ve aynı e-postayı reddeder', async () => {
    expect((await hataAl(davet({ ad: 'Deniz Yurt', rol: 'operasyon' }))).durum).toBe(400);
    expect(
      (await hataAl(davet({ ad: 'Deniz Yurt', eposta: 'deniz', rol: 'operasyon' }))).durum,
    ).toBe(400);
    expect(
      (await hataAl(davet({ ad: 'Deniz Yurt', eposta: 'deniz@ornek.test', rol: 'ortak' }))).durum,
    ).toBe(400);
    const ayni = await hataAl(
      davet({ ad: 'Başka Elif', eposta: 'MUHASEBE@ornek.test', rol: 'muhasebe' }),
    );
    expect([ayni.durum, ayni.kod, ayni.mesaj]).toEqual([
      409,
      'eposta-var',
      'Bu e-posta adresiyle bir kullanıcı zaten var.',
    ]);
  });

  it('planın kullanıcı sınırı dolunca daveti yalın cümleyle reddeder', async () => {
    for (const no of [1, 2, 3]) {
      await davet({ ad: `Kullanıcı ${no}`, eposta: `yeni${no}@ornek.test`, rol: 'operasyon' });
    }
    const dolu = await kullanicilar();
    expect(dolu?.davet_edilebilir).toBe(false);
    expect(dolu?.sinir_cumlesi).toBe(
      'Planınız 10 kullanıcıya izin verir. Sınır doldu. Yeni kullanıcı davet edemezsiniz.',
    );
    const hata = await hataAl(
      davet({ ad: 'Fazla Kişi', eposta: 'fazla@ornek.test', rol: 'operasyon' }),
    );
    expect([hata.durum, hata.kod, hata.mesaj]).toEqual([
      409,
      'plan-siniri',
      'Planınız 10 kullanıcıya izin verir. Sınır doldu. Önce bir hesabı kapatın ya da planınızı büyütün.',
    ]);
    // Sınır doluyken kapalı hesap da açılmaz.
    const acma = await hataAl(kullaniciDegistir('KLN-0005', { durum: 'etkin', surum: '1' }));
    expect([acma.durum, acma.kod]).toEqual([409, 'plan-siniri']);
    // Kapalı hesap sınırdan sayılmaz. Bir hesap kapanınca yer açılır.
    await kullaniciDegistir('KLN-0003', { durum: 'kapali', surum: '1' });
    expect((await kullanicilar())?.davet_edilebilir).toBe(true);
  });

  it('sahipten başkası davet edemez', async () => {
    for (const rol of ['muhasebe', 'operasyon', 'ortak'] as const) {
      ornekRolSec(rol);
      expect(
        (await hataAl(davet({ ad: 'A B', eposta: 'ab@ornek.test', rol: 'operasyon' }))).durum,
      ).toBe(403);
    }
  });
});
