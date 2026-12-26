/**
 * E-postanın CC ve BCC adresleri ile dosya ekleri. Kurallar backend'deki `eposta_ekleri.py` ile aynıdır:
 * - Kullanıcı yalnız e-postanın bağlı olduğu kaydın dosyasını ekler. Göremediği dosya bulunamadı sayılır.
 * - Aranmak istemeyen müşterinin adresi CC ve BCC satırına yazılamaz.
 */
import { adayGruplari, crmDeposu } from './crm';
import { boyutCumlesi, gorunenEk } from './crmEkler';
import type { EkKaydi } from './crmYonetimVeri';
import type { Sema } from './tipler';
import { hata, HATALAR, type Baglam } from './yardimci';

const EN_COK_ADRES = 10;
const EN_COK_EK = 5;
const EN_BUYUK_TOPLAM = 10 * 1024 * 1024;
const ADRES = /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\]+\.[^\s@<>()[\],;:"\\]+$/;

type Red = { yanit: ReturnType<typeof hata> };
const red = (mesaj: string): Red => ({ yanit: hata(400, 'alan-gecersiz', mesaj) });

const yaziListesi = (deger: unknown): string[] | null =>
  Array.isArray(deger) && deger.every((x) => typeof x === 'string') ? deger : null;

function liste(gelen: unknown, haric: Set<string>): string[] | Red {
  if (gelen === undefined || gelen === null) return [];
  const adresler = yaziListesi(gelen);
  if (!adresler) return red('E-posta adresleri okunamadı. Sayfayı yeniden açın.');
  if (adresler.length > EN_COK_ADRES) return red(`Bir satıra en çok ${EN_COK_ADRES} adres yazın.`);
  const bozuk = adresler.find((adres) => adres.length > 140 || !ADRES.test(adres));
  if (bozuk !== undefined) {
    return red(`“${bozuk.slice(0, 60)}” geçerli bir e-posta adresi değil. Adresi düzeltin.`);
  }
  return adresler.filter((adres) => {
    const kucuk = adres.toLowerCase();
    if (haric.has(kucuk)) return false;
    haric.add(kucuk);
    return true;
  });
}

/** CC ve BCC adresleri. Alıcının kendisi ve iki satırda da yazan adres bir kez kalır. */
export function adresleriCoz(
  govde: Record<string, unknown>,
  alici = '',
): { cc: string[]; bcc: string[] } | Red {
  const gorulen = new Set([alici.toLowerCase()]);
  const cc = liste(govde.cc, gorulen);
  if ('yanit' in cc) return cc;
  const bcc = liste(govde.bcc, gorulen);
  return 'yanit' in bcc ? bcc : { cc, bcc };
}

export function istemeyeniReddet(adresler: readonly string[]): Red | null {
  const istemeyen = new Set(
    crmDeposu()
      .adaylar.filter((a) => a.eposta && adayGruplari(a).arama === 'aramayin')
      .map((a) => String(a.eposta).toLowerCase()),
  );
  const adres = adresler.find((a) => istemeyen.has(a.toLowerCase()));
  return adres ? red(`Bu adres e-posta almak istemiyor: ${adres}. Adresi çıkarın.`) : null;
}

/** Seçilen dosyalar. Görülmeyen dosya 404, başka kaydın dosyası 400 verir. */
export function dosyalariBul(
  b: Baglam,
  kayitTuru: unknown,
  kayitKodu: unknown,
  gelen: unknown,
): EkKaydi[] | Red {
  if (gelen === undefined || gelen === null) return [];
  const ham = yaziListesi(gelen);
  if (!ham) return red('Dosyalar okunamadı. Sayfayı yeniden açın.');
  const kodlar = [...new Set(ham)];
  if (kodlar.length > EN_COK_EK) return red(`En çok ${EN_COK_EK} dosya ekleyebilirsiniz.`);
  const secilen: EkKaydi[] = [];
  for (const kod of kodlar) {
    const bulunan = gorunenEk(b, kod);
    if (!bulunan) return { yanit: HATALAR.kayitYok() };
    if (bulunan.kayit.tur !== kayitTuru || bulunan.kayit.kod !== kayitKodu) {
      return red('Yalnız bu kaydın dosyalarını ekleyebilirsiniz.');
    }
    secilen.push(bulunan.ek);
  }
  const toplam = secilen.reduce((t, ek) => t + ek.icerik.byteLength, 0);
  return toplam > EN_BUYUK_TOPLAM ? red('Dosyaların toplamı en çok 10 MB olabilir.') : secilen;
}

export const ekSatirlari = (ekler: readonly EkKaydi[]): Sema<'CrmEpostaEki'>[] =>
  ekler.map((ek) => ({ ad: ek.ad, tur: ek.tur, aciklama: boyutCumlesi(ek.icerik.byteLength) }));
