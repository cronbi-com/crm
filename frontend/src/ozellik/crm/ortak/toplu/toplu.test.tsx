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
});
