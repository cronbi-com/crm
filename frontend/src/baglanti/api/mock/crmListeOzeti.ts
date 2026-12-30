/**
 * Filtre penceresinin kayıt sayıları. Kurallar sunucudaki `crm/liste_ozeti.py` dosyasıyla aynıdır.
 * Bir alanın sayısı öteki alanların filtresine uyar, kendi filtresine uymaz.
 */
import type { components } from '../tipler';
import {
  DONEMLER,
  grupMu,
  METIN_EN_UZUN,
  sayiMi,
  trSirala,
  type ListeAlani,
  type ListeKosulu,
} from '../crmListeIslemleri';
import { secimDegerleri, bosMu, donemAraligi, uyar, type Satir } from './crmListeSuzgeci';

type Ozet = Omit<components['schemas']['CrmListeOzeti'], 'liste'>;
type AlanOzeti = components['schemas']['CrmListeAlanOzeti'];
type Dilim = readonly [enAz: number | null, enCok: number | null];

const EN_COK_TEK_SAYI = 5;
const EN_COK_SINIR = 4;
const EN_COK_METIN = 6;
const YUVARLAK = Array.from({ length: 10 }, (_, us) => [1, 2, 5].map((m) => m * 10 ** us)).flat();
const kucuk = (metin: string) => metin.toLocaleLowerCase('tr');

/** Sayıların okunaklı aralıkları. Sınırlar yuvarlaktır: 1, 2, 5, 10, 20, 50 gibi. */
export function sayiDilimleri(sayilar: readonly number[]): Dilim[] {
  const sirali = [...sayilar].sort((x, y) => x - y);
  const tekiller = [...new Set(sirali)];
  if (tekiller.length <= EN_COK_TEK_SAYI) return tekiller.map((x) => [x, x]);
  const [ilk = 0, son = 0] = [tekiller[0], tekiller.at(-1)];
  let adaylar = YUVARLAK.filter((y) => ilk < y && y < son);
  if (adaylar.length > EN_COK_SINIR) {
    const bol = EN_COK_SINIR + 1;
    const hepsi = adaylar;
    const yakin = (x: number) =>
      hepsi.reduce((en, y) => (Math.abs(y - x) < Math.abs(en - x) ? y : en));
    adaylar = [
      ...new Set(
        Array.from({ length: EN_COK_SINIR }, (_, i) =>
          yakin(sirali[Math.floor((sirali.length * (i + 1)) / bol)] ?? 0),
        ),
      ),
    ].sort((x, y) => x - y);
  }
  if (adaylar.length === 0) return [];
  return [null, ...adaylar].map((bas, i) => [bas, adaylar[i] ?? null]);
}

/** Tekrar yoksa tekil değerler de önerilir. En sık geçen önce gelir. */
function sikMetinler(degerler: readonly string[]): string[] {
  const gruplar = new Map<string, string[]>();
  for (const x of degerler) {
    // Kural olamayacak metin önerilmez.
    if (x !== x.trim() || x.length > METIN_EN_UZUN) continue;
    gruplar.set(kucuk(x), [...(gruplar.get(kucuk(x)) ?? []), x]);
  }
  const tumu = [...gruplar.values()];
  const tekrarlanan = tumu.filter((g) => g.length > 1);
  return (tekrarlanan.length ? tekrarlanan : tumu)
    .map((g) => ({ ad: g[0] ?? '', sayi: g.length }))
    .sort((x, y) => y.sayi - x.sayi || trSirala(x.ad, y.ad))
    .slice(0, EN_COK_METIN)
    .map((g) => g.ad);
}

function alanOzeti(
  alan: ListeAlani,
  satirlar: readonly Satir[],
  butun: readonly Satir[],
  bugun: string,
): AlanOzeti {
  const al = (liste: readonly Satir[]) => liste.map((s) => s[alan.alan]).filter((x) => !bosMu(x));
  const dolular = al(satirlar);
  const say = (uygun: (x: unknown) => boolean) => dolular.filter(uygun).length;
  let degerler: AlanOzeti['degerler'] = [];
  let dilimler: AlanOzeti['dilimler'] = [];
  switch (alan.tur) {
    case 'secim':
      degerler = alan.secenekler.map(({ kod }) => ({
        kod,
        sayi: say((x) => secimDegerleri(alan.alan, x).includes(kod)),
      }));
      break;
    case 'evet-hayir':
      degerler = [
        { kod: 'evet', sayi: say((x) => x === true) },
        { kod: 'hayir', sayi: say((x) => x === false) },
      ];
      break;
    case 'metin':
      degerler = sikMetinler(al(butun).map(String)).map((kod) => ({
        kod,
        sayi: say((x) => kucuk(String(x)) === kucuk(kod)),
      }));
      break;
    case 'tarih':
      degerler = DONEMLER.map((kod) => {
        const [bas, bit] = donemAraligi(kod, bugun);
        return {
          kod,
          sayi: say((x) => bas <= String(x).slice(0, 10) && String(x).slice(0, 10) <= bit),
        };
      });
      break;
    default:
      dilimler = sayiDilimleri(al(butun).filter(sayiMi)).map(([bas, bit]) => ({
        en_az: bas,
        en_cok: bit,
        sayi: say((x) => sayiMi(x) && (bas === null || bas <= x) && (bit === null || x <= bit)),
      }));
  }
  return {
    alan: alan.alan,
    kayit: satirlar.length,
    degerler,
    dilimler,
    bos: satirlar.length - dolular.length,
  };
}

export function ozetle(
  alanlar: readonly ListeAlani[],
  satirlar: readonly Satir[],
  kosul: ListeKosulu | null,
  bugun: string,
): Ozet {
  const uyanlar = satirlar.filter((s) => uyar(kosul, s, alanlar, bugun));
  const tekTek = kosul !== null && (kosul.bag === 've' || kosul.kurallar.length === 1);
  /** Alanın kendi kuralları olmadan uyan satırlar. */
  const alaninSatirlari = (alan: string) => {
    if (!tekTek) return uyanlar;
    const kurallar = kosul.kurallar.filter((oge) => grupMu(oge) || oge.alan !== alan);
    if (kurallar.length === kosul.kurallar.length) return uyanlar;
    return satirlar.filter((s) => uyar({ bag: 've', kurallar }, s, alanlar, bugun));
  };
  return {
    toplam: uyanlar.length,
    alanlar: alanlar.map((a) => alanOzeti(a, alaninSatirlari(a.alan), satirlar, bugun)),
  };
}
