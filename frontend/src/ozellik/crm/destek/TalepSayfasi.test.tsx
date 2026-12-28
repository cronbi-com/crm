/**
 * Kabul cümlesi: Kullanıcı müşteriye yanıt ile iç notu karıştırmaz.
 * Sekme değişince metin kaybolmaz. Her metin kendi tarafına gider.
 */
import { File as NodeDosyasi } from 'node:buffer';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { crmDeposu, crmSifirla } from '@/baglanti/api/mock/crm';
import { oturumDurumunuSifirla } from '@/baglanti/api/mock/oturumDurumu';
import { sunucu } from '@/baglanti/api/mock/sunucu';
import { hookCiz } from '../test/hookCiz';
import TalepSayfasi from './TalepSayfasi';

const olaylar = () => crmDeposu().talepMesajlari;
const sayfa = (kod: string, rol: Parameters<typeof hookCiz>[1] = 'ortak') =>
  hookCiz(
    () => null,
    rol,
    '/crm/destek/$talepKodu',
    `/crm/destek/${kod}`,
    undefined,
    () => <TalepSayfasi adresKimligi="crm-talep" />,
  );

// jsdom IntersectionObserver sağlamaz. Ant Design X balon listesi bunu kullanır.
class GozlemciYerine {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
}

beforeAll(async () => {
  // jsdom'un FormData ve File sınıflarını Node fetch çok parçalı gövdeye çeviremez.
  // Bu testte Node'un kendi sınıfları kullanılır. Tarayıcıda sorun yoktur.
  const yerelFormData = (await new Response(new URLSearchParams('a=b')).formData()).constructor;
  vi.stubGlobal('FormData', yerelFormData);
  vi.stubGlobal('File', NodeDosyasi);
  vi.stubGlobal('IntersectionObserver', GozlemciYerine);
  sunucu.listen({ onUnhandledFrame: 'error' });
});
beforeEach(() => crmSifirla());
afterEach(() => {
  sunucu.resetHandlers();
  oturumDurumunuSifirla();
});
afterAll(() => {
  sunucu.close();
  vi.unstubAllGlobals();
});

const dosyaSec = (...adlar: string[]) =>
  fireEvent.change(screen.getByLabelText('Yanıta eklenecek dosya'), {
    target: { files: adlar.map((ad) => new File(['metin'], ad, { type: 'text/plain' })) },
  });

describe('Talep sayfası: yanıt ve iç not', () => {
  it('sekme değişince iki metin de yerinde kalır ve iç not müşteriye gitmez', async () => {
    const kisi = userEvent.setup();
    sayfa('TLP-0001');
    const yanit = await screen.findByRole('textbox', { name: /Metin/ });
    await kisi.type(yanit, 'Müşteri metni');
    await kisi.click(screen.getByRole('tab', { name: 'İç not' }));
    const panel = screen.getByRole('tabpanel', { name: 'İç not' });
    expect(panel).toHaveTextContent('Bu notu yalnız ekip görür. Not müşteriye gitmez.');
    await kisi.type(within(panel).getByRole('textbox', { name: /Metin/ }), 'Ekip notu');
    await kisi.click(screen.getByRole('tab', { name: 'Müşteriye yanıt' }));
    expect(screen.getByRole('textbox', { name: /Metin/ })).toHaveValue('Müşteri metni');
    await kisi.click(screen.getByRole('tab', { name: 'İç not' }));
    await kisi.click(screen.getByRole('button', { name: 'İç notu kaydedin' }));
    await screen.findByText('İç notu eklediniz.');
    expect(olaylar().at(-1)).toMatchObject({ tur: 'ic-not', metin: 'Ekip notu' });
    expect(olaylar().some((m) => m.metin === 'Müşteri metni')).toBe(false);
    await kisi.click(screen.getByRole('tab', { name: 'Müşteriye yanıt' }));
    expect(screen.getByRole('textbox', { name: /Metin/ })).toHaveValue('Müşteri metni');
  });

  it('dosyalı yanıtı gönderir ve talebi çözüldü yapar', async () => {
    const kisi = userEvent.setup();
    sayfa('TLP-0001');
    await kisi.type(await screen.findByRole('textbox', { name: /Metin/ }), 'Kılavuz ektedir.');
    await screen.findByRole('button', { name: 'Yanıta dosya ekleyin' });
    dosyaSec('kilavuz.txt', 'yanlis.txt');
    await kisi.click(screen.getByRole('button', { name: '“yanlis.txt” dosyasını çıkarın' }));
    await kisi.click(screen.getByRole('button', { name: 'Gönderin ve çözüldü yapın' }));
    await screen.findByText(
      'Yanıtınızı gönderim sırasına aldık. Sonuç, yanıtın altında yazar. Talep “Çözüldü” oldu.',
    );
    expect(olaylar().find((m) => m.metin === 'Kılavuz ektedir.')?.ekler).toEqual(['kilavuz.txt']);
    expect(crmDeposu().talepler.find((x) => x.kod === 'TLP-0001')?.durum).toBe('cozuldu');
    expect(await screen.findByText('Eklenen dosya: kilavuz.txt')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Metin/ })).toHaveValue('');
  });

  it('yanıtın altında gönderimin gerçek sonucunu yazar, gitmeyeni yeniden gönderir', async () => {
    const kisi = userEvent.setup();
    const talep = crmDeposu().talepler.find((x) => x.kod === 'TLP-0001');
    if (talep) talep.musteri_eposta = 'ulasmayan@ornek.test';
    sayfa('TLP-0001');
    await kisi.type(await screen.findByRole('textbox', { name: /Metin/ }), 'Merhaba.');
    await kisi.click(screen.getByRole('button', { name: 'Müşteriye gönderin' }));
    const yazisma = await screen.findByRole('log', { name: 'Talebin yazışması' });
    expect(await within(yazisma).findByText('Gönderim sırasında')).toBeInTheDocument();
    expect(within(yazisma).queryByText('Gönderildi')).toBeNull();
    // Ekran sonucu kendisi sorar. Örnek sunucu bu adresi geri çevirir.
    for (const g of crmDeposu().eposta.gonderimler) if (g.an !== undefined) g.an -= 60_000;
    await within(yazisma).findByRole('button', { name: 'Yeniden gönderin' }, { timeout: 6_000 });
    expect(within(yazisma).getByText(/^Müşteriyi arayın ve e-posta adresini/)).toBeInTheDocument();
    if (talep) talep.musteri_eposta = 'yeni@ornek.test';
    // Talep kapanırsa düğme kalkar, yeniden açılırsa geri gelir.
    await kisi.click(screen.getByRole('button', { name: 'Talebi çözüldü yapın' }));
    await kisi.click(await screen.findByRole('button', { name: 'Talebi kapatın' }));
    expect(await within(yazisma).findByText(/^Önce talebi yeniden açın/)).toBeInTheDocument();
    expect(within(yazisma).queryByRole('button', { name: 'Yeniden gönderin' })).toBeNull();
    await kisi.click(screen.getByRole('button', { name: 'Talebi yeniden açın' }));
    await kisi.dblClick(await within(yazisma).findByRole('button', { name: 'Yeniden gönderin' }));
    expect(await within(yazisma).findByText('Gönderim sırasında')).toBeInTheDocument();
    expect(crmDeposu().eposta.gonderimler).toHaveLength(1);
    expect(
      crmDeposu().denetim.filter((d) => d.cumle.includes('yeniden gönderim sırasına')),
    ).toHaveLength(1);
  }, 15_000);

  it('yanıt gitmezse metin ve dosya kalır, ikinci denemede dosya yeniden yüklenmez', async () => {
    const kisi = userEvent.setup();
    sayfa('TLP-0001');
    await kisi.type(await screen.findByRole('textbox', { name: /Metin/ }), 'Merhaba.');
    await screen.findByRole('button', { name: 'Yanıta dosya ekleyin' });
    dosyaSec('kilavuz.txt');
    sunucu.use(
      http.post(
        '*/crm/destek/talepler/:kod/yanitlar',
        () => HttpResponse.json({ kod: 'x', mesaj: 'E-posta gönderilmedi.' }, { status: 409 }),
        { once: true },
      ),
    );
    await kisi.click(screen.getByRole('button', { name: 'Müşteriye gönderin' }));
    await screen.findByText('E-posta gönderilmedi.');
    expect(screen.getByRole('textbox', { name: /Metin/ })).toHaveValue('Merhaba.');
    // jsdom geçiş olayı üretmez. Bekleme simgesi bu yüzden düğmenin adında kalır.
    await kisi.click(await screen.findByRole('button', { name: /Müşteriye gönderin$/ }));
    await screen.findByText(
      'Yanıtınızı gönderim sırasına aldık. Sonuç, yanıtın altında yazar. Talep “Yanıtlandı” oldu.',
    );
    expect(crmDeposu().ekler.filter((e) => e.kayit_kodu === 'TLP-0001')).toHaveLength(1);
  });

  it('ortak sorumlusu olmayan talebi üzerine alır, sorumlusu olan talepte düğme yoktur', async () => {
    const kisi = userEvent.setup();
    sayfa('TLP-0003');
    await kisi.click(await screen.findByRole('button', { name: 'Üzerime alın' }));
    await screen.findByText('Talebi üzerinize aldınız.');
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Üzerime alın' })).not.toBeInTheDocument(),
    );
  });

  it('başkası önce aldıysa bunu söyler', async () => {
    const kisi = userEvent.setup();
    sayfa('TLP-0003');
    const dugme = await screen.findByRole('button', { name: 'Üzerime alın' });
    const talep = crmDeposu().talepler.find((x) => x.kod === 'TLP-0003');
    if (talep) talep.sorumlu_kodu = 'istoc-cozum-03';
    await kisi.click(dugme);
    await screen.findByText(/üzerine aldı\. Sayfayı yenileyin\./);
  });
});
