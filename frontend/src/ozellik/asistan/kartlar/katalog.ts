/**
 * Asistan kartlarının onaylı kataloğu.
 *
 * Sunucu yalnız kart kimliği ve veri gönderir. Ekran veriyi burada doğrular.
 * Katalogda olmayan kart ya da bozuk veri çizilmez. Kart asla JSX, HTML ya da CSS taşımaz.
 * Çizimi X Cards yapar (`@ant-design/x-card`, A2UI v0.9 komutları).
 */
import { type Catalog, type XAgentCommand_v0_9 } from '@ant-design/x-card';
import {
  taslakDegisiklikKartiniKaydet,
  taslakKartAlanlariMi,
} from '@/katalog/TaslakInceleme/xKart';

export const KATALOG_KIMLIGI = 'local://sp-asistan-kartlari';

export type KartKimligi =
  'hakedis-aciklama' | 'senaryo-karsilastirma' | 'karar' | 'kaynak' | 'taslak-degisiklik';

export interface KartOrtakAlanlari {
  baslik: string;
  kaynak: { baslik: string; adres: string };
  /** `YYYY-AA-GG` biçiminde veri günü. */
  zaman: string;
}

export interface HakedisAlanlari {
  ozet_cumlesi: string;
  tutar: number;
  iz: Array<{ blok: string; aciklama: string; kural_surumu?: string }>;
}

export interface SenaryoSatiri {
  etiket: string;
  eski_tutar: number;
  yeni_tutar: number;
  fark: number;
}

export interface SenaryoAlanlari {
  senaryo_no: string;
  eski_kural: string;
  yeni_kural: string;
  toplam: SenaryoSatiri;
  ozet_cumlesi: string;
  satirlar: SenaryoSatiri[];
}

export interface KararAlanlari {
  aciklama: string;
  durum: 'taslak' | 'bekliyor';
  tutar_cumlesi?: string;
  son_tarih?: string;
  adres: string;
  eylem_metni: string;
}

export interface KaynakAlanlari {
  kaynaklar: Array<{ tur: string; baslik: string; adres: string }>;
}

export type DogrulanmisKart = KartOrtakAlanlari &
  (
    | { kimlik: 'hakedis-aciklama'; alanlar: HakedisAlanlari }
    | { kimlik: 'senaryo-karsilastirma'; alanlar: SenaryoAlanlari }
    | { kimlik: 'karar'; alanlar: KararAlanlari }
    | { kimlik: 'kaynak'; alanlar: KaynakAlanlari }
  );

type Nesne = Record<string, unknown>;

function nesne(d: unknown): d is Nesne {
  return typeof d === 'object' && d !== null && !Array.isArray(d);
}
const metin = (d: unknown): d is string => typeof d === 'string';
const sayi = (d: unknown): d is number => typeof d === 'number' && Number.isFinite(d);
const metinYaDaYok = (d: unknown) => d === undefined || metin(d);
const TARIH = /^\d{4}-\d{2}-\d{2}$/;
/** Yalnız uygulama içi yol. "//" ve "/\\" başka siteye gidebilir. Boşluk da kabul edilmez. */
const IC_YOL = /^\/(?![/\\])[^\s\\]*$/;

export function icYolMu(d: unknown): d is string {
  return typeof d === 'string' && IC_YOL.test(d);
}

function baglantiMi(d: unknown): d is { baslik: string; adres: string } {
  return nesne(d) && metin(d.baslik) && icYolMu(d.adres);
}

function senaryoSatiriMi(d: unknown): d is SenaryoSatiri {
  return nesne(d) && metin(d.etiket) && sayi(d.eski_tutar) && sayi(d.yeni_tutar) && sayi(d.fark);
}

const DOGRULAYICILAR: Record<KartKimligi, (a: Nesne) => boolean> = {
  'hakedis-aciklama': (a) =>
    metin(a.ozet_cumlesi) &&
    sayi(a.tutar) &&
    Array.isArray(a.iz) &&
    a.iz.every(
      (s) => nesne(s) && metin(s.blok) && metin(s.aciklama) && metinYaDaYok(s.kural_surumu),
    ),
  'senaryo-karsilastirma': (a) =>
    metin(a.senaryo_no) &&
    metin(a.eski_kural) &&
    metin(a.yeni_kural) &&
    metin(a.ozet_cumlesi) &&
    senaryoSatiriMi(a.toplam) &&
    Array.isArray(a.satirlar) &&
    a.satirlar.every(senaryoSatiriMi),
  karar: (a) =>
    metin(a.aciklama) &&
    (a.durum === 'taslak' || a.durum === 'bekliyor') &&
    metinYaDaYok(a.tutar_cumlesi) &&
    (a.son_tarih === undefined || (metin(a.son_tarih) && TARIH.test(a.son_tarih))) &&
    icYolMu(a.adres) &&
    metin(a.eylem_metni),
  kaynak: (a) =>
    Array.isArray(a.kaynaklar) &&
    a.kaynaklar.every((k: unknown) => nesne(k) && metin(k.tur) && baglantiMi(k)),
  'taslak-degisiklik': (a) => taslakKartAlanlariMi(a),
};

function kartKimligiMi(d: string): d is KartKimligi {
  return Object.hasOwn(DOGRULAYICILAR, d);
}

/** Kartı katalogla doğrular. Geçmezse `null` döner. */
export function kartiDogrula(katalogKimligi: string, veri: unknown): DogrulanmisKart | null {
  if (!kartKimligiMi(katalogKimligi) || !nesne(veri)) return null;
  const { baslik, kaynak, zaman, alanlar } = veri;
  if (!metin(baslik) || !baglantiMi(kaynak) || !metin(zaman) || !TARIH.test(zaman)) return null;
  if (!nesne(alanlar) || !DOGRULAYICILAR[katalogKimligi](alanlar)) return null;
  return {
    kimlik: katalogKimligi,
    baslik,
    kaynak: { baslik: kaynak.baslik, adres: kaynak.adres },
    zaman,
    alanlar,
  } as unknown as DogrulanmisKart;
}

/** Kart kimliğinden X Cards bileşen adına. Yalnız bu beş ad çizilir. */
export const BILESEN_ADLARI = {
  'hakedis-aciklama': 'HakedisAciklamaKarti',
  'senaryo-karsilastirma': 'SenaryoKarsilastirmaKarti',
  karar: 'KararKarti',
  kaynak: 'KaynakKarti',
  'taslak-degisiklik': 'TaslakDegisiklikKarti',
} as const satisfies Record<KartKimligi, string>;

const kartOzelligi = {
  type: 'object' as const,
  properties: { kart: { type: 'object' } },
  required: ['kart'],
};

/** X Cards kataloğu. Bileşen yalnız `kart` özelliğini alır. */
export const KART_KATALOGU: Catalog = {
  catalogId: KATALOG_KIMLIGI,
  title: 'Sales Partner asistan kartları',
  components: {
    HakedisAciklamaKarti: kartOzelligi,
    SenaryoKarsilastirmaKarti: kartOzelligi,
    KararKarti: kartOzelligi,
    KaynakKarti: kartOzelligi,
  },
};

taslakDegisiklikKartiniKaydet(KART_KATALOGU);

/**
 * Doğrulanmış kartlar için A2UI v0.9 komutları.
 * Veri `updateDataModel` ile gider. Bileşen veriyi `{ path: '/kart' }` bağıyla okur.
 * Böylece "/" ile başlayan adres metinleri yol diye çözülmez.
 */
export function kartKomutlari(kartlar: DogrulanmisKart[], onek: string): XAgentCommand_v0_9[] {
  return kartlar.flatMap((kart, i): XAgentCommand_v0_9[] => {
    const surfaceId = `${onek}-${i}`;
    return [
      { version: 'v0.9', createSurface: { surfaceId, catalogId: KATALOG_KIMLIGI } },
      { version: 'v0.9', updateDataModel: { surfaceId, path: '/kart', value: kart } },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId,
          components: [
            { id: 'root', component: BILESEN_ADLARI[kart.kimlik], kart: { path: '/kart' } },
          ],
        },
      },
    ];
  });
}

const BILESEN_ADI_KUMESI: ReadonlySet<string> = new Set(Object.values(BILESEN_ADLARI));

/** Bileşen yalnız `id`, `component` ve `kart: { path: '/kart' }` alanlarını taşıyabilir. */
function bilesenGecerliMi(d: unknown): boolean {
  if (!nesne(d)) return false;
  const anahtarlar = Object.keys(d).sort().join(',');
  return (
    anahtarlar === 'component,id,kart' &&
    metin(d.id) &&
    metin(d.component) &&
    BILESEN_ADI_KUMESI.has(d.component) &&
    nesne(d.kart) &&
    Object.keys(d.kart).join(',') === 'path' &&
    d.kart.path === '/kart'
  );
}

/** Veri modeli yalnız doğrulanmış bir kart olabilir. Kart yeniden doğrulanır. */
function veriGecerliMi(d: unknown): boolean {
  if (!nesne(d) || !metin(d.kimlik)) return false;
  return kartiDogrula(d.kimlik, d) !== null;
}

/**
 * X Cards komut koruyucusu. Komutlar X Cards'a gitmeden önce buradan geçer.
 *
 * Kurallar:
 * 1. Sürüm yalnız `v0.9` olur.
 * 2. Yüzey yalnız bizim katalog kimliğimizle kurulur.
 * 3. Bileşen adı yalnız onaylı beş karttan biri olur.
 * 4. Veri modeli yalnız `/kart` yoluna yazılır ve kart katalogla yeniden doğrulanır.
 * 5. Kurulmamış yüzeye gelen komut atılır.
 *
 * Kurala uymayan komut atılır. Atılan komut sayısı döner. Ekran bunu kullanıcıya söyler.
 */
export function komutlariDenetle(komutlar: readonly unknown[]): {
  gecerli: XAgentCommand_v0_9[];
  atilan: number;
} {
  const yuzeyler = new Set<string>();
  const gecerli: XAgentCommand_v0_9[] = [];
  let atilan = 0;
  for (const k of komutlar) {
    if (!nesne(k) || k.version !== 'v0.9') {
      atilan += 1;
      continue;
    }
    const { createSurface: kur, updateDataModel: veri, updateComponents: bilesen } = k;
    const { deleteSurface: sil } = k;
    if (nesne(kur) && metin(kur.surfaceId) && kur.catalogId === KATALOG_KIMLIGI) {
      yuzeyler.add(kur.surfaceId);
      gecerli.push(k as unknown as XAgentCommand_v0_9);
    } else if (
      nesne(veri) &&
      metin(veri.surfaceId) &&
      yuzeyler.has(veri.surfaceId) &&
      veri.path === '/kart' &&
      veriGecerliMi(veri.value)
    ) {
      gecerli.push(k as unknown as XAgentCommand_v0_9);
    } else if (
      nesne(bilesen) &&
      metin(bilesen.surfaceId) &&
      yuzeyler.has(bilesen.surfaceId) &&
      Array.isArray(bilesen.components) &&
      bilesen.components.length > 0 &&
      bilesen.components.every(bilesenGecerliMi)
    ) {
      gecerli.push(k as unknown as XAgentCommand_v0_9);
    } else if (nesne(sil) && metin(sil.surfaceId) && yuzeyler.has(sil.surfaceId)) {
      yuzeyler.delete(sil.surfaceId);
      gecerli.push(k as unknown as XAgentCommand_v0_9);
    } else {
      atilan += 1;
    }
  }
  return { gecerli, atilan };
}
