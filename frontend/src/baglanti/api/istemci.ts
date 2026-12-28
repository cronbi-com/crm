/**
 * Tipli API istemcisi.
 *
 * Tipler `api/openapi.yaml` sözleşmesinden üretilir (`npm run api:tipler`).
 * 2xx dışındaki her yanıt `ApiHatasi` olarak fırlatılır. Böylece TanStack Query
 * hatayı tek biçimde görür.
 */
import createClient, { type Middleware } from 'openapi-fetch';
import type { paths } from './tipler';

export const API_KOKU = '/api/v1';
/** Güvenlik belirteci eski ya da eksik. Sunucu isteği okumadı ve bir şey yapmadı. */
export const BELIRTEC_ESKI = 'belirtec-eski';
/** Cihaz internete bağlı değil. İstek hiç gitmedi. Bu hatanın durum sayısı 0 olur. */
export const INTERNET_YOK = 'internet-yok';
/**
 * Hiçbir yazma isteği bundan uzun beklenmez. Yanıt gelmezse pencere hata verir ve kapanabilir.
 * Kısa süre isteyen istek kendi sınırını verir.
 */
export const EN_UZUN_YAZMA_MS = 120_000;

/** API'nin döndürdüğü hata. Gövde her yerde `{ kod, mesaj }` biçimindedir. */
export class ApiHatasi extends Error {
  readonly kod: string;
  readonly mesaj: string;
  readonly durum: number;

  constructor(kod: string, mesaj: string, durum: number) {
    super(mesaj);
    this.name = 'ApiHatasi';
    this.kod = kod;
    this.mesaj = mesaj;
    this.durum = durum;
  }
}

type CsrfOkuyucu = () => string | null | undefined;

let csrfOkuyucu: CsrfOkuyucu = () => null;

/** CSRF belirtecini veren işlevi ayarlar. Oturum uyarlayıcısı bunu çağırır. */
export function csrfAyarla(okuyucu: CsrfOkuyucu): void {
  csrfOkuyucu = okuyucu;
}

/** İsteği sunucuya taşıyan işlev. Tarayıcının `fetch` işleviyle aynı sonucu verir. */
export type Getirici = (istek: Request) => Promise<Response>;

let getirici: Getirici | null = null;

/**
 * İstekleri taşıyan işlevi değiştirir. `null` verilirse tarayıcının `fetch` işlevi kullanılır.
 * Modül girişi (`src/modul`) bunu kullanır. Örneğin adresi Frappe yöntemine çevirir.
 */
export function getiriciAyarla(yeni: Getirici | null): void {
  getirici = yeni;
}

const OKUMA_YONTEMLERI = new Set(['GET', 'HEAD', 'OPTIONS']);

function hataGovdesiMi(deger: unknown): deger is { kod: string; mesaj: string } {
  return (
    typeof deger === 'object' &&
    deger !== null &&
    typeof (deger as { kod?: unknown }).kod === 'string' &&
    typeof (deger as { mesaj?: unknown }).mesaj === 'string'
  );
}

function varsayilanHata(durum: number): { kod: string; mesaj: string } {
  if (durum === 401) return { kod: 'oturum-yok', mesaj: 'Oturumunuz kapalı. Lütfen giriş yapın.' };
  if (durum === 403) return { kod: 'yetki-yok', mesaj: 'Bu bilgiyi görme izniniz yok.' };
  if (durum === 404) return { kod: 'kayit-yok', mesaj: 'Aradığınız kayıt bulunamadı.' };
  if (durum >= 500) {
    return { kod: 'sunucu-hatasi', mesaj: 'Sunucuda bir sorun oldu. Lütfen yeniden deneyin.' };
  }
  return { kod: 'istek-hatasi', mesaj: 'İstek tamamlanamadı. Lütfen yeniden deneyin.' };
}

const csrfAraKatmani: Middleware = {
  onRequest({ request }) {
    if (OKUMA_YONTEMLERI.has(request.method)) return undefined;
    const belirtec = csrfOkuyucu();
    if (belirtec) request.headers.set('X-Frappe-CSRF-Token', belirtec);
    return request;
  },
};

const hataAraKatmani: Middleware = {
  async onResponse({ request, response }) {
    if (response.ok) return undefined;
    const govde: unknown = await response
      .clone()
      .json()
      .catch(() => null);
    // Bu uçların 400 yanıtı hep `{ kod, mesaj }` taşır. Başka biçim Frappe'nin belirteç denetiminden gelir.
    const belirtec =
      response.status === 400 && !hataGovdesiMi(govde) && !OKUMA_YONTEMLERI.has(request.method);
    if (belirtec)
      throw new ApiHatasi(BELIRTEC_ESKI, 'Sayfanın güvenlik bilgisi eskidi. Yeniden deneyin.', 400);
    const hata = hataGovdesiMi(govde) ? govde : varsayilanHata(response.status);
    throw new ApiHatasi(hata.kod, hata.mesaj, response.status);
  },
};

/**
 * İnternet yokken yazma isteği hiç gitmez ve kullanıcı bunu hemen okur.
 * Giden yazma isteği süreyle sınırlanır. Dosya yüklemesi bağlantıya göre uzar, süresini kendi verir.
 * Okumaları TanStack Query yönetir.
 */
function sureyleGetir(istek: Request): Promise<Response> {
  const gonder = getirici ?? globalThis.fetch;
  if (OKUMA_YONTEMLERI.has(istek.method)) return gonder(istek);
  // Tarayıcı dışında bu bilgi yoktur. Yalnız açıkça "bağlı değil" yanıtı sayılır.
  if ('onLine' in navigator && !navigator.onLine)
    return Promise.reject(
      new ApiHatasi(INTERNET_YOK, 'İnternet yok. Bağlantı gelince yeniden deneyin.', 0),
    );
  const yanit = gonder(istek);
  if (istek.headers.get('Content-Type')?.startsWith('multipart/')) return yanit;
  let zaman: ReturnType<typeof setTimeout> | undefined;
  const sure = new Promise<never>((_, reddet) => {
    zaman = setTimeout(
      () => reddet(new DOMException('Sunucudan yanıt gelmedi.', 'TimeoutError')),
      EN_UZUN_YAZMA_MS,
    );
  });
  return Promise.race([yanit, sure]).finally(() => clearTimeout(zaman));
}

function varsayilanKok(): string {
  const koken = typeof window !== 'undefined' ? window.location.origin : '';
  return `${koken}${API_KOKU}`;
}

/** Yeni bir istemci kurar. Testler tam adres verir. */
export function istemciOlustur(kok: string = varsayilanKok()) {
  const istemci = createClient<paths>({
    baseUrl: kok,
    credentials: 'include',
    // fetch her istekte yeniden okunur. Böylece testlerde MSW'nin değiştirdiği fetch kullanılır.
    // Getirici ayarlandıysa istek ondan geçer. Ayarlanmadıysa davranış değişmez.
    fetch: sureyleGetir,
  });
  istemci.use(csrfAraKatmani, hataAraKatmani);
  return istemci;
}

/**
 * Gövdesi olmayan bir POST isteği gönderir ve ham yanıtı döner. CSRF belirteci eklenir.
 * Sözleşmede yanıtı isteğe bağlı olan uçlar içindir. Örnek: sohbet kodu. Hata fırlatmaz.
 */
export function govdesizGonder(yol: string): Promise<Response> {
  const basliklar = new Headers();
  const belirtec = csrfOkuyucu();
  if (belirtec) basliklar.set('X-Frappe-CSRF-Token', belirtec);
  const istek = new Request(`${varsayilanKok()}${yol}`, {
    method: 'POST',
    credentials: 'include',
    headers: basliklar,
  });
  return (getirici ?? globalThis.fetch)(istek);
}

export type ApiIstemcisi = ReturnType<typeof istemciOlustur>;

/** Uygulamanın kullandığı istemci. */
export const api: ApiIstemcisi = istemciOlustur();
