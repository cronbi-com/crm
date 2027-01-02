/**
 * Kabul cümlesi: Kullanıcı kaydı eklerken yazdığı her bilgiyi sonra düzenler.
 * Düzenlenemeyen bilginin nedeni ve gidilecek yer ekranda yazar.
 */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { crmCiz } from '../../test/crmCiz';
import { kaynagiAc } from '../../test/akis';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  crmSifirla();
  oturumDurumunuSifirla();
  matchMediaKur(1280);
  // jsdom IntersectionObserver sağlamaz.
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    },
  );
});
afterEach(() => {
  sunucu.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => sunucu.close());

const SURE = { timeout: 15_000 };

function olmali<T>(deger: T | null | undefined, ne: string): T {
  if (deger === null || deger === undefined) throw new Error(`${ne} yok.`);
  return deger;
}

/** Bir fırsatı olan ve o fırsata dönüşmüş aday. */
function donusenAday() {
  const depo = crmDeposu();
  const aday = olmali(
    depo.adaylar.find((a) => a.kod === 'ADY-0002'),
    'Aday',
  );
  const firsat = olmali(
    depo.firsatlar.find((f) => f.kod === 'FRS-0001'),
    'Fırsat',
  );
  aday.durum = 'donustu';
  firsat.aday_kodu = aday.kod;
  return { aday, firsat };
}

describe('fırsat formu', () => {
  it('ad, kurum ve kişi düzenlenir, formda olmayanın yeri yazar', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/firsatlar/FRS-0001', 'operasyon');
    await kullanici.click(await screen.findByRole('button', { name: 'Fırsatı düzenleyin' }, SURE));
    const pencere = within(await screen.findByRole('dialog', {}, SURE));
    const ad = await pencere.findByRole('textbox', { name: /Fırsatın adı/ }, SURE);
    expect(ad).toHaveValue('Akın Mobilya yıllık paket');
    expect(pencere.getByRole('combobox', { name: /Kurum/ })).toBeInTheDocument();
    expect(pencere.getByRole('combobox', { name: /Görüşülen kişi/ })).toBeInTheDocument();
    expect(pencere.getByText('Akın Mobilya')).toBeInTheDocument();
    expect(pencere.getByText(/Aşamayı ve satış temsilcisini fırsatın sayfasından/)).toBeVisible();
    await kullanici.clear(ad);
    await kullanici.type(ad, 'Yeni ad');
    await kullanici.click(pencere.getByRole('button', { name: 'Bilgileri kaydedin' }));
    expect(await screen.findByRole('heading', { name: 'Yeni ad' }, SURE)).toBeInTheDocument();
    expect(crmDeposu().firsatlar.find((f) => f.kod === 'FRS-0001')).toMatchObject({
      ad: 'Yeni ad',
      kurum_kodu: 'KRM-0001',
      kisi_kodu: 'KSI-0001',
    });
  }, 60_000);
});

describe('destek talebi formu', () => {
  it('ekleme formundaki alanlar düzenlenir, sonuç bir kez yazar ve pencere temiz açılır', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/destek/TLP-0001', 'operasyon');
    const ac = async () => {
      await kullanici.click(await screen.findByRole('button', { name: 'Talebi düzenleyin' }, SURE));
      return within(await screen.findByRole('dialog', { name: 'Talebi düzenleyin' }, SURE));
    };
    const pencere = await ac();
    const oncelik = await pencere.findByRole('combobox', { name: /Öncelik/ }, SURE);
    for (const ad of [
      /Talep hangi konuda/,
      /Bağlı kişi/,
      /Bağlı kurum/,
      /Bağlı fırsat/,
      /Bağlı aday/,
      /Talebin sorumlusu/,
    ]) {
      expect(pencere.getByRole('combobox', { name: ad })).toBeInTheDocument();
    }
    // Müşterinin yazısı değişmez. Nedeni pencerede yazar.
    expect(pencere.queryByRole('textbox', { name: /Talebin konusu/ })).toBeNull();
    expect(pencere.getByText(/mesajları müşteri yazdı.*adres de değişmez/)).toBeVisible();
    await kullanici.click(oncelik);
    await kullanici.click(await screen.findByTitle('Düşük'));
    await kullanici.click(pencere.getByRole('button', { name: 'Talebi kaydedin' }));
    await waitFor(
      () => expect(screen.getAllByText('Talebin bilgilerini kaydettiniz.')).toHaveLength(1),
      SURE,
    );
    expect(crmDeposu().talepler.find((t) => t.kod === 'TLP-0001')?.oncelik).toBe('dusuk');
    const ikinci = await ac();
    expect(ikinci.queryByText('Talebin bilgilerini kaydettiniz.')).toBeNull();
  }, 60_000);
});

describe('fırsata dönüşen aday', () => {
  it('listede düzenleme düğmesi yoktur', async () => {
    const { aday } = donusenAday();
    crmCiz('/crm/adaylar?gorunum=tablo&adim=firsat', 'operasyon');
    expect(
      await screen.findByRole('button', { name: `Silin: ${aday.ad}` }, SURE),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Düzenleyin: ${aday.ad}` })).toBeNull();
    // Düğmenin yerinde nedeni açan düğme durur.
    const kullanici = userEvent.setup();
    await kullanici.click(screen.getByRole('button', { name: `Neden düzenlenmez: ${aday.ad}` }));
    const pencere = within(await screen.findByRole('dialog', { name: aday.ad }, SURE));
    expect(pencere.getByText(/fırsata dönüştü/)).toBeVisible();
    expect(pencere.getByRole('link', { name: 'Kaydı açın' })).toHaveAttribute(
      'href',
      `/crm/adaylar/${aday.kod}`,
    );
  }, 30_000);

  it('telefonda işlemler penceresi nedeni yazar', async () => {
    matchMediaKur(320);
    const kullanici = userEvent.setup();
    const { aday } = donusenAday();
    crmCiz('/crm/adaylar?gorunum=liste&adim=firsat', 'operasyon');
    await kullanici.click(
      await screen.findByRole('button', { name: `İşlemler: ${aday.ad}` }, SURE),
    );
    const pencere = within(await screen.findByRole('dialog', { name: aday.ad }, SURE));
    expect(pencere.getByText(/fırsata dönüştü/)).toBeVisible();
  }, 30_000);

  it('aday sayfası nedeni yazar, kişinin ve kurumun sayfasını açar', async () => {
    const { aday, firsat } = donusenAday();
    crmCiz(`/crm/adaylar/${aday.kod}`, 'operasyon');
    expect(
      await screen.findByText(/Bilgileri kişinin ve kurumun sayfasından/, {}, SURE),
    ).toBeVisible();
    expect(
      await screen.findByRole('link', { name: 'Kişinin sayfasını açın' }, SURE),
    ).toHaveAttribute('href', `/crm/kisiler/${firsat.kisi_kodu}`);
    expect(screen.getByRole('link', { name: 'Kurumun sayfasını açın' })).toHaveAttribute(
      'href',
      `/crm/kurumlar/${firsat.kurum_kodu}`,
    );
    expect(screen.queryByRole('button', { name: 'Adayı düzenleyin' })).toBeNull();
  }, 30_000);
});

describe('not düzeltme', () => {
  it('odak düzeltme düğmesine döner ve sonuç duyurulur', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    await kaynagiAc('Notlar');
    const notlar = within(await screen.findByRole('list', { name: 'Notlar' }, SURE));
    const dugme = () => notlar.getAllByRole('button', { name: /^Notu düzeltin/ })[0];
    await kullanici.click(dugme());
    await kullanici.click(notlar.getByRole('button', { name: 'Vazgeçin' }));
    await waitFor(() => expect(dugme()).toHaveFocus());
    await kullanici.click(dugme());
    await kullanici.type(notlar.getByRole('textbox', { name: 'Notun metni' }), ' Ek.');
    await kullanici.click(notlar.getByRole('button', { name: 'Notu kaydedin' }));
    const sonuc = await screen.findByText('Notu düzelttiniz.', {}, SURE);
    expect(sonuc).toHaveAttribute('role', 'status');
    await waitFor(() => expect(dugme()).toHaveFocus());
  }, 30_000);
});

describe('silme penceresi', () => {
  it('kayıt eskidiyse "silinecek" yazmaz', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    const sil = await screen.findByRole('button', { name: 'Adayı silin' }, SURE);
    olmali(
      crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002'),
      'Aday',
    ).surum = '99';
    await kullanici.click(sil);
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }, SURE));
    await kullanici.click(await pencere.findByRole('button', { name: 'Silin' }, SURE));
    await pencere.findByRole('alert', {}, SURE);
    expect(pencere.queryByText(/silinecek/)).toBeNull();
    expect(pencere.getByText(/silinmedi/)).toBeInTheDocument();
  }, 30_000);
});

describe('görev satırı', () => {
  it('telefonda düzenleme ve silme tek düğmededir', async () => {
    matchMediaKur(320);
    const kullanici = userEvent.setup();
    crmCiz('/crm/gorevler', 'operasyon');
    const [islemler] = await screen.findAllByRole('button', { name: /^İşlemler: / }, SURE);
    expect(screen.queryByRole('button', { name: /^Silin: / })).toBeNull();
    expect(islemler).toHaveTextContent('İşlemler');
    await kullanici.click(islemler);
    const secim = within(await screen.findByRole('dialog', {}, SURE));
    await kullanici.click(secim.getByRole('button', { name: 'Düzenleyin' }));
    expect(
      await screen.findByRole('dialog', { name: 'Görevi düzenleyin' }, SURE),
    ).toBeInTheDocument();
  }, 30_000);
});

describe('yapılamayan işlemin nedeni', () => {
  it('gönderilen teklif kopyalama yolunu yazar', async () => {
    crmCiz('/crm/teklifler/TKL-0001', 'operasyon');
    expect(await screen.findByText(/Yalnız taslak teklif düzenlenir/, {}, SURE)).toBeVisible();
  }, 30_000);

  it('tamamlanan görev de düzenlenir', async () => {
    crmDeposu().gorevler[0].durum = 'tamamlandi';
    crmCiz('/crm/gorevler?durum=tamamlandi', 'operasyon');
    const ad = crmDeposu().gorevler[0].baslik;
    expect(
      (await screen.findAllByRole('button', { name: `Düzenleyin: ${ad}` }, SURE)).length,
    ).toBeGreaterThan(0);
  }, 30_000);

  it('açık özel alan silmeden önce kapatılır', async () => {
    crmDeposu().ozelAlanlar.push({
      anahtar: 'karar_gunu',
      etiket: 'Karar günü',
      tur: 'tarih',
      hedef: 'aday',
      zorunlu: false,
      secenekler: [],
      etkin: true,
    } as never);
    crmCiz('/crm/ayarlar/ozel-alanlar', 'sahip');
    expect(
      await screen.findByText('Açık alan silinmez. Silmek için önce alanı kapatın.', {}, SURE),
    ).toBeVisible();
  }, 30_000);

  it('ortak kendi adayını kimin sileceğini okur', async () => {
    const aday = olmali(
      crmDeposu().adaylar.find((a) => a.sahip_kodu === 'istoc-cozum-05' && a.durum !== 'donustu'),
      'Ortağın adayı',
    );
    crmCiz(`/crm/adaylar/${aday.kod}`, 'ortak');
    expect(
      await screen.findByText(
        'Bu kaydı yalnız yönetim siler. Silmeyi yönetim ekibinden isteyin.',
        {},
        SURE,
      ),
    ).toBeVisible();
  }, 30_000);
});

describe('geri almadan sonra odak', () => {
  it('bildirimde "Kaydı açın" bağlantısına, kapanınca sayfa başlığına gider', async () => {
    const kullanici = userEvent.setup();
    const kayiplar: string[] = [];
    crmCiz('/crm/adaylar?gorunum=tablo', 'operasyon');
    const ad = olmali(
      crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002'),
      'Aday',
    ).ad;
    await kullanici.click(await screen.findByRole('button', { name: `Silin: ${ad}` }, SURE));
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }, SURE));
    await kullanici.click(await pencere.findByRole('button', { name: 'Silin' }, SURE));
    const geriAl = await screen.findByRole('button', { name: 'Geri alın' }, SURE);
    // Pencere kapanınca odak bildirime gelir. Sonraki hareketler bundan sonra ölçülür.
    await waitFor(
      () => expect(document.activeElement).toHaveAttribute('data-parca', 'silinen-bildirimi'),
      SURE,
    );
    const izle = new MutationObserver(() => {
      if (document.activeElement === document.body) kayiplar.push('body');
    });
    izle.observe(document.body, { subtree: true, childList: true });
    await kullanici.click(geriAl);
    await waitFor(
      () => expect(screen.getByRole('link', { name: 'Kaydı açın' })).toHaveFocus(),
      SURE,
    );
    await kullanici.click(screen.getByRole('button', { name: 'Bildirimi kapatın' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    izle.disconnect();
    expect(kayiplar).toEqual([]);
  }, 60_000);

  it('"Silinen kayıtlar" sayfasında "Kaydı açın" bağlantısına gider', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/adaylar?gorunum=tablo', 'operasyon');
    const ad = olmali(
      crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002'),
      'Aday',
    ).ad;
    await kullanici.click(await screen.findByRole('button', { name: `Silin: ${ad}` }, SURE));
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }, SURE));
    await kullanici.click(await pencere.findByRole('button', { name: 'Silin' }, SURE));
    await screen.findByRole('button', { name: 'Geri alın' }, SURE);
    cleanup();
    crmCiz('/crm/ayarlar/silinen-kayitlar', 'operasyon');
    const satir = await screen.findByRole('button', { name: `Geri alın: ${ad}` }, SURE);
    expect(document.querySelector('[data-kod] .anticon-edit')).toBeNull();
    const kayiplar: string[] = [];
    const izle = new MutationObserver(() => {
      if (document.activeElement === document.body) kayiplar.push('body');
    });
    await kullanici.click(satir);
    izle.observe(document.body, { subtree: true, childList: true });
    await waitFor(
      () => expect(screen.getByRole('link', { name: 'Kaydı açın' })).toHaveFocus(),
      SURE,
    );
    izle.disconnect();
    expect(kayiplar).toEqual([]);
  }, 60_000);
});

describe('talebin türü isteğe her zaman yazılır', () => {
  /** Talebi düzenler ve sunucuya giden form bilgisini döndürür. */
  async function gidenAlanlar(secim?: string): Promise<Record<string, unknown>> {
    const kullanici = userEvent.setup();
    let giden: Record<string, unknown> = {};
    const dinle = async ({ request }: { request: Request }) => {
      if (request.method !== 'PATCH' || !request.url.endsWith('/TLP-0001')) return;
      giden = ((await request.clone().json()) as { alanlar: Record<string, unknown> }).alanlar;
    };
    sunucu.events.on('request:start', dinle);
    crmCiz('/crm/destek/TLP-0001', 'operasyon');
    await kullanici.click(await screen.findByRole('button', { name: 'Talebi düzenleyin' }, SURE));
    const pencere = within(await screen.findByRole('dialog', { name: 'Talebi düzenleyin' }, SURE));
    const tur = await pencere.findByRole('combobox', { name: /Talebin türü/ }, SURE);
    if (secim) {
      await kullanici.click(tur);
      await kullanici.click(await screen.findByTitle(secim));
    }
    await kullanici.click(pencere.getByRole('button', { name: 'Talebi kaydedin' }));
    await screen.findAllByText('Talebin bilgilerini kaydettiniz.', {}, SURE);
    sunucu.events.removeListener('request:start', dinle);
    return giden;
  }
  const talep = () =>
    olmali(
      crmDeposu().talepler.find((t) => t.kod === 'TLP-0001'),
      'Talep',
    );

  it('seçilen tür gider', async () => {
    expect(await gidenAlanlar('İstek')).toMatchObject({ tur: 'istek' });
    expect(talep().tur_adi).toBe('İstek');
  }, 60_000);

  it('tür boşsa null gider', async () => {
    talep().tur_adi = null;
    expect(await gidenAlanlar()).toMatchObject({ tur: null });
  }, 60_000);

  it('formda olmayan kapalı tür silinmez, istek türü taşımaz', async () => {
    talep().tur_adi = 'Eski tür';
    expect(await gidenAlanlar()).not.toHaveProperty('tur');
    expect(talep().tur_adi).toBe('Eski tür');
  }, 60_000);
});

describe('düğmesi olmayan satırın nedeni', () => {
  it('sistemin satırı ve başkasının yazısı neden değişmez, bölümün başında yazar', async () => {
    const depo = crmDeposu();
    const gorusme = olmali(
      depo.hareketler.find((h) => h.kod === 'HRK-0003'),
      'Görüşme',
    );
    crmCiz(`/crm/adaylar/${gorusme.kayit_kodu}`, 'ortak');
    await kaynagiAc('Geçmiş');
    expect(await screen.findByText(/^Sistemin yazdığı satırlar değişmez/, {}, SURE)).toBeVisible();
    expect(document.querySelectorAll('[data-parca="gecmis-nedeni"]')).toHaveLength(1);
  }, 30_000);
});

describe('silme izinleri kapalı gelen site', () => {
  it.each([
    ['yeni sunucu söyler', { sorumlu_atayabilir: false, silme_kurulu: false }],
    ['eski sunucuda yönetimin izninden anlaşılır', { sorumlu_atayabilir: true }],
  ])(
    'silme düğmesi yerine nedeni yazar, düzenleme çalışır: %s',
    async (_ad, izin) => {
      const { http, HttpResponse } = await import('msw');
      sunucu.use(
        http.get('*/api/v1/crm/izinler', () =>
          HttpResponse.json({
            kayit_yazabilir: true,
            firsat_yazabilir: true,
            kayit_silebilir: false,
            kendi_kaydini_silebilir: false,
            silinenleri_gorebilir: false,
            ...izin,
          }),
        ),
      );
      const kullanici = userEvent.setup();
      crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
      const duzenle = await screen.findByRole('button', { name: 'Adayı düzenleyin' }, SURE);
      await kaynagiAc('Notlar');
      await screen.findAllByRole('button', { name: /^Notu düzeltin/ }, SURE);
      expect(screen.queryByRole('button', { name: /silin/i })).toBeNull();
      expect(screen.queryByText(/yalnız yönetim siler/)).toBeNull();
      expect(screen.getByText(/Bu sitede kayıt silme henüz açık değil/)).toBeVisible();
      await kullanici.click(duzenle);
      expect(await screen.findByRole('dialog', { name: 'Adayı düzenleyin' }, SURE)).toBeVisible();
    },
    60_000,
  );
});
