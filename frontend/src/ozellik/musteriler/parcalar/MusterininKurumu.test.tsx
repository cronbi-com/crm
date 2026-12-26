/** Kabul cümlesi: Kurum ve müşteri ekranı farkını söyler. Eşleşen kayıtlar birbirini açar. */
import { screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';
import { KurumFarki, MusterininKurumu } from './MusterininKurumu';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'bypass' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('müşterinin kurumu', () => {
  it('müşteri sayfası eşleşen kurumu açar', async () => {
    ornekRolSec('sahip');
    yonlendiriciIleCiz(<MusterininKurumu kod="IST-0088" />, { oturum: ornekOturum('sahip') });
    expect(await screen.findByRole('link', { name: 'Kurumu açın' })).toHaveAttribute(
      'href',
      '/crm/kurumlar/KRM-0003',
    );
  });

  it('eşleşme yoksa müşteri sayfası bağlantı uydurmaz', async () => {
    ornekRolSec('sahip');
    let yanitlar = 0;
    sunucu.events.on('response:mocked', () => void (yanitlar += 1));
    yonlendiriciIleCiz(
      <div data-testid="kap">
        <MusterininKurumu kod="IST-0001" />
      </div>,
      { oturum: ornekOturum('sahip') },
    );
    await waitFor(() => expect(yanitlar).toBeGreaterThanOrEqual(1));
    expect(screen.getByTestId('kap')).toBeEmptyDOMElement();
    sunucu.events.removeAllListeners();
  });

  it('müşteri listesi kurum listesinden farkını söyler', async () => {
    yonlendiriciIleCiz(<KurumFarki />, { oturum: ornekOturum('sahip') });
    expect(await screen.findByText(/Burada satın alan müşteriler durur\./)).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'Satış yaptığınız bütün şirketleri görün' }),
    ).toHaveAttribute('href', '/crm/kurumlar');
  });
});
