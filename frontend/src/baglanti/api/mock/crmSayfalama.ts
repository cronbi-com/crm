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

export type SayfaliListe = 'aday' | 'firsat' | 'kisi' | 'kurum' | 'gorev' | 'talep';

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
