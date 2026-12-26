/**
 * Kabul cümlesi: Yönetim ekibi raporu döneme ve temsilciye göre süzer. Seçim adreste kalır.
 * Temsilcinin sayısına basınca o sayının kayıtları açılır. Ortak yalnız kendi satırını görür.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';
import RaporSayfasi from './RaporSayfasi';

const ciz = (rol: 'sahip' | 'ortak', yol = '/crm/raporlar') => {
  ornekRolSec(rol);
  return yonlendiriciIleCiz(<RaporSayfasi adresKimligi="crm-raporlar" />, {
    oturum: ornekOturum(rol),
    yol,
  });
};
const isler = () => screen.findByRole('region', { name: 'Temsilcilerin işleri' });

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('Satış raporu sayfası', () => {
  it('sayıya basınca o sayının kayıtları kendi sayfalarına bağlanır', async () => {
    const kullanici = userEvent.setup();
    ciz('sahip');
    const dugme = (await within(await isler()).findAllByRole('button', { name: /, Arama: / }))[0];
    const sayi = Number(/: (\d+)\./.exec(dugme?.getAttribute('aria-label') ?? '')?.[1]);
    expect(sayi).toBeGreaterThan(0);
    await kullanici.click(dugme as HTMLElement);
    const pencere = await screen.findByRole('dialog');
    await waitFor(() => expect(within(pencere).getAllByRole('listitem')).toHaveLength(sayi));
    for (const baglanti of within(pencere).getAllByRole('link')) {
      expect(baglanti.getAttribute('href')).toMatch(
        /^\/crm\/(adaylar|firsatlar|kisiler|kurumlar)\//,
      );
    }
  });

  it('adresteki dönem okunur, hangi günlerin sayıldığı cümleyle yazar', async () => {
    ciz('sahip', '/crm/raporlar?donem=bu-ay');
    expect(
      await screen.findByText(/^Rapor 1 Kasım 2026 .*30 Kasım 2026 .*kadardır\./),
    ).toBeInTheDocument();
  });

  it('kendi tarihlerinde gün eksikse ne yapılacağı söylenir', async () => {
    ciz('sahip', '/crm/raporlar?donem=aralik');
    expect(
      await screen.findByText('İlk günü ve son günü seçin. Rapor sonra değişir.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('İlk gün')).toBeInTheDocument();
  });

  it('seçilen temsilcinin özeti onun adına konuşur', async () => {
    ciz('sahip', '/crm/raporlar?sorumlu=istoc-cozum-05');
    expect(await screen.findByText('Temsilcinin 4 açık fırsatı var.')).toBeInTheDocument();
  });

  it('ortak yalnız kendi satırını görür, temsilci seçimi görmez', async () => {
    ciz('ortak');
    const bolum = await isler();
    await within(bolum).findAllByRole('button', { name: /, Arama: / });
    expect(screen.queryByLabelText('Satış temsilcisi')).toBeNull();
    expect(within(bolum).queryByText(/temsilcinin bu dönemde işi yok/)).toBeNull();
  });
});
