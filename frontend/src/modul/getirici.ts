import type { Getirici } from '@/baglanti/api/istemci';
import { apiAdresiniCevir, type ApiSecenegi } from './adresDonusumu';

/** Örnek veri açıkken isteği yanıtlar. İsteği tanımıyorsa `undefined` döner. */
export type OrnekYanitlayici = (istek: Request) => Promise<Response | undefined>;

export interface GetiriciSecenegi {
  api: ApiSecenegi;
  /** Verilirse istek önce örnek veriye sorulur. */
  ornekYanit?: OrnekYanitlayici | null;
  /** İsteği ağa gönderen işlev. Verilmezse tarayıcının `fetch` işlevi kullanılır. */
  getir?: Getirici;
}

/**
 * Modülün getiricisini kurar.
 * 1. Örnek veri açıksa isteği önce örnek veri yanıtlar. Ağa istek gitmez.
 * 2. Örnek veri isteği tanımıyorsa adres API biçimine çevrilir ve istek ağa gider.
 * Yöntem, başlıklar ve gövde değişmez.
 */
export function getiriciOlustur(secenek: GetiriciSecenegi): Getirici {
  return async (istek) => {
    if (secenek.ornekYanit) {
      const yanit = await secenek.ornekYanit(istek.clone());
      if (yanit) return yanit;
    }
    const adres = apiAdresiniCevir(istek.url, secenek.api);
    const giden = adres === istek.url ? istek : await yeniAdresle(istek, adres);
    return (secenek.getir ?? globalThis.fetch)(giden);
  };
}

const GOVDESIZ_YONTEMLER = new Set(['GET', 'HEAD']);

/**
 * Aynı isteği yeni adresle kurar. Gövde önce belleğe okunur.
 * İstek doğrudan kopyalanırsa gövde akış (stream) olur. Tarayıcılar akış gövdeli isteği göndermez.
 */
async function yeniAdresle(istek: Request, adres: string): Promise<Request> {
  const govde = GOVDESIZ_YONTEMLER.has(istek.method) ? undefined : await istek.arrayBuffer();
  return new Request(adres, {
    method: istek.method,
    headers: istek.headers,
    body: govde && govde.byteLength > 0 ? govde : undefined,
    credentials: istek.credentials,
    cache: istek.cache,
    redirect: istek.redirect,
    referrer: istek.referrer,
    referrerPolicy: istek.referrerPolicy,
    integrity: istek.integrity,
    keepalive: istek.keepalive,
    signal: istek.signal,
  });
}
