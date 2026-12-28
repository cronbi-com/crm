/**
 * Aynı isteğin ikinci kayıt açmasını önler. Aynı kural backend'de `crm/istek_tekrari.py` dosyasındadır.
 *
 * İstek `Idempotency-Key` başlığını taşır. Aynı anahtar ikinci kez gelirse ilk kaydın yanıtı döner.
 * Anahtar kişiye, projeye ve işleme özeldir. Hata veren istek anahtarı harcamaz.
 */
import { HttpResponse } from 'msw';
import { baglamAl, hata } from './yardimci';

type Yanit = HttpResponse<string | null> | HttpResponse<never> | Response;
interface Bilgi {
  request: Request;
  params: Record<string, string | readonly string[] | undefined>;
}

const BICIM = /^[A-Za-z0-9-]{8,80}$/;
let sonuclar = new Map<string, Promise<{ govde: string; durum: number } | null>>();

/** Örnek veri başa dönünce çağrılır. */
export function istekleriSifirla(): void {
  sonuclar = new Map();
}

export const birKez =
  <B extends Bilgi>(islem: string, is: (bilgi: B) => Promise<Yanit>) =>
  async (bilgi: B): Promise<HttpResponse<string>> => {
    const calistir = async () => (await is(bilgi)) as HttpResponse<string>;
    const istekAnahtari = bilgi.request.headers.get('Idempotency-Key');
    if (!istekAnahtari) return calistir();
    const b = baglamAl();
    if (b instanceof HttpResponse) return b as HttpResponse<string>;
    if (!BICIM.test(istekAnahtari)) {
      return hata(
        400,
        'anahtar-gecersiz',
        'İstek anahtarı geçersiz. Sayfayı yenileyin.',
      ) as HttpResponse<string>;
    }
    const anahtar = [
      b.proje,
      b.oturum.kullanici.eposta,
      islem,
      bilgi.params.kod,
      istekAnahtari,
    ].join('\n');
    // Bekleme yalnız önceki istek varsa yapılır. Böylece aynı anda gelen iki istek iki kayıt açmaz.
    const bekleyen = sonuclar.get(anahtar);
    const onceki = bekleyen ? await bekleyen : null;
    if (onceki) {
      return new HttpResponse(onceki.govde, {
        status: onceki.durum,
        headers: { 'Content-Type': 'application/json', 'X-Ornek-Veri': '1' },
      });
    }
    const yanit = calistir();
    sonuclar.set(
      anahtar,
      yanit.then(async (y) => (y.ok ? { govde: await y.clone().text(), durum: y.status } : null)),
    );
    return yanit;
  };
