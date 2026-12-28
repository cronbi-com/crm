/**
 * "Bölge" filtresinin saf işlemleri: il, ilçe ve iş merkezi seçimi ile filtre kuralları arasındaki çeviri.
 * Seçim üç ayrı `biri` kuralı olur. Etkin filtre çubuğu ve ayrıntılı filtre aynı kuralları gösterir.
 */
import {
  grupMu,
  type ListeAdi,
  type ListeAlani,
  type ListeKosulu,
} from '@/baglanti/api/crmListeIslemleri';
import { CRM_KIPI } from '@/baglanti/kip';
import { sutunDurumu, sutunKuraliniYaz } from './kosul';

export interface BolgeSecimi {
  il: string | null;
  ilceler: readonly string[];
  merkezler: readonly string[];
}
export const BOS_BOLGE: BolgeSecimi = { il: null, ilceler: [], merkezler: [] };

const ADLAR = ['sehir', 'ilce', 'is_merkezi'] as const;
export type BolgeAlanlari = Record<(typeof ADLAR)[number], ListeAlani>;
type Secenekler = ListeAlani['secenekler'];

/** Listenin bölge alanları. Biri eksikse `null` döner, o listede bölge filtresi yoktur. */
export function bolgeAlanlari(alanlar: readonly ListeAlani[]): BolgeAlanlari | null {
  const bul = (ad: string) => alanlar.find((a) => a.alan === ad && a.tur === 'secim');
  const [sehir, ilce, merkez] = ADLAR.map(bul);
  return sehir && ilce && merkez ? { sehir, ilce, is_merkezi: merkez } : null;
}

/** Seçilen ilde görülen ilçeler ya da iş merkezleri. İl yoksa hepsi kalır. */
export const ildekiler = (secenekler: Secenekler, il: string | null): Secenekler =>
  il === null ? secenekler : secenekler.filter((s) => !s.sehirler || s.sehirler.includes(il));

/** İli değiştirir. Yeni ile uymayan seçimleri kaldırır ve adlarını döner. İl yoksa ilçe de seçilemez. */
export function iliDegistir(
  secim: BolgeSecimi,
  il: string | null,
  alanlar: BolgeAlanlari,
): { secim: BolgeSecimi; kalkanlar: string[] } {
  const uyanlar = (kodlar: readonly string[], alan: ListeAlani) =>
    kodlar.filter((kod) => ildekiler(alan.secenekler, il).some((s) => s.kod === kod));
  const ilceler = il === null ? [] : uyanlar(secim.ilceler, alanlar.ilce);
  const merkezler = il === null ? secim.merkezler : uyanlar(secim.merkezler, alanlar.is_merkezi);
  return {
    secim: { il, ilceler, merkezler },
    kalkanlar: [...secim.ilceler, ...secim.merkezler].filter(
      (kod) => !ilceler.includes(kod) && !merkezler.includes(kod),
    ),
  };
}

/**
 * İl satırındaki kayıt sayısı hangi özetten okunur? Sayı, o il seçilince gelecek sayıyla aynı olmalı.
 * - `canli`: ilçe ve iş merkezi seçimi o ilde de sürer.
 * - `bolgesiz`: o ilde bütün seçimler kalkar.
 * - `null`: bir seçim kalır, öteki kalkar. Sayı bilinmez ve yazılmaz.
 */
export function ilSayisiKaynagi(
  secim: BolgeSecimi,
  il: string,
  alanlar: BolgeAlanlari,
): 'canli' | 'bolgesiz' | null {
  const yeni = il === secim.il ? secim : iliDegistir(secim, il, alanlar).secim;
  const kalan = yeni.ilceler.length + yeni.merkezler.length;
  const surer = (eski: readonly string[], simdi: readonly string[]) =>
    eski.length === 0 || simdi.length > 0;
  if (surer(secim.ilceler, yeni.ilceler) && surer(secim.merkezler, yeni.merkezler)) return 'canli';
  return kalan === 0 ? 'bolgesiz' : null;
}

/** Filtredeki bölge seçimi. Kurallar bu pencerede gösterilemiyorsa `null` döner. */
export function bolgeOku(kosul: ListeKosulu | null): BolgeSecimi | null {
  const okunan: string[][] = [];
  for (const ad of ADLAR) {
    const durum = sutunDurumu(kosul, ad);
    if (durum.tur === 'yok') {
      okunan.push([]);
      continue;
    }
    if (durum.tur === 'ayrintili') return null;
    const { islem, deger } = durum.kural;
    if (islem !== 'biri' || !Array.isArray(deger) || deger.length === 0) return null;
    okunan.push(deger.map(String));
  }
  const [iller = [], ilceler = [], merkezler = []] = okunan;
  return iller.length > 1 ? null : { il: iller[0] ?? null, ilceler, merkezler };
}

/** Seçimi filtreye yazar. Boş seçim kuralı kaldırır. Öteki kurallar korunur. */
export function bolgeyiYaz(kosul: ListeKosulu | null, secim: BolgeSecimi): ListeKosulu | null {
  const degerler = [secim.il === null ? [] : [secim.il], secim.ilceler, secim.merkezler];
  return ADLAR.reduce<ListeKosulu | null>((ara, alan, i) => {
    const deger = [...(degerler[i] ?? [])];
    return sutunKuraliniYaz(ara, alan, deger.length > 0 ? { alan, islem: 'biri', deger } : null);
  }, kosul);
}

/**
 * Pencerede düzenlenen bölge seçimlerinin sayısı. "Bölge" düğmesinin üstünde yazar.
 * Pencere koşulu düzenleyemiyorsa sıfırdır. O koşulu "Filtre" düğmesi sayar.
 */
export function bolgeSayisi(kosul: ListeKosulu | null): number {
  const secim = bolgeOku(kosul);
  if (!secim) return 0;
  return (secim.il === null ? 0 : 1) + secim.ilceler.length + secim.merkezler.length;
}

/** Bölgesi olan listeler. Frappe CRM ilçeyi ve iş merkezini tutmaz, orada düğme çıkmaz. */
const BOLGELI: ReadonlySet<ListeAdi> = new Set(CRM_KIPI ? [] : ['aday', 'firsat', 'kisi', 'kurum']);
/** Alanlar gelene kadar düğme yerinde durur. Böylece araç satırı sonradan kaymaz. */
export const bolgeVarMi = (liste: ListeAdi, alanlar: readonly ListeAlani[]): boolean =>
  BOLGELI.has(liste) && (alanlar.length === 0 || bolgeAlanlari(alanlar) !== null);

/** Koşul "Bölge" penceresinde düzenlenir mi? Düzenlenmeyen koşul "Filtre" penceresinindir. */
export const bolgeKuraliMi = (
  liste: ListeAdi,
  alanlar: readonly ListeAlani[],
  kosul: ListeKosulu | null,
  oge: ListeKosulu['kurallar'][number],
): boolean =>
  bolgeVarMi(liste, alanlar) &&
  !grupMu(oge) &&
  ADLAR.some((ad) => ad === oge.alan) &&
  bolgeOku(kosul) !== null;
