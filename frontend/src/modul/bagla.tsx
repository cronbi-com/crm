import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createBrowserHistory } from '@tanstack/react-router';
import { ConfigProvider } from 'antd';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import '@/tasarim/temel.css';
import './modul.css';
import { csrfAyarla, getiriciAyarla } from '@/baglanti/api/istemci';
import { OturumPortuSaglayici } from '@/baglanti/oturum';
import { TasarimSaglayici } from '@/tasarim';
import { odakModunuBaslat } from '@/tasarim/odak';
import i18n from '@/uygulama/i18n';
import { sorguIstemcisiOlustur } from '@/uygulama/sorguIstemcisi';
import { ModulBaglamiSaglayici, type ModulBaglami } from './baglam';
import { kopruGecmisiOlustur } from './gecmis';
import { getiriciOlustur, type OrnekYanitlayici } from './getirici';
import { modulOturumPortu } from './oturum';
import type { CrmModuluBaglantisi, CrmModuluSecenekleri } from './secenekler';
import { KATMAN_SINIFI, KOK_SINIFI, stiliYukle } from './stil';
import { modulYonlendiricisiOlustur } from './yonlendirici';

/** Derleme girişinin eklediği iç seçenek. Ev sahibi bunu vermez. */
export interface BaglamaSecenekleri extends CrmModuluSecenekleri {
  /** Modülün stil dosyasının adresi. Derleme çıktısındaki giriş dosyası verir. */
  stilAdresi?: string;
}

/**
 * Örnek veri yanıtlayıcısını yükler. Kod yalnız önizleme derlemesinde vardır.
 * Yayın derlemesinde koşul derleme anında yanlış olur. Örnek veri parçası çıktıya girmez.
 */
async function ornekYanitlayiciyiYukle(): Promise<OrnekYanitlayici> {
  if (import.meta.env.VITE_ORNEK_VERI !== 'kapali') {
    const { ornekYanit } = await import('./crmMock');
    return ornekYanit;
  }
  throw new Error('Bu derlemede örnek veri yok. Örnek veri için önizleme derlemesini kullanın.');
}

/** Aynı anda tek modül açık olur. API istemcisi ve CSRF okuyucu tek tanedir. */
let acikBaglanti: CrmModuluBaglantisi | null = null;

/**
 * Satış takibi (CRM) modülünü verilen öğeye bağlar.
 *
 * Modül yalnız CRM sayfalarını çizer. Kabuğu, menüyü, girişi ve çıkışı ev sahibi verir.
 * Dönen nesnenin `kaldir` işlevi modülün kurduğu her şeyi bırakır.
 *
 * Örnek:
 * `const modul = crmModulunuBagla(oge, { tabanYol: '/panel/crm', api: { tur: 'frappe' } });`
 * Ev sahibi sayfadan ayrılırken `modul.kaldir()` çağırır.
 */
export function crmModulunuBagla(
  oge: HTMLElement,
  secenekler: BaglamaSecenekleri,
): CrmModuluBaglantisi {
  acikBaglanti?.kaldir();

  const belge = oge.ownerDocument;
  const temizlikler: Array<() => void> = [];
  let kaldirildi = false;

  async function kur(): Promise<void> {
    const stil = stiliYukle(belge, secenekler.stilAdresi);
    temizlikler.push(stil.kaldir);
    const ornekYanit = secenekler.ornekVeri ? await ornekYanitlayiciyiYukle() : null;
    await stil.hazir;
    if (kaldirildi) return;

    // API: adres çevirisi, örnek veri ve CSRF.
    const oturumPortu = modulOturumPortu(secenekler.oturum);
    getiriciAyarla(getiriciOlustur({ api: secenekler.api ?? { tur: 'rest' }, ornekYanit }));
    csrfAyarla(() => secenekler.csrf?.() ?? oturumPortu.csrfBelirteci());
    temizlikler.push(() => {
      oturumPortu.kapat();
      getiriciAyarla(null);
      csrfAyarla(() => null);
    });

    // Dil. Bugün yalnız Türkçe vardır.
    if (secenekler.dil && i18n.languages.includes(secenekler.dil)) {
      void i18n.changeLanguage(secenekler.dil);
    }

    // Kök sınıf ve açılır pencere katmanı. Genel stiller yalnız bu iki öğenin içinde geçerlidir.
    const katman = belge.createElement('div');
    katman.className = `${KOK_SINIFI} ${KATMAN_SINIFI}`;
    belge.body.append(katman);
    oge.classList.add(KOK_SINIFI);
    temizlikler.push(() => {
      katman.remove();
      oge.classList.remove(KOK_SINIFI);
    });

    temizlikler.push(odakModunuBaslat(belge));

    const gecmis = secenekler.gezinme
      ? kopruGecmisiOlustur(secenekler.gezinme)
      : createBrowserHistory();
    temizlikler.push(() => gecmis.destroy());
    const yonlendirici = modulYonlendiricisiOlustur({ tabanYol: secenekler.tabanYol, gecmis });
    // Yönlendirici kendini geliştirici araçları için pencereye yazar. Modül kalkınca bu iz silinir.
    temizlikler.push(() => {
      const pencere = belge.defaultView as (Window & { __TSR_ROUTER__?: unknown }) | null;
      if (pencere?.__TSR_ROUTER__ === yonlendirici) delete pencere.__TSR_ROUTER__;
    });

    const sorguIstemcisi = sorguIstemcisiOlustur();
    temizlikler.push(() => sorguIstemcisi.clear());

    const baglam: ModulBaglami = {
      ornekVeri: secenekler.ornekVeri === true,
      baslikDegisince: secenekler.baslikDegisince,
      oturumKapaninca: secenekler.oturumKapaninca,
    };

    const kok = createRoot(oge);
    // React kökü en son eklenir ve ilk kaldırılır. Böylece ekran, altındaki bağlantılar dururken kapanır.
    temizlikler.push(() => kok.unmount());
    kok.render(
      <StrictMode>
        <QueryClientProvider client={sorguIstemcisi}>
          <TasarimSaglayici>
            <ConfigProvider getPopupContainer={() => katman}>
              <I18nextProvider i18n={i18n}>
                <OturumPortuSaglayici port={oturumPortu}>
                  <ModulBaglamiSaglayici value={baglam}>
                    <RouterProvider router={yonlendirici} />
                  </ModulBaglamiSaglayici>
                </OturumPortuSaglayici>
              </I18nextProvider>
            </ConfigProvider>
          </TasarimSaglayici>
        </QueryClientProvider>
      </StrictMode>,
    );
  }

  const baglanti: CrmModuluBaglantisi = {
    hazir: Promise.resolve(),
    kaldir() {
      if (kaldirildi) return;
      kaldirildi = true;
      if (acikBaglanti === baglanti) acikBaglanti = null;
      // Bir temizlik hata verse de kalanlar çalışır. İlk hata en sonda fırlatılır.
      let ilkHata: unknown;
      while (temizlikler.length > 0) {
        try {
          temizlikler.pop()?.();
        } catch (hata) {
          ilkHata ??= hata;
        }
      }
      if (ilkHata !== undefined) throw ilkHata;
    },
  };
  baglanti.hazir = kur().catch((hata: unknown) => {
    baglanti.kaldir();
    throw hata;
  });
  acikBaglanti = baglanti;
  return baglanti;
}
