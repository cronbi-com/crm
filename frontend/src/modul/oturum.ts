import { api } from '@/baglanti/api';
import { ApiHatasi } from '@/baglanti/api/istemci';
import { OturumHatasi, type Oturum, type OturumPortu } from '@/baglanti/oturum';
import type { OturumKaynagi } from './secenekler';

export interface ModulOturumPortu extends OturumPortu {
  /** Portu kapatır. Sonraki okumalar belirteci saklamaz. */
  kapat(): void;
}

/**
 * Modülün oturum bağlantı noktası.
 *
 * Ev sahibi oturumu verdiyse o kullanılır. Vermediyse modül `GET oturum` ucunu çağırır.
 * İstek modülün getiricisinden geçer. Böylece Frappe çevirisi ve örnek veri burada da çalışır.
 * Giriş ve çıkış ev sahibinin işidir. Modül bu iki işlemi yapmaz.
 */
export function modulOturumPortu(kaynak?: OturumKaynagi): ModulOturumPortu {
  let csrf: string | null = null;
  let kapali = false;

  async function sunucudanOku(): Promise<Oturum | null> {
    try {
      const { data } = await api.GET('/oturum');
      if (!data) return null;
      if (!kapali) csrf = data.csrf_belirteci || null;
      return {
        kullanici: {
          ad: data.kullanici.ad,
          eposta: data.kullanici.eposta,
          resim: data.kullanici.resim ?? null,
        },
        roller: [...data.roller],
        aktifRol: data.aktif_rol,
        ortakKodu: data.ortak_kodu,
        proje: data.proje,
      };
    } catch (hata) {
      // 401: oturum kapalı. Bu bir hata değildir, kullanıcı giriş yapmamıştır.
      if (hata instanceof ApiHatasi && hata.durum === 401) return null;
      throw hata;
    }
  }

  const girisYok = () =>
    Promise.reject(
      new OturumHatasi('modul-giris-yok', 'Giriş ve çıkış işlemini ana uygulama yapar.'),
    );

  return {
    async mevcutOturum() {
      if (kaynak === undefined) return sunucudanOku();
      return typeof kaynak === 'function' ? kaynak() : kaynak;
    },
    girisYap: girisYok,
    cikisYap: girisYok,
    csrfBelirteci: () => csrf,
    kapat() {
      kapali = true;
      csrf = null;
    },
  };
}
