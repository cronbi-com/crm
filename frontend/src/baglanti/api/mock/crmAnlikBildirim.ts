/**
 * Anlık bildirim: kullanıcının bildirim açtığı telefon ve bilgisayarlar.
 *
 * Örnek API sunucu gibi davranır:
 * - Kullanıcı yalnız kendi cihazlarını görür, açar ve kapatır.
 * - Tarayıcıya başkası girince cihaz ona geçer.
 * - Yalnız bilinen bildirim servislerinin adresi kabul edilir.
 *
 * Örnek API gerçek bildirim göndermez. Deneme ucu bunu açıkça söyler.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, kullaniciKimligi } from './crm';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, hata, HATALAR, yanit, type Baglam } from './yardimci';

const EN_COK_CIHAZ = 10;
/** Yalnız örnek veri içindir. Özel anahtarı saklanmadı, bu anahtarla bildirim gönderilemez. */
const ORNEK_ANAHTAR =
  'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4';
const SERVIS =
  /^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.(push\.apple|notify\.windows)\.com)\//;

async function ozet(adres: string): Promise<string> {
  const bayt = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(adres));
  return Array.from(new Uint8Array(bayt), (b) => b.toString(16).padStart(2, '0')).join('');
}

function durum(b: Baglam): Sema<'CrmAnlikBildirim'> {
  const kisi = kullaniciKimligi(b);
  const cihazlar = [...crmDeposu().anlikCihazlar].filter(([, c]) => c.kullanici === kisi);
  return {
    hazir: true,
    acik_anahtar: ORNEK_ANAHTAR,
    cihazlar: cihazlar.map(([kod, c]) => ({ kod, ad: c.ad, eklendi: meta.bugun })),
    cumle:
      cihazlar.length > 0
        ? `Anlık bildirim ${cihazlar.length} cihazınızda açık.`
        : 'Anlık bildirim hiçbir cihazınızda açık değil.',
  };
}

export const crmAnlikBildirimIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/anlik-bildirim`, () => {
    const b = baglamAl();
    return b instanceof HttpResponse ? b : yanit(durum(b));
  }),

  http.post(`${API}/crm/anlik-bildirim/cihazlar`, async ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const govde = (await request.json()) as Partial<Sema<'CrmAnlikCihazEkleme'>> | null;
    if (!govde?.adres || !SERVIS.test(govde.adres) || !govde.acik_anahtar || !govde.gizli)
      return hata(400, 'cihaz-gecersiz', 'Bu tarayıcı anlık bildirim için desteklenmiyor.');
    const cihazlar = crmDeposu().anlikCihazlar;
    const kisi = kullaniciKimligi(b);
    const kod = await ozet(govde.adres);
    const benim = [...cihazlar.values()].filter((c) => c.kullanici === kisi).length;
    if (cihazlar.get(kod)?.kullanici !== kisi && benim >= EN_COK_CIHAZ)
      return hata(
        409,
        'cihaz-siniri',
        `En çok ${EN_COK_CIHAZ} cihazda açabilirsiniz. Önce bir cihazı kaldırın.`,
      );
    cihazlar.set(kod, { kullanici: kisi, ad: govde.cihaz_adi?.trim() || 'Adsız cihaz' });
    return yanit(durum(b));
  }),

  http.delete(`${API}/crm/anlik-bildirim/cihazlar/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const cihazlar = crmDeposu().anlikCihazlar;
    const kod = String(params.kod);
    if (cihazlar.get(kod)?.kullanici === kullaniciKimligi(b)) cihazlar.delete(kod);
    return yanit(durum(b));
  }),

  http.post(`${API}/crm/anlik-bildirim/cihazlar/:kod/dene`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (crmDeposu().anlikCihazlar.get(String(params.kod))?.kullanici !== kullaniciKimligi(b))
      return HATALAR.kayitYok();
    const sonuc: Sema<'CrmAnlikDeneme'> = {
      gonderildi: false,
      cumle: 'Örnek veri açık. Bu yüzden gerçek bildirim gönderilmedi.',
    };
    return yanit(sonuc);
  }),
];
