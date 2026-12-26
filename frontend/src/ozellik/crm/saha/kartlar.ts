/**
 * Çekilen kartların kuralları. Bütün işlevler saftır: yeni liste döner, gelen listeyi değiştirmez.
 * Kişilerin sırası hep çekim sırasıdır.
 */
import type { Alanlar, CekilenYuz, KartBilgisi, SahaKisisi, Yuz } from '@/baglanti/saha';
import { ayir, telefonSorunu } from '@/katalog/TelefonGirisi';
import { bosAlanlaraYaz, eskiOkumayiSil, kartEki, karttanOneriler } from './okunanKart';

export const EN_COK_KISI = 10;
export const EPOSTA = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const yazi = (d: unknown): string => (typeof d === 'string' ? d.trim() : '');
export const kisiAdi = (k: SahaKisisi | undefined): string => yazi(k?.alanlar.ad);
/** Yazılan numara arandığında ulaşmaz: ülke kodu yok ya da hane sayısı uymaz. */
export const telefonYanlisMi = (telefon: string): boolean =>
  ayir(telefon).eksikKod || telefonSorunu(telefon) !== null;
/** Kişinin iletişim bilgisindeki eksik. `zorunlu` ise numara ya da e-postadan biri gerekir. */
export function eksikIletisim(
  { alanlar }: SahaKisisi,
  zorunlu: boolean,
): 'bos' | 'telefonYanlis' | 'epostaYanlis' | null {
  const [telefon, eposta] = [yazi(alanlar.telefon), yazi(alanlar.eposta)];
  if (telefon && telefonYanlisMi(telefon)) return 'telefonYanlis';
  if (eposta && !EPOSTA.test(eposta)) return 'epostaYanlis';
  return zorunlu && !telefon && !eposta ? 'bos' : null;
}

export const kartliMi = ({ yuzler }: SahaKisisi): boolean => Boolean(yuzler.on ?? yuzler.arka);
export const yuzleri = ({ yuzler }: SahaKisisi): CekilenYuz[] =>
  [yuzler.on, yuzler.arka].filter((y) => y !== undefined);
export const okunuyorMu = (k: SahaKisisi): boolean =>
  yuzleri(k).some((y) => y.okuma === 'bekliyor');

/** Yazımı ayrı ama aynı olan sözler eşitlenir: büyük harf, Türkçe harf, nokta ve boşluk. */
const sade = (metin: string): string =>
  metin
    .toLocaleLowerCase('tr')
    .replaceAll('ı', 'i')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const FIRMA_EKLERI = new Set(
  'ltd sti as a s san tic ve limited sirketi anonim sanayi ticaret'.split(' '),
);

/** "Örnek Mobilya Ltd. Şti." ile "ÖRNEK MOBİLYA" aynı firmadır. */
export function firmaAnahtari(kurum: string): string {
  const kelimeler = sade(kurum).split(' ');
  while (kelimeler.length > 1 && FIRMA_EKLERI.has(kelimeler.at(-1) ?? '')) kelimeler.pop();
  return kelimeler.join(' ');
}

/** Kartın bir yüzünde "Dr. Ege Örnek", ötekinde "Ege Örnek" yazabilir. Bu ikisi aynı kişidir. */
function ayniAd(bir: string, iki: string): boolean {
  const [a, b] = [sade(bir).split(' '), sade(iki).split(' ')];
  const [kisa, uzun] = a.length < b.length ? [a, b] : [b, a];
  return kisa.every((kelime) => uzun.includes(kelime));
}

const tamAd = ({ ad, soyad }: KartBilgisi): string => [ad, soyad].filter(Boolean).join(' ');
const cepMi = (numara: string): boolean => numara.replace(/\D/g, '').startsWith('905');

/** Karttaki bilgiyi kişinin boş alanlarına yazar. */
function doldur(kisi: SahaKisisi, sonuc: KartBilgisi, odaktaki: string | null): SahaKisisi {
  const telefonlar = [...new Set([...(kisi.telefonlar ?? []), ...sonuc.telefonlar])];
  const cep = telefonlar.find(cepMi) ?? telefonlar[0] ?? '';
  const { oneriler, kontrol } = karttanOneriler(sonuc, cep);
  const { kart, yazilan, kalan } = bosAlanlaraYaz(kisi.alanlar, oneriler, odaktaki);
  const ek = [...new Set([...(kisi.kartEki ?? '').split('\n'), ...kartEki(sonuc).split('\n')])];
  return {
    ...kisi,
    alanlar: kart,
    telefonlar,
    okunan: { ...kisi.okunan, ...yazilan },
    kalan: { ...kisi.kalan, ...kalan },
    kontrol: [...new Set([...(kisi.kontrol ?? []), ...kontrol])],
    kartEki: ek.filter(Boolean).join('\n'),
  };
}

/** Arka yüzde başka birinin adı okundu. O zaman hiçbir alan dolmaz, kişiye sorulur. */
export function arkasiBaskaMi({ yuzler: { on, arka }, alanlar }: SahaKisisi): boolean {
  if (arka?.okuma !== 'okundu' || !arka.sonuc || arka.islendi) return false;
  const arkadaki = tamAd(arka.sonuc);
  const ondeki = (on?.sonuc && tamAd(on.sonuc)) || yazi(alanlar.ad);
  return arkadaki !== '' && ondeki !== '' && !ayniAd(arkadaki, ondeki);
}

/** Okunan yüzleri alanlara yazar. Arka yüz ön yüzü bekler, çünkü önce kimin kartı olduğu bilinmelidir. */
export function okunanlariYaz(kisi: SahaKisisi, odaktaki: string | null = null): SahaKisisi {
  let sonuc = kisi;
  for (const yuz of ['on', 'arka'] as const) {
    const bu = sonuc.yuzler[yuz];
    if (bu?.okuma !== 'okundu' || !bu.sonuc || bu.islendi) continue;
    if (yuz === 'arka' && (sonuc.yuzler.on?.okuma === 'bekliyor' || arkasiBaskaMi(sonuc))) continue;
    sonuc = doldur(sonuc, bu.sonuc, odaktaki);
    sonuc = { ...sonuc, yuzler: { ...sonuc.yuzler, [yuz]: { ...bu, islendi: true } } };
  }
  return sonuc;
}

/** İmleç alandan çıktı. Alan hâlâ boşsa karttaki değer yazılır. */
export function kalaniYaz(kisi: SahaKisisi): SahaKisisi {
  if (Object.keys(kisi.kalan ?? {}).length === 0) return kisi;
  const { kart, yazilan } = bosAlanlaraYaz(kisi.alanlar, kisi.kalan ?? {}, null);
  return { ...kisi, alanlar: kart, okunan: { ...kisi.okunan, ...yazilan }, kalan: {} };
}

/** Yüze yeni fotoğraf koyar. Ön yüz yenilenince eski karttan gelen ve dokunulmayan bilgi silinir. */
export function yuzuKoy(kisi: SahaKisisi, yuz: Yuz, foto: string): SahaKisisi {
  const deneme = (kisi.yuzler[yuz]?.deneme ?? 0) + 1;
  const yeni: CekilenYuz = { foto, okuma: 'bekliyor', deneme };
  if (yuz === 'arka' || !kisi.yuzler.on) {
    return { ...kisi, yuzler: { ...kisi.yuzler, [yuz]: yeni } };
  }
  const { arka } = kisi.yuzler;
  return {
    kimlik: kisi.kimlik,
    alanlar: eskiOkumayiSil(kisi.alanlar, kisi.okunan),
    yuzler: { on: yeni, ...(arka ? { arka: { ...arka, islendi: false } } : {}) },
  };
}

export type KartSorusu =
  | { tur: 'arka'; ilk: SahaKisisi; ikinci: SahaKisisi }
  | { tur: 'kart'; ilk: SahaKisisi; ikinci: SahaKisisi };

/** Aynı kişinin iki kartı mı? Ortak firma numarası eşleşme sayılmaz, yalnız cep sayılır. */
function ayniKisiMi(bir: SahaKisisi, iki: SahaKisisi): boolean {
  const [a, b] = [bir.alanlar, iki.alanlar];
  if (yazi(a.ad) && sade(yazi(a.ad)) === sade(yazi(b.ad))) return true;
  if (cepMi(yazi(a.telefon)) && sade(yazi(a.telefon)) === sade(yazi(b.telefon))) return true;
  return yazi(a.eposta) !== '' && sade(yazi(a.eposta)) === sade(yazi(b.eposta));
}

const cift = (ilk: string, ikinci: string): string => `${ilk}|${ikinci}`;

/**
 * "Bu iki fotoğraf aynı kişinin mi?" sorusunun sıradaki çifti.
 * Soru yalnız okuması bitmiş kartta çıkar. Cevaplanan çift yeniden sorulmaz.
 */
export function kartSorusu(
  kisiler: readonly SahaKisisi[],
  cevaplar: readonly string[] = [],
): KartSorusu | null {
  const biten = kisiler.filter((k) => kartliMi(k) && !okunuyorMu(k));
  for (const ikinci of biten) {
    if (arkasiBaskaMi(ikinci)) return { tur: 'arka', ilk: ikinci, ikinci };
    const oncekiler = biten.slice(0, biten.indexOf(ikinci)).reverse();
    const adsiz = ikinci.yuzler.on?.okuma === 'okundu' && kisiAdi(ikinci) === '';
    const ilk =
      oncekiler.find((k) => ayniKisiMi(k, ikinci)) ??
      (adsiz ? oncekiler.find((k) => kisiAdi(k) !== '' && !k.yuzler.arka) : undefined);
    if (ilk && !cevaplar.includes(cift(ilk.kimlik, ikinci.kimlik)))
      return { tur: 'kart', ilk, ikinci };
  }
  return null;
}

/** Sorunun cevabını listeye işler. Dönen `cevap` aynı çiftin yeniden sorulmasını önler. */
export function soruyuCevapla(
  kisiler: readonly SahaKisisi[],
  { tur, ilk, ikinci }: KartSorusu,
  ayni: boolean,
  yeniKimlik: string,
): { kisiler: SahaKisisi[]; cevap: string } {
  if (tur === 'arka') {
    const { arka, ...on } = ilk.yuzler;
    if (!arka?.sonuc) return { kisiler: [...kisiler], cevap: '' };
    if (ayni) {
      const yazilan = doldur(ilk, arka.sonuc, null);
      const yuzler = { ...on, arka: { ...arka, islendi: true } };
      return { kisiler: degistir(kisiler, { ...yazilan, yuzler }), cevap: '' };
    }
    const baska = okunanlariYaz({ kimlik: yeniKimlik, yuzler: { on: arka }, alanlar: {} });
    return {
      kisiler: kisiler.flatMap((k) =>
        k.kimlik === ilk.kimlik ? [{ ...k, yuzler: on }, baska] : [k],
      ),
      cevap: cift(ilk.kimlik, yeniKimlik),
    };
  }
  const cevap = cift(ilk.kimlik, ikinci.kimlik);
  if (!ayni) return { kisiler: [...kisiler], cevap };
  // İki yüzü de dolu kartın üçüncü fotoğrafı saklanmaz. Bilgisi yine boş alanları doldurur.
  const { on } = ikinci.yuzler;
  let kalan = on?.sonuc ? doldur(ilk, on.sonuc, null) : ilk;
  if (on && !ilk.yuzler.arka) {
    kalan = { ...kalan, yuzler: { ...kalan.yuzler, arka: { ...on, islendi: true } } };
  }
  return { kisiler: degistir(kisiler, kalan).filter((k) => k.kimlik !== ikinci.kimlik), cevap };
}

export const degistir = (kisiler: readonly SahaKisisi[], yeni: SahaKisisi): SahaKisisi[] =>
  kisiler.map((k) => (k.kimlik === yeni.kimlik ? yeni : k));

/** Kartları firmaya göre ayırır. Firması okunmayan kart kendinden önceki kartın firmasındadır. */
export function firmaKumeleri(
  kisiler: readonly SahaKisisi[],
): { kurum: string; kisiler: SahaKisisi[] }[] {
  const kumeler: { anahtar: string; kurum: string; kisiler: SahaKisisi[] }[] = [];
  let son: (typeof kumeler)[number] | undefined;
  for (const kisi of kisiler) {
    const kurum = yazi(kisi.alanlar.kurum_adi);
    const anahtar = firmaAnahtari(kurum);
    const buradaki = anahtar ? kumeler.find((k) => k.anahtar === anahtar) : son;
    if (buradaki) son = buradaki;
    else if (son && son.anahtar === '') Object.assign(son, { anahtar, kurum });
    else kumeler.push((son = { anahtar, kurum, kisiler: [] }));
    son.kisiler.push(kisi);
  }
  return kumeler.map(({ kurum, kisiler: k }) => ({ kurum, kisiler: k }));
}

/** Bütün kişilerin ortak firması. Kişi alana yazdıysa o geçerlidir. */
export function ortakFirma(kart: Alanlar, kisiler: readonly SahaKisisi[]): string {
  if (typeof kart.kurum_adi === 'string') return kart.kurum_adi;
  return kisiler.map((k) => yazi(k.alanlar.kurum_adi)).find(Boolean) ?? '';
}
