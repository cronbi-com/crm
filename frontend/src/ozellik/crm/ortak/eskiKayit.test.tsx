/**
 * Kabul cümlesi: Kullanıcı formu yazarken başkası aynı kaydı değiştirirse iki tarafın bilgisi de kalır.
 *
 * Her düzenleme formunda aynı yol sınanır:
 * - Kayıt arkada yenilenir. Form yine açıldığı andaki sürümü gönderir ve sunucu kaydı reddeder.
 * - Yazılanlar formda durur. İkinci basış da ötekinin bilgisini ezmez.
 * - Kullanıcı yeni bilgileri kendisi getirir. Sonra ikisinin değişikliği birlikte kaydedilir.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import type { Rol } from '@/baglanti/oturum';
import { crmCiz } from '../test/crmCiz';
import { kaynagiAc } from '../test/akis';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  crmSifirla();
  oturumDurumunuSifirla();
  matchMediaKur(1280);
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
// Düğme aynı yerde kalır. jsdom'da bekleme simgesi geçişi bitmez, adı bu yüzden sondan eşleşir.
const GETIR = /Yeni bilgileri getirin$/;
const KAYIP_KAYDET = /Fırsatı kaybedildi yapın$/;
const sonuAyni = (ad: string) => new RegExp(`${ad}$`);

type Kayit = Record<string, unknown>;
function bul(liste: readonly object[], alan: string, deger: string): Kayit {
  const kayit = liste.find((k) => (k as Kayit)[alan] === deger);
  if (!kayit) throw new Error(`${deger} yok.`);
  return kayit as Kayit;
}

/** Başkası kaydı değiştirir. Sürüm de değişir. */
function baskasiYazar(kayit: Kayit, degisen: Kayit) {
  Object.assign(kayit, degisen, { surum: String(Number(kayit.surum ?? '1') + 1) });
}

/** Kullanıcı başka pencereden döner. Sorgular o anda yenilenir. */
async function pencereyeDon() {
  let gelen = 0;
  const say = () => void (gelen += 1);
  sunucu.events.on('response:mocked', say);
  window.dispatchEvent(new Event('visibilitychange'));
  await waitFor(() => expect(gelen).toBeGreaterThan(0), SURE);
  await new Promise((bitti) => setTimeout(bitti, 150));
  sunucu.events.removeListener('response:mocked', say);
}

interface Form {
  ad: string;
  yol: string;
  rol?: Rol;
  /** Formu açan düğme. */
  ac: string | RegExp;
  kayit: () => Kayit;
  /** Kullanıcının yazdığı alan. */
  yazilan: RegExp;
  alan: string;
  /** Başkasının değiştirdiği alan. */
  oteki: Kayit;
  kaydet: string;
}

const FORMLAR: Form[] = [
  {
    ad: 'aday',
    yol: '/crm/adaylar/ADY-0002',
    ac: 'Adayı düzenleyin',
    kayit: () => bul(crmDeposu().adaylar, 'kod', 'ADY-0002'),
    yazilan: /Ad ve soyad/,
    alan: 'ad',
    oteki: { eposta: 'yeni@ornek.test' },
    kaydet: 'Bilgileri kaydedin',
  },
  {
    ad: 'fırsat',
    yol: '/crm/firsatlar/FRS-0001',
    ac: 'Fırsatı düzenleyin',
    kayit: () => bul(crmDeposu().firsatlar, 'kod', 'FRS-0001'),
    yazilan: /Fırsatın adı/,
    alan: 'ad',
    oteki: { ihtiyac: 'Yeni ihtiyaç' },
    kaydet: 'Bilgileri kaydedin',
  },
  {
    ad: 'kişi',
    yol: '/crm/kisiler/KSI-0001',
    ac: 'Kişiyi düzenleyin',
    kayit: () => bul(crmDeposu().kisiler, 'kod', 'KSI-0001'),
    yazilan: /Ad ve soyad|Kişinin adı/,
    alan: 'ad',
    oteki: { unvan: 'Yeni unvan' },
    kaydet: 'Kişiyi kaydedin',
  },
  {
    ad: 'kurum',
    yol: '/crm/kurumlar/KRM-0001',
    ac: 'Kurumu düzenleyin',
    kayit: () => bul(crmDeposu().kurumlar, 'kod', 'KRM-0001'),
    yazilan: /Kurumun adı|Kurum adı/,
    alan: 'ad',
    oteki: { sektor: 'Yeni sektör' },
    kaydet: 'Kurumu kaydedin',
  },
  {
    ad: 'görev',
    yol: '/crm/gorevler',
    ac: /^Düzenleyin: /,
    kayit: () => gorev(),
    yazilan: /Görev|Yapılacak/,
    alan: 'baslik',
    oteki: { hatirlatma: false },
    kaydet: 'Görevi kaydedin',
  },
  {
    ad: 'görev tablosu',
    yol: '/crm/gorevler?gorunum=tablo',
    ac: /^Düzenleyin: /,
    kayit: () => gorev(),
    yazilan: /Görev|Yapılacak/,
    alan: 'baslik',
    oteki: { bitis_tarihi: '2027-03-15' },
    kaydet: 'Görevi kaydedin',
  },
  {
    ad: 'görev panosu',
    yol: '/crm/gorevler?gorunum=pano',
    ac: /^Düzenleyin: /,
    kayit: () => gorev(),
    yazilan: /Görev|Yapılacak/,
    alan: 'baslik',
    oteki: { bitis_tarihi: '2027-03-15' },
    kaydet: 'Görevi kaydedin',
  },
  {
    ad: 'görüşme',
    yol: '/crm/adaylar/',
    ac: /^Görüşmeyi düzeltin/,
    kayit: () => bul(crmDeposu().hareketler, 'kod', 'HRK-0003'),
    yazilan: /Görüşmede ne oldu/,
    alan: 'ozet',
    oteki: { tur: 'ziyaret' },
    kaydet: 'Görüşmeyi kaydedin',
  },
  {
    ad: 'ürün',
    yol: '/crm/ayarlar/urunler',
    ac: 'Ürünü düzenleyin',
    kayit: () => crmDeposu().urunler[0] as unknown as Kayit,
    yazilan: /Ürünün adı|Ürün adı/,
    alan: 'ad',
    oteki: { ozellikler: ['Yeni özellik'] },
    kaydet: 'Ürünü kaydedin',
  },
  {
    ad: 'özel alan',
    yol: '/crm/ayarlar/ozel-alanlar',
    rol: 'sahip',
    ac: 'Alanı düzenleyin',
    kayit: () => bul(crmDeposu().ozelAlanlar, 'anahtar', 'karar_gunu'),
    yazilan: /Alanın adı|Etiket/,
    alan: 'etiket',
    oteki: { zorunlu: true },
    kaydet: 'Alanı kaydedin',
  },
  {
    ad: 'hazır yanıt',
    yol: '/crm/ayarlar/hazir-yanitlar',
    ac: 'Yanıtı düzenleyin',
    kayit: () => crmDeposu().hazirYanitlar[0] as unknown as Kayit,
    yazilan: /Başlık|adı/,
    alan: 'baslik',
    oteki: { icerik: 'Başkasının yeni içeriği.' },
    kaydet: 'Yanıtı kaydedin',
  },
];

/** Listede "Düzenleyin" düğmesi olan görev. */
let gorevKodu = '';
const gorev = () => bul(crmDeposu().gorevler, 'kod', gorevKodu);

async function formuAc(kullanici: UserEvent, form: Form) {
  if (form.ad === 'özel alan') {
    crmDeposu().ozelAlanlar.splice(0, Infinity, {
      anahtar: 'karar_gunu',
      etiket: 'Karar günü',
      tur: 'tarih',
      hedef: 'aday',
      zorunlu: false,
      secenekler: [],
      etkin: true,
      surum: '1',
    } as never);
  }
  const yol = form.ad === 'görüşme' ? form.yol + String(form.kayit().kayit_kodu) : form.yol;
  crmCiz(yol, form.rol ?? 'operasyon');
  if (form.ad === 'görüşme') await kaynagiAc('Geçmiş');
  let dugme = (await screen.findAllByRole('button', { name: form.ac }, SURE))[0];
  if (form.ad.startsWith('görev')) {
    const ad = dugme.getAttribute('aria-label')?.replace('Düzenleyin: ', '') ?? '';
    gorevKodu = String(bul(crmDeposu().gorevler, 'baslik', ad).kod);
  }
  if (form.ad === 'görüşme') {
    await waitFor(
      () => expect(document.querySelector('[data-kod="HRK-0003"]')).not.toBeNull(),
      SURE,
    );
    dugme = satirda('HRK-0003').getByRole('button', { name: form.ac });
  }
  if (form.ad === 'ürün' || form.ad === 'hazır yanıt') {
    const kod = String(form.kayit().kod);
    dugme = satirda(kod).getByRole('button', { name: form.ac });
  }
  await kullanici.click(dugme);
  const pencere = within(await screen.findByRole('dialog', {}, SURE));
  const alan = (await pencere.findAllByRole('textbox', { name: form.yazilan }, SURE))[0];
  return { pencere, alan };
}

function satirda(kod: string) {
  const satir = document.querySelector<HTMLElement>(`[data-kod="${kod}"]`);
  if (!satir) throw new Error(`${kod} satırı yok.`);
  return within(satir);
}

describe('kayıt arkada değişince', () => {
  it.each(FORMLAR)(
    '$ad formu ötekinin bilgisini ezmez',
    async (form) => {
      const kullanici = userEvent.setup();
      const { pencere, alan } = await formuAc(kullanici, form);
      await kullanici.clear(alan);
      await kullanici.type(alan, 'Benim yazdığım');
      baskasiYazar(form.kayit(), form.oteki);
      const once = structuredClone(form.kayit()[form.alan]);
      await pencereyeDon();

      // İki basış da kaydı değiştirmez.
      await kullanici.click(pencere.getByRole('button', { name: sonuAyni(form.kaydet) }));
      expect(await pencere.findByRole('alert', {}, SURE)).toHaveTextContent(
        'Siz yazarken bu kayıt değişti. Yazdıklarınız kaydedilmedi, formda duruyor.',
      );
      expect(pencere.queryByRole('button', { name: sonuAyni(form.kaydet) })).toBeNull();
      await kullanici.type(alan, '{Enter}');
      expect(form.kayit()).toMatchObject(form.oteki);
      expect(form.kayit()[form.alan]).toEqual(once);
      expect((alan as HTMLInputElement).value).toContain('Benim yazdığım');

      // Kullanıcı yeni bilgileri kendisi getirir. İki değişiklik de formdadır.
      await kullanici.click(pencere.getByRole('button', { name: GETIR }));
      await waitFor(
        () => expect(document.activeElement).toHaveAttribute('data-parca', 'kayit-yenilendi'),
        SURE,
      );
      await kullanici.click(
        await pencere.findByRole('button', { name: sonuAyni(form.kaydet) }, SURE),
      );
      await waitFor(
        () => expect(String(form.kayit()[form.alan])).toContain('Benim yazdığım'),
        SURE,
      );
      expect(form.kayit()).toMatchObject(form.oteki);
    },
    60_000,
  );

  it('talep formu ötekinin bilgisini ve sorumlusunu ezmez', async () => {
    const kullanici = userEvent.setup();
    const talep = bul(crmDeposu().talepler, 'kod', 'TLP-0001');
    crmCiz('/crm/destek/TLP-0001', 'operasyon');
    await kullanici.click(await screen.findByRole('button', { name: 'Talebi düzenleyin' }, SURE));
    const pencere = within(await screen.findByRole('dialog', {}, SURE));
    await kullanici.click(await pencere.findByRole('combobox', { name: /Öncelik/ }, SURE));
    await kullanici.click(await screen.findByTitle('Düşük'));
    baskasiYazar(talep, { kategori: 'satis-sonrasi', sorumlu_kodu: null });
    await pencereyeDon();
    await kullanici.click(pencere.getByRole('button', { name: /Talebi kaydedin$/ }));
    await kullanici.click(await pencere.findByRole('button', { name: GETIR }, SURE));
    await kullanici.click(await pencere.findByRole('button', { name: /Talebi kaydedin$/ }, SURE));
    await waitFor(() => expect(talep.oncelik).toBe('dusuk'), SURE);
    expect(talep).toMatchObject({ kategori: 'satis-sonrasi', sorumlu_kodu: null });
  }, 60_000);

  it.each([
    ['fırsat sayfası', '/crm/firsatlar/FRS-0001?akis=asama', 'Kaybedildi yapın'],
    ['karttaki pencere', '/crm/firsatlar?gorunum=kart', null],
  ])(
    'kayıp formu ötekinin bilgisini ezmez: %s',
    async (_ad, yol, dugme) => {
      const kullanici = userEvent.setup();
      const firsat = bul(crmDeposu().firsatlar, 'kod', 'FRS-0001');
      crmCiz(yol, 'operasyon');
      if (dugme) {
        await kullanici.click(await screen.findByRole('button', { name: dugme }, SURE));
      } else {
        await kullanici.click(
          await screen.findByRole('button', { name: `Aşama seçin: ${String(firsat.ad)}` }, SURE),
        );
        const secenekler = within(await screen.findByRole('dialog', {}, SURE));
        await kullanici.click(await secenekler.findByRole('button', { name: /^Kaybedildi/ }, SURE));
      }
      const baslik = await screen.findByText('Kayıp nedeni', {}, SURE);
      const kutu = baslik.closest<HTMLElement>('[role="dialog"]');
      if (!kutu) throw new Error('Kayıp formu bir pencerede değil.');
      const pencere = within(kutu);
      await kullanici.click(await pencere.findByRole('combobox', {}, SURE));
      await kullanici.click(await screen.findByTitle('Rakibi seçti', {}, SURE));
      const once = firsat.asama;
      baskasiYazar(firsat, { ihtiyac: 'Yeni ihtiyaç', asama: 'pazarlik' });
      expect(once).not.toBe('pazarlik');
      await pencereyeDon();
      await kullanici.click(pencere.getByRole('button', { name: KAYIP_KAYDET }));
      expect(await pencere.findByRole('button', { name: GETIR }, SURE)).toBeVisible();
      expect(firsat.asama).toBe('pazarlik');
      await kullanici.click(pencere.getByRole('button', { name: GETIR }));
      await kullanici.click(await pencere.findByRole('button', { name: KAYIP_KAYDET }, SURE));
      await waitFor(() => expect(firsat.asama).toBe('kaybedildi'), SURE);
      expect(firsat).toMatchObject({ ihtiyac: 'Yeni ihtiyaç', kayip_nedeni: 'rakip' });
    },
    60_000,
  );

  it('üst kurum seçimi eski sürümü gönderir ve reddedilir', async () => {
    const kullanici = userEvent.setup();
    const kurum = bul(crmDeposu().kurumlar, 'kod', 'KRM-0001');
    crmCiz('/crm/kurumlar/KRM-0001', 'operasyon');
    await kullanici.click(await screen.findByRole('button', { name: 'Üst kurumu seçin' }, SURE));
    const pencere = within(await screen.findByRole('dialog', {}, SURE));
    await pencere.findByRole('combobox', {}, SURE);
    baskasiYazar(kurum, { ust_kurum_kodu: 'KRM-0002' });
    await pencereyeDon();
    await kullanici.click(pencere.getByRole('button', { name: /Üst kurumu kaydedin$/ }));
    expect(await pencere.findByRole('button', { name: GETIR }, SURE)).toBeVisible();
    expect(kurum.ust_kurum_kodu).toBe('KRM-0002');
  }, 60_000);

  it('aynı alanı iki kişi değiştirdiyse ikisi de yazar, kullanıcı seçer', async () => {
    const kullanici = userEvent.setup();
    const form = FORMLAR[0];
    const { pencere, alan } = await formuAc(kullanici, form);
    await kullanici.clear(alan);
    await kullanici.type(alan, 'Benim yazdığım');
    baskasiYazar(form.kayit(), { ad: 'Onun yazdığı' });
    await kullanici.click(pencere.getByRole('button', { name: sonuAyni(form.kaydet) }));
    await kullanici.click(await pencere.findByRole('button', { name: GETIR }, SURE));
    const bilgi = await pencere.findByText(/Kayıtta “Onun yazdığı” yazıyor/, {}, SURE);
    expect(bilgi).toBeVisible();
    const kutu = () => pencere.getAllByRole('textbox', { name: form.yazilan })[0];
    expect(kutu()).toHaveValue('Benim yazdığım');
    await kullanici.click(pencere.getByRole('button', { name: /^Kayıttakini kullanın: / }));
    await waitFor(() => expect(kutu()).toHaveValue('Onun yazdığı'));
  }, 60_000);

  it('yeni bilgiler okunamazsa yazılanlar durur ve neden yazar', async () => {
    const { http, HttpResponse } = await import('msw');
    const kullanici = userEvent.setup();
    const form = FORMLAR[2];
    const { pencere, alan } = await formuAc(kullanici, form);
    await kullanici.type(alan, ' ek');
    baskasiYazar(form.kayit(), {});
    sunucu.use(http.get('*/crm/kisiler/:kod', () => HttpResponse.json({}, { status: 500 })));
    await kullanici.click(pencere.getByRole('button', { name: sonuAyni(form.kaydet) }));
    await kullanici.click(await pencere.findByRole('button', { name: GETIR }, SURE));
    expect(await pencere.findByText(/Yeni bilgiler okunamadı/, {}, SURE)).toBeVisible();
    expect((alan as HTMLInputElement).value).toContain(' ek');
  }, 60_000);

  it('görev açık listeden çıktıysa nedeni yazar, yazılanlar durur', async () => {
    const kullanici = userEvent.setup();
    const form = FORMLAR[4];
    const { pencere, alan } = await formuAc(kullanici, form);
    await kullanici.type(alan, ' ek');
    // Başkası görevi tamamladı. Açık görevler listesinde artık yoktur.
    baskasiYazar(form.kayit(), { durum: 'tamamlandi' });
    await pencereyeDon();
    await kullanici.click(pencere.getByRole('button', { name: sonuAyni(form.kaydet) }));
    await kullanici.click(await pencere.findByRole('button', { name: GETIR }, SURE));
    expect(await pencere.findByText(/açık listeden çıktı/, {}, SURE)).toBeVisible();
    expect((alan as HTMLInputElement).value).toContain(' ek');
  }, 60_000);

  it('not düzeltme ötekinin yazısını ezmez, iki yazı da görünür', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    await kaynagiAc('Notlar');
    const notlar = within(await screen.findByRole('list', { name: 'Notlar' }, SURE));
    const dugme = notlar.getAllByRole('button', { name: /^Notu düzeltin/ })[0];
    const kod = dugme.id.replace('not-duzelt-', '');
    const not = bul(crmDeposu().notlar, 'kod', kod);
    await kullanici.click(dugme);
    const alan = notlar.getByRole('textbox', { name: 'Notun metni' });
    await kullanici.clear(alan);
    await kullanici.type(alan, 'Benim notum');
    baskasiYazar(not, { metin: 'Onun notu' });
    await pencereyeDon();
    await kullanici.click(notlar.getByRole('button', { name: 'Notu kaydedin' }));
    expect(await notlar.findByRole('alert', {}, SURE)).toHaveTextContent(/bu not değişti/);
    expect(notlar.queryByRole('button', { name: 'Notu kaydedin' })).toBeNull();
    expect(not.metin).toBe('Onun notu');
    await kullanici.click(notlar.getByRole('button', { name: /Notun yeni yazısını gösterin$/ }));
    expect(await notlar.findByText(/“Onun notu”/, {}, SURE)).toBeVisible();
    expect(alan).toHaveValue('Benim notum');
    await kullanici.click(notlar.getByRole('button', { name: 'Notu kaydedin' }));
    await waitFor(() => expect(not.metin).toBe('Benim notum'), SURE);
  }, 60_000);
});
