/** Sahadan giden isteklerin ortak kuralları: süre sınırı, kesin ret ve kişinin düzeltilmesi. */
import { api, ApiHatasi, type Sema } from '@/baglanti/api';
import { BELIRTEC_ESKI } from '@/baglanti/api/istemci';

/** Yanıt bu sürede gelmezse istek bırakılır. Sunucu işi yapmış olabilir. */
export const ISTEK_SURESI_MS = 30_000;
/** Fotoğraf büyüktür. Yavaş bağlantıda yazılardan çok daha uzun sürer. */
export const FOTO_SURESI_MS = 120_000;
export const sureSinyali = (ms = ISTEK_SURESI_MS) => ({ signal: AbortSignal.timeout(ms) });
/**
 * Kesilebilen bir okumaya süre sınırı koyar.
 * `AbortSignal.any` eski iPhone'larda yoktur. İki neden tek denetleyicide birleşir.
 */
export async function sureyeBagla<T>(
  sinyal: AbortSignal,
  is: (sinyal: AbortSignal) => Promise<T>,
  ms = ISTEK_SURESI_MS,
): Promise<T> {
  const istek = new AbortController();
  const kes = () => istek.abort();
  const zaman = setTimeout(kes, ms);
  sinyal.addEventListener('abort', kes);
  try {
    return await is(istek.signal);
  } finally {
    clearTimeout(zaman);
    sinyal.removeEventListener('abort', kes);
  }
}
/** İstek yola çıktı ama süresi doldu. İnternet vardır, yanıt gecikmiştir. */
export const sureDolduMu = (hata: unknown): boolean =>
  ['TimeoutError', 'AbortError'].includes(String((hata as Error | null)?.name));

/** Bu yanıtlar geçicidir. İş aynı anahtarla yeniden gönderilir. 0 internetin olmadığını söyler. */
const GECICI = new Set([0, 401, 408, 425, 429]);

/** Sunucu bu isteği yapmadığını söyledi. Başka her hatada iş yapılmış olabilir. */
export const yapilmadiMi = (hata: unknown): hata is ApiHatasi =>
  hata instanceof ApiHatasi &&
  hata.durum < 500 &&
  hata.durum !== 408 &&
  hata.kod !== 'istek-suruyor';

/** Sunucu isteği okudu ve reddetti. Aynı istek yeniden gitse de kabul edilmez. */
export const kesinRetMi = (hata: unknown): hata is ApiHatasi =>
  yapilmadiMi(hata) && !GECICI.has(hata.durum) && hata.kod !== BELIRTEC_ESKI;

type KisiAlanlari = Sema<'CrmYeniKayitKisisi'>['alanlar'];

/** İki bilginin farkı. Silinen alan boş metin olur. */
export function kisiFarki(onceki: KisiAlanlari, yeni: KisiAlanlari): Partial<KisiAlanlari> {
  const adlar = ['ad', 'unvan', 'telefon', 'eposta'] as const;
  return Object.fromEntries(
    adlar.filter((ad) => (onceki[ad] ?? '') !== (yeni[ad] ?? '')).map((ad) => [ad, yeni[ad] ?? '']),
  );
}

const yalinYazi = (d: string | null | undefined) =>
  (d ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('tr');
const hane = (d: string | null | undefined) => (d ?? '').replace(/\D/g, '').slice(-10);

/**
 * Kişi zaten kayıtlıysa sunucu onu değiştirmez. Yazılan ama kişide olmayan bilgiyi döner.
 * Yazımı farklı aynı numara ve büyük harf farkı sayılmaz.
 */
export function yazilmayanlar(
  giden: KisiAlanlari,
  duran: Sema<'CrmKayitKisisi'>,
): Partial<KisiAlanlari> | undefined {
  const yok = (['ad', 'unvan', 'telefon', 'eposta'] as const).filter((ad) =>
    ad === 'telefon'
      ? hane(giden.telefon) !== '' && hane(giden.telefon) !== hane(duran.telefon)
      : yalinYazi(giden[ad]) !== '' && yalinYazi(giden[ad]) !== yalinYazi(duran[ad]),
  );
  return yok.length > 0 ? Object.fromEntries(yok.map((ad) => [ad, giden[ad]])) : undefined;
}

/** Formun bütün alanları gönderilir. Boş alan gönderilmez, sunucu onu siler. */
export const formuBirlestir = (eski: Record<string, unknown>, yeni: Record<string, unknown>) =>
  Object.fromEntries(Object.entries({ ...eski, ...yeni }).filter(([, d]) => d !== ''));

/** Kaydedilmiş kişinin yalnız değişen alanlarını yazar. Kişinin öteki bilgisi kalır. */
export async function kisiyiDuzelt(
  kod: string,
  onceki: KisiAlanlari,
  yeni: KisiAlanlari,
): Promise<void> {
  const fark = kisiFarki(onceki, yeni);
  if (Object.keys(fark).length === 0) return;
  const yol = { params: { path: { kod } } };
  const { data } = await api.GET('/crm/kisiler/{kod}', { ...yol, ...sureSinyali() });
  if (!data) throw new ApiHatasi('bos-yanit', 'Sunucu boş yanıt verdi.', 502);
  const { form_degerleri, surum } = data.kisi;
  await api.PATCH('/crm/kisiler/{kod}', {
    ...yol,
    body: { alanlar: formuBirlestir(form_degerleri, fark), surum },
    ...sureSinyali(),
  });
}
