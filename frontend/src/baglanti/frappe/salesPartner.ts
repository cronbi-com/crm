import { apiAdresiniCevir } from '../api/adresCevirimi';
import { ApiHatasi } from '../api/istemci';
import { frappeAyari } from './ayar';
import { BelirtecAgHatasi, belirteciSil, erisimBelirteci } from './belirtec';

/**
 * Uzaktaki Sales Partner Core sunucusuna istek taşır.
 *
 * Ekran `/api/v1/<yol>` adresini kullanır. Bu dosya adresi Frappe yöntemine çevirir ve erişim belirtecini ekler.
 * Yöntem, sorgu, gövde ve yanıt değişmez: iki taraf aynı sözleşmeyi konuşur.
 * İstek çerez taşımaz. Bu yüzden CSRF belirteci de gitmez.
 */
const oturumYok = () => new ApiHatasi('oturum-yok', 'Oturumunuz kapalı. Lütfen giriş yapın.', 401);
const agYok = () =>
  new ApiHatasi('baglanti-yok', 'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin.', 503);
const sonucBelirsiz = () =>
  new ApiHatasi(
    'sonuc-belirsiz',
    'Bağlantı koptu. Kayıt yazılmış olabilir. Yeniden denemeden önce listeye bakın.',
    503,
  );

const OKUMA = new Set(['GET', 'HEAD']);

/** Adresin yolunu ve sorgusunu korur, kökünü Frappe sitesinin adresi yapar. */
function uzakAdres(adres: string): string {
  const cevrilen = new URL(apiAdresiniCevir(adres, { tur: 'frappe' }));
  return `${frappeAyari().adres}${cevrilen.pathname}${cevrilen.search}`;
}

export async function salesPartnerGetirici(istek: Request): Promise<Response> {
  const okuma = OKUMA.has(istek.method);
  const govde = okuma ? undefined : await istek.arrayBuffer();
  const basliklar = new Headers(istek.headers);
  basliklar.delete('X-Frappe-CSRF-Token');
  // Boş gövdeye tür yazılırsa Frappe onu JSON diye okumaya çalışır.
  if (!govde?.byteLength) basliklar.delete('Content-Type');

  const dene = async (zorla: boolean): Promise<Response> => {
    let belirtec: string | null;
    try {
      belirtec = await erisimBelirteci(zorla);
    } catch (hata) {
      if (hata instanceof BelirtecAgHatasi) throw agYok();
      throw hata;
    }
    if (!belirtec) throw oturumYok();
    basliklar.set('Authorization', `Bearer ${belirtec}`);
    try {
      return await fetch(uzakAdres(istek.url), {
        method: istek.method,
        headers: basliklar,
        body: govde?.byteLength ? govde : undefined,
        credentials: 'omit',
        signal: istek.signal,
      });
    } catch (hata) {
      // Sayfa isteği kendisi bıraktı. Bu bir ağ hatası değildir.
      if (istek.signal.aborted) throw hata;
      throw okuma ? agYok() : sonucBelirsiz();
    }
  };

  let yanit = await dene(false);
  // Sunucu 401 verdiyse isteği işlememiştir. Belirteç bir kez yenilenir ve istek yeniden gider.
  if (yanit.status === 401) yanit = await dene(true);
  if (yanit.status === 401) belirteciSil();
  return yanit;
}
