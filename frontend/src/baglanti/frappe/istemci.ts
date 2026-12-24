import { ApiHatasi } from '../api/istemci';
import { frappeAyari } from './ayar';
import { BelirtecAgHatasi, belirteciSil, erisimBelirteci } from './belirtec';

/** Frappe REST istemcisi. Hataları uygulamanın `{ kod, mesaj }` biçimine çevirir. */

export type Satir = Record<string, unknown>;
export type Suzgec = [alan: string, islem: string, deger: unknown];

const SAYFA = 5000;

const oturumYok = () => new ApiHatasi('oturum-yok', 'Oturumunuz kapalı. Lütfen giriş yapın.', 401);
const agYok = () =>
  new ApiHatasi('baglanti-yok', 'Sunucuya bağlanılamadı. İnternet bağlantınızı kontrol edin.', 503);

/** HTML iletisini düz metne çevirir. */
export function duzMetin(html: string): string {
  const satirli = html.replace(/<br\s*\/?>|<\/(p|div|li|h\d)>/gi, '\n');
  const belge = new DOMParser().parseFromString(satirli, 'text/html');
  return (belge.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

/** Frappe'nin kullanıcıya yazdığı ilk ileti. `_server_messages` iç içe JSON metnidir. */
function sunucuIletisi(govde: Satir): string | null {
  try {
    const liste: unknown = JSON.parse(String(govde._server_messages));
    if (!Array.isArray(liste)) return null;
    const ilk: unknown = JSON.parse(String(liste[0]));
    const ileti = (ilk as { message?: unknown } | null)?.message;
    return typeof ileti === 'string' ? duzMetin(ileti).slice(0, 300) : null;
  } catch {
    return null;
  }
}

export async function hataCevir(yanit: Response): Promise<ApiHatasi> {
  const okunan: unknown = await yanit.json().catch(() => null);
  const govde = (typeof okunan === 'object' && okunan !== null ? okunan : {}) as Satir;
  const tur = String(govde.exc_type ?? '');
  if (tur === 'TimestampMismatchError') {
    return new ApiHatasi(
      'surum-eski',
      'Bu kayıt siz bakarken değişti. Yeni hâline bakın ve yeniden deneyin.',
      409,
    );
  }
  if (yanit.status === 403) {
    return new ApiHatasi('yetki-yok', 'Bu işlem için Frappe CRM hesabınızın izni yok.', 403);
  }
  if (yanit.status === 404) {
    return new ApiHatasi('kayit-yok', 'Aradığınız kayıt bulunamadı.', 404);
  }
  const ileti = sunucuIletisi(govde);
  if (ileti) {
    return new ApiHatasi('kayit-kabul-edilmedi', `Frappe CRM kaydı kabul etmedi: ${ileti}`, 400);
  }
  return new ApiHatasi(
    'sunucu-hatasi',
    'Sunucuda bir sorun oldu. Lütfen yeniden deneyin.',
    yanit.status >= 500 ? yanit.status : 400,
  );
}

async function gonder(yol: string, yontem: string, govde?: Satir): Promise<unknown> {
  const dene = async (zorla: boolean): Promise<Response> => {
    let belirtec: string | null;
    try {
      belirtec = await erisimBelirteci(zorla);
    } catch (hata) {
      if (hata instanceof BelirtecAgHatasi) throw agYok();
      throw hata;
    }
    if (!belirtec) throw oturumYok();
    try {
      return await fetch(`${frappeAyari().adres}${yol}`, {
        method: yontem,
        credentials: 'omit',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${belirtec}`,
          ...(govde ? { 'Content-Type': 'application/json' } : {}),
        },
        body: govde ? JSON.stringify(govde) : undefined,
      });
    } catch {
      if (yontem === 'GET') throw agYok();
      throw new ApiHatasi(
        'sonuc-belirsiz',
        'Bağlantı koptu. Kayıt yazılmış olabilir. Yeniden denemeden önce listeye bakın.',
        503,
      );
    }
  };
  let yanit = await dene(false);
  // Belirteç sunucuda iptal edilmiş olabilir. Bir kez yenilenir.
  if (yanit.status === 401) yanit = await dene(true);
  if (yanit.status === 401) {
    belirteciSil();
    throw oturumYok();
  }
  if (!yanit.ok) throw await hataCevir(yanit);
  return yanit.json().catch(() => null);
}

const kaynak = (tur: string, ad?: string) =>
  `/api/resource/${encodeURIComponent(tur)}${ad === undefined ? '' : `/${encodeURIComponent(ad)}`}`;

/**
 * Süzgece uyan bütün satırlar, kimlik sırasıyla. Uzun liste parça parça okunur.
 * Parça, önceki parçanın son kimliğinden başlar. Böylece okuma sürerken silinen kayıt sırayı kaydırmaz.
 * Sınırdaki kayıt iki kez gelebilir. Bağlı satırları bölünmesin diye bu gereklidir.
 */
export async function listele(
  tur: string,
  alanlar: readonly string[],
  suzgecler: readonly Suzgec[] = [],
): Promise<Satir[]> {
  const satirlar: Satir[] = [];
  let sonAd: unknown;
  for (;;) {
    const sorgu = new URLSearchParams({
      fields: JSON.stringify(alanlar),
      filters: JSON.stringify(
        sonAd === undefined ? suzgecler : [...suzgecler, ['name', '>=', sonAd]],
      ),
      order_by: 'name asc',
      limit_page_length: String(SAYFA),
    });
    const yanit = (await gonder(`${kaynak(tur)}?${sorgu}`, 'GET')) as { data?: Satir[] } | null;
    const parca = yanit?.data ?? [];
    satirlar.push(...parca);
    const yeniSon = parca.at(-1)?.name;
    // Kimlik ilerlemiyorsa aynı parça yeniden okunurdu.
    if (parca.length < SAYFA || yeniSon === sonAd) return satirlar;
    sonAd = yeniSon;
  }
}

export async function say(tur: string): Promise<number> {
  const yanit = (await gonder(
    `/api/method/frappe.client.get_count?doctype=${encodeURIComponent(tur)}`,
    'GET',
  )) as { message?: unknown } | null;
  return Number(yanit?.message);
}

const veri = (yanit: unknown): Satir => ((yanit as { data?: Satir } | null)?.data ?? {}) as Satir;

export const belge = async (tur: string, ad: string) => veri(await gonder(kaynak(tur, ad), 'GET'));
export const ekle = async (tur: string, alanlar: Satir) =>
  veri(await gonder(kaynak(tur), 'POST', alanlar));
export const guncelle = async (tur: string, ad: string, alanlar: Satir) =>
  veri(await gonder(kaynak(tur, ad), 'PUT', alanlar));
export const sil = async (tur: string, ad: string) => {
  await gonder(kaynak(tur, ad), 'DELETE');
};
export async function cagir(yontem: string, alanlar?: Satir): Promise<unknown> {
  const yanit = await gonder(`/api/method/${yontem}`, alanlar ? 'POST' : 'GET', alanlar);
  return (yanit as { message?: unknown } | null)?.message;
}
/** OAuth profili. Frappe bu yanıtı `message` içine koymaz. */
export const profil = () => gonder('/api/method/frappe.integrations.oauth2.openid_profile', 'GET');
