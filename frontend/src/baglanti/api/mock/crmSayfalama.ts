/**
 * CRM listelerinin sayfalaması ve araması. Altı kayıt listesi aynı kuralı kullanır.
 *
 * - `sayfa` gönderilmezse liste sayfalanmaz. Yanıt eskisiyle aynıdır.
 * - `sayfa` gönderilirse yalnız o sayfanın kayıtları döner ve yanıta `sayfalama` eklenir.
 * - Arama bütün kayıtlarda yapılır. Sayfa aramadan sonra kesilir.
 * - Sayaç cümlesini burası kurar. Ön yüz cümleyi olduğu gibi gösterir.
 */
import type { Sema } from './tipler';
import { hata, type OrnekYanit } from './yardimci';

export type SayfaliListe = 'aday' | 'firsat' | 'kisi' | 'kurum' | 'gorev' | 'talep' | 'grup';

export const VARSAYILAN_SAYFA_BOYUTU = 50;
export const EN_BUYUK_SAYFA_BOYUTU = 200;
const ARAMA_EN_UZUN = 80;

/** Kaydın adı: yalın hali ve "5 adayın" gibi tamlayan ekli hali. */
const ADLAR: Record<SayfaliListe, readonly [yalin: string, ekli: string]> = {
  aday: ['aday', 'adayın'],
  firsat: ['fırsat', 'fırsatın'],
  kisi: ['kişi', 'kişinin'],
  kurum: ['kurum', 'kurumun'],
  gorev: ['görev', 'görevin'],
  talep: ['talep', 'talebin'],
  grup: ['grup', 'grubun'],
};

const tamSayi = (metin: string) => (/^\d+$/.test(metin) ? Number(metin) : Number.NaN);
const sayi = (deger: number) => deger.toLocaleString('tr-TR');

/** İstenen sayfa. `sayfa` gönderilmediyse `null` döner. Değer geçersizse 400 yanıtı döner. */
export function sayfaOku(
  sorgu: URLSearchParams,
): { sayfa: number; boyut: number } | null | OrnekYanit {
  const sayfaMetni = sorgu.get('sayfa');
  const boyutMetni = sorgu.get('sayfa_boyutu');
  if (sayfaMetni === null) {
    return boyutMetni === null
      ? null
      : hata(400, 'sayfa-gecersiz', 'Sayfa boyutunu sayfa numarasıyla birlikte gönderin.');
  }
  const sayfa = tamSayi(sayfaMetni);
  if (!(sayfa >= 1)) {
    return hata(400, 'sayfa-gecersiz', 'Sayfa 1 ya da daha büyük bir tam sayı olmalı.');
  }
  const boyut = boyutMetni === null ? VARSAYILAN_SAYFA_BOYUTU : tamSayi(boyutMetni);
  if (!(boyut >= 1 && boyut <= EN_BUYUK_SAYFA_BOYUTU)) {
    return hata(
      400,
      'sayfa-gecersiz',
      `Sayfa boyutu 1 ile ${EN_BUYUK_SAYFA_BOYUTU} arasında bir tam sayı olmalı.`,
    );
  }
  return { sayfa, boyut };
}

/** Sayaç cümlesi. Örnek: "5.100 adayın 50 tanesi görünüyor." */
export function sayfaCumlesi(liste: SayfaliListe, toplam: number, gorunen: number): string {
  const [yalin, ekli] = ADLAR[liste];
  if (toplam === 0) return `Gösterilecek ${yalin} yok.`;
  if (toplam === 1) return `1 ${yalin} görünüyor.`;
  if (gorunen >= toplam) return `${sayi(toplam)} ${ekli} hepsi görünüyor.`;
  return `${sayi(toplam)} ${ekli} ${sayi(gorunen)} tanesi görünüyor.`;
}

/**
 * Sıralı listeyi sayfalar. `istek` yoksa bütün liste döner ve `sayfalama` eklenmez.
 * Son sayfadan büyük sayfa boş liste döner. Toplam yine doğrudur.
 */
export function sayfala<T>(
  liste: SayfaliListe,
  sirali: readonly T[],
  istek: { sayfa: number; boyut: number } | null,
): { kayitlar: T[]; sayfalama?: Sema<'CrmSayfalama'> } {
  if (istek === null) return { kayitlar: [...sirali] };
  const { sayfa, boyut } = istek;
  const toplam = sirali.length;
  const gorunen = Math.min(toplam, sayfa * boyut);
  return {
    kayitlar: sirali.slice((sayfa - 1) * boyut, sayfa * boyut),
    sayfalama: {
      sayfa,
      sayfa_boyutu: boyut,
      sayfa_sayisi: Math.max(1, Math.ceil(toplam / boyut)),
      toplam,
      gorunen,
      cumle: sayfaCumlesi(liste, toplam, gorunen),
    },
  };
}

/** Aranan metin. Baştaki ve sondaki boşluk atılır. Boş metin arama yok demektir. */
export function aramaOku(sorgu: URLSearchParams): string {
  return (sorgu.get('ara') ?? '').trim().slice(0, ARAMA_EN_UZUN).toLocaleLowerCase('tr');
}

/**
 * Alanlardan biri aranan metni taşıyor mu? Büyük ve küçük harf Türkçe kurala göre eşlenir.
 * Ön yüzün bugün kullandığı kuralla aynıdır: metin alanın içinde geçiyorsa kayıt bulunur.
 */
export function aramayaUyar(aranan: string, ...alanlar: (string | null | undefined)[]): boolean {
  if (aranan === '') return true;
  return alanlar.some((alan) => (alan ?? '').toLocaleLowerCase('tr').includes(aranan));
}

type AranilanListe = Exclude<SayfaliListe, 'grup'>;

/** Metin olarak aranan alanlar. Kod ve telefonun kendi eşleme kuralı vardır. */
const ARANAN_ALANLAR: Record<AranilanListe, readonly string[]> = {
  aday: ['ad', 'kurum_adi', 'eposta'],
  firsat: ['ad', 'kurum_adi', 'kisi_adi', 'iletisim_epostasi'],
  kisi: ['ad', 'kurum_adi', 'eposta'],
  kurum: ['ad', 'sehir', 'ilce', 'is_merkezi'],
  gorev: ['baslik', 'kayit_adi', 'iletisim_epostasi'],
  // Talebin kodu harfle de aranır. Telefon satırda yoktur, talep listesi ekler.
  talep: ['konu', 'musteri_adi', 'musteri_eposta', 'kod'],
};
/** Daha kısa metin kodda ve telefonda aranmaz. Yoksa "a" araması bütün `ADY` kodlarını bulurdu. */
const EN_KISA_KOD = 3;

/** Telefonun ülke kodu ve baştaki sıfır olmadan rakamları. "+90 (532) 111 22 33" ile "05321112233" aynıdır. */
export function telefonRakamlari(metin: string | null | undefined): string {
  const yazi = (metin ?? '').trim();
  let rakamlar = yazi.replace(/[^0-9]/g, '');
  let ulkeli = yazi.startsWith('+');
  if (rakamlar.startsWith('00')) {
    rakamlar = rakamlar.slice(2);
    ulkeli = true;
  }
  if (rakamlar.startsWith('90') && (ulkeli || rakamlar.length === 12)) return rakamlar.slice(2);
  return rakamlar.startsWith('0') ? rakamlar.slice(1) : rakamlar;
}

/** Yazılan rakamlar telefonda geçiyor mu? Boşluk, ayraç, baştaki sıfır ve ülke kodu farkı önemsizdir. */
export function telefonUyar(aranan: string, telefon: string | null | undefined): boolean {
  if (!telefon || !/^[0-9\s()+./-]+$/.test(aranan)) return false;
  const rakamlar = telefonRakamlari(aranan);
  return rakamlar.length >= EN_KISA_KOD && telefonRakamlari(telefon).includes(rakamlar);
}

/** Yazılan metin kayıt kodunun içinde geçiyor mu? Metinde rakam olmalıdır. Örnek: `ady-0003` ya da `0003`. */
export function kodUyar(aranan: string, kod: string | null | undefined): boolean {
  if (!kod || aranan.length < EN_KISA_KOD || !/[0-9]/.test(aranan)) return false;
  return kod.toLowerCase().includes(aranan.replaceAll('ı', 'i'));
}

/** Liste satırı aranan metne uyuyor mu? Kural backend'deki `sayfalama.satir_uyar` ile aynıdır. */
export function satirUyar(aranan: string, liste: AranilanListe, satir: object): boolean {
  if (aranan === '') return true;
  const s = satir as Record<string, unknown>;
  const al = (ad: string) => (typeof s[ad] === 'string' ? s[ad] : null);
  return (
    aramayaUyar(aranan, ...ARANAN_ALANLAR[liste].map(al)) ||
    ['kod', 'kayit_kodu'].some((ad) => kodUyar(aranan, al(ad))) ||
    ['telefon', 'iletisim_telefonu'].some((ad) => telefonUyar(aranan, al(ad)))
  );
}
