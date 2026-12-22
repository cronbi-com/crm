/**
 * Kabul cümlesi:
 * Ortak bilgilerini türünün şemasından çizilen formda görür ve kaydeder.
 * Hata mesajları Türkçedir. Vergi profilinin özetini görür.
 * Şemaya yeni alan eklenince form kod değişmeden o alanı gösterir.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { turler } from '@/baglanti/api/mock/veri';
import ProfilSayfasi from './index';
import { yonlendiriciIleCiz } from './test/cizim';

beforeAll(() => sunucu.listen());
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const KAYDET = 'Bilgilerinizi kaydedin';

function ciz() {
  return yonlendiriciIleCiz(<ProfilSayfasi adresKimligi="profil" />);
}

function turSemasi(kod: string): Record<string, unknown> {
  const tur = turler.find((t) => t.kod === kod);
  if (!tur) throw new Error(`${kod} türü örnek veride yok.`);
  return tur.alan_semasi as Record<string, unknown>;
}

/** PUT gövdesini yakalar. Yanıtı örnek sunucu verir. */
function putGovdesiniYakala() {
  const yakalanan: { govde: unknown } = { govde: null };
  sunucu.use(
    http.put('*/api/v1/profil', async ({ request }) => {
      yakalanan.govde = await request.clone().json();
      return undefined;
    }),
  );
  return yakalanan;
}

describe('ProfilSayfasi', () => {
  it('ortak türünün alanlarını, kişi bilgilerini ve vergi özetini gösterir', async () => {
    ornekRolSec('ortak');
    ciz();
    expect(await screen.findByText('Siz Seda Özdemir olarak giriş yaptınız.')).toBeInTheDocument();
    expect(screen.getByText('Ortak türünüz Çözüm ortağı.')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByText('istoc-cozum-05')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /^Şirket türü/ })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Uzmanlık alanı/ })).toHaveValue('Üretim');
    expect(screen.getByRole('switch', { name: 'Demo yapabilirim' })).toBeChecked();
    expect(screen.getByText('Vergi profiliniz Şirket faturası.')).toBeInTheDocument();
    expect(screen.getByText('Muhasebe ekibi sizden fatura ister.')).toBeInTheDocument();
    expect(
      screen.getByText('Stopaj, ödemeden kesilip devlete ödenen vergidir.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Stopaj oranını muhasebe ekibi belirleyecek.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Belgelerinize gidin' })).toHaveAttribute(
      'href',
      '/belgeler',
    );
    expect(screen.getAllByRole('button', { name: KAYDET })).toHaveLength(1);
    expect(document.querySelector('select')).toBeNull();
  });

  it('şemaya eklenen yeni alanı kod değişmeden gösterir ve kaydeder', async () => {
    ornekRolSec('ortak');
    const gercek = turSemasi('cozum-ortagi');
    sunucu.use(
      http.get('*/api/v1/sema/ortak-turu/:tur', () =>
        HttpResponse.json({
          tur: 'cozum-ortagi',
          sema: {
            ...gercek,
            properties: {
              ...(gercek.properties as Record<string, unknown>),
              web_sitesi: { type: 'string', format: 'uri', title: 'Web siteniz' },
            },
          },
        }),
      ),
    );
    const yakalanan = putGovdesiniYakala();
    const kullanici = userEvent.setup();
    ciz();
    const alan = await screen.findByRole('textbox', { name: 'Web siteniz' });
    await kullanici.type(alan, 'https://seda.ornek.test');
    await kullanici.click(screen.getByRole('button', { name: KAYDET }));
    expect(await screen.findByText('Bilgileriniz kaydedildi.')).toBeInTheDocument();
    expect(yakalanan.govde).toEqual({
      alanlar: {
        sirket_turu: 'limited',
        uzmanlik_alani: 'Üretim',
        demo_yapabilir: true,
        web_sitesi: 'https://seda.ornek.test',
      },
    });
  });

  it('başka türün şemasında o türün alanlarını çizer', async () => {
    ornekRolSec('ortak');
    sunucu.use(
      http.get('*/api/v1/profil', () =>
        HttpResponse.json({
          kullanici: { ad: 'Oğuz Aydın', eposta: 'oguz.aydin.istoc@localhost.test' },
          roller: ['ortak'],
          ortak: {
            ortak_kodu: 'istoc-elci-01',
            tur: 'marka-elcisi',
            tur_adi: 'Marka elçisi',
            alanlar: { sosyal_medya_hesabi: '@oguzaydin', icerik_alani: 'moda' },
            alan_semasi: {},
            vergi_profili: {
              kod: 'gider-pusulasi',
              ad: 'Gider pusulası',
              belge_turu: 'gider_pusulasi',
              stopaj_orani: 0.2,
              aciklama: 'Şirket ortak adına gider pusulası düzenler.',
            },
          },
        }),
      ),
    );
    ciz();
    expect(await screen.findByText('Ortak türünüz Marka elçisi.')).toBeInTheDocument();
    expect(await screen.findByRole('textbox', { name: /^Sosyal medya hesabı/ })).toHaveValue(
      '@oguzaydin',
    );
    expect(screen.getByRole('combobox', { name: 'İçerik alanı' })).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Takipçi sayısı' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Şirket türü/ })).toBeNull();
    expect(screen.getByText('Vergi profiliniz Gider pusulası.')).toBeInTheDocument();
    expect(screen.getByText('Gider pusulasını şirket sizin adınıza düzenler.')).toBeInTheDocument();
    expect(screen.getByText('Stopaj oranınız %20.')).toBeInTheDocument();
  });

  it('sunucunun Türkçe hata mesajını uyarı kutusunda gösterir', async () => {
    ornekRolSec('ortak');
    sunucu.use(
      http.put('*/api/v1/profil', () =>
        HttpResponse.json(
          { kod: 'alan-zorunlu', mesaj: 'Uzmanlık alanı alanını doldurun.' },
          { status: 400 },
        ),
      ),
    );
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: KAYDET }));
    const uyari = await screen.findByText('Uzmanlık alanı alanını doldurun.');
    const kutu = uyari.closest('[data-katalog="uyari-kutusu"]');
    expect(kutu).not.toBeNull();
    expect(within(kutu as HTMLElement).getByText('Uyarı')).toBeInTheDocument();
    expect(kutu?.closest('[aria-live="polite"]')).not.toBeNull();
    expect(screen.queryByText('Bilgileriniz kaydedildi.')).toBeNull();
  });

  it('istemci denetimi boş zorunlu alanda Türkçe mesaj verir ve göndermez', async () => {
    ornekRolSec('ortak');
    const yakalanan = putGovdesiniYakala();
    const kullanici = userEvent.setup();
    ciz();
    const alan = await screen.findByRole('textbox', { name: /^Uzmanlık alanı/ });
    await kullanici.clear(alan);
    await kullanici.click(screen.getByRole('button', { name: KAYDET }));
    expect(await screen.findByText('Bu alanı doldurun.')).toBeInTheDocument();
    expect(yakalanan.govde).toBeNull();
  });

  it('yönetim ekibine formsuz bir görünüm sunar', async () => {
    ornekRolSec('muhasebe');
    ciz();
    expect(await screen.findByText('Siz Elif Aksoy olarak giriş yaptınız.')).toBeInTheDocument();
    expect(screen.getByText('Rolünüz Muhasebe.')).toBeInTheDocument();
    expect(
      screen.getByText('Ortak bilgileri yalnız satış ortaklarında görünür.'),
    ).toBeInTheDocument();
    expect(screen.getByText('muhasebe@ornek.test')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: KAYDET })).toBeNull();
  });

  it('şema geçersizse hata durumunu ve yeniden deneme düğmesini gösterir', async () => {
    ornekRolSec('ortak');
    sunucu.use(
      http.get('*/api/v1/sema/ortak-turu/:tur', () =>
        HttpResponse.json({ tur: 'cozum-ortagi', sema: { type: 'object', required: 'ad' } }),
      ),
    );
    ciz();
    expect(await screen.findByText('Bilgileriniz açılamadı.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tekrar deneyin' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: KAYDET })).toBeNull());
  });
});
