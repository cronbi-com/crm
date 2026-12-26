/**
 * CRM dosya ekleri: aday, fırsat, kişi, kurum ve destek talebine bağlı dosyalar.
 *
 * Örnek API sunucu gibi davranır:
 * - Dosya en çok 10 MB olur. Yalnız izinli uzantılar kabul edilir.
 * - İçerik türünü sunucu uzantıdan belirler. Tarayıcının söylediği türe güvenilmez.
 * - Dosya adı temizlenir: klasör yolu, denetim karakteri ve yasak işaret atılır.
 * - Dosya eklenince kaydın geçmişine yazılır.
 * - Kullanıcı kaydı göremiyorsa dosya da bulunamadı sayılır.
 *
 * Baytlar bellekte durur. Sayfa yenilenince eklenen dosyalar gider.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  bildirimEkle,
  crmDeposu,
  denetimYaz,
  gorunenTalep,
  hareketEkle,
  izinler,
  kayitBul,
  ortakAdi,
  silenBaglami,
  sizMi,
  sonrakiKod,
  yazanBaglami,
  yazanBilgisi,
} from './crm';
import type { EkKaydi } from './crmYonetimVeri';
import { birKez } from './crmTekrar';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, bosYanit, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type KayitTuru = Sema<'CrmKayitTuru'>;

const EN_BUYUK = 10 * 1024 * 1024;
const AD_EN_UZUN = 100;
const KAYIT_TURLERI = new Set<string>(['aday', 'firsat', 'kisi', 'kurum', 'talep']);
/** İzinli uzantılar ve sunucunun o uzantıya verdiği içerik türü. */
const TURLER: Readonly<Record<string, string>> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  csv: 'text/csv',
  txt: 'text/plain',
};
const KURAL =
  'Dosya en çok 10 MB olabilir. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ve TXT dosyası ekleyebilirsiniz.';
const TUR_HATASI =
  'Bu dosya türü eklenemez. PDF, PNG, JPG, WEBP, DOCX, XLSX, CSV ya da TXT dosyası seçin.';

const ondalik = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

export function boyutCumlesi(bayt: number): string {
  if (bayt < 1024) return `Dosya ${bayt} bayt boyutunda.`;
  if (bayt < 1024 * 1024) return `Dosya ${ondalik.format(bayt / 1024)} KB boyutunda.`;
  return `Dosya ${ondalik.format(bayt / (1024 * 1024))} MB boyutunda.`;
}

/**
 * Dosya adını temizler. Klasör yolunu, denetim karakterlerini ve dosya sisteminin yasak
 * işaretlerini atar. Uzantı küçük harfe çevrilir. Ad çok uzunsa uzantı korunarak kısaltılır.
 */
export function temizDosyaAdi(ham: string): { ad: string; uzanti: string } {
  const son = ham.split(/[\\/]/).pop() ?? '';
  const temiz = son
    .normalize('NFC')
    .replace(/[\p{Cc}<>:"|?*]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '');
  const nokta = temiz.lastIndexOf('.');
  const uzanti = nokta > 0 ? temiz.slice(nokta + 1).toLowerCase() : '';
  const govde = (nokta > 0 ? temiz.slice(0, nokta) : temiz).trim() || 'dosya';
  const kisa = govde.slice(0, AD_EN_UZUN - uzanti.length - 1).trim();
  return { ad: uzanti ? `${kisa}.${uzanti}` : kisa, uzanti };
}

/** Dosyanın bağlı olduğu kayıt. `sahip` kaydın sorumlusudur. Talebin sorumlusu olmayabilir. */
type BagliKayit = { tur: KayitTuru; kod: string; sahip: string | null; ad: string };

/** Kaydı bulur. Kullanıcı kaydı göremiyorsa `null` döner. Talebin görünürlüğünü destek uçları bilir. */
function gorunenKayit(b: Baglam, tur: unknown, kod: unknown): BagliKayit | null {
  if (typeof tur !== 'string' || !KAYIT_TURLERI.has(tur) || typeof kod !== 'string') return null;
  if (tur === 'talep') {
    const talep = gorunenTalep(b, kod);
    return talep ? { tur, kod, sahip: talep.sorumlu, ad: talep.ad } : null;
  }
  const kayit = kayitBul(tur as KayitTuru, kod);
  return kayit && gorebilir(b, kayit.sahip)
    ? { tur: tur as KayitTuru, kod, sahip: kayit.sahip, ad: kayit.ad }
    : null;
}

/**
 * Dosyayı kaydın sorumlusu ya da yönetim ekibi siler. Rolün silme izni de gerekir.
 * Kayıt zaten görünen kayıttır. Bu yüzden personel için ek kapsam denetimi gerekmez.
 */
function silebilir(b: Baglam, sahip: string | null): boolean {
  if (!izinler(b).kayit_silebilir) return false;
  return b.personel || b.ortakKodu === sahip;
}

/** Cümlede kaydın nasıl anıldığı. Örnek: “Fatura ekranı açılmıyor” talebine. */
const kayitaYonelik = (kayit: BagliKayit) =>
  `“${kayit.ad}” ${kayit.tur === 'talep' ? 'talebine' : 'kaydına'}`;

function ekSatiri(b: Baglam, e: EkKaydi, sahip: string | null): Sema<'CrmEk'> {
  return {
    kod: e.kod,
    ad: e.ad,
    boyut: e.icerik.byteLength,
    boyut_cumlesi: boyutCumlesi(e.icerik.byteLength),
    tur: e.tur,
    ekleyen_adi: e.personel_adi ?? ortakAdi(e.ekleyen_kodu),
    siz: sizMi(b, { yapan: e.ekleyen_kodu, personel_eposta: e.personel_eposta }),
    tarih: e.tarih,
    silinebilir: silebilir(b, sahip),
  };
}

/** Dosyayı ve bağlı kaydını bulur. Kullanıcı kaydı göremiyorsa `null` döner. */
export function gorunenEk(b: Baglam, kod: string) {
  const ek = crmDeposu().ekler.find((e) => e.kod === kod);
  const kayit = ek ? gorunenKayit(b, ek.kayit_turu, ek.kayit_kodu) : null;
  return ek && kayit ? { ek, kayit } : null;
}

export const crmEkIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/ekler`, ({ request }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const kayit = gorunenKayit(b, sorgu.get('kayit_turu'), sorgu.get('kayit_kodu'));
    if (!kayit) return HATALAR.kayitYok();
    const ekler = crmDeposu()
      .ekler.filter((e) => e.kayit_turu === kayit.tur && e.kayit_kodu === kayit.kod)
      .sort((x, y) => y.tarih.localeCompare(x.tarih) || y.kod.localeCompare(x.kod))
      .map((e) => ekSatiri(b, e, kayit.sahip));
    return yanit({
      ekler,
      kural_cumlesi: KURAL,
      izinli_uzantilar: Object.keys(TURLER).map((uzanti) => `.${uzanti}`),
    } satisfies Sema<'CrmEkListesi'>);
  }),

  http.post(
    `${API}/crm/ekler`,
    birKez('ek', async ({ request }) => {
      const b = yazanBaglami();
      if (b instanceof HttpResponse) return b;
      const form = await request.formData().catch(() => null);
      const kayit = gorunenKayit(b, form?.get('kayit_turu'), form?.get('kayit_kodu'));
      if (!kayit) return HATALAR.kayitYok();
      const dosya = form?.get('dosya');
      if (!(dosya instanceof File)) return hata(400, 'dosya-yok', 'Bir dosya seçin.');
      if (dosya.size === 0) return hata(400, 'dosya-bos', 'Dosya boş. Başka bir dosya seçin.');
      if (dosya.size > EN_BUYUK) return hata(400, 'dosya-buyuk', 'Dosya en çok 10 MB olabilir.');
      const { ad, uzanti } = temizDosyaAdi(dosya.name);
      const tur = Object.hasOwn(TURLER, uzanti) ? TURLER[uzanti] : undefined;
      if (!tur) return hata(400, 'dosya-turu', TUR_HATASI);
      const depo = crmDeposu();
      const yeni: EkKaydi = {
        kod: sonrakiKod(
          'EKL',
          depo.ekler.map((e) => e.kod),
        ),
        kayit_turu: kayit.tur,
        kayit_kodu: kayit.kod,
        ad,
        tur,
        icerik: new Uint8Array(await dosya.arrayBuffer()),
        ekleyen_kodu: b.ortakKodu ?? kayit.sahip ?? '',
        ...yazanBilgisi(b),
        tarih: meta.bugun,
      };
      depo.ekler.push(yeni);
      // Talebin kayıt geçmişi yoktur. Talebin kendi yazışma akışı vardır.
      if (kayit.tur !== 'talep' && kayit.sahip !== null) {
        hareketEkle(b, kayit.tur, kayit.kod, kayit.sahip, { tur: 'dosya', ozet: ad });
      }
      denetimYaz(b, 'dosya', `${kayitaYonelik(kayit)} “${ad}” dosyasını ekledi.`, kayit);
      if (kayit.sahip !== null) {
        bildirimEkle(b, kayit.sahip, {
          tur: 'dosya',
          cumle:
            kayit.tur === 'talep'
              ? `${b.oturum.kullanici.ad} ${kayitaYonelik(kayit)} “${ad}” dosyasını ekledi.`
              : `${b.oturum.kullanici.ad} “${kayit.ad}” kaydınıza “${ad}” dosyasını ekledi.`,
          kayit_turu: kayit.tur,
          kayit_kodu: kayit.kod,
        });
      }
      return yanit(ekSatiri(b, yeni, kayit.sahip), 201);
    }),
  ),

  http.get(`${API}/crm/ekler/:kod`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const bulunan = gorunenEk(b, String(params.kod));
    if (!bulunan) return HATALAR.kayitYok();
    // Tarayıcı dosyayı açmaz, indirir. İçerik türünü de kendisi tahmin etmez.
    return new HttpResponse(bulunan.ek.icerik.slice().buffer, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(bulunan.ek.ad)}`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
        'X-Ornek-Veri': '1',
      },
    });
  }),

  http.delete(`${API}/crm/ekler/:kod`, ({ params }) => {
    const b = silenBaglami();
    if (b instanceof HttpResponse) return b;
    const bulunan = gorunenEk(b, String(params.kod));
    if (!bulunan) return HATALAR.kayitYok();
    if (!silebilir(b, bulunan.kayit.sahip)) return HATALAR.yetkiYok();
    const depo = crmDeposu();
    depo.ekler = depo.ekler.filter((e) => e.kod !== bulunan.ek.kod);
    denetimYaz(
      b,
      'dosya',
      `“${bulunan.kayit.ad}” ${bulunan.kayit.tur === 'talep' ? 'talebinden' : 'kaydından'} “${bulunan.ek.ad}” dosyasını sildi.`,
      bulunan.kayit,
    );
    return bosYanit();
  }),
];
