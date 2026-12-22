import { GIRIS_HATA_KODLARI } from '../girisHatalari';
import { OturumHatasi, type GirisBilgisi, type OturumPortu } from '../port';
import {
  istekci,
  oturumuOku,
  sayfadakiCsrf,
  sunucuHatasi,
  tarayiciKonumu,
  type KonumPortu,
} from './ortak';

/**
 * Frappe oturum uyarlayıcısı.
 *
 * Ön yüz ve API aynı alan adındadır. Oturum çerezi (`sid`) tarayıcıda kalır.
 * Ön yüz çereze dokunmaz. Her istek `credentials: "include"` ile gider.
 *
 * Uçlar:
 * - Giriş: `POST /api/method/login`, gövde `{ usr, pwd }`. Frappe'nin kendi ucudur.
 * - Oturumdaki kullanıcı: `GET /api/v1/oturum`. Kullanıcıyı, rolleri, projeyi ve
 *   CSRF belirtecini döndürür. Oturum yoksa 401 döner.
 * - Çıkış: `POST /api/method/logout`. CSRF belirteci gönderilir.
 *
 * CSRF düzeni TradeHub yönetim panelindeki gibidir. Belirteç yalnız bellekte tutulur.
 * Tarayıcı deposuna yazılmaz. Sayfayı Frappe sunduysa `window.csrf_token` yedek olarak okunur.
 */
export type FrappeOturumSecenegi = {
  /** Uygulama API'sinin kökü. Varsayılan `/api/v1`. */
  tabanAdres?: string;
  /** Frappe'nin kökü. `/api/method/...` buna eklenir. Varsayılan aynı alan adıdır. */
  frappeAdresi?: string;
  fetchFn?: typeof fetch;
  konum?: KonumPortu;
};

/** Frappe giriş yanıtının durum kodunu yalın Türkçe hataya çevirir. */
export function girisHatasi(durum: number): OturumHatasi {
  if (durum === 429) {
    return new OturumHatasi(
      GIRIS_HATA_KODLARI.cokDeneme,
      'Çok sayıda deneme yaptınız. Biraz bekleyip yeniden deneyin.',
      durum,
    );
  }
  // Frappe yanlış bilgide 401, eksik bilgide 417, kapalı hesapta 403 döndürür.
  if (durum === 401 || durum === 403 || durum === 417) {
    return new OturumHatasi(
      GIRIS_HATA_KODLARI.girisHatali,
      'E-posta ya da parola yanlış. İkisini kontrol edin.',
      durum,
    );
  }
  return sunucuHatasi(durum);
}

export function oturumAcilamadi(): OturumHatasi {
  return new OturumHatasi(
    GIRIS_HATA_KODLARI.oturumAcilamadi,
    'Giriş kabul edildi ama oturum açılamadı. Tarayıcı çerezleri engelliyor olabilir.',
  );
}

export function frappeOturumUyarlayicisi(secenek: FrappeOturumSecenegi = {}): OturumPortu {
  const tabanAdres = secenek.tabanAdres ?? '/api/v1';
  const frappeAdresi = secenek.frappeAdresi ?? '';
  const konum = secenek.konum ?? tarayiciKonumu;
  const getir: typeof fetch = secenek.fetchFn ?? ((...a) => fetch(...a));
  const istek = istekci(getir);
  let bellektekiCsrf: string | null = null;

  async function oku() {
    const okunan = await oturumuOku(istek, tabanAdres, konum);
    bellektekiCsrf = okunan?.csrf ?? null;
    return okunan?.oturum ?? null;
  }

  return {
    mevcutOturum: oku,

    async girisYap(bilgi: GirisBilgisi) {
      const yanit = await istek(`${frappeAdresi}/api/method/login`, 'POST', {
        govde: { usr: bilgi.eposta.trim(), pwd: bilgi.parola },
        // Eski bir oturum çerezi kaldıysa Frappe bu isteği de CSRF ile denetler.
        csrf: bellektekiCsrf ?? sayfadakiCsrf(),
      });
      if (!yanit.ok) throw girisHatasi(yanit.status);
      const oturum = await oku();
      if (!oturum) throw oturumAcilamadi();
      return oturum;
    },

    async cikisYap() {
      const yanit = await istek(`${frappeAdresi}/api/method/logout`, 'POST', {
        csrf: bellektekiCsrf ?? sayfadakiCsrf(),
      });
      // 401: oturum zaten kapanmış. Kullanıcı için sonuç aynıdır.
      if (!yanit.ok && yanit.status !== 401) throw sunucuHatasi(yanit.status);
      bellektekiCsrf = null;
    },

    csrfBelirteci: () => bellektekiCsrf ?? sayfadakiCsrf(),
  };
}
