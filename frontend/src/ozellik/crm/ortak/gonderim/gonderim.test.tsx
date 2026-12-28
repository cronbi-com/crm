/**
 * Kabul cümlesi: Ekran gönderimin sonucunu kendisi yeniler ve sonsuz sormaz.
 * Hatada nedeni, sonraki adımı ve "Yeniden gönderin" düğmesini gösterir.
 */
import { act, fireEvent, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import type { Rol } from '@/baglanti/oturum';
import { sayfaCiz } from '../../test/sayfaCiz';
import { GonderimSonucu } from './GonderimSonucu';
import { SORMA_ARALIKLARI, type Gonderim } from './useGonderimSonucu';

const YOL = '*/api/v1/crm/eposta/gonderimler/EPG-0001';
const sirada: Gonderim = {
  kod: 'EPG-0001',
  durum: 'kuyrukta',
  durum_adi: 'Gönderim sırasında',
  cumle: 'E-posta gönderim sırasında bekliyor.',
  neden: null,
  sonraki_adim: 'Bu sayfadan çıkabilirsiniz.',
  yeniden_gonderilebilir: false,
  bekliyor: true,
  alici_adresi: 'aday01@ornek.test',
  zaman: '2026-11-18T10:00:00',
};
const hatali: Gonderim = {
  ...sirada,
  durum: 'hata',
  durum_adi: 'Gönderilemedi',
  cumle: 'E-posta gönderilemedi.',
  neden: 'E-posta sunucusu e-postayı kabul etmedi.',
  sonraki_adim: 'Biraz sonra yeniden gönderin.',
  yeniden_gonderilebilir: true,
  bekliyor: false,
};
const gitti: Gonderim = {
  ...sirada,
  durum: 'gonderildi',
  durum_adi: 'Gönderildi',
  cumle: 'E-postayı gönderdik.',
  sonraki_adim: null,
  bekliyor: false,
};

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  vi.useRealTimers();
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const ciz = (gonderim: Gonderim, rol: Rol = 'ortak', gecmiste = false) => {
  ornekRolSec(rol);
  return sayfaCiz(
    () => <GonderimSonucu gonderim={gonderim} gecmiste={gecmiste} />,
    rol,
    '/crm/adaylar',
    '/crm/adaylar',
  );
};

describe('GonderimSonucu', () => {
  it('sonucu kendisi yeniler, gitmeyen e-postayı gönderildi diye yazmaz', async () => {
    let soru = 0;
    sunucu.use(http.get(YOL, () => HttpResponse.json((soru += 1) < 2 ? sirada : gitti)));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    ciz(sirada);
    expect(await screen.findByText('Gönderim sırasında')).toBeInTheDocument();
    expect(screen.queryByText(/gönderdik/)).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    expect(await screen.findByText('E-postayı gönderdik.')).toBeInTheDocument();
    const son = soru;
    await act(() => vi.advanceTimersByTimeAsync(300_000));
    expect(soru).toBe(son);
  });

  it('sonuç gelmezse sormayı bırakır ve yenileme düğmesi verir', async () => {
    let soru = 0;
    sunucu.use(
      http.get(YOL, () => {
        soru += 1;
        // Bağlantı hatası da soru sayılır. Yoksa ekran hatada sonsuz sorardı.
        return soru % 2 ? HttpResponse.json(sirada) : HttpResponse.error();
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    ciz(sirada);
    await screen.findByText('Gönderim sırasında');
    for (let i = 0; i < 40; i += 1) await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(soru).toBe(SORMA_ARALIKLARI.length);
    fireEvent.click(await screen.findByRole('button', { name: 'Sonucu yenileyin' }));
    await vi.waitFor(() => expect(soru).toBe(SORMA_ARALIKLARI.length + 1));
  });

  it('hatada nedeni ve sonraki adımı yazar, yeniden gönderince sıraya döner', async () => {
    let istek = 0;
    sunucu.use(
      http.post(`${YOL}/yeniden-gonder`, () => {
        istek += 1;
        return HttpResponse.json(sirada);
      }),
    );
    ciz(hatali);
    const dugme = await screen.findByRole('button', { name: 'Yeniden gönderin' });
    expect(screen.getByText('E-posta sunucusu e-postayı kabul etmedi.')).toBeInTheDocument();
    expect(screen.getByText('Biraz sonra yeniden gönderin.')).toBeInTheDocument();
    fireEvent.click(dugme);
    fireEvent.click(dugme);
    expect(await screen.findByText('Gönderim sırasında')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Yeniden gönderin' })).toBeNull();
    expect(istek).toBe(1);
  });

  it('kayda yazamayan kullanıcıya yeniden gönderme düğmesi vermez', async () => {
    ciz(hatali, 'muhasebe');
    expect(await screen.findByText('Gönderilemedi')).toBeInTheDocument();
    await new Promise((bitti) => setTimeout(bitti, 100));
    expect(screen.queryByRole('button', { name: 'Yeniden gönderin' })).toBeNull();
  });

  it('geçmişte biten e-postanın yalnız etiketini yazar ve sonucu sormaz', async () => {
    let soru = 0;
    sunucu.use(
      http.get(YOL, () => {
        soru += 1;
        return HttpResponse.json(gitti);
      }),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });
    ciz({ ...gitti, bekliyor: true, sonraki_adim: 'Bekleyin.' }, 'ortak', true);
    expect(await screen.findByText('Gönderildi')).toBeInTheDocument();
    expect(screen.queryByText('Bekleyin.')).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(soru).toBe(0);
  });
});
