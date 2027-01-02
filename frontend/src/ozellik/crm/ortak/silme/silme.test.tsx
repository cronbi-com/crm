import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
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
  // jsdom IntersectionObserver sağlamaz. Listeler ve yazışma bunu kullanır.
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

/** Beklenen öğe yoksa testi açık bir cümleyle durdurur. */
function olmali<T>(deger: T | null | undefined, ne: string): T {
  if (deger === null || deger === undefined) throw new Error(`${ne} yok.`);
  return deger;
}

const SURE = { timeout: 15_000 };
const ustKart = async () => {
  await waitFor(
    () => expect(document.querySelector('[data-parca="kayit-yonetimi"]')).not.toBeNull(),
    SURE,
  );
  return within(
    olmali(document.querySelector<HTMLElement>('[data-parca="kayit-yonetimi"]'), 'Düğmeler'),
  );
};
const adayAdi = (kod: string) => crmDeposu().adaylar.find((a) => a.kod === kod)?.ad ?? '';

describe('kayıt sayfasında düzenleme ve silme', () => {
  it.each([
    ['/crm/adaylar/ADY-0002', 'Adayı düzenleyin', 'Adayı silin'],
    ['/crm/firsatlar/FRS-0001', 'Fırsatı düzenleyin', 'Fırsatı silin'],
    ['/crm/kisiler/KSI-0001', 'Kişiyi düzenleyin', 'Kişiyi silin'],
    ['/crm/kurumlar/KRM-0001', 'Kurumu düzenleyin', 'Kurumu silin'],
    ['/crm/teklifler/TKL-0002', 'Teklifi düzenleyin', 'Teklifi silin'],
    ['/crm/destek/TLP-0001', 'Talebi düzenleyin', 'Talebi silin'],
  ])(
    'operasyon %s sayfasında iki düğmeyi üst kartta görür',
    async (yol, duzenle, sil) => {
      crmCiz(yol, 'operasyon');
      const kart = await ustKart();
      expect(kart.getByRole('button', { name: duzenle })).toBeEnabled();
      expect(kart.getByRole('button', { name: sil })).toBeEnabled();
    },
    30_000,
  );

  it('ortak kaydı düzenler ama silme düğmesini görmez', async () => {
    const { kod } = olmali(
      crmDeposu().adaylar.find((a) => a.sahip_kodu === 'istoc-cozum-05' && a.durum !== 'donustu'),
      'Ortağın adayı',
    );
    crmCiz(`/crm/adaylar/${kod}`, 'ortak');
    const kart = await ustKart();
    expect(kart.getByRole('button', { name: 'Adayı düzenleyin' })).toBeEnabled();
    expect(kart.queryByRole('button', { name: 'Adayı silin' })).toBeNull();
  }, 30_000);

  it('muhasebe hiçbir düğmeyi görmez', async () => {
    crmCiz('/crm/adaylar/ADY-0002', 'muhasebe');
    await screen.findByRole('heading', { name: adayAdi('ADY-0002') }, SURE);
    expect(document.querySelector('[data-parca="kayit-yonetimi"]')).toBeNull();
  }, 30_000);
});

describe('silme penceresi', () => {
  it('yanında gidecekleri gösterir, siler, listeye döner ve geri alır', async () => {
    const kullanici = userEvent.setup();
    const ad = adayAdi('ADY-0002');
    const yonlendirici = crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    await kullanici.click((await ustKart()).getByRole('button', { name: 'Adayı silin' }));
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }, SURE));
    const parcalar = within(await pencere.findByRole('list', { name: 'Birlikte silinecekler' }));
    expect(parcalar.getAllByRole('listitem').map((o) => o.textContent)).toEqual([
      '2 not',
      '2 görev',
      '1 görüşme',
    ]);
    expect(crmDeposu().silinenler).toHaveLength(0);
    await kullanici.click(pencere.getByRole('button', { name: 'Silin' }));

    const bildirim = await screen.findByText(`“${ad}” silindi.`, {}, SURE);
    expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar');
    expect(crmDeposu().adaylar.some((a) => a.kod === 'ADY-0002')).toBe(false);
    const kutu = within(
      olmali(bildirim.closest<HTMLElement>('[data-parca="silinen-bildirimi"]'), 'Bildirim'),
    );
    await kullanici.click(kutu.getByRole('button', { name: 'Geri alın' }));
    expect(await kutu.findByText(`“${ad}” geri alındı.`, {}, SURE)).toBeInTheDocument();
    expect(kutu.getByRole('link', { name: 'Kaydı açın' })).toHaveAttribute(
      'href',
      '/crm/adaylar/ADY-0002',
    );
    expect(crmDeposu().adaylar.some((a) => a.kod === 'ADY-0002')).toBe(true);
    // Kaydın adı başka sayfada kalmaz.
    await act(() => yonlendirici.navigate({ to: '/crm/kisiler' }));
    await waitFor(() => expect(screen.queryByText(`“${ad}” geri alındı.`)).toBeNull());
    await act(() => yonlendirici.navigate({ to: '/crm/adaylar' }));
    await screen.findByRole('link', { name: ad }, SURE);
    expect(screen.queryByText(`“${ad}” geri alındı.`)).toBeNull();
  }, 60_000);

  it.each([
    ['gönderilen teklif', '/crm/teklifler/TKL-0001', /Gönderilen teklif kanıttır/, 'Teklifi silin'],
    ['dönüşen aday', null, /Bu aday fırsata dönüştü.*silinmez/, 'Adayı silin'],
  ])(
    '%s hiç silinmez: neden sayfada yazar, düğme yoktur',
    async (_ad, yol, neden, dugme) => {
      const aday = olmali(
        crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002'),
        'Aday',
      );
      if (yol === null) aday.durum = 'donustu';
      crmCiz(yol ?? `/crm/adaylar/${aday.kod}`, 'sahip');
      expect(await screen.findByText(neden, {}, SURE)).toBeVisible();
      expect(screen.queryByRole('button', { name: dugme })).toBeNull();
    },
    30_000,
  );

  it('silme engeli “Silin” dedikten sonra gelirse pencere engeli gösterir, düğme kalkar', async () => {
    const { http, HttpResponse } = await import('msw');
    const kullanici = userEvent.setup();
    crmCiz('/crm/kisiler/KSI-0002', 'sahip');
    const ENGEL = 'Bu kayıt artık silinmez.';
    sunucu.use(
      http.get('*/crm/kisiler/:kod/silme-onizleme', () =>
        HttpResponse.json({
          silinebilir: true,
          cumle: 'Bu kişi silinecek.',
          gidecekler: [],
          engel: null,
        }),
      ),
      http.delete('*/crm/kisiler/:kod', () =>
        HttpResponse.json({ kod: 'silinemez', mesaj: ENGEL }, { status: 409 }),
      ),
    );
    await kullanici.click((await ustKart()).getByRole('button', { name: 'Kişiyi silin' }));
    const pencere = within(await screen.findByRole('dialog', { name: 'Kişiyi silin' }, SURE));
    await kullanici.click(await pencere.findByRole('button', { name: 'Silin' }, SURE));
    expect(await pencere.findByText(ENGEL, {}, SURE)).toBeVisible();
    expect(pencere.queryByRole('button', { name: /Silin$/ })).toBeNull();
    expect(pencere.queryByText('Bu kişi silinecek.')).toBeNull();
    expect(pencere.getAllByText(ENGEL)).toHaveLength(1);
  }, 30_000);

  it('dolu özel alanın silinemediği düğmeye basmadan yazar', async () => {
    const alan = {
      anahtar: 'karar_gunu',
      etiket: 'Karar günü',
      tur: 'tarih',
      hedef: 'aday',
      zorunlu: false,
      secenekler: [],
      etkin: false,
      surum: '1',
    };
    crmDeposu().ozelAlanlar = [alan, { ...alan, anahtar: 'bos_alan', etiket: 'Boş alan' }] as never;
    olmali(crmDeposu().adaylar[0], 'Aday').ozel = { karar_gunu: '2027-01-10' };
    crmCiz('/crm/ayarlar/ozel-alanlar', 'sahip');
    expect(await screen.findByText(/Bu alan 1 kayıtta dolu/, {}, SURE)).toBeVisible();
    // Yalnız boş alanın silme düğmesi vardır.
    expect(screen.getAllByRole('button', { name: /silin/i })).toHaveLength(1);
  }, 30_000);

  it('engel varsa nedeni yazar ve silme düğmesini çizmez', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/kurumlar/KRM-0001', 'sahip');
    await kullanici.click((await ustKart()).getByRole('button', { name: 'Kurumu silin' }));
    const pencere = within(await screen.findByRole('dialog', { name: 'Kurumu silin' }, SURE));
    expect(await pencere.findByText(/silinmez|Önce/, {}, SURE)).toBeInTheDocument();
    expect(pencere.queryByRole('button', { name: 'Silin' })).toBeNull();
    expect(pencere.getByRole('button', { name: 'Kapatın' })).toBeInTheDocument();
  }, 30_000);

  it('kayıt bu arada değiştiyse silmez, nedenini yazar', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    const kart = await ustKart();
    olmali(
      crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002'),
      'Aday',
    ).surum = '99';
    await kullanici.click(kart.getByRole('button', { name: 'Adayı silin' }));
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }, SURE));
    await kullanici.click(await pencere.findByRole('button', { name: 'Silin' }, SURE));
    expect(await pencere.findByRole('alert', {}, SURE)).toHaveTextContent(/siz bakarken değişti/);
    expect(pencere.queryByRole('button', { name: 'Silin' })).toBeNull();
    expect(crmDeposu().adaylar.some((a) => a.kod === 'ADY-0002')).toBe(true);
  }, 30_000);

  it('önizleme okunamazsa silme düğmesi yerine yeniden deneme yolu çizer', async () => {
    sunucu.use(
      http.get('*/crm/adaylar/:kod/silme-onizleme', () =>
        HttpResponse.json(
          { hata: { kod: 'hata', mesaj: 'Sunucu yanıt vermedi.' } },
          { status: 500 },
        ),
      ),
    );
    const kullanici = userEvent.setup();
    crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    await kullanici.click((await ustKart()).getByRole('button', { name: 'Adayı silin' }));
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }, SURE));
    expect(
      await pencere.findByRole('button', { name: /Tekrar deneyin|Yeniden deneyin/ }, SURE),
    ).toBeInTheDocument();
    expect(pencere.queryByRole('button', { name: 'Silin' })).toBeNull();
  }, 30_000);
});

describe('listeden düzenleme ve silme', () => {
  it('tablo satırından silinir', async () => {
    const kullanici = userEvent.setup();
    const ad = adayAdi('ADY-0002');
    crmCiz('/crm/adaylar?gorunum=tablo', 'operasyon');
    await kullanici.click(await screen.findByRole('button', { name: `Silin: ${ad}` }, SURE));
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }, SURE));
    await kullanici.click(await pencere.findByRole('button', { name: 'Silin' }, SURE));
    expect(await screen.findByText(`“${ad}” silindi.`, {}, SURE)).toBeInTheDocument();
    await waitFor(
      () => expect(screen.queryByRole('button', { name: `Silin: ${ad}` })).toBeNull(),
      SURE,
    );
  }, 60_000);

  it('telefonda kartın tek düğmesi iki işi açar, düzenleme formu kendiliğinden gelir', async () => {
    matchMediaKur(320);
    const kullanici = userEvent.setup();
    const ad = adayAdi('ADY-0002');
    const yonlendirici = crmCiz('/crm/adaylar?gorunum=liste', 'operasyon');
    await kullanici.click(await screen.findByRole('button', { name: `İşlemler: ${ad}` }, SURE));
    const secim = within(await screen.findByRole('dialog', { name: ad }, SURE));
    expect(secim.getByRole('button', { name: 'Silin' })).toBeInTheDocument();
    await kullanici.click(secim.getByRole('button', { name: 'Düzenleyin' }));
    expect(await screen.findByRole('dialog', { name: 'Adayı düzenleyin' }, SURE)).toBeVisible();
    expect(yonlendirici.state.location.pathname).toBe('/crm/adaylar/ADY-0002');
    await waitFor(() => expect(yonlendirici.state.location.state.duzenle).toBeUndefined());
  }, 60_000);

  it('görev satırından silinir', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/gorevler', 'operasyon');
    const [dugme] = await screen.findAllByRole('button', { name: /^Silin: / }, SURE);
    await kullanici.click(dugme);
    expect(await screen.findByRole('dialog', { name: 'Görevi silin' }, SURE)).toBeInTheDocument();
  }, 30_000);
});

describe('not ve görüşme', () => {
  it('not yerinde düzeltilir', async () => {
    const kullanici = userEvent.setup();
    crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    await kaynagiAc('Notlar');
    const notlar = within(await screen.findByRole('list', { name: 'Notlar' }, SURE));
    await kullanici.click(notlar.getAllByRole('button', { name: /^Notu düzeltin/ })[0]);
    const alan = notlar.getByRole('textbox', { name: 'Notun metni' });
    await kullanici.clear(alan);
    await kullanici.type(alan, 'Düzeltilmiş not.');
    await kullanici.click(notlar.getByRole('button', { name: 'Notu kaydedin' }));
    expect(await notlar.findByText('Düzeltilmiş not.', {}, SURE)).toBeInTheDocument();
    expect(crmDeposu().notlar.some((n) => n.metin === 'Düzeltilmiş not.')).toBe(true);
  }, 30_000);

  it('görüşme düzeltilir ve silinir, sistem satırında düğme yoktur', async () => {
    const kullanici = userEvent.setup();
    const { kayit_kodu } = olmali(
      crmDeposu().hareketler.find((h) => h.kod === 'HRK-0003'),
      'Görüşme',
    );
    crmCiz(`/crm/adaylar/${kayit_kodu}`, 'operasyon');
    await kaynagiAc('Geçmiş');
    await waitFor(
      () => expect(document.querySelector('[data-kod="HRK-0003"]')).not.toBeNull(),
      SURE,
    );
    const satir = within(
      olmali(document.querySelector<HTMLElement>('[data-kod="HRK-0003"]'), 'Satır'),
    );
    expect(satir.getByRole('button', { name: /^Görüşmeyi düzeltin/ })).toBeInTheDocument();
    const sistem = document.querySelector<HTMLElement>('[data-tur="asama"], [data-tur="durum"]');
    if (sistem) expect(within(sistem).queryByRole('button')).toBeNull();
    await kullanici.click(satir.getByRole('button', { name: /^Görüşmeyi silin/ }));
    const pencere = within(await screen.findByRole('dialog', { name: 'Görüşmeyi silin' }, SURE));
    await kullanici.click(pencere.getByRole('button', { name: 'Silin' }));
    await waitFor(
      () => expect(crmDeposu().hareketler.some((h) => h.kod === 'HRK-0003')).toBe(false),
      SURE,
    );
  }, 30_000);
});

describe('Silinen kayıtlar sayfası', () => {
  it('listeler, türe göre süzer ve geri alır', async () => {
    const kullanici = userEvent.setup();
    const ad = adayAdi('ADY-0002');
    const yonlendirici = crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    await kullanici.click((await ustKart()).getByRole('button', { name: 'Adayı silin' }));
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }, SURE));
    await kullanici.click(await pencere.findByRole('button', { name: 'Silin' }, SURE));
    await screen.findByText(`“${ad}” silindi.`, {}, SURE);

    await yonlendirici.navigate({ to: '/crm/ayarlar/silinen-kayitlar' });
    const liste = within(await screen.findByRole('list', { name: 'Silinen kayıtlar' }, SURE));
    expect(liste.getByText(ad)).toBeInTheDocument();
    // Önceki sayfanın bildirimi yeni sayfada durmaz.
    expect(screen.queryByText(`“${ad}” silindi.`)).toBeNull();
    await kullanici.click(liste.getByRole('button', { name: `Geri alın: ${ad}` }));
    expect(await screen.findByText(`“${ad}” geri alındı.`, {}, SURE)).toBeInTheDocument();
    expect(crmDeposu().silinenler).toHaveLength(0);

    await yonlendirici.navigate({
      to: '/crm/ayarlar/silinen-kayitlar',
      search: { tur: 'teklifler' },
    });
    expect(await screen.findByText('Bu türde silinen kayıt yok.', {}, SURE)).toBeInTheDocument();
  }, 60_000);

  it('ortak sayfayı açamaz', async () => {
    crmCiz('/crm/ayarlar/silinen-kayitlar', 'ortak');
    expect(await screen.findByText('Bu bilgiyi göremezsiniz.', {}, SURE)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Silinen kayıtlar' })).toBeNull();
  }, 30_000);
});

describe('randevusu olan aday', () => {
  it('sunucunun ek uyarısını liste varken de yazar', async () => {
    const kullanici = userEvent.setup();
    const ad = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002')?.ad ?? '';
    sunucu.use(
      http.get('*/crm/adaylar/ADY-0002/silme-onizleme', () =>
        HttpResponse.json({
          silinebilir: true,
          engel: null,
          birlikte_silinecekler: [
            { ad: 'not', sayi: 2 },
            { ad: 'görev', sayi: 1 },
          ],
          cumle: `“${ad}” ve ona bağlı 2 not ve 1 görev silinecek. Sırada bekleyen 1 e-posta gitmeyecek.`,
        }),
      ),
    );
    crmCiz('/crm/adaylar/ADY-0002', 'operasyon');
    await kullanici.click(
      await screen.findByRole('button', { name: 'Adayı silin' }, { timeout: 15_000 }),
    );
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }));
    expect(
      await pencere.findByText('Sırada bekleyen 1 e-posta gitmeyecek.', {}, { timeout: 15_000 }),
    ).toBeVisible();
    expect(pencere.getByText('2 not')).toBeVisible();
  }, 60_000);

  it('kapanacak randevuyu silineceklerin arasında saymaz, cümleyle söyler', async () => {
    const kullanici = userEvent.setup();
    const aday = crmDeposu().adaylar.find((a) => a.kod === 'ADY-0002');
    if (!aday) throw new Error('Aday yok');
    crmDeposu().randevular.push({
      aday_kodu: aday.kod,
      sahip_kodu: aday.sahip_kodu,
      tarih: '2026-11-25',
      saat: '10:00',
    });
    crmCiz('/crm/adaylar?gorunum=tablo', 'operasyon');
    await kullanici.click(
      await screen.findByRole('button', { name: `Silin: ${aday.ad}` }, { timeout: 15_000 }),
    );
    const pencere = within(await screen.findByRole('dialog', { name: 'Adayı silin' }));
    expect(
      await pencere.findByText(
        /1 randevu kapanacak.*randevu yeniden açılır/,
        {},
        { timeout: 15_000 },
      ),
    ).toBeVisible();
    expect(pencere.queryByText('1 randevu')).toBeNull();
  }, 60_000);
});
