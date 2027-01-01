/**
 * Filtre penceresinin kayıt sayıları. Kurallar sunucudaki `crm/liste_ozeti.py` dosyasıyla aynıdır.
 * Bir alanın sayısı öteki alanların filtresine uyar, kendi filtresine uymaz.
 */
import { telefonAnahtari } from '../crmTelefon';
import type { components } from '../tipler';
import {
  DONEMLER,
  grupMu,
  METIN_EN_UZUN,
  sayiMi,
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

/** Eşit sayıda önce görülen yazım ve sıra korunur. */
function metinleriSay(degerler: readonly unknown[], anahtarBul: (x: string) => string) {
  const gruplar = new Map<string, { kod: string; sayi: number }>();
  for (const deger of degerler) {
    const x = String(deger);
    if (!x || x !== x.trim() || x.length > METIN_EN_UZUN) continue;
    const anahtar = anahtarBul(x);
    const grup = gruplar.get(anahtar);
    if (grup) grup.sayi++;
    else gruplar.set(anahtar, { kod: x, sayi: 1 });
  }
  return gruplar;
}

function alanOzeti(
  alan: ListeAlani,
  satirlar: readonly Satir[],
  butun: readonly Satir[],
  bugun: string,
  sinir: number,
  secili?: string,
  baslangic = 0,
): AlanOzeti {
  const al = (liste: readonly Satir[]) => liste.map((s) => s[alan.alan]).filter((x) => !bosMu(x));
  const dolular = al(satirlar);
  const say = (uygun: (x: unknown) => boolean) => dolular.filter(uygun).length;
  let gizli: number | undefined;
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
    case 'metin': {
      const anahtar = alan.alan === 'telefon' ? telefonAnahtari : kucuk;
      const metinler = al(butun);
      const tumu = metinleriSay(
        alan.alan === 'telefon' ? metinler.map((x) => String(x).trim()) : metinler,
        anahtar,
      );
      const sirali = [...tumu.values()].sort((a, b) => b.sayi - a.sayi);
      const kayit = secili && tumu.get(anahtar(secili.trim()));
      if (kayit && sirali.indexOf(kayit) >= EN_COK_METIN) {
        const son = EN_COK_METIN - 1;
        sirali.splice(sirali.indexOf(kayit), 1);
        sirali.splice(son, 0, kayit);
      }
      degerler = sirali.slice(baslangic, baslangic + sinir);
      gizli = Math.max(0, tumu.size - baslangic - degerler.length);
      break;
    }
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
    ...(gizli === undefined ? {} : { gizli }),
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
  metinAlani: string | null = null,
  metinBaslangici = 0,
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
    alanlar: alanlar.map((a) => {
      const uygun = alaninSatirlari(a.alan);
      const kural = tekTek
        ? kosul.kurallar.findLast((k) => !grupMu(k) && k.alan === a.alan)
        : undefined;
      const metin = kural && !grupMu(kural) ? kural : undefined;
      let kaynak = satirlar;
      if (a.tur === 'metin') kaynak = metin?.islem === 'icerir' ? uyanlar : uygun;
      return alanOzeti(
        a,
        uygun,
        kaynak,
        bugun,
        a.alan === metinAlani ? 200 : EN_COK_METIN,
        metin?.islem === 'esit' ? String(metin.deger) : undefined,
        a.alan === metinAlani ? metinBaslangici : 0,
      );
    }),
  };
}
