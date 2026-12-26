/**
 * Kabul cümlesi: Kullanıcı listede birden çok kayıt seçer ve onları birlikte değiştirir.
 * Ekran kaç kaydın değiştiğini, kaçının neden değişmediğini söyler. Telefonda da seçim yapılır.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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
