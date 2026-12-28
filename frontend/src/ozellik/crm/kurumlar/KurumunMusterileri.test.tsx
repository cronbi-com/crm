/** Kabul cümlesi: Kurum ve müşteri ekranı farkını söyler. Eşleşen kayıtlar birbirini açar. */
import { screen, waitFor } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';
import { KurumunMusterileri, MusteriFarki } from './KurumunMusterileri';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'bypass' }));
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

describe('kurumun müşteri kayıtları', () => {
  it('kurum sayfası eşleşen müşterileri açar', async () => {
    ornekRolSec('sahip');
    yonlendiriciIleCiz(<KurumunMusterileri kod="KRM-0003" />, { oturum: ornekOturum('sahip') });
    const baglanti = await screen.findByRole('link', {
      name: 'Yıldız Tekstil müşterisini açın, IST-0088',
    });
    expect(baglanti).toHaveAttribute('href', '/musteriler/IST-0088');
    expect(screen.getByRole('heading', { name: 'Müşteri kaydı' })).toBeVisible();
  });

  it('eşleşme yoksa kurum sayfası bağlantı uydurmaz', async () => {
    ornekRolSec('sahip');
    let yanitlar = 0;
    sunucu.events.on('response:mocked', () => void (yanitlar += 1));
    yonlendiriciIleCiz(
      <div data-testid="kap">
        <KurumunMusterileri kod="KRM-0001" />
      </div>,
      { oturum: ornekOturum('sahip') },
    );
    await waitFor(() => expect(yanitlar).toBeGreaterThanOrEqual(1));
    expect(screen.getByTestId('kap')).toBeEmptyDOMElement();
    sunucu.events.removeAllListeners();
  });

  it('kurum listesi müşteri listesinden farkını söyler', async () => {
    yonlendiriciIleCiz(<MusteriFarki />, { oturum: ornekOturum('sahip') });
    expect(await screen.findByText(/Şirket henüz satın almamış olabilir\./)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Satın alan müşterileri görün' })).toHaveAttribute(
      'href',
      '/musteriler',
    );
  });
});
