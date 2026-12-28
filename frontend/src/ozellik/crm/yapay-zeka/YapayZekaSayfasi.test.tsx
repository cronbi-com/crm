/**
 * Kabul cümlesi: "Yapay zekâ" ekranını yalnız sistem yöneticisi görür. Anahtarın değeri parola
 * kutusuna yazılır, gönderilince kutu boşalır ve değer ekranda hiçbir yerde kalmaz.
 * Frappe ekranındaki anahtar salt okunurdur ve nerede değiştirileceğini söyler.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { ornekRolSec } from '@/baglanti/api/mock/oturumSecimi';
import { ornekSistemYoneticisiSec } from '@/baglanti/api/mock/oturumYoneticiSecimi';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { yapayZekaSifirla } from '@/baglanti/api/mock/yapayZeka';
import { yonlendiriciIleCiz } from '@/test/cizim';
import { ornekOturum } from '@/test/sahteOturum';
import YapayZekaSayfasi from './YapayZekaSayfasi';

/** Örnek değer. Gerçek bir anahtar değildir. */
const ORNEK_DEGER = 'ornek-deger-abcd-9876';
const BEKLEME = { timeout: 10_000 };

interface Istek {
  yontem: string;
  adres: string;
  govde: string;
}
let istekler: Istek[] = [];

beforeAll(() => {
  sunucu.listen({ onUnhandledFrame: 'bypass' });
  sunucu.events.on('request:start', ({ request }) => {
    const kopya = request.clone();
    void kopya.text().then((govde) => {
      istekler.push({ yontem: request.method, adres: request.url, govde });
    });
  });
});
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
  yapayZekaSifirla();
  ornekRolSec('sahip');
  ornekSistemYoneticisiSec(false);
  istekler = [];
  window.localStorage.clear();
  window.sessionStorage.clear();
});
afterAll(() => sunucu.close());

function ciz(yonetici = true) {
  ornekSistemYoneticisiSec(yonetici);
  return yonlendiriciIleCiz(<YapayZekaSayfasi adresKimligi="crm-yapay-zeka" />, {
    oturum: ornekOturum('sahip'),
    yol: '/crm/ayarlar/yapay-zeka',
  });
}

const saglayici = (kod: string) => {
  const oge = document.querySelector<HTMLElement>(`[data-saglayici="${kod}"]`);
  if (!oge) throw new Error(`${kod} sağlayıcısı ekranda yok.`);
  return oge;
};

describe('YapayZekaSayfasi: yetki', () => {
  it('sistem yöneticisi olmayan kullanıcı yalnız sunucunun cümlesini görür', async () => {
    ciz(false);
    expect(
      await screen.findByText('Bu ekranı yalnız sistem yöneticisi açabilir.', {}, BEKLEME),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Yapay zekâ' })).toBeInTheDocument();
    expect(screen.getByText('Yapay zekâ şu anda çalışıyor mu?')).toBeInTheDocument();
    // Ayarların hiçbir parçası çizilmez.
    expect(document.querySelector('[data-saglayici]')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Anahtar ekleyin' })).toBeNull();
    expect(screen.queryByRole('switch')).toBeNull();
    expect(screen.queryByText(/••••/)).toBeNull();
  });
});

describe('YapayZekaSayfasi: sistem yöneticisi', () => {
  it('genel durumu, birincil sağlayıcıyı ve tek ana düğmeyi gösterir', async () => {
    ciz();
    expect(await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Yapay zekâ açık' })).toBeChecked();
    expect(document.querySelectorAll('[data-katalog="ana-dugme"]')).toHaveLength(1);
    const liste = screen.getByRole('list', { name: 'Sağlayıcılar, öncelik sırasıyla' });
    const adlar = within(liste)
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(adlar).toEqual(['Claude (Anthropic)', 'ChatGPT (OpenAI)', 'Gemini (Google)']);
    const ilk = within(saglayici('anthropic'));
    expect(ilk.getByText('Birincil')).toBeInTheDocument();
    expect(ilk.getByText('Sistem önce bu sağlayıcıyı kullanır.')).toBeInTheDocument();
    expect(within(saglayici('openai')).queryByText('Birincil')).toBeNull();
    // Sıra yalnız sürüklemeyle değişmez: her sağlayıcının iki düğmesi vardır.
    expect(
      ilk.getByRole('button', { name: 'Claude (Anthropic) sağlayıcısını yukarı taşıyın' }),
    ).toBeDisabled();
    expect(
      ilk.getByRole('button', { name: 'Claude (Anthropic) sağlayıcısını aşağı taşıyın' }),
    ).toBeEnabled();
    // Örnek veri canlı veri gibi sunulmaz.
    expect(screen.getByText('Örnek veri')).toBeInTheDocument();
  });

  it('her anahtarın durumunu kelimeyle ve sunucunun cümlesiyle yazar', async () => {
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    const durumlar = Array.from(document.querySelectorAll<HTMLElement>('[data-anahtar]')).map(
      (oge) => [
        oge.querySelector('h4')?.textContent,
        oge.getAttribute('data-durum'),
        oge.querySelector('[data-katalog="durum-etiketi"]')?.textContent,
      ],
    );
    expect(durumlar).toEqual([
      ['Sistem yönetimi ekranındaki anahtar', 'hazir', 'Hazır'],
      ['Ana anahtar', 'hazir', 'Hazır'],
      ['Yedek anahtar', 'bekliyor', 'Bekliyor'],
      ['Ekip anahtarı', 'tukendi', 'Tükendi'],
      ['Eski anahtar', 'gecersiz', 'Geçersiz'],
      ['Deneme anahtarı', 'kapali', 'Kapalı'],
      ['Ön ödemeli anahtar', 'tukendi', 'Tükendi'],
    ]);
    for (const cumle of [
      'Bu anahtar kısa süreli sınıra takıldı. Sistem anahtarı 18 Kasım 2026 Çarşamba günü saat 14.05 yeniden dener.',
      'Bu anahtarın kotası bitti. Sistem anahtarı 1 Aralık 2026 Salı günü yeniden dener.',
      'Sağlayıcı bu anahtarı kabul etmedi. Anahtarı yenileyin ya da silin.',
      'Bu anahtar kapalı. Sistem bu anahtarı kullanmaz.',
      'Bu anahtarın kotası ya da bakiyesi bitti. Hesabı doldurun, sonra anahtarı yeniden açın.',
      'Anahtar en son şu hatayı verdi: Sağlayıcı kısa süreli sınır bildirdi.',
    ]) {
      expect(screen.getByText(cumle)).toBeInTheDocument();
    }
    // Anahtarın yalnız son dört harfi yazar.
    expect(screen.getByText('•••• 1111')).toBeInTheDocument();
  });

  it('Frappe ekranındaki anahtarı salt okunur gösterir ve nerede değişeceğini söyler', async () => {
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    const satir = document.querySelector<HTMLElement>('[data-anahtar="flow:anthropic"]');
    if (!satir) throw new Error('Frappe anahtarı ekranda yok.');
    const frappe = within(satir);
    expect(satir).toHaveAttribute('data-salt-okunur', 'true');
    expect(frappe.getByText('Salt okunur')).toBeInTheDocument();
    expect(frappe.getByText('Bu anahtar sistem yönetimi ekranında durur.')).toBeInTheDocument();
    expect(
      frappe.getByText(
        'Anahtarı bu ekrandan değiştiremez ve silemezsiniz. Değişikliği sistem yönetimi ekranında yapın.',
      ),
    ).toBeInTheDocument();
    expect(frappe.queryByRole('button', { name: /silin/ })).toBeNull();
    expect(frappe.queryByRole('button', { name: /Değeri değiştirin/ })).toBeNull();
    expect(frappe.queryByRole('switch')).toBeNull();
    // Deneme her anahtarda çalışır.
    expect(frappe.getByRole('button', { name: /şimdi deneyin/ })).toBeInTheDocument();
    // Kendi anahtarımızda bütün eylemler vardır.
    const kendi = within(
      document.querySelector<HTMLElement>('[data-anahtar="yz-0a1b2c3d4e5f"]') as HTMLElement,
    );
    expect(kendi.getByRole('button', { name: '“Ana anahtar” anahtarını silin' })).toBeEnabled();
    expect(kendi.getByRole('button', { name: 'Değeri değiştirin, “Ana anahtar”' })).toBeEnabled();
    expect(kendi.getByRole('switch', { name: '“Ana anahtar” açık' })).toBeChecked();
  });

  it('anahtarın değerini parola kutusundan alır, kutuyu boşaltır ve değeri ekranda tutmaz', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    await kullanici.click(
      within(saglayici('openai')).getByRole('button', {
        name: 'Bu sağlayıcıya anahtar ekleyin, ChatGPT (OpenAI)',
      }),
    );
    const cekmece = within(await screen.findByRole('dialog', {}, BEKLEME));
    const kutu = cekmece.getByLabelText('Anahtarın değeri');
    expect(kutu).toHaveAttribute('type', 'password');
    // Tarayıcı bu kutuya kayıtlı giriş parolasını yazmaz.
    expect(kutu).toHaveAttribute('autocomplete', 'new-password');
    expect(kutu.closest('form')).toHaveAttribute('method', 'post');
    expect(kutu).not.toHaveAttribute('value');
    // Değeri gösteren bir düğme yoktur.
    expect(cekmece.queryByRole('button', { name: /göster/i })).toBeNull();
    await kullanici.type(cekmece.getByLabelText('Anahtarın adı'), 'Yeni anahtar');
    await kullanici.type(kutu, ORNEK_DEGER);
    await kullanici.click(cekmece.getByRole('button', { name: 'Anahtarı kaydedin' }));
    // Kutu gönderim anında boşalır.
    expect(kutu).toHaveValue('');
    expect(
      await screen.findByText('“Yeni anahtar” anahtarını eklediniz.', {}, BEKLEME),
    ).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), BEKLEME);
    // Değer yalnız tek isteğin gövdesinde gitti.
    const tasiyanlar = istekler.filter((i) => i.govde.includes(ORNEK_DEGER));
    expect(tasiyanlar).toHaveLength(1);
    expect(tasiyanlar[0]).toMatchObject({ yontem: 'POST' });
    expect(new URL(tasiyanlar[0]?.adres ?? '').pathname).toBe(
      '/api/v1/yapay-zeka/saglayicilar/openai/anahtarlar',
    );
    expect(istekler.map((i) => i.adres).join(' ')).not.toContain(ORNEK_DEGER);
    // Değer ekranda, giriş kutularında ve tarayıcı deposunda yoktur.
    expect(document.body.innerHTML).not.toContain(ORNEK_DEGER);
    const kutuDegerleri = Array.from(document.querySelectorAll('input')).map((i) => i.value);
    expect(kutuDegerleri.join(' ')).not.toContain(ORNEK_DEGER);
    expect(JSON.stringify({ ...window.localStorage })).not.toContain(ORNEK_DEGER);
    expect(JSON.stringify({ ...window.sessionStorage })).not.toContain(ORNEK_DEGER);
    expect(window.location.href).not.toContain(ORNEK_DEGER);
    // Yeni anahtar yalnız son dört harfiyle görünür.
    expect(await screen.findByText('•••• 9876', {}, BEKLEME)).toBeInTheDocument();
  });

  it('sunucu anahtarı reddederse cümlesini yazar, kutu yine boş kalır ve çekmece açık kalır', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    await kullanici.click(screen.getByRole('button', { name: 'Anahtar ekleyin' }));
    const cekmece = within(await screen.findByRole('dialog', {}, BEKLEME));
    await kullanici.type(cekmece.getByLabelText('Anahtarın adı'), 'Ana anahtar');
    const kutu = cekmece.getByLabelText('Anahtarın değeri');
    await kullanici.type(kutu, ORNEK_DEGER);
    await kullanici.click(cekmece.getByRole('button', { name: 'Anahtarı kaydedin' }));
    expect(
      await cekmece.findByText(
        'Bu sağlayıcıda aynı etiketle başka bir anahtar var. Ekran güvenlik için değeri sildi. Lütfen değeri yeniden yazın.',
        {},
        BEKLEME,
      ),
    ).toBeInTheDocument();
    expect(kutu).toHaveValue('');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(ORNEK_DEGER);
  });

  it('boş değerle istek göndermez ve ne yapılacağını söyler', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    await kullanici.click(screen.getByRole('button', { name: 'Anahtar ekleyin' }));
    const cekmece = within(await screen.findByRole('dialog', {}, BEKLEME));
    await kullanici.click(cekmece.getByRole('button', { name: 'Anahtarı kaydedin' }));
    expect(cekmece.getByText('Anahtara bir ad yazın.')).toBeInTheDocument();
    expect(cekmece.getByText('Anahtarın değerini yazın.')).toBeInTheDocument();
    expect(istekler.filter((i) => i.yontem !== 'GET')).toEqual([]);
  });

  it('kısa değeri sunucuya göndermez ve kutuyu silmez', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    await kullanici.click(screen.getByRole('button', { name: 'Anahtar ekleyin' }));
    const cekmece = within(await screen.findByRole('dialog', {}, BEKLEME));
    await kullanici.type(cekmece.getByLabelText('Anahtarın adı'), 'Kısa değer');
    const kutu = cekmece.getByLabelText('Anahtarın değeri');
    await kullanici.type(kutu, 'kisa');
    await kullanici.click(cekmece.getByRole('button', { name: 'Anahtarı kaydedin' }));
    expect(
      cekmece.getByText('Anahtar boşluksuz olmalı ve en az 8 harf olmalı.'),
    ).toBeInTheDocument();
    expect(kutu).toHaveValue('kisa');
    expect(istekler.filter((i) => i.yontem !== 'GET')).toEqual([]);
    // Çekmece kapanınca kutu boşalır. Yazılan değer ekranda kalmaz.
    await kullanici.click(cekmece.getByRole('button', { name: 'Vazgeçin' }));
    expect(kutu).toHaveValue('');
  });

  it('silmeden önce ne olacağını söyler ve onay ister', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    await kullanici.click(screen.getByRole('button', { name: '“Eski anahtar” anahtarını silin' }));
    expect(
      screen.getByText('“Eski anahtar” anahtarını silmek istiyor musunuz?'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Sistem bu anahtarı bir daha kullanamaz. Silinen anahtar geri gelmez.'),
    ).toBeInTheDocument();
    // Odak güvenli düğmededir. İstek henüz gitmedi.
    expect(screen.getByRole('button', { name: 'Vazgeçin' })).toHaveFocus();
    expect(istekler.filter((i) => i.yontem !== 'GET')).toEqual([]);
    await kullanici.keyboard('{Escape}');
    expect(screen.queryByText('“Eski anahtar” anahtarını silmek istiyor musunuz?')).toBeNull();
    expect(screen.getByRole('button', { name: '“Eski anahtar” anahtarını silin' })).toHaveFocus();
    await kullanici.click(screen.getByRole('button', { name: '“Eski anahtar” anahtarını silin' }));
    await kullanici.click(screen.getByRole('button', { name: 'Anahtarı silin' }));
    expect(
      await screen.findByText('“Eski anahtar” anahtarını sildiniz.', {}, BEKLEME),
    ).toBeInTheDocument();
    await waitFor(
      () => expect(document.querySelector('[data-anahtar="yz-3d4e5f6a7b8c"]')).toBeNull(),
      BEKLEME,
    );
  });

  it('sırayı düğmeyle değiştirir ve sunucunun yeni sırasını gösterir', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    await kullanici.click(
      screen.getByRole('button', { name: 'ChatGPT (OpenAI) sağlayıcısını yukarı taşıyın' }),
    );
    expect(
      await screen.findByText(
        'Sırayı değiştirdiniz. Sistem önce ChatGPT (OpenAI) sağlayıcısını kullanır.',
        {},
        BEKLEME,
      ),
    ).toBeInTheDocument();
    const liste = screen.getByRole('list', { name: 'Sağlayıcılar, öncelik sırasıyla' });
    expect(
      within(liste)
        .getAllByRole('heading', { level: 3 })
        .map((h) => h.textContent),
    ).toEqual(['ChatGPT (OpenAI)', 'Claude (Anthropic)', 'Gemini (Google)']);
    expect(within(saglayici('openai')).getByText('Birincil')).toBeInTheDocument();
    expect(within(saglayici('anthropic')).queryByText('Birincil')).toBeNull();
    // Yukarı düğmesi uca gelince kapanır. Odak aynı sağlayıcının öteki düğmesine geçer.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'ChatGPT (OpenAI) sağlayıcısını aşağı taşıyın' }),
      ).toHaveFocus(),
    );
    const yazilan = istekler.filter((i) => i.yontem === 'PUT');
    expect(yazilan.map((i) => i.govde)).toEqual(['{"sira":["openai","anthropic","gemini"]}']);
  });

  it('günlük sınırı kelimeyle söyler ve yeni sınırı sunucuya yazar', async () => {
    const kullanici = userEvent.setup();
    ciz();
    await screen.findByText('Yapay zekâ kullanıma hazır.', {}, BEKLEME);
    expect(screen.getByText('Bir proje günde en çok 500 istek yapar.')).toBeInTheDocument();
    expect(screen.getByText('Kullanıcıların günlük sınırı yok.')).toBeInTheDocument();
    const kutu = screen.getByLabelText('Bir projenin günlük sınırı');
    await kullanici.clear(kutu);
    await kullanici.type(kutu, '0');
    await kullanici.click(screen.getByRole('button', { name: 'Sınırları kaydedin' }));
    expect(
      await screen.findByText('Günlük sınırları kaydettiniz.', {}, BEKLEME),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('Projelerin günlük sınırı yok.', {}, BEKLEME),
    ).toBeInTheDocument();
  });
});
