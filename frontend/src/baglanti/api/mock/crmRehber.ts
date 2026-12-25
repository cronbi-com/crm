/**
 * Kişi rehberi: Google Kişiler ve Microsoft Kişiler.
 *
 * Örnek API sunucu gibi davranır:
 * - Rehberdeki yeni kişi CRM'e kendiliğinden girmez. Kullanıcı kişiyi seçer.
 * - Kişi kartı dosyası yalnız kullanıcının görebildiği kişileri taşır.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { crmDeposu, izinler, kullaniciKimligi, sonrakiKod } from './crm';
import { BAGLANTI_TURLERI, ORNEK_REHBER } from './crmBaglantiVeri';
import type { KisiKaydi } from './crmVeri';
import type { Sema } from './tipler';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

const SECIM_SINIRI = 200;
const REHBERLER = ['google-kisiler', 'microsoft-kisiler'] as const;

/** Rehber okunamıyorsa nedenini söyleyen yanıtı döner. */
function engel(b: Baglam, turAdi: unknown): HttpResponse<never> | ReturnType<typeof hata> | null {
  const tur = REHBERLER.find((x) => x === turAdi);
  if (tur === undefined) return HATALAR.kayitYok();
  const { ad } = BAGLANTI_TURLERI[tur];
  const kullanici = kullaniciKimligi(b);
  const kayit = crmDeposu().baglantilar.find((x) => x.kullanici === kullanici && x.tur === tur);
  if (!kayit) return hata(409, 'baglanti-yok', `${ad} hesabınız bağlı değil.`);
  if (kayit.durum === 'hata') {
    const metin = `${ad} bağlantısı çalışmıyor. Hesabınızı yeniden bağlayın.`;
    return hata(409, 'baglanti-hatali', metin);
  }
  return null;
}

function yeniler(): Sema<'CrmRehberKisisi'>[] {
  const { kisiler } = crmDeposu();
  return ORNEK_REHBER.filter(
    (r) =>
      !kisiler.some(
        (k) =>
          (r.eposta !== null && k.eposta === r.eposta) ||
          (r.telefon !== null && k.telefon === r.telefon),
      ),
  );
}

const kacir = (metin: string) => metin.replace(/[\\;,]/g, (x) => `\\${x}`);

function kart(k: KisiKaydi): string {
  const [soyad = '', ...ilk] = k.ad.split(' ').reverse();
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${kacir(soyad)};${kacir(ilk.reverse().join(' '))};;;`,
    `FN:${kacir(k.ad)}`,
    ...(k.unvan ? [`TITLE:${kacir(k.unvan)}`] : []),
    ...(k.telefon ? [`TEL;TYPE=CELL:${kacir(k.telefon)}`] : []),
    ...(k.eposta ? [`EMAIL;TYPE=INTERNET:${kacir(k.eposta)}`] : []),
    'END:VCARD',
    '',
  ].join('\r\n');
}

export const crmRehberIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/rehber/kart`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const benim = crmDeposu().kisiler.filter((k) => k.sahip_kodu === b.ortakKodu);
    return yanit({
      dosya_adi: 'crm-kisileri.vcf',
      kisi_sayisi: benim.length,
      icerik: benim.map(kart).join(''),
    } satisfies Sema<'CrmKisiKarti'>);
  }),

  http.get(`${API}/crm/kisiler/:kod/kart`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const k = crmDeposu().kisiler.find((x) => x.kod === params.kod);
    if (!k || !gorebilir(b, k.sahip_kodu)) return HATALAR.kayitYok();
    return yanit({
      dosya_adi: `${k.kod}.vcf`,
      kisi_sayisi: 1,
      icerik: kart(k),
    } satisfies Sema<'CrmKisiKarti'>);
  }),

  http.get(`${API}/crm/rehber/:tur`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorun = engel(b, params.tur);
    if (sorun) return sorun;
    const kisiler = yeniler();
    return yanit({
      kisiler,
      cumle:
        kisiler.length > 0
          ? `Rehberinizde CRM'de olmayan ${kisiler.length} kişi var.`
          : "Rehberinizdeki kişilerin hepsi CRM'de var.",
      secim_siniri: SECIM_SINIRI,
    } satisfies Sema<'CrmRehberKisileri'>);
  }),

  http.post(`${API}/crm/rehber/:tur`, async ({ params, request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (!izinler(b).kayit_yazabilir) return HATALAR.yetkiYok();
    const govde = (await request.json().catch(() => null)) as Sema<'CrmRehberSecimi'> | null;
    const kimlikler = Array.isArray(govde?.kimlikler) ? govde.kimlikler : [];
    if (kimlikler.length === 0) return hata(400, 'alan-eksik', 'En az bir kişi seçin.');
    const sorun = engel(b, params.tur);
    if (sorun) return sorun;
    const depo = crmDeposu();
    const secilen = yeniler().filter((k) => kimlikler.includes(k.kimlik));
    for (const k of secilen) {
      depo.kisiler.push({
        kod: sonrakiKod(
          'KSI',
          depo.kisiler.map((x) => x.kod),
        ),
        ad: k.ad,
        unvan: k.unvan,
        kurum_kodu: null,
        telefon: k.telefon,
        eposta: k.eposta,
        sahip_kodu: b.ortakKodu ?? '',
      });
    }
    return yanit({
      eklenen: secilen.length,
      atlanan: [],
      cumle: secilen.length > 0 ? `${secilen.length} kişi CRM'e eklendi.` : 'Yeni kişi eklenmedi.',
    } satisfies Sema<'CrmRehberSonucu'>);
  }),
];
