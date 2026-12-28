/** Kabul cümlesi: Yazabilen kişi hızlı kaydı her ekrandan tek dokunuşla açar. */
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { crmSifirla } from '@/baglanti/api/mock/crm';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { OTURUM_SORGU_ANAHTARI, OturumPortuSaglayici, useOturum } from '@/baglanti/oturum';
import {
  isEkle,
  kisiTaslagiYaz,
  sahaDurumu,
  sahaSil,
  taslakYaz,
  useSaha,
  useSahaEsitleme,
  yeniTaslak,
} from '@/baglanti/saha';
import { isDegistir, musteriYaz } from '@/baglanti/saha/depo';
import { CikisDugmesi } from '@/ozellik/giris/CikisDugmesi';
import { testSorguIstemcisi, yonlendiriciIleCiz } from '@/test/cizim';
import { matchMediaKur } from '@/test/matchMediaTaklidi';
import { ornekOturum, sahteOturumPortu } from '@/test/sahteOturum';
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

  it('yalnız yazılı duran bilgi varsa da çıkış önce sorar', async () => {
    const k = userEvent.setup();
    taslakYaz({ ...yeniTaslak(), telefon: '+90 555 010 20 30' });
    kisiTaslagiYaz('aday:ADY-0001:yeni', {
      zaman: Date.now(),
      istek: { kimlik: 'istek-kimligi-1' },
      taslak: {
        ...yeniTaslak(),
        kisiler: [{ kimlik: 'k1', yuzler: {}, alanlar: { ad: 'Deniz Örnek' } }],
      },
    });
    yonlendiriciIleCiz(<CikisDugmesi />, { oturum: ornekOturum('ortak') });
    await k.click(await screen.findByRole('button', { name: 'Çıkış yapın' }));
    expect(
      screen.getByText('Yarım kalan 2 kaydınız var. Çıkış yaparsanız silinir.'),
    ).toBeInTheDocument();
    expect(sahaDurumu().taslak?.telefon).toBe('+90 555 010 20 30');
    await k.click(screen.getByRole('button', { name: 'Silin ve çıkış yapın' }));
    await waitFor(() => expect(sahaDurumu().taslak).toBeNull());
    expect(sahaDurumu().kisiTaslaklari ?? {}).toEqual({});
  });

  it('boş taslak ve kaydı biten müşteri çıkışı durdurmaz', async () => {
    const k = userEvent.setup();
    taslakYaz({ ...yeniTaslak(), adim: 'not', telefon: '+90 555 010 20 30' });
    yonlendiriciIleCiz(<CikisDugmesi />, { oturum: ornekOturum('ortak') });
    await k.click(await screen.findByRole('button', { name: 'Çıkış yapın' }));
    await waitFor(() => expect(sahaDurumu().taslak).toBeNull());
  });

  it('aynı sekmede başka kişi girince öncekinin yazdığı hiç çizilmez', async () => {
    const cizilen: string[] = [];
    function Izleyici({ kim }: { kim: string }) {
      cizilen.push(`${kim}:${useSaha().taslak?.telefon ?? ''}`);
      return <p>{kim}</p>;
    }
    function Kapi() {
      const { oturum } = useOturum();
      const hazir = useSahaEsitleme();
      return oturum && hazir ? <Izleyici kim={oturum.kullanici.eposta} /> : null;
    }
    const istemci = testSorguIstemcisi();
    const kisi = (eposta: string) => ({
      ...ornekOturum('ortak'),
      kullanici: { ad: 'Deneme Kişi', eposta },
    });
    istemci.setQueryData(OTURUM_SORGU_ANAHTARI, kisi('bir@ornek.com'));
    render(
      <QueryClientProvider client={istemci}>
        <Kapi />
      </QueryClientProvider>,
    );
    await screen.findByText('bir@ornek.com');
    act(() => taslakYaz({ ...yeniTaslak(), telefon: '+90 555 010 20 30' }));
    expect(cizilen).toContain('bir@ornek.com:+90 555 010 20 30');
    act(() => {
      istemci.setQueryData(OTURUM_SORGU_ANAHTARI, kisi('iki@ornek.com'));
    });
    await screen.findByText('iki@ornek.com');
    expect(cizilen.filter((c) => c.startsWith('iki@'))).not.toContain(
      'iki@ornek.com:+90 555 010 20 30',
    );
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('555');
  });

  it('öteki sekmede hesap değişince eski bilgi çizilmez ve oturum hemen yeniden okunur', async () => {
    let kim = 'bir@ornek.com';
    const oku = vi.fn(() =>
      Promise.resolve({ ...ornekOturum('ortak'), kullanici: { ad: 'Deneme Kişi', eposta: kim } }),
    );
    function Kapi() {
      const { oturum } = useOturum();
      const hazir = useSahaEsitleme();
      const saha = useSaha();
      return oturum && hazir ? (
        <p>
          {oturum.kullanici.eposta} {saha.taslak?.telefon ?? 'boş'}
        </p>
      ) : (
        <p>bekleyin</p>
      );
    }
    const istemci = testSorguIstemcisi();
    render(
      <QueryClientProvider client={istemci}>
        <OturumPortuSaglayici port={{ ...sahteOturumPortu(null), mevcutOturum: oku }}>
          <Kapi />
        </OturumPortuSaglayici>
      </QueryClientProvider>,
    );
    await screen.findByText('bir@ornek.com boş');
    act(() => taslakYaz({ ...yeniTaslak(), telefon: '+90 555 010 20 30' }));
    istemci.setQueryData(['crm', 'adaylar'], ['önceki kişinin adayı']);
    screen.getByText('bir@ornek.com +90 555 010 20 30');
    kim = 'iki@ornek.com';
    const yeni = 'sp:saha:istoc:iki@ornek.com';
    act(() => {
      window.localStorage.setItem('sp:saha-sahibi', yeni);
      window.dispatchEvent(new StorageEvent('storage', { key: 'sp:saha-sahibi', newValue: yeni }));
    });
    expect(screen.queryByText(/555/)).toBeNull();
    await screen.findByText('iki@ornek.com boş');
    expect(oku).toHaveBeenCalledTimes(2);
    expect(istemci.getQueryData(['crm', 'adaylar'])).toBeUndefined();
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('555');
  });
});
