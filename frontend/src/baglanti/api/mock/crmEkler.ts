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
import type { EkKaydi, KartBilgisi } from './crmYonetimVeri';
import {
  ayniYer,
  fotografMi,
  kardeslereBagla,
  KART_KIMLIGI,
  kartiVer,
  kartSatirlari,
  kartYeri,
  type KartKaydi,
} from './crmKart';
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

const KART_KAYDI = 'Destek talebine kartvizit eklenmez. Fotoğrafı dosya olarak ekleyin.';
const KART_BILGISI = 'Kartın bilgisi hatalı. Sayfayı yenileyin ve yeniden deneyin.';
const KART_DEGISMEZ = 'Bu fotoğrafı yalnız kaydın sorumlusu değiştirebilir.';
const KART_BASKASININ = 'Bu kart başka bir kayda ait. Yeni bir kart ekleyin.';
const KART_GECERSIZ = 'Bu fotoğraf açılamadı. JPG, PNG ya da WEBP fotoğrafı seçin.';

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
  if (!izinler(b).kendi_kaydini_silebilir) return false;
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
    kart: e.kart ? { kimlik: e.kart.kimlik, yuz: e.kart.yuz } : null,
  };
}

type KartGirdisi = { kart: KartBilgisi; kurum: string | null };

/** Kayda bağlı kişilerin kodları. Aday için ana kişi bu listede yoktur. */
export function bagliKisiler(tur: KayitTuru, kod: string): string[] {
  const depo = crmDeposu();
  if (tur === 'kurum') return depo.kisiler.filter((k) => k.kurum_kodu === kod).map((k) => k.kod);
  if (tur === 'kisi') return [kod];
  const ana = depo.firsatlar.find((f) => tur === 'firsat' && f.kod === kod)?.kisi_kodu;
  const baglar = depo.kisiBaglari.filter((x) => x.tur === tur && x.kayit === kod);
  return [...new Set([...(ana ? [ana] : []), ...baglar.map((x) => x.kisi)])];
}

/** Gelen kartı denetler. Kural backend'deki `_kart_hazirla` işlevinindir. */
function kartHazirla(b: Baglam, kayit: BagliKayit, form: FormData | null, foto: string) {
  const depo = crmDeposu();
  const oku = (ad: string) => {
    const deger = form?.get(ad);
    return typeof deger === 'string' ? deger : '';
  };
  const hatali = () => hata(400, 'kart-bilgisi', KART_BILGISI);
  const kimlik = oku('kart_kimligi') || `kart-${foto}`;
  const yuz = oku('kart_yuzu') || 'on';
  if ((yuz !== 'on' && yuz !== 'arka') || !KART_KIMLIGI.test(kimlik)) return hatali();
  const kisiler = kayit.tur === 'talep' ? [] : bagliKisiler(kayit.tur, kayit.kod);
  let secim = oku('kart_kisisi');
  if (kayit.tur === 'kisi') secim = kayit.kod;
  else if (secim === 'ana' && kayit.tur === 'firsat') secim = kisiler[0] ?? '';
  let ana = secim === 'ana' && kayit.tur === 'aday';
  if (secim && !ana && !kisiler.includes(secim)) return hatali();
  let kisi = ana || !secim ? undefined : secim;
  const satirlar = kartSatirlari(depo.ekler).filter((e) => e.kart.kimlik === kimlik);
  let kurum: string | null = null;
  if (satirlar.some((e) => ayniYer(e, kartYeri(kayit.tur, kayit.kod)))) {
    const eski = satirlar.find((e) => e.kart.yuz === yuz);
    if (eski) {
      if (!silebilir(b, kayit.sahip)) return hata(403, 'kart-degistirilemez', KART_DEGISMEZ);
      depo.ekler = depo.ekler.filter((e) => e.kart?.foto !== eski.kart.foto);
    }
    if (!ana && !kisi) {
      ana = satirlar.some((e) => e.kart.ana);
      kisi = satirlar.find((e) => e.kart.kisi)?.kart.kisi;
    }
  } else if (satirlar.length > 0) {
    return hata(409, 'kart-baska-kayitta', KART_BASKASININ);
  } else if (kayit.tur === 'firsat' || kayit.tur === 'kisi') {
    const liste = kayit.tur === 'firsat' ? depo.firsatlar : depo.kisiler;
    kurum = liste.find((x) => x.kod === kayit.kod)?.kurum_kodu ?? null;
  }
  return { kart: { kimlik, yuz, foto, ana, kisi }, kurum } satisfies KartGirdisi;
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
      const icerik = new Uint8Array(await dosya.arrayBuffer());
      const kartvizit = form?.get('kartvizit') === 'true';
      if (kartvizit && kayit.tur === 'talep') return hata(400, 'kart-kaydi', KART_KAYDI);
      if (kartvizit && !fotografMi(icerik)) return hata(400, 'kart-gecersiz', KART_GECERSIZ);
      const depo = crmDeposu();
      const kod = sonrakiKod(
        'EKL',
        depo.ekler.map((e) => e.kod),
      );
      const girdi = kartvizit ? kartHazirla(b, kayit, form, kod) : null;
      if (girdi instanceof HttpResponse) return girdi;
      const yeni: EkKaydi = {
        kod,
        ...(girdi ? { kart: girdi.kart } : {}),
        kayit_turu: kayit.tur,
        kayit_kodu: kayit.kod,
        ad,
        tur,
        icerik,
        ekleyen_kodu: b.ortakKodu ?? kayit.sahip ?? '',
        ...yazanBilgisi(b),
        tarih: meta.bugun,
      };
      depo.ekler.push(yeni);
      if (girdi) {
        const { kimlik, ana, kisi } = girdi.kart;
        kardeslereBagla(depo.ekler, { ...yeni, kart: girdi.kart } satisfies KartKaydi, girdi.kurum);
        if (ana || kisi) depo.ekler = kartiVer(depo.ekler, kimlik, kisi ?? null);
      }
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
    const { kod, kart } = bulunan.ek;
    // Kartvizit birden çok kayda bağlı olabilir. Hepsinden birlikte silinir.
    depo.ekler = depo.ekler.filter((e) => e.kod !== kod && (!kart || e.kart?.foto !== kart.foto));
    denetimYaz(
      b,
      'dosya',
      `“${bulunan.kayit.ad}” ${bulunan.kayit.tur === 'talep' ? 'talebinden' : 'kaydından'} “${bulunan.ek.ad}” dosyasını sildi.`,
      bulunan.kayit,
    );
    return bosYanit();
  }),
];
