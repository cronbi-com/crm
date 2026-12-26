/**
 * Örnek API'nin kartvizit okuma ucu. Kuralları backend'de `yapay_zeka/kartvizit.py` dosyasındadır.
 *
 * Örnek API'nin arkasında yapay zekâ yoktur. Bu yüzden kartı okumuş gibi yapmaz: her zaman
 * "okunmadı" der. Testler kendi cevabını `kartvizitCevabiSec` ile verir.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { govdeOku, yazanBaglami } from './crm';
import type { Sema } from './tipler';
import { API, hata, yanit } from './yardimci';

type Kartvizit = Sema<'YzKartvizit'>;

const EN_BUYUK_HARF = 5_592_410;
/** JPEG, PNG ve WEBP dosyasının base64 yazımının ilk harfleri. */
const IMZALAR = ['/9j/', 'iVBORw0KGgo', 'UklGR'];

export const KART_OKUNMADI: Kartvizit = {
  okundu: false,
  uretim: 'kural',
  uretim_nedeni: {
    kod: 'kullanilamiyor',
    cumle: 'Örnek veride kart okunmaz. Bilgileri elle yazın.',
  },
  ad: '',
  soyad: '',
  unvan: '',
  kurum: '',
  telefonlar: [],
  eposta: '',
  site: '',
  adres: '',
  kontrol: [],
  cok_kart: false,
};

let cevap: Kartvizit = KART_OKUNMADI;

/** Yalnız testler çağırır. Girdisiz çağrı örnek cevabı geri getirir. */
export function kartvizitCevabiSec(yeni: Partial<Kartvizit> | null = null): void {
  cevap = yeni
    ? { ...KART_OKUNMADI, okundu: true, uretim: 'model', uretim_nedeni: null, ...yeni }
    : KART_OKUNMADI;
}

export const kartvizitIsleyicileri: HttpHandler[] = [
  http.post(`${API}/yapay-zeka/kartvizit`, async ({ request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const foto = (await govdeOku(request))?.foto;
    if (typeof foto === 'string' && foto.length > EN_BUYUK_HARF) {
      return hata(400, 'foto-buyuk', 'Fotoğraf çok büyük. Kartın fotoğrafını yeniden çekin.');
    }
    if (typeof foto !== 'string' || !IMZALAR.some((imza) => foto.startsWith(imza))) {
      return hata(400, 'foto-gecersiz', 'Fotoğraf açılamadı. Kartın fotoğrafını yeniden çekin.');
    }
    return yanit(cevap);
  }),
];
