/**
 * Kabul cümlesi: Kullanıcı listede birden çok kayıt seçer ve onları birlikte değiştirir.
 * Ekran kaç kaydın değiştiğini, kaçının neden değişmediğini söyler. Telefonda da seçim yapılır.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import AdayListesi from '../../adaylar/AdayListesi';
import TaleplerSayfasi from '../../destek/TaleplerSayfasi';
import FirsatlarSayfasi from '../../firsatlar/FirsatlarSayfasi';
import GorevlerSayfasi from '../../gorevler/GorevlerSayfasi';
import KisiListesi from '../../kisiler/KisiListesi';
import KurumListesi from '../../kurumlar/KurumListesi';
import { topluIslemler } from './islemler';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
  localStorage.clear();
  vi.unstubAllGlobals();
});
afterAll(() => sunucu.close());

function adaylariAc(genislik: number, rol: 'sahip' | 'ortak' | 'muhasebe' = 'sahip', yol = '') {
  matchMediaKur(genislik);
  ornekRolSec(rol);
  return yonlendiriciIleCiz(<AdayListesi adresKimligi="crm-adaylar" />, {
    oturum: ornekOturum(rol),
    yol: `/crm/adaylar${yol}`,
  });
}

/** Ekrandaki ilk kayıtları seçer. */
async function kayitSec(sayi: number) {
  const kutular = await screen.findAllByRole('checkbox', { name: /^Seçin: / });
  for (const kutu of kutular.slice(0, sayi)) await userEvent.click(kutu);
}

async function secenekSec(kutu: string, secenek: string) {
  await userEvent.click(await screen.findByRole('combobox', { name: kutu }));
  await userEvent.click(await screen.findByTitle(secenek));
}

describe('toplu işlem', () => {
  it('tabloda seçilen adayları devreder ve sonucu söyler', async () => {
    adaylariAc(1440);
    await kayitSec(2);
    expect(screen.getByText('2 aday seçtiniz.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Devredin' }));
    const pencere = await screen.findByRole('dialog', { name: 'Adayları devredin' });
    expect(within(pencere).getByText(/Bu işlem 2 adayı değiştirir/)).toBeInTheDocument();
    const uygula = within(pencere).getByRole('button', { name: '2 adayı devredin' });
    expect(uygula).toBeDisabled();
    await userEvent.click(within(pencere).getByRole('combobox', { name: 'Yeni temsilci' }));
    const secenek = await waitFor(() => {
      const bulunan = document.querySelectorAll<HTMLElement>('.ant-select-item-option')[1];
      if (!bulunan) throw new Error('Temsilci seçenekleri gelmedi.');
      return bulunan;
    });
    await userEvent.click(secenek);
    await userEvent.click(uygula);
    const sonuc = await screen.findByRole('region', { name: 'Toplu işlemin sonucu' });
    expect(sonuc).toHaveTextContent(/adayı devrettiniz\. Yeni temsilci: /);
    expect(screen.queryByText(/aday seçtiniz/)).toBeNull();
    await userEvent.click(within(sonuc).getByRole('button', { name: 'Sonucu kapatın' }));
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Toplu işlemin sonucu' })).toBeNull(),
    );
  });

  const devirPenceresi = async () => {
    adaylariAc(1440);
    await kayitSec(2);
    await userEvent.click(screen.getByRole('button', { name: 'Devredin' }));
    return screen.findByRole('dialog', { name: 'Adayları devredin' });
  };

  it('işlem sürerken pencere kapanmaz ve devrin geri alınmadığını açık yazar', async () => {
    let birak: () => void = () => undefined;
    const bekle = new Promise<void>((coz) => {
      birak = coz;
    });
    sunucu.use(
      http.post('*/api/v1/crm/toplu-islemler', async () => {
        await bekle;
        return undefined;
      }),
    );
    const pencere = await devirPenceresi();
    expect(
      within(pencere).getByText(
        'Bu işlem 2 adayı değiştirir. Bu işlemi geri alamazsınız. Yanlış kişiyi seçerseniz kayıtları yeniden devretmeniz gerekir.',
      ),
    ).toBeInTheDocument();
    const vazgec = within(pencere).getByRole('button', { name: 'Vazgeçin' });
    const kapat = within(pencere).getByRole('button', { name: 'Pencereyi kapatın' });
    expect(vazgec).toBeEnabled();
    await userEvent.click(within(pencere).getByRole('combobox', { name: 'Yeni temsilci' }));
    await waitFor(() =>
      expect(document.querySelectorAll('.ant-select-item-option').length).toBeGreaterThan(1),
    );
    await userEvent.click(
      document.querySelectorAll<HTMLElement>('.ant-select-item-option')[1] as HTMLElement,
    );
    await userEvent.click(within(pencere).getByRole('button', { name: /2 adayı devredin/ }));
    await waitFor(() => expect(vazgec).toBeDisabled());
    expect(kapat).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    await userEvent.click(document.querySelector<HTMLElement>('.ant-modal-wrap') as HTMLElement);
    expect(screen.getByRole('dialog', { name: 'Adayları devredin' }).className).not.toMatch(
      /leave/,
    );
    birak();
    expect(await screen.findByRole('region', { name: 'Toplu işlemin sonucu' })).toHaveTextContent(
      /devrettiniz/,
    );
  });

  it('temsilci listesi yüklenirken bekletir, açılmazsa nedenini ve yeniden denemeyi verir', async () => {
    let birak: () => void = () => undefined;
    const bekle = new Promise<void>((coz) => {
      birak = coz;
    });
    let bozuk = true;
    sunucu.use(
      http.get('*/api/v1/crm/sorumlular', async () => {
        if (!bozuk) return undefined;
        await bekle;
        return HttpResponse.json({ kod: 'hata', mesaj: 'Sunucu şu an meşgul.' }, { status: 503 });
      }),
    );
    const pencere = await devirPenceresi();
    expect(await within(pencere).findByText('Temsilci listesi yükleniyor.')).toBeInTheDocument();
    const kutu = within(pencere).getByRole('combobox', { name: 'Yeni temsilci' });
    expect(kutu).toBeDisabled();
    birak();
    expect(await within(pencere).findByRole('alert')).toHaveTextContent(
      'Temsilci listesi açılmadı. Sunucu şu an meşgul.',
    );
    bozuk = false;
    await userEvent.click(within(pencere).getByRole('button', { name: 'Yeniden deneyin' }));
    await waitFor(() => expect(kutu).toBeEnabled());
    expect(within(pencere).queryByRole('alert')).toBeNull();
  });

  it('durum listesi yüklenirken bekletir, açılmazsa yeniden denemeyi verir', async () => {
    let birak: () => void = () => undefined;
    const bekle = new Promise<void>((coz) => {
      birak = coz;
    });
    let bozuk = true;
    sunucu.use(
      http.get('*/api/v1/crm/durum-gruplari', async () => {
        if (!bozuk) return undefined;
        await bekle;
        return HttpResponse.json({ kod: 'hata', mesaj: 'Sunucu şu an meşgul.' }, { status: 503 });
      }),
    );
    adaylariAc(1440);
    await kayitSec(1);
    await userEvent.click(screen.getByRole('button', { name: 'Durum seçin' }));
    const pencere = await screen.findByRole('dialog', { name: 'Adayların durumunu değiştirin' });
    expect(await within(pencere).findByText('Durum listesi yükleniyor.')).toBeInTheDocument();
    const kutu = within(pencere).getByRole('combobox', { name: 'Durum grubu' });
    expect(kutu).toBeDisabled();
    birak();
    expect(await within(pencere).findByRole('alert')).toHaveTextContent(
      'Durum listesi açılmadı. Sunucu şu an meşgul.',
    );
    bozuk = false;
    await userEvent.click(within(pencere).getByRole('button', { name: 'Yeniden deneyin' }));
    await waitFor(() => expect(kutu).toBeEnabled());
    expect(within(pencere).queryByRole('alert')).toBeNull();
  });

  const temsilciSec = async (pencere: HTMLElement) => {
    await userEvent.click(within(pencere).getByRole('combobox', { name: 'Yeni temsilci' }));
    await waitFor(() =>
      expect(document.querySelectorAll('.ant-select-item-option').length).toBeGreaterThan(1),
    );
    await userEvent.click(
      document.querySelectorAll<HTMLElement>('.ant-select-item-option')[1] as HTMLElement,
    );
  };

  it('yanıt gelmezse sonucu bilmediğini söyler, aynı işi yeniden yaptırmaz', async () => {
    sunucu.use(http.post('*/api/v1/crm/toplu-islemler', () => HttpResponse.error()));
    const pencere = await devirPenceresi();
    await temsilciSec(pencere);
    await userEvent.click(within(pencere).getByRole('button', { name: /2 adayı devredin/ }));
    expect(await within(pencere).findByRole('alert')).toHaveTextContent(
      'Yanıt gelmedi. İşlem yapılmış olabilir. Listeyi yenileyip kayıtlara bakın.',
    );
    expect(within(pencere).queryByRole('button', { name: /2 adayı devredin/ })).toBeNull();
    await userEvent.click(within(pencere).getByRole('button', { name: 'Listeyi yenileyin' }));
    await waitFor(() => expect(screen.queryByText('2 aday seçtiniz.')).toBeNull());
  });

  it('gönderilirken pencerenin bütün alanları kapalıdır', async () => {
    let birak: () => void = () => undefined;
    const bekle = new Promise<void>((coz) => {
      birak = coz;
    });
    sunucu.use(
      http.post('*/api/v1/crm/toplu-islemler', async () => {
        await bekle;
        return undefined;
      }),
    );
    matchMediaKur(1440);
    yonlendiriciIleCiz(<FirsatlarSayfasi adresKimligi="crm-firsatlar" />, {
      oturum: ornekOturum('sahip'),
      yol: '/crm/firsatlar?gorunum=tablo',
    });
    await kayitSec(1);
    await userEvent.click(screen.getByRole('button', { name: 'Aşama seçin' }));
    await secenekSec('Yeni aşama', 'Kaybedildi');
    await secenekSec('Kayıp nedeni', 'Fiyat yüksek geldi');
    await userEvent.click(screen.getByRole('button', { name: '1 fırsatın aşamasını değiştirin' }));
    for (const ad of ['Yeni aşama', 'Kayıp nedeni'])
      await waitFor(() => expect(screen.getByRole('combobox', { name: ad })).toBeDisabled());
    birak();
    expect(await screen.findByRole('region', { name: 'Toplu işlemin sonucu' })).toBeInTheDocument();
  });

  it('süren işin durumu okunamazsa söyler ve yeniden dener', async () => {
    const SUREN = {
      kod: 'TOPLU-1',
      kayit_turu: 'aday',
      islem: 'devret',
      durum: 'suruyor',
      toplam: 300,
      islenen: 100,
      yapilan: 100,
      degismeyen: 0,
      nedenler: [],
      degismeyenler: [],
      hedef: 'Örnek Temsilci',
    };
    let bozuk = true;
    sunucu.use(
      http.get('*/api/v1/crm/toplu-islemler', () => HttpResponse.json({ islemler: [SUREN] })),
      http.get('*/api/v1/crm/toplu-islemler/:kod', () =>
        bozuk
          ? HttpResponse.json({ kod: 'hata', mesaj: 'Olmadı.' }, { status: 503 })
          : HttpResponse.json({ ...SUREN, islenen: 200 }),
      ),
    );
    adaylariAc(1440);
    const sonuc = await screen.findByRole('region', { name: 'Toplu işlemin sonucu' });
    expect(await within(sonuc).findByRole('alert')).toHaveTextContent(
      'Son durum okunamadı. En son 300 kayıttan 100 tanesi tamamdı.',
    );
    bozuk = false;
    await userEvent.click(within(sonuc).getByRole('button', { name: 'Yeniden deneyin' }));
    expect(
      await within(sonuc).findByText('Toplu işlem sürüyor. 300 kayıttan 200 tanesi tamam.'),
    ).toBeInTheDocument();
    expect(within(sonuc).queryByRole('alert')).toBeNull();
  });

  it('iş başlayınca odak sonuç kutusuna geçer', async () => {
    const pencere = await devirPenceresi();
    await temsilciSec(pencere);
    await userEvent.click(within(pencere).getByRole('button', { name: /2 adayı devredin/ }));
    const sonuc = await screen.findByRole('region', { name: 'Toplu işlemin sonucu' });
    // jsdom kapanma hareketini bitirmez. Hareketin bittiği elle bildirilir.
    await waitFor(() => {
      const kapanan = document.querySelector('.ant-modal');
      if (kapanan) fireEvent(kapanan, new Event('webkitAnimationEnd', { bubbles: true }));
      expect(sonuc).toHaveFocus();
    });
  });

  it('listeye uyan bütün adayların durumunu değiştirir', async () => {
    const donusen = crmDeposu().adaylar.find((a) => a.sahip_kodu.startsWith('istoc-'));
    if (donusen) donusen.durum = 'donustu';
    adaylariAc(1440);
    await kayitSec(1);
    await userEvent.click(screen.getByRole('button', { name: /adayın hepsini seçin$/ }));
    const toplam = crmDeposu().adaylar.filter((a) => a.sahip_kodu.startsWith('istoc-')).length;
    expect(screen.getByText(`${String(toplam)} aday seçtiniz.`)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Durum seçin' }));
    await secenekSec('Durum grubu', 'Arama');
    await secenekSec('Yeni durum', 'Açmadı');
    await userEvent.click(
      screen.getByRole('button', { name: `${String(toplam)} adayın durumunu değiştirin` }),
    );
    const sonuc = await screen.findByRole('region', { name: 'Toplu işlemin sonucu' });
    expect(sonuc).toHaveTextContent('Yeni durum: Arama: Açmadı.');
    // Fırsata dönüşen aday değişmez. Nedeni ve kaydın bağlantısı yazar.
    await userEvent.click(within(sonuc).getByRole('button', { name: /^Değişmeyen kayıtları gös/ }));
    expect(within(sonuc).getAllByRole('link').length).toBeGreaterThan(0);
  });

  it('telefonda seçim düğmeyle açılır, düğme kapanınca seçim boşalır', async () => {
    adaylariAc(390);
    await screen.findByRole('list', { name: 'Adaylar' });
    expect(screen.queryByRole('checkbox', { name: /^Seçin: / })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Listeyi ayarlayın' }));
    await userEvent.click(screen.getByRole('button', { name: 'Kayıt seçin' }));
    await kayitSec(1);
    expect(screen.getByText('1 aday seçtiniz.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Seçimi bitirin' }));
    expect(screen.queryByRole('checkbox', { name: /^Seçin: / })).toBeNull();
    expect(screen.queryByText('1 aday seçtiniz.')).toBeNull();
  });

  it('temsilci devir düğmesini görmez, yazamayan kullanıcı kutu görmez', async () => {
    const ekran = adaylariAc(1440, 'ortak');
    await kayitSec(1);
    expect(screen.getByRole('button', { name: 'Durum seçin' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Devredin' })).toBeNull();
    ekran.unmount();
    adaylariAc(1440, 'muhasebe');
    await screen.findByRole('table');
    expect(screen.queryByRole('checkbox', { name: /^Seçin: / })).toBeNull();
  });

  it('fırsatların aşamasını birlikte değiştirir, kayıpta nedeni sorar', async () => {
    matchMediaKur(1440);
    yonlendiriciIleCiz(<FirsatlarSayfasi adresKimligi="crm-firsatlar" />, {
      oturum: ornekOturum('sahip'),
      yol: '/crm/firsatlar?gorunum=tablo',
    });
    await kayitSec(1);
    await userEvent.click(screen.getByRole('button', { name: 'Aşama seçin' }));
    await secenekSec('Yeni aşama', 'Kaybedildi');
    const uygula = screen.getByRole('button', { name: '1 fırsatın aşamasını değiştirin' });
    expect(uygula).toBeDisabled();
    await secenekSec('Kayıp nedeni', 'Fiyat yüksek geldi');
    await waitFor(() => expect(uygula).toBeEnabled());
    await userEvent.click(uygula);
    expect(await screen.findByRole('region', { name: 'Toplu işlemin sonucu' })).toHaveTextContent(
      '1 fırsatın aşamasını değiştirdiniz.',
    );
  });

  const talepleriAc = (rol: 'sahip' | 'ortak') => {
    matchMediaKur(1440);
    ornekRolSec(rol);
    return yonlendiriciIleCiz(<TaleplerSayfasi adresKimligi="crm-destek" />, {
      oturum: ornekOturum(rol),
      yol: '/crm/destek?gorunum=tablo',
    });
  };

  it('taleplerin sorumlusunu birlikte değiştirir', async () => {
    talepleriAc('sahip');
    await kayitSec(2);
    expect(screen.getByText('2 talep seçtiniz.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sorumlu seçin' }));
    const pencere = await screen.findByRole('dialog', {
      name: 'Taleplerin sorumlusunu değiştirin',
    });
    expect(within(pencere).getByText(/Bu işlem 2 talebi değiştirir/)).toBeInTheDocument();
    const uygula = within(pencere).getByRole('button', {
      name: '2 talebin sorumlusunu değiştirin',
    });
    expect(uygula).toBeDisabled();
    await secenekSec('Yeni sorumlu', 'Seda Özdemir');
    await userEvent.click(uygula);
    expect(await screen.findByRole('region', { name: 'Toplu işlemin sonucu' })).toHaveTextContent(
      /talebin sorumlusunu değiştirdiniz\. Yeni sorumlu: Seda Özdemir\./,
    );
  });

  it('talep atayamayan kullanıcı seçim kutusu görmez', async () => {
    talepleriAc('ortak');
    await screen.findByRole('table');
    expect(screen.queryByRole('checkbox', { name: /^Seçin: / })).toBeNull();
  });

  it.each([
    ['fırsat', <FirsatlarSayfasi key="f" adresKimligi="crm-firsatlar" />, '/crm/firsatlar'],
    ['kişi', <KisiListesi key="k" adresKimligi="crm-kisiler" />, '/crm/kisiler'],
    ['kurum', <KurumListesi key="u" adresKimligi="crm-kurumlar" />, '/crm/kurumlar'],
    ['görev', <GorevlerSayfasi key="g" adresKimligi="crm-gorevler" />, '/crm/gorevler'],
  ])('tabloda seçilen %s devredilir', async (ad, sayfa, yol) => {
    matchMediaKur(1440);
    yonlendiriciIleCiz(sayfa, { oturum: ornekOturum('sahip'), yol: `${yol}?gorunum=tablo` });
    await kayitSec(1);
    expect(screen.getByText(`1 ${ad} seçtiniz.`)).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Devredin' }));
    const pencere = await screen.findByRole('dialog');
    await userEvent.click(within(pencere).getByRole('combobox', { name: 'Yeni temsilci' }));
    await waitFor(() =>
      expect(document.querySelectorAll('.ant-select-item-option').length).toBeGreaterThan(1),
    );
    const secenekler = document.querySelectorAll<HTMLElement>('.ant-select-item-option');
    await userEvent.click(secenekler[1] as HTMLElement);
    await userEvent.click(within(pencere).getByRole('button', { name: /^1 .+ devredin$/ }));
    expect(await screen.findByRole('region', { name: 'Toplu işlemin sonucu' })).toHaveTextContent(
      /devrettiniz|değişmedi/,
    );
  });

  it('görevlerin gününü değiştirir ve görevleri bitirir', async () => {
    matchMediaKur(1440);
    yonlendiriciIleCiz(<GorevlerSayfasi adresKimligi="crm-gorevler" />, {
      oturum: ornekOturum('ortak'),
      yol: '/crm/gorevler?gorunum=tablo',
    });
    ornekRolSec('ortak');
    await kayitSec(2);
    // Satış temsilcisi görevi bitirir ve gününü değiştirir. Devredemez.
    expect(screen.queryByRole('button', { name: 'Devredin' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Günü değiştirin' }));
    const gunPenceresi = await screen.findByRole('dialog', {
      name: 'Görevlerin gününü değiştirin',
    });
    expect(
      within(gunPenceresi).getByRole('button', { name: '2 görevin gününü değiştirin' }),
    ).toBeDisabled();
    expect(within(gunPenceresi).getByLabelText('Yeni gün')).toBeInTheDocument();
    await userEvent.click(within(gunPenceresi).getByRole('button', { name: 'Vazgeçin' }));
    await userEvent.click(screen.getByRole('button', { name: 'Tamamlayın' }));
    await userEvent.click(await screen.findByRole('button', { name: '2 görevi tamamlayın' }));
    expect(await screen.findByRole('region', { name: 'Toplu işlemin sonucu' })).toHaveTextContent(
      '2 görevi tamamladınız.',
    );
  });

  it('müşteri desteği adayın durumunu ve görevi değiştirir, devredemez ve fırsata dokunamaz', () => {
    const destek = { yazabilir: true, firsatYazabilir: false, sorumluAtayabilir: false };
    expect(topluIslemler('aday', destek)).toEqual(['durum']);
    expect(topluIslemler('gorev', destek)).toEqual(['tamamla', 'gun']);
    // Talebi atamak bu rolün işidir.
    expect(topluIslemler('talep', destek)).toEqual(['devret']);
    for (const tur of ['firsat', 'kisi', 'kurum'] as const)
      expect(topluIslemler(tur, destek)).toEqual([]);
  });

  it('satış temsilcisi kişi listesinde seçim kutusu görmez', async () => {
    matchMediaKur(1440);
    ornekRolSec('ortak');
    yonlendiriciIleCiz(<KisiListesi adresKimligi="crm-kisiler" />, {
      oturum: ornekOturum('ortak'),
      yol: '/crm/kisiler?gorunum=tablo',
    });
    await screen.findByRole('table');
    expect(screen.queryByRole('checkbox', { name: /^Seçin: / })).toBeNull();
  });
});
