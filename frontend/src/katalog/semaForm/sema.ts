/**
 * Desteklenen JSON Schema alt kümesi (draft 2020-12).
 *
 * Sunucu tür alanlarını ve kural bloğu ayarlarını bu biçimde gönderir.
 * Ön yüz formu bu şemadan çizer. Yeni alan için ön yüz kodu yazılmaz.
 *
 * Desteklenen anahtarlar:
 * - `type`: string, number, integer, boolean, array, object.
 *   `["string", "null"]` gibi bir dizi gelirse `null` dışındaki ilk tür kullanılır.
 * - `enum`, `const`, `title`, `description`, `default`, `required`.
 * - Metin: `minLength`, `maxLength`, `pattern`, `format` (`date`, `email`, `uri`, `password`, `cok-satir`, `telefon`).
 * - Sayı: `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`.
 * - Liste: `items`, `minItems`, `maxItems`.
 * - Nesne: `properties`, `required`.
 *
 * Bize özel uzantılar:
 * - `x-sira`: Alanın formdaki sırası. Küçük sayı önce çizilir.
 * - `x-yardim`: Alanın altında görünen yardım metni. `description` yerine kullanılır.
 * - `x-arama`: Seçim alanında yazarak arama açılır. Kullanıcı adın bir parçasını yazar.
 * - `x-gizli`: `true` ise alan çizilmez. Değeri gönderimde korunur.
 * - `x-oneri`: Metin alanında önerilecek adların kaynağı. Kullanıcı listede olmayan adı da yazabilir.
 * - `x-en-az-biri`: Nesnenin iki alanından en az biri dolu olmalı. Kuralın cümlesi de şemadadır.
 * - `x-paket-adi`: Listenin satırları, komşu `alan` istenen `deger` olunca "paket" diye anılır.
 *   Listenin başlığı da `baslik` olur. Örneğin "Kalemler" yerine "Paketler" yazar.
 * - `x-etiketler`: Seçenek değerinin ekranda görünen adı.
 *   Örnek: `{ "butun_tahsilat": "Bütün tahsilat" }`.
 *   Seçenek adları için yalnız bu uzantı kullanılır. `oneOf` ile `const` ve `title` desteklenmez.
 *   Böylece seçenekler `enum` içinde tek listede kalır.
 */

export type SemaTuru = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';

export type SemaBicimi = 'date' | 'email' | 'uri';

export type SecenekDegeri = string | number;

export interface JsonSema {
  /** Sunucu bilinmeyen bir tür de gönderebilir. Bu yüzden `string` kabul edilir. */
  type?: string | readonly string[];
  title?: string;
  description?: string;
  default?: unknown;
  enum?: readonly SecenekDegeri[];
  const?: unknown;
  required?: readonly string[];
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
  exclusiveMaximum?: number;
  multipleOf?: number;
  items?: JsonSema;
  minItems?: number;
  maxItems?: number;
  properties?: Readonly<Record<string, JsonSema>>;
  'x-sira'?: number;
  'x-yardim'?: string;
  /** Seçim alanında yazarak arama açılır. Uzun listelerde kullanılır. */
  'x-arama'?: boolean;
  'x-gizli'?: boolean;
  'x-etiketler'?: Readonly<Record<string, string>>;
  /** Serbest metin alanında önerilecek adların kaynağı. Örneğin "kurum". */
  'x-oneri'?: string;
  /** Nesnede bu alanlardan en az biri dolu olmalı. Hiçbiri dolu değilse `mesaj` gösterilir. */
  'x-paket-adi'?: { readonly alan: string; readonly deger: string; readonly baslik: string };
  'x-en-az-biri'?: { readonly alanlar: readonly string[]; readonly mesaj: string };
}

/** Form verisi. Anahtar alan adıdır. */
export type FormVerisi = Record<string, unknown>;

const BILINEN_TURLER: readonly SemaTuru[] = [
  'string',
  'number',
  'integer',
  'boolean',
  'array',
  'object',
];

export function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

export function bilinenTurMu(deger: unknown): deger is SemaTuru {
  return typeof deger === 'string' && (BILINEN_TURLER as readonly string[]).includes(deger);
}

function sayiMi(deger: unknown): deger is number {
  return typeof deger === 'number' && Number.isFinite(deger);
}

function istegeBagliSayi(deger: unknown): boolean {
  return deger === undefined || sayiMi(deger);
}

function istegeBagliMetin(deger: unknown): boolean {
  return deger === undefined || typeof deger === 'string';
}

/**
 * Sunucudan gelen bilinmeyen veriyi denetler.
 * Veri desteklenen şema biçimine uyuyorsa `true` döner.
 * Bilinmeyen `type` değerleri kabul edilir. Form bu alanlar için uyarı gösterir.
 */
export function jsonSemaMi(deger: unknown): deger is JsonSema {
  if (!nesneMi(deger)) {
    return false;
  }
  const tur = deger.type;
  const turGecerli =
    tur === undefined ||
    typeof tur === 'string' ||
    (Array.isArray(tur) && tur.every((t) => typeof t === 'string'));
  if (!turGecerli) {
    return false;
  }
  const metinler = ['title', 'description', 'pattern', 'format', 'x-yardim', 'x-oneri'];
  if (!metinler.every((anahtar) => istegeBagliMetin(deger[anahtar]))) {
    return false;
  }
  const sayilar = [
    'minLength',
    'maxLength',
    'minimum',
    'maximum',
    'exclusiveMinimum',
    'exclusiveMaximum',
    'multipleOf',
    'minItems',
    'maxItems',
    'x-sira',
  ];
  if (!sayilar.every((anahtar) => istegeBagliSayi(deger[anahtar]))) {
    return false;
  }
  const secenekler = deger.enum;
  if (
    secenekler !== undefined &&
    !(Array.isArray(secenekler) && secenekler.every((s) => typeof s === 'string' || sayiMi(s)))
  ) {
    return false;
  }
  const zorunlu = deger.required;
  if (
    zorunlu !== undefined &&
    !(Array.isArray(zorunlu) && zorunlu.every((z) => typeof z === 'string'))
  ) {
    return false;
  }
  const biri = deger['x-en-az-biri'];
  if (
    biri !== undefined &&
    !(nesneMi(biri) && Array.isArray(biri.alanlar) && typeof biri.mesaj === 'string')
  ) {
    return false;
  }
  const etiketler = deger['x-etiketler'];
  if (
    etiketler !== undefined &&
    !(nesneMi(etiketler) && Object.values(etiketler).every((e) => typeof e === 'string'))
  ) {
    return false;
  }
  const paket = deger['x-paket-adi'];
  if (
    paket !== undefined &&
    !(
      nesneMi(paket) &&
      [paket.alan, paket.deger, paket.baslik].every((parca) => typeof parca === 'string')
    )
  ) {
    return false;
  }
  const gizli = deger['x-gizli'];
  if (gizli !== undefined && typeof gizli !== 'boolean') {
    return false;
  }
  if (deger.items !== undefined && !jsonSemaMi(deger.items)) {
    return false;
  }
  const ozellikler = deger.properties;
  if (ozellikler !== undefined) {
    if (!nesneMi(ozellikler) || !Object.values(ozellikler).every((o) => jsonSemaMi(o))) {
      return false;
    }
  }
  return true;
}

/**
 * Şemanın asıl türünü bulur.
 * `type` yoksa tür `enum`, `properties` ya da `items` anahtarından çıkarılır.
 * Tür bilinmiyorsa `null` döner.
 */
export function asilTur(sema: JsonSema): SemaTuru | null {
  const { type } = sema;
  if (typeof type === 'string') {
    return bilinenTurMu(type) ? type : null;
  }
  if (Array.isArray(type)) {
    const ilk = type.find((t) => t !== 'null');
    return bilinenTurMu(ilk) ? ilk : null;
  }
  if (sema.properties) {
    return 'object';
  }
  if (sema.items) {
    return 'array';
  }
  if (sema.enum && sema.enum.length > 0) {
    return sema.enum.every((s) => typeof s === 'number') ? 'number' : 'string';
  }
  return null;
}

/** `type` dizisinde `null` varsa alan boş bırakılabilir bir değer taşır. */
export function bosOlabilirMi(sema: JsonSema): boolean {
  return Array.isArray(sema.type) && sema.type.includes('null');
}

/** Nesnenin alanlarını `x-sira` sırasıyla verir. Sırası olmayan alan, yazıldığı yerde kalır. */
export function siraliAlanlar(sema: JsonSema): [string, JsonSema][] {
  const alanlar = Object.entries(sema.properties ?? {});
  return alanlar
    .map((alan, yer) => ({ alan, yer }))
    .sort((a, b) => {
      const siraA = a.alan[1]['x-sira'] ?? Number.POSITIVE_INFINITY;
      const siraB = b.alan[1]['x-sira'] ?? Number.POSITIVE_INFINITY;
      if (siraA !== siraB) {
        return siraA < siraB ? -1 : 1;
      }
      return a.yer - b.yer;
    })
    .map(({ alan }) => alan);
}

/** Alanın yardım metni. `x-yardim` önce gelir. */
export function yardimMetni(sema: JsonSema): string | undefined {
  return sema['x-yardim'] ?? sema.description;
}

/** Seçenek değerinin ekranda görünen adı. */
export function secenekEtiketi(sema: JsonSema, deger: SecenekDegeri): string {
  return sema['x-etiketler']?.[String(deger)] ?? String(deger);
}
