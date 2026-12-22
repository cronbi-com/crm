/**
 * Asistan taslaklarının bellekteki deposu ve onay denetimi.
 *
 * Taslak hiçbir kaydı değiştirmez. Onay her zaman normal karar ya da kural ucundan gelir.
 * O uç gövdedeki `taslak` bağını bu dosyayla denetler:
 * - taslak yoksa, kapandıysa ya da sürümü değiştiyse 409 döner,
 * - hedef kayıt taslaktan sonra değiştiyse taslak eskir ve 409 döner,
 * - gönderilen değişiklik taslaktakiyle aynı değilse 409 döner.
 *
 * Bu dosya karar ve kural dosyalarını içe aktarmaz. Böylece içe aktarma döngüsü olmaz.
 */
import { HttpResponse } from 'msw';
import type { Proje, Sema } from './tipler';
import { hata, type OrnekYanit } from './yardimci';

type Taslak = Sema<'Taslak'>;
type Uygulama = Taslak['uygulama'];

export interface TaslakKaydi {
  proje: Proje;
  taslak: Taslak;
  /** Taslak hazırlanırken hedef kaydın izi. İz değişirse taslak eskir. */
  iz: string;
}

const kayitlar = new Map<string, TaslakKaydi>();
let sonNo = 0;

/** Depoyu boşaltır. Testler her testten sonra çağırır. */
export function taslaklariSifirla(): void {
  kayitlar.clear();
  sonNo = 0;
}

export function yeniTaslakKimligi(): string {
  sonNo += 1;
  return `T-${String(sonNo).padStart(4, '0')}`;
}

export function taslakKaydiBul(proje: Proje, kimlik: string): TaslakKaydi | undefined {
  const kayit = kayitlar.get(kimlik);
  return kayit?.proje === proje ? kayit : undefined;
}

/** Aynı hedefin açık taslağı. Yeni istek bu taslağın sürümünü artırır. */
export function acikTaslakBul(
  proje: Proje,
  tur: Taslak['tur'],
  hedef: Taslak['hedef'],
): TaslakKaydi | undefined {
  for (const kayit of kayitlar.values()) {
    const t = kayit.taslak;
    if (
      kayit.proje === proje &&
      t.durum === 'taslak' &&
      t.tur === tur &&
      t.hedef.kod === hedef.kod &&
      t.hedef.surum === hedef.surum
    ) {
      return kayit;
    }
  }
  return undefined;
}

export function taslakKaydet(kayit: TaslakKaydi): void {
  kayitlar.set(kayit.taslak.kimlik, kayit);
}

// ---------------------------------------------------------------------------
// Hedef izleri
// ---------------------------------------------------------------------------

/** Kararın izi. Durum değişirse taslak eskir. */
export function kararIzi(k: { no: string; durum: string }): string {
  return `${k.no}|${k.durum}`;
}

type BlokOzu = { tur: string; ayarlar: unknown };

/** Anahtarları sıralı JSON. Aynı ayarlar her zaman aynı metni verir. */
function siraliJson(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(siraliJson).join(',')}]`;
  if (typeof x === 'object' && x !== null) {
    const nesne = x as Record<string, unknown>;
    return `{${Object.keys(nesne)
      .sort()
      .map((a) => `${JSON.stringify(a)}:${siraliJson(nesne[a])}`)
      .join(',')}}`;
  }
  return JSON.stringify(x);
}

/** Kural taslağının izi: yürürlük tarihi ve bloklar. Blok anlatımı ize girmez. */
export function kuralIzi(k: {
  yururluk_tarihi?: string | null;
  bloklar: readonly BlokOzu[];
}): string {
  return siraliJson({
    tarih: k.yururluk_tarihi ?? null,
    bloklar: k.bloklar.map((b) => ({ tur: b.tur, ayarlar: b.ayarlar })),
  });
}

// ---------------------------------------------------------------------------
// Onay denetimi
// ---------------------------------------------------------------------------

export interface TaslakBekleyisi {
  tur: Taslak['tur'];
  /** Hedefin kodu: karar numarası ya da tür kısa adı. */
  kod: string;
  /** Kural taslağının numarası. Kararda yoktur. */
  surum?: number;
  /** Hedef kaydın şimdiki izi. */
  iz: string;
  /** Gönderilen değişiklik taslaktakiyle aynı mı? */
  ayniMi: (uygulama: Uygulama) => boolean;
}

export interface TaslakOnayi {
  /** Normal uç işi bitirince çağırır. Taslak onaylandı olur. */
  onaylandi: () => void;
}

function bagMi(x: unknown): x is { kimlik: string; surum: number } {
  if (typeof x !== 'object' || x === null) return false;
  const b = x as Record<string, unknown>;
  return typeof b.kimlik === 'string' && Number.isInteger(b.surum);
}

/**
 * Gövdedeki taslak bağını denetler.
 * Bağ yoksa `null` döner ve normal akış sürer. Sorun varsa hata yanıtı döner.
 */
export function taslakBaginiDenetle(
  proje: Proje,
  bag: unknown,
  beklenen: TaslakBekleyisi,
): TaslakOnayi | OrnekYanit | null {
  if (bag === undefined) return null;
  if (!bagMi(bag)) {
    return hata(400, 'taslak-bagi-gecersiz', 'Taslağın kimliğini ve sürümünü gönderin.');
  }
  const kayit = taslakKaydiBul(proje, bag.kimlik);
  const t = kayit?.taslak;
  if (
    !kayit ||
    !t ||
    t.tur !== beklenen.tur ||
    t.hedef.kod !== beklenen.kod ||
    t.hedef.surum !== beklenen.surum
  ) {
    return hata(409, 'taslak-yok', 'Bu kayıt için taslak bulunamadı. Taslağı yeniden hazırlayın.');
  }
  if (t.durum !== 'taslak') {
    return hata(409, 'taslak-kapali', 'Bu taslak kapandı. Yeni bir taslak hazırlayın.');
  }
  if (t.surum !== bag.surum) {
    return hata(409, 'taslak-degisti', 'Taslak değişti. Yeni hâlini inceleyin.');
  }
  if (kayit.iz !== beklenen.iz) {
    t.durum = 'eskidi';
    return hata(409, 'taslak-eskidi', 'Kayıt taslaktan sonra değişti. Yeni bir taslak hazırlayın.');
  }
  if (!beklenen.ayniMi(t.uygulama)) {
    return hata(
      409,
      'taslak-farkli',
      'Gönderilen değişiklik taslakla aynı değil. Taslağı yeniden inceleyin.',
    );
  }
  return {
    onaylandi: () => {
      t.durum = 'onaylandi';
    },
  };
}

/** `taslakBaginiDenetle` sonucunun hata yanıtı olup olmadığını söyler. */
export function hataYanitiMi(x: TaslakOnayi | OrnekYanit | null): x is OrnekYanit {
  return x instanceof HttpResponse;
}
