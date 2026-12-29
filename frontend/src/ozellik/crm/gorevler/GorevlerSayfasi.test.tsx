/**
 * Kabul cümlesi: Satışçı "Görevlerim" sayfasında kaydı arayıp görev ekler ve görevi düzenler.
 * Kaydın son görevi bitince satır sıradaki takip görevini önerir.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { hookCiz } from '../test/hookCiz';
import GorevlerSayfasi from './GorevlerSayfasi';

const YOL = '/crm/gorevler';
const gorev = (kod: string) => crmDeposu().gorevler.find((g) => g.kod === kod);

async function ac(rol: Parameters<typeof hookCiz>[1] = 'ortak') {
  hookCiz(
    () => null,
    rol,
    YOL,
    YOL,
    undefined,
    () => <GorevlerSayfasi adresKimligi="crm-gorevler" />,
  );
  return screen.findByRole('list', { name: 'Gecikenler' }, { timeout: 5000 });
}

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('GorevlerSayfasi', () => {
  it('yeni görevde kullanıcı önce kaydı arar ve seçer, form sonra açılır', async () => {
    await ac();
    await userEvent.click(await screen.findByRole('button', { name: 'Yeni görev ekleyin' }));
    const pencere = await screen.findByRole('dialog', { name: 'Yeni görev' });
    expect(within(pencere).queryByRole('button', { name: 'Görevi ekleyin' })).toBeNull();
    const kutu = within(pencere).getByRole('combobox', { name: 'Görev hangi kayda bağlı?' });
    await userEvent.type(kutu, 'Mehmet');
    await userEvent.click(await screen.findByText('Mehmet Öztürk (Aday)'));
    expect(
      await within(pencere).findByRole('textbox', { name: /^Görev(?!in)/ }),
    ).toBeInTheDocument();
    expect(within(pencere).getByRole('button', { name: 'Görevi ekleyin' })).toBeEnabled();
  });

  it('görevi düzenler ve satır yerinde kalır', async () => {
    // Geniş ekranda düzenleme satırdadır. Telefondaki tek düğmeyi `duzenleme.test.tsx` dener.
    matchMediaKur(1280);
    const liste = await ac();
    const ad = gorev('GRV-0002')?.baslik ?? '';
    await userEvent.click(await within(liste).findByRole('button', { name: `Düzenleyin: ${ad}` }));
    const pencere = await screen.findByRole('dialog', { name: 'Görevi düzenleyin' });
    const alan = await within(pencere).findByRole('textbox', { name: /^Görev(?!in)/ });
    expect(alan).toHaveValue(ad);
    await userEvent.clear(alan);
    await userEvent.type(alan, 'Yeni fiyatı gönderin.');
    await userEvent.click(within(pencere).getByRole('button', { name: 'Görevi kaydedin' }));
    await waitFor(() => expect(gorev('GRV-0002')?.baslik).toBe('Yeni fiyatı gönderin.'));
    expect(await within(liste).findByText('Yeni fiyatı gönderin.')).toBeInTheDocument();
  });

  it('son görev bitince sıradaki takip görevini önerir', async () => {
    for (const g of crmDeposu().gorevler) {
      if (g.kod !== 'GRV-0002' && g.kayit_kodu === 'ADY-0002') g.durum = 'tamamlandi';
    }
    const liste = await ac();
    const ad = gorev('GRV-0002')?.baslik ?? '';
    const kutu = await within(liste).findByRole('checkbox', { name: new RegExp(ad) });
    await userEvent.click(kutu);
    expect(
      await within(liste).findByRole('button', { name: 'Sıradaki takip görevini ekleyin' }),
    ).toBeInTheDocument();
    expect(kutu).toBeChecked();
    expect(kutu).toHaveFocus();
  });
});
