/** Kabul cümlesi: Yazabilen kişi hızlı kaydı her ekrandan tek dokunuşla açar. */
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { isEkle, sahaDurumu, sahaSil, taslakYaz, yeniTaslak } from '@/baglanti/saha';
import { isDegistir, musteriYaz } from '@/baglanti/saha/depo';
import { CikisDugmesi } from '@/ozellik/giris/CikisDugmesi';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum } from '@/test/sahteOturum';
import { Kabuk } from './Kabuk';
import { SahaSeridi } from './SahaSeridi';

beforeAll(() => sunucu.listen({ onUnhandledFrame: 'error' }));
afterEach(() => {
  sahaSil();
  crmSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const ekleme = { name: 'Yeni müşteri kaydedin' };

describe('hızlı kaydın girişleri', () => {
  it('telefonun alt menüsünde ortada durur', async () => {
    ornekRolSec('ortak');
    matchMediaKur(320);
    yonlendiriciIleCiz(<Kabuk>içerik</Kabuk>, { oturum: ornekOturum('ortak') });
    const dugme = await screen.findByRole('link', ekleme);
    expect(dugme).toHaveAttribute('href', '/crm/hizli-kayit');
    const ogeler = [...(dugme.closest('ul')?.children ?? [])];
    expect(ogeler.indexOf(dugme.closest('li') as HTMLElement)).toBe(2);
  });

  it('yazma izni olmayan kişide yoktur', async () => {
    ornekRolSec('muhasebe');
    matchMediaKur(320);
    yonlendiriciIleCiz(<Kabuk>içerik</Kabuk>, { oturum: ornekOturum('muhasebe') });
    await screen.findByRole('button', { name: /^Daha fazla/ });
    await new Promise((coz) => setTimeout(coz, 300));
    expect(screen.queryByRole('link', ekleme)).not.toBeInTheDocument();
  });

  it('gitmeyen kayıt varsa ekran söyler ve çıkış önce sorar', async () => {
    const k = userEvent.setup();
    musteriYaz('m1', { tur: 'aday', kod: 'ADY-0001', ad: 'Örnek' });
    isDegistir(isEkle('m1', { tur: 'not', metin: 'Fiyat sordu.' }), { durum: 'hata' });
    yonlendiriciIleCiz(
      <>
        <SahaSeridi />
        <CikisDugmesi />
      </>,
      { oturum: ornekOturum('ortak') },
    );
    expect(await screen.findByText('Bir kaydınız gönderilemedi.')).toBeInTheDocument();
    await k.click(screen.getByRole('button', { name: 'Çıkış yapın' }));
    expect(
      screen.getByText('Gönderilmeyen 1 kaydınız var. Çıkış yaparsanız silinir.'),
    ).toBeInTheDocument();
    expect(sahaDurumu().isler).toHaveLength(1);
    await k.click(screen.getByRole('button', { name: 'Silin ve çıkış yapın' }));
    await waitFor(() => expect(sahaDurumu().isler).toHaveLength(0));
  });

  it('kaydedilmemiş kart varsa çıkış önce sorar', async () => {
    const k = userEvent.setup();
    taslakYaz({
      ...yeniTaslak(),
      kisiler: ['f1', 'f2'].map((foto) => ({
        kimlik: foto,
        alanlar: {},
        yuzler: { on: { foto, okuma: 'okundu', deneme: 1 } },
      })),
    });
    yonlendiriciIleCiz(<CikisDugmesi />, { oturum: ornekOturum('ortak') });
    await k.click(await screen.findByRole('button', { name: 'Çıkış yapın' }));
    expect(screen.getByText('2 kart kaydedilmedi. Çıkış yaparsanız silinir.')).toBeInTheDocument();
    await k.click(screen.getByRole('button', { name: 'Çıkış yapmayın' }));
    expect(sahaDurumu().taslak?.kisiler).toHaveLength(2);
  });
});
