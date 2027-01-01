/**
 * CRM listelerinin koşullu filtresi ve sütun sıralaması. Altı kayıt listesi aynı kuralı kullanır.
 * Kurallar sunucudaki `crm/liste_suzgeci.py` dosyasıyla aynıdır.
 *
 * - Olumsuz koşullar değeri boş olan kaydı da getirir.
 * - "Son 7 gün" bugünü de sayar. Hafta pazartesi başlar.
 * - Boş değer iki sıralama yönünde de sondadır.
 */
import { telefonAnahtari } from '../crmTelefon';
import { telefonUyar } from './crmSayfalama';
import { sehirYaz } from './crmBolge';
import {
  degersizMi,
  degerUygunMu,
  EN_COK_KURAL,
  EN_COK_SIRA,
  grupMu,
  ISLEMLER,
  sayiMi,
  trSirala,
  type Donem,
  type ListeAlani,
  type ListeKosulu,
  type ListeKuralGrubu,
  type ListeKurali,
} from '../crmListeIslemleri';
import { hata, type OrnekYanit } from './yardimci';

export type Satir = Record<string, unknown>;
export interface Sira {
  alan: string;
  ters: boolean;
}

const KOSUL_EN_UZUN = 8000;
const OKUNAMADI = 'Filtre okunamadı. Filtreyi temizleyip yeniden kurun.';

/** Filtre ya da sıralama geçersiz. Metin, kullanıcının okuyacağı cümledir. */
export class SuzgecGecersiz extends Error {}

export const bosMu = (deger: unknown) => deger === null || deger === undefined || deger === '';
const kucuk = (deger: unknown) => String(deger).toLocaleLowerCase('tr');
const nesneMi = (deger: unknown): deger is Record<string, unknown> =>
  typeof deger === 'object' && deger !== null && !Array.isArray(deger);

function kuraliDenetle(kural: Record<string, unknown>, alanlar: readonly ListeAlani[]): void {
  const alan = alanlar.find((a) => a.alan === kural.alan);
  if (!alan) throw new SuzgecGecersiz('Filtredeki alan bu listede yok.');
  const islem = ISLEMLER[alan.tur].find((i) => i === kural.islem);
  if (!islem) throw new SuzgecGecersiz(`“${alan.ad}” alanı için bu koşul kullanılamaz.`);
  if (!degerUygunMu(alan.tur, islem, kural.deger)) {
    throw new SuzgecGecersiz(`“${alan.ad}” alanının filtre değerini düzeltin.`);
  }
  // Eski kayıtlı görünümde şehir başka yazımla durabilir. Örnek: "istanbul".
  if (alan.alan === 'eposta_turu' && Array.isArray(kural.deger)) {
    kural.deger = kural.deger.map((x) => (x === 'Ücretsiz' ? 'Kişisel (Gmail gibi)' : x));
  }
  if (alan.alan === 'sehir' && Array.isArray(kural.deger)) {
    kural.deger = kural.deger.map((x) => sehirYaz(String(x)));
  }
}

function grubuDenetle(grup: unknown, alanlar: readonly ListeAlani[], ust: boolean): number {
  if (
    !nesneMi(grup) ||
    (grup.bag !== 've' && grup.bag !== 'veya') ||
    !Array.isArray(grup.kurallar) ||
    (grup.kurallar.length === 0 && !ust)
  ) {
    throw new SuzgecGecersiz(OKUNAMADI);
  }
  let sayi = 0;
  for (const oge of grup.kurallar as unknown[]) {
    if (!nesneMi(oge) || ('kurallar' in oge && !ust)) throw new SuzgecGecersiz(OKUNAMADI);
    if ('kurallar' in oge) sayi += grubuDenetle(oge, alanlar, false);
    else {
      kuraliDenetle(oge, alanlar);
      sayi += 1;
    }
  }
  return sayi;
}

export function kosulOku(metin: string | null, alanlar: readonly ListeAlani[]): ListeKosulu | null {
  if (!metin) return null;
  if (metin.length > KOSUL_EN_UZUN) throw new SuzgecGecersiz(OKUNAMADI);
  let ham: unknown;
  try {
    ham = JSON.parse(metin);
  } catch {
    throw new SuzgecGecersiz(OKUNAMADI);
  }
  const sayi = grubuDenetle(ham, alanlar, true);
  if (sayi > EN_COK_KURAL) {
    throw new SuzgecGecersiz(`Bir filtrede en çok ${EN_COK_KURAL} koşul olabilir.`);
  }
  return sayi > 0 ? (ham as ListeKosulu) : null;
}

export function siralaOku(metin: string | null, alanlar: readonly ListeAlani[]): Sira[] {
  if (!metin) return [];
  const siralar = metin
    .split(',')
    .map((parca) => ({ alan: parca.replace(/^-/, ''), ters: parca.startsWith('-') }));
  const adlar = new Set(siralar.map((s) => s.alan));
  if (
    siralar.length > EN_COK_SIRA ||
    adlar.size !== siralar.length ||
    siralar.some((s) => !alanlar.some((a) => a.alan === s.alan))
  ) {
    throw new SuzgecGecersiz('Sıralama okunamadı. Sıralamayı kaldırıp yeniden seçin.');
  }
  return siralar;
}

const gunEkle = (gun: string, fark: number) => {
  const tarih = new Date(`${gun}T00:00:00Z`);
  tarih.setUTCDate(tarih.getUTCDate() + fark);
  return tarih.toISOString().slice(0, 10);
};

/** Dönemin ilk ve son günü. */
export function donemAraligi(donem: Donem, bugun: string): readonly [string, string] {
  if (donem === 'bugun' || donem === 'dun' || donem === 'yarin') {
    const gun = gunEkle(bugun, donem === 'bugun' ? 0 : donem === 'dun' ? -1 : 1);
    return [gun, gun];
  }
  const yon = donem.startsWith('gecen') ? -1 : donem.startsWith('gelecek') ? 1 : 0;
  if (donem.endsWith('hafta')) {
    const haftaninGunu = (new Date(`${bugun}T00:00:00Z`).getUTCDay() + 6) % 7;
    const bas = gunEkle(bugun, 7 * yon - haftaninGunu);
    return [bas, gunEkle(bas, 6)];
  }
  const ayBasi = (fark: number) => {
    const [yil = 0, ay = 1] = bugun.split('-').map(Number);
    return new Date(Date.UTC(yil, ay - 1 + fark, 1)).toISOString().slice(0, 10);
  };
  return [ayBasi(yon), gunEkle(ayBasi(yon + 1), -1)];
}

function tariheUyar({ islem, deger }: ListeKurali, gun: string, bugun: string): boolean {
  if (islem === 'gunu') return gun === deger;
  if (islem === 'once') return gun < String(deger);
  if (islem === 'sonra') return gun > String(deger);
  let aralik: readonly [string, string];
  if (islem === 'arasinda') aralik = deger as [string, string];
  else if (islem === 'donem') aralik = donemAraligi(deger as Donem, bugun);
  else if (islem === 'son-gun') aralik = [gunEkle(bugun, 1 - Number(deger)), bugun];
  else aralik = [bugun, gunEkle(bugun, Number(deger) - 1)];
  return aralik[0] <= gun && gun <= aralik[1];
}

function sayiyaUyar({ islem, deger }: ListeKurali, x: number): boolean {
  if (islem === 'arasinda') {
    const [bas, bit] = deger as [number, number];
    return bas <= x && x <= bit;
  }
  const aranan = Number(deger);
  if (islem === 'esit') return x === aranan;
  if (islem === 'esit-degil') return x !== aranan;
  if (islem === 'buyuk') return x > aranan;
  if (islem === 'en-az') return x >= aranan;
  return islem === 'kucuk' ? x < aranan : x <= aranan;
}

function metneUyar({ alan, islem, deger }: ListeKurali, x: string): boolean {
  const aranan = kucuk(deger).trim();
  if (alan === 'telefon' && (islem === 'icerir' || islem === 'icermez'))
    return telefonUyar(aranan, x) === (islem === 'icerir');
  if (alan === 'telefon' && (islem === 'esit' || islem === 'esit-degil'))
    return (telefonAnahtari(aranan) === telefonAnahtari(x)) === (islem === 'esit');
  if (islem === 'icerir') return x.includes(aranan);
  if (islem === 'icermez') return !x.includes(aranan);
  if (islem === 'esit') return x === aranan;
  if (islem === 'esit-degil') return x !== aranan;
  return islem === 'baslar' ? x.startsWith(aranan) : x.endsWith(aranan);
}

export function secimDegerleri(alan: string, deger: unknown): string[] {
  return ['taraf', 'sektor', 'isletme_turu', 'telefon_turu', 'eposta_turu'].includes(alan)
    ? String(deger).split('|')
    : [String(deger)];
}

function kuralaUyar(
  kural: ListeKurali,
  satir: Satir,
  alanlar: readonly ListeAlani[],
  bugun: string,
): boolean {
  const deger = satir[kural.alan];
  const bos = bosMu(deger);
  if (degersizMi(kural.islem)) return bos === (kural.islem === 'bos');
  if (bos) return ['icermez', 'esit-degil', 'hicbiri'].includes(kural.islem);
  switch (alanlar.find((a) => a.alan === kural.alan)?.tur) {
    case 'metin':
      return metneUyar(kural, kucuk(deger));
    case 'sayi':
    case 'tutar':
      return sayiMi(deger) && sayiyaUyar(kural, deger);
    case 'tarih':
      return tariheUyar(kural, String(deger).slice(0, 10), bugun);
    case 'secim':
      return (
        secimDegerleri(kural.alan, deger).some((kod) => (kural.deger as string[]).includes(kod)) ===
        (kural.islem === 'biri')
      );
    default:
      return deger === kural.deger;
  }
}

/** Satır koşula uyuyor mu? */
export function uyar(
  kosul: ListeKosulu | ListeKuralGrubu | null,
  satir: Satir,
  alanlar: readonly ListeAlani[],
  bugun: string,
): boolean {
  if (kosul === null) return true;
  const dene = (oge: ListeKurali | ListeKuralGrubu) =>
    grupMu(oge) ? uyar(oge, satir, alanlar, bugun) : kuralaUyar(oge, satir, alanlar, bugun);
  return kosul.bag === 've' ? kosul.kurallar.every(dene) : kosul.kurallar.some(dene);
}

function karsilastir(alan: ListeAlani | undefined, x: unknown, y: unknown): number {
  if (alan?.tur === 'metin') return trSirala(String(x), String(y));
  if (alan?.tur === 'secim') {
    const sira = (deger: unknown) => {
      const yer = alan.secenekler.findIndex((s) => s.kod === deger);
      return yer < 0 ? alan.secenekler.length : yer;
    };
    return sira(x) - sira(y) || trSirala(String(x), String(y));
  }
  if (typeof x === 'string' || typeof y === 'string')
    return String(x) < String(y) ? -1 : x === y ? 0 : 1;
  return Number(x) - Number(y);
}

/** Satırları sıralar. Eşit satırlar geldikleri sırada kalır. */
export function sirala<T extends Satir>(
  satirlar: readonly T[],
  siralar: readonly Sira[],
  alanlar: readonly ListeAlani[],
): T[] {
  return [...satirlar].sort((x, y) => {
    for (const { alan, ters } of siralar) {
      const [a, b] = [x[alan], y[alan]];
      if (bosMu(a) !== bosMu(b)) return bosMu(a) ? 1 : -1;
      if (bosMu(a)) continue;
      const fark = karsilastir(
        alanlar.find((tanim) => tanim.alan === alan),
        a,
        b,
      );
      if (fark !== 0) return ters ? -fark : fark;
    }
    return 0;
  });
}

/** Sorgudaki `kosul` ve `sirala` değerleriyle satırları süzer ve sıralar. Geçersiz değer 400 verir. */
export function suzVeSirala<T extends Satir>(
  sorgu: URLSearchParams,
  satirlar: readonly T[],
  alanlariAl: () => readonly ListeAlani[],
  bugun: string,
): T[] | OrnekYanit {
  const [kosulMetni, siralaMetni] = [sorgu.get('kosul'), sorgu.get('sirala')];
  if (!kosulMetni && !siralaMetni) return [...satirlar];
  const alanlar = alanlariAl();
  try {
    const kosul = kosulOku(kosulMetni, alanlar);
    const siralar = siralaOku(siralaMetni, alanlar);
    return sirala(
      satirlar.filter((satir) => uyar(kosul, satir, alanlar, bugun)),
      siralar,
      alanlar,
    );
  } catch (h) {
    if (h instanceof SuzgecGecersiz) return hata(400, 'suzgec-gecersiz', h.message);
    throw h;
  }
}
