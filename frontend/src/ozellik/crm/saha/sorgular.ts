/** Hızlı kaydın sunucudan okuduğu bilgiler. Yazma işleri `baglanti/saha` sırasıyla gider. */
import { useQuery } from '@tanstack/react-query';
import { api, type Sema } from '@/baglanti/api';
import { dolu, type MukerrerKaydi } from '../sorgular';

export type HizliKayitSecenekleri = Sema<'CrmHizliKayitSecenekleri'>;

export function useHizliKayitSecenekleri(etkin = true) {
  return useQuery({
    queryKey: ['crm', 'hizli-kayit'],
    queryFn: async ({ signal }): Promise<HizliKayitSecenekleri> =>
      dolu((await api.GET('/crm/hizli-kayit', { signal })).data),
    enabled: etkin,
  });
}

/** Numaraya ya da e-postaya kayıtlı müşteriler. Yalnız kullanıcının görebildiği kayıtlar gelir. */
export function useKayitliMusteriler(alan: 'telefon' | 'eposta', deger: string | null) {
  return useQuery({
    queryKey: ['crm', 'hizli-kayit', 'kayitli', alan, deger],
    queryFn: async ({ signal }): Promise<MukerrerKaydi[]> =>
      dolu(
        (
          await api.POST('/crm/mukerrer-denetimi', {
            body: { alanlar: { [alan]: deger } },
            signal,
          })
        ).data,
      ).eslesmeler,
    enabled: deger !== null,
    staleTime: 0,
    retry: 1,
  });
}

/** Kart okuma bu sürede bitmezse bırakılır. Kişi bu sırada elle yazar. */
const OKUMA_SURESI_MS = 30_000;

/** Yapay zekâ bu sitede açık mı? Cevap gelene kadar kapalı sayılır. */
export function useYapayZekaDurumu() {
  return useQuery({
    queryKey: ['yapay-zeka', 'durum'],
    queryFn: async ({ signal }): Promise<Sema<'YzDurum'>> =>
      dolu((await api.GET('/yapay-zeka/durum', { signal })).data),
    retry: 1,
    staleTime: 60_000,
  });
}

/** Küçültülmüş fotoğrafı (data URL) okutur. Fotoğraf sorgu önbelleğinde saklanmaz. */
/** Fotoğrafın base64 metni. */
async function base64(foto: Blob): Promise<string> {
  const okuyucu = new FileReader();
  const metin = await new Promise<string>((coz, reddet) => {
    okuyucu.onload = () => coz(String(okuyucu.result));
    okuyucu.onerror = () => reddet(new Error('Fotoğraf okunamadı.'));
    okuyucu.readAsDataURL(foto);
  });
  return metin.slice(metin.indexOf(',') + 1);
}

export async function kartviziOku(foto: Blob, sinyal: AbortSignal): Promise<Sema<'YzKartvizit'>> {
  // `AbortSignal.any` eski iPhone'larda yoktur. İki neden tek denetleyicide birleşir.
  const istek = new AbortController();
  const kes = () => istek.abort();
  const zaman = setTimeout(kes, OKUMA_SURESI_MS);
  sinyal.addEventListener('abort', kes);
  try {
    const { data } = await api.POST('/yapay-zeka/kartvizit', {
      body: { foto: await base64(foto) },
      signal: istek.signal,
    });
    return dolu(data);
  } finally {
    clearTimeout(zaman);
    sinyal.removeEventListener('abort', kes);
  }
}
