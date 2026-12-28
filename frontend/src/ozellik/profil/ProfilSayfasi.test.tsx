/**
 * Kabul cümlesi:
 * Her rol kendi adını, telefonunu ve parolasını değiştirir. Rolünü ve e-postasını değiştiremez.
 * Ortak bilgilerini türünün şemasından çizilen formda görür ve kaydeder.
 * Hata mesajları Türkçedir. Vergi profilinin özetini görür.
 * Şemaya yeni alan eklenince form kod değişmeden o alanı gösterir.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { hesabimiSifirla, ORNEK_HESAP_PAROLASI } from '@/baglanti/api/mock/hesabim';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { turler } from '@/baglanti/api/mock/veri';
import { yuvaKaydet } from '@/uygulama/yuvalar';
import ProfilSayfasi from './index';
import { yonlendiriciIleCiz } from './test/cizim';

beforeAll(() => sunucu.listen());
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  hesabimiSifirla();
  ornekRolSec('sahip');
});
afterAll(() => sunucu.close());

const KAYDET = 'Bilgilerinizi kaydedin';
const KISI_KAYDET = 'Adınızı ve telefonunuzu kaydedin';
const HESAP = {
  ad: 'Murat',
  soyad: 'Bey',
  eposta: 'murat@ornek.test',
  telefon: '',
  resim: null,
  rol: 'sahip',
  proje: 'istoc',
  proje_adi: 'İSTOÇ',
  ortak_kodu: null,
  parola_var: true,
};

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
    expect(await screen.findByText('Ortak türünüz Çözüm ortağı.')).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('textbox', { name: 'Adınız' })).toHaveValue('Seda');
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

  it.each([
    ['sahip', 'Murat', 'Bey', 'Sahip'],
    ['muhasebe', 'Elif', 'Aksoy', 'Muhasebe'],
    ['destek', 'Derya', 'Acar', 'Müşteri desteği'],
  ] as const)('%s kendi hesabını görür', async (rol, ad, soyad, rolAdi) => {
    ornekRolSec(rol);
    ciz();
    expect(await screen.findByRole('textbox', { name: 'Adınız' })).toHaveValue(ad);
    expect(screen.getByRole('textbox', { name: 'Soyadınız' })).toHaveValue(soyad);
    expect(screen.getByRole('textbox', { name: 'Telefonunuz' })).toBeInTheDocument();
    expect(screen.getByText(rolAdi, { selector: 'dd' })).toBeInTheDocument();
    expect(screen.getByText('Çalışma alanınız')).toBeInTheDocument();
    // E-posta ve rol yalnız yazıdır. Kutuya yazılmaz.
    expect(screen.getAllByRole('textbox')).toHaveLength(3);
    expect(screen.getByText(/E-posta adresinizi sistem yöneticisi değiştirir/)).toBeInTheDocument();
    const baglanti = screen.queryByRole('link', { name: 'Kullanıcılar sayfasını açın' });
    if (rol === 'sahip') expect(baglanti).toHaveAttribute('href', '/crm/ayarlar/kullanicilar');
    else expect(baglanti).toBeNull();
    expect(screen.queryByRole('button', { name: KAYDET })).toBeNull();
  });

  it('kişi adını ve telefonunu kaydeder, istek başka alan taşımaz', async () => {
    const govdeler: unknown[] = [];
    sunucu.use(
      http.put('*/api/v1/hesabim', async ({ request }) => {
        govdeler.push(await request.clone().json());
        return undefined;
      }),
    );
    const kullanici = userEvent.setup();
    ciz();
    const soyad = await screen.findByRole('textbox', { name: 'Soyadınız' });
    await kullanici.clear(soyad);
    await kullanici.type(soyad, 'Deneme');
    await kullanici.type(screen.getByRole('textbox', { name: 'Telefonunuz' }), '5551112233');
    await kullanici.click(screen.getByRole('button', { name: KISI_KAYDET }));
    expect(await screen.findByText('Adınız ve telefonunuz kaydedildi.')).toBeInTheDocument();
    expect(govdeler).toEqual([{ ad: 'Murat', soyad: 'Deneme', telefon: '+90 555 111 22 33' }]);
    // Yeni yazılan daha kaydedilmedi. Eski sonuç ekranda kalmaz.
    await kullanici.type(soyad, 'x');
    expect(screen.queryByText('Adınız ve telefonunuz kaydedildi.')).toBeNull();
  });

  it('kayıt olmazsa sunucunun cümlesini yazar ve yazılanı korur', async () => {
    sunucu.use(
      http.put('*/api/v1/hesabim', () =>
        HttpResponse.json(
          { kod: 'telefon-kullaniliyor', mesaj: 'Bu telefon başka bir hesapta kayıtlı.' },
          { status: 409 },
        ),
      ),
    );
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.type(await screen.findByRole('textbox', { name: 'Soyadınız' }), 'x');
    await kullanici.click(screen.getByRole('button', { name: KISI_KAYDET }));
    expect(await screen.findByText('Bu telefon başka bir hesapta kayıtlı.')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Soyadınız' })).toHaveValue('Beyx');
  });

  it('parolayı şu anki parolayla değiştirir, yanlışsa ne yapılacağını söyler', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: 'Parolanızı değiştirin' }));
    const bolge = document.querySelector(
      'section[aria-labelledby]:has(form [type=password]) [aria-live]',
    );
    await kullanici.type(screen.getByLabelText('Şu anki parolanız'), 'yanlis');
    await kullanici.type(screen.getByLabelText('Yeni parolanız'), 'kisa');
    await kullanici.click(screen.getByRole('button', { name: 'Yeni parolayı kaydedin' }));
    expect(await screen.findByText('Yeni parola en az 8 karakter olmalı.')).toBeInTheDocument();

    await kullanici.type(screen.getByLabelText('Yeni parolanız'), '-ama-uzun');
    await kullanici.click(screen.getByRole('button', { name: 'Yeni parolayı kaydedin' }));
    expect(await screen.findByText(/Şu anki parolanız yanlış/)).toBeInTheDocument();

    await kullanici.clear(screen.getByLabelText('Şu anki parolanız'));
    await kullanici.type(screen.getByLabelText('Şu anki parolanız'), ORNEK_HESAP_PAROLASI);
    await kullanici.click(screen.getByRole('button', { name: 'Yeni parolayı kaydedin' }));
    const sonuc = await screen.findByText(/^Parolanız değişti/);
    // Ekran okuyucu yalnız önceden var olan bölgedeki değişikliği okur. Bölge aynı öğe olmalıdır.
    expect(sonuc.closest('[aria-live]')).toBe(bolge);
    expect(screen.getByRole('button', { name: 'Parolanızı değiştirin' })).toHaveFocus();
    // Yazılan parola ekranda kalmaz.
    expect(screen.queryByLabelText('Yeni parolanız')).toBeNull();
    await kullanici.click(screen.getByRole('button', { name: 'Parolanızı değiştirin' }));
    expect(screen.getByLabelText('Yeni parolanız')).toHaveValue('');
  });

  it('ortak formunun sonucu düğmenin üstünde çıkar, odak kalır, alan değişince silinir', async () => {
    ornekRolSec('ortak');
    const kullanici = userEvent.setup();
    let bekleyen: (() => void) | undefined;
    sunucu.use(
      http.put('*/api/v1/profil', async () => {
        await new Promise<void>((coz) => (bekleyen = coz));
        return undefined;
      }),
    );
    ciz();
    const dugme = await screen.findByRole('button', { name: KAYDET });
    await kullanici.click(dugme);
    // Kaydederken düğme kapanmaz. Kapanırsa odak kaybolur.
    await waitFor(() => expect(bekleyen).toBeDefined());
    expect(dugme).toBeEnabled();
    expect(dugme).toHaveFocus();
    bekleyen?.();
    const sonuc = await screen.findByText('Bilgileriniz kaydedildi.');
    expect(dugme).toHaveFocus();
    expect(sonuc.compareDocumentPosition(dugme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sonuc.closest('[aria-live]')?.querySelector('[role="status"]')).toBeNull();
    await kullanici.type(screen.getByRole('textbox', { name: /^Uzmanlık/ }), 'x');
    expect(screen.queryByText('Bilgileriniz kaydedildi.')).toBeNull();
  });

  it('paroladan vazgeçince odak formu açan düğmeye döner', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: 'Parolanızı değiştirin' }));
    await kullanici.click(screen.getByRole('button', { name: 'Vazgeçin' }));
    expect(screen.getByRole('button', { name: 'Parolanızı değiştirin' })).toHaveFocus();
  });

  it('parola değişip öteki oturumlar kapanmazsa bunu söyler', async () => {
    sunucu.use(
      http.post('*/api/v1/hesabim/parola', () =>
        HttpResponse.json({ ...HESAP, diger_oturumlar_kapandi: false }),
      ),
    );
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: 'Parolanızı değiştirin' }));
    await kullanici.type(screen.getByLabelText('Şu anki parolanız'), 'eski-parola');
    await kullanici.type(screen.getByLabelText('Yeni parolanız'), 'yeni-uzun-parola');
    await kullanici.click(screen.getByRole('button', { name: 'Yeni parolayı kaydedin' }));
    expect(await screen.findByText(/oturumlarınız kapanmadı/)).toBeInTheDocument();
    expect(screen.queryByText(/oturumlarınız kapandı/)).toBeNull();
    expect(screen.queryByLabelText('Yeni parolanız')).toBeNull();
  });

  it('hesap okunamasa da çıkış düğmesi görünür', async () => {
    yuvaKaydet('cikis', () => <button type="button">Çıkış yapın</button>);
    sunucu.use(http.get('*/api/v1/hesabim', () => HttpResponse.json({}, { status: 500 })));
    ciz();
    expect(await screen.findByRole('button', { name: 'Tekrar deneyin' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Çıkış yapın' })).toBeInTheDocument();
  });

  it('parolası olmayan hesapta parola formu yoktur', async () => {
    sunucu.use(
      http.get('*/api/v1/hesabim', () => HttpResponse.json({ ...HESAP, parola_var: false })),
    );
    ciz();
    expect(await screen.findByText(/Bu hesabın parolası yok/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Parolanızı değiştirin' })).toBeNull();
  });

  it('diğer cihazlardan çıkarır', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await kullanici.click(await screen.findByRole('button', { name: 'Diğer cihazlardan çıkın' }));
    expect(
      await screen.findByText('Diğer cihazlardaki oturumlarınız kapandı. Bu ekran açık.'),
    ).toBeInTheDocument();
  });

  it('ana uygulamanın içinde bilgileri yalnız gösterir', async () => {
    yonlendiriciIleCiz(<ProfilSayfasi adresKimligi="profil" />, { anaUygulamada: true });
    expect(await screen.findByText('Murat Bey')).toBeInTheDocument();
    expect(screen.getByText(/ana uygulamadaki hesap sayfanızdan/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByRole('button', { name: /çıkın|değiştirin/ })).toBeNull();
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
