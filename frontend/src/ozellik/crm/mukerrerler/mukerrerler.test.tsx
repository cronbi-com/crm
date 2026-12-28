/**
 * Kabul cümlesi: Kullanıcı aynı adlı iki kaydı kodu, kurumu ve telefonuyla ayırt eder.
 * Kalacak kaydı ve bilgiyi kendisi seçer. Kaybolacak bilgiyi onaydan önce okur.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import MukerrerlerSayfasi from './MukerrerlerSayfasi';

const adaylar = () => crmDeposu().adaylar;
const aday = (kod: string) => adaylar().find((a) => a.kod === kod);

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
beforeEach(() => {
  const [ornek] = adaylar();
  if (!ornek) throw new Error('örnek aday yok');
  const ortak = { ...ornek, ozel: {}, ad: 'Onur Ege', eposta: 'onur@ornek.test' };
  adaylar().push(
    { ...ortak, kod: 'ADY-0701', kurum_adi: 'Ege Kuruyemiş', telefon: '+90 555 700 10 20' },
    { ...ortak, kod: 'ADY-0702', kurum_adi: 'Ege Gıda', telefon: '+90 555 700 30 40' },
  );
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
  vi.unstubAllGlobals();
});
afterAll(() => sunucu.close());

function ac(rol: 'sahip' | 'ortak' | 'operasyon' = 'ortak') {
  matchMediaKur(1440);
  ornekRolSec(rol);
  return yonlendiriciIleCiz(<MukerrerlerSayfasi adresKimligi="crm-mukerrerler" />, {
    oturum: ornekOturum(rol),
    yol: '/crm/mukerrerler',
  });
}
async function karsilastir() {
  await userEvent.click(
    await screen.findByRole('button', { name: 'ADY-0701 ile karşılaştırın: ADY-0702' }),
  );
  return screen.findByRole('dialog');
}
const devam = (pencere: HTMLElement) =>
  userEvent.click(within(pencere).getByRole('button', { name: 'Devam edin' }));

describe('mükerrer kayıtlar', () => {
  it('seçilen bilgi kalır, kaybolacak bilgi ve silinecek kayıt onaydan önce yazar', async () => {
    ac();
    const pencere = await karsilastir();
    const kurum = await within(pencere).findByRole('radiogroup', { name: /^Kurum/ });
    expect(kurum).toHaveAccessibleName('Kurum Farklı');
    await userEvent.click(within(kurum).getByRole('radio', { name: /Ege Gıda/ }));
    await devam(pencere);
    expect(
      within(pencere).getByText(/Sistem “Onur Ege, ADY-0702” kaydını siler/),
    ).toBeInTheDocument();
    expect(within(pencere).getByText('Kurum: Ege Kuruyemiş (ADY-0701)')).toBeInTheDocument();
    expect(within(pencere).getByText('Telefon: +90 555 700 30 40 (ADY-0702)')).toBeInTheDocument();
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    expect(await screen.findByText('Kayıtları birleştirdiniz.')).toBeInTheDocument();
    expect(aday('ADY-0702')).toBeUndefined();
    expect(aday('ADY-0701')).toMatchObject({
      kurum_adi: 'Ege Gıda',
      telefon: '+90 555 700 10 20',
    });
  });

  it('çelişmeyen bölgeyi sormaz, kaybolacak diye yazmaz, ikisini de saklar', async () => {
    Object.assign(aday('ADY-0701') ?? {}, { sehir: 'İstanbul', ilce: null, is_merkezi: 'HESKOOP' });
    Object.assign(aday('ADY-0702') ?? {}, {
      sehir: 'İstanbul',
      ilce: 'Bağcılar',
      is_merkezi: null,
    });
    ac();
    const pencere = await karsilastir();
    expect(await within(pencere).findByText('İstanbul, Bağcılar, HESKOOP')).toBeInTheDocument();
    expect(within(pencere).queryByRole('radiogroup', { name: /^Bölge/ })).toBeNull();
    await devam(pencere);
    expect(within(pencere).queryByText(/^Bölge: /)).toBeNull();
    // Son onay kalan kaydın bölgesini de yazar.
    expect(within(pencere).getByText('İstanbul, Bağcılar, HESKOOP')).toBeInTheDocument();
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    expect(await screen.findByText('Kayıtları birleştirdiniz.')).toBeInTheDocument();
    expect(aday('ADY-0701')).toMatchObject({
      sehir: 'İstanbul',
      ilce: 'Bağcılar',
      is_merkezi: 'HESKOOP',
    });
  });

  it('şehir aynıysa kaybolacak bilgide yalnız ilçe yazar', async () => {
    const yer = { sehir: 'İstanbul', is_merkezi: null };
    Object.assign(aday('ADY-0701') ?? {}, { ...yer, ilce: 'Bağcılar' });
    Object.assign(aday('ADY-0702') ?? {}, { ...yer, ilce: 'Şişli' });
    ac();
    const pencere = await karsilastir();
    expect(await within(pencere).findByRole('radiogroup', { name: /^Bölge/ })).toBeInTheDocument();
    await devam(pencere);
    expect(within(pencere).getByText('Bölge: Şişli (ADY-0702)')).toBeInTheDocument();
  });

  it('kalacak kaydı kullanıcı seçer, seçim öteki bilgileri de değiştirir', async () => {
    ac();
    const pencere = await karsilastir();
    await userEvent.click(
      await within(pencere).findByRole('radio', { name: /Onur Ege, ADY-0702/ }),
    );
    expect(within(pencere).getByRole('radio', { name: /700 30 40/ })).toBeChecked();
    await devam(pencere);
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    await waitFor(() => expect(aday('ADY-0701')).toBeUndefined());
    expect(aday('ADY-0702')?.kurum_adi).toBe('Ege Gıda');
  });

  it('kayıt bu arada değiştiyse söyler ve seçime döner', async () => {
    ac();
    const pencere = await karsilastir();
    await within(pencere).findByRole('radiogroup', { name: /^Kurum/ });
    const degisen = aday('ADY-0702');
    if (degisen) Object.assign(degisen, { surum: '9', kurum_adi: 'Ege Toptan' });
    await devam(pencere);
    await userEvent.click(within(pencere).getByRole('button', { name: 'Kayıtları birleştirin' }));
    expect(await within(pencere).findByRole('alert')).toHaveTextContent('değişti');
    expect(await within(pencere).findByRole('radio', { name: /Ege Toptan/ })).toBeInTheDocument();
    expect(aday('ADY-0702')).toBeDefined();
  });

  it('dönüşen aday kalır, ikisi de dönüştüyse birleşme kapalıdır', async () => {
    const [bir, iki] = [aday('ADY-0701'), aday('ADY-0702')];
    if (!bir || !iki) throw new Error('aday yok');
    iki.durum = 'donustu';
    const cizim = ac();
    let pencere = await karsilastir();
    expect(await within(pencere).findByRole('radio', { name: /Onur Ege, ADY-0702/ })).toBeChecked();
    expect(within(pencere).getByText(/Fırsata dönüşen aday silinmez/)).toBeInTheDocument();
    cizim.unmount();
    bir.durum = 'donustu';
    ac();
    pencere = await karsilastir();
    expect(await within(pencere).findByText(/Bu iki aday birleşmez/)).toBeInTheDocument();
    expect(within(pencere).getByRole('button', { name: 'Devam edin' })).toBeDisabled();
  });

  it('operasyon grupları görür, karşılaştırma düğmesini görmez', async () => {
    ac('operasyon');
    expect(await screen.findByText('Onur Ege, ADY-0701')).toBeInTheDocument();
    expect(await screen.findByText(/Kayıtları birleştiremezsiniz/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /karşılaştırın/ })).not.toBeInTheDocument();
  });
});
