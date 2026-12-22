import type { AiBaglami, AiEylemTuru, AiNesne, AiYasakEylem } from './tipler';

/** DOM öznitelik adları. Kabuktaki AI katmanı bu adları okur. */
export const AI_OZNITELIK = {
  parca: 'data-katalog',
  nesne: 'data-ai-nesne',
  konu: 'data-ai-konu',
  uretim: 'data-ai-uretim',
  zaman: 'data-ai-zaman',
  eylemler: 'data-ai-eylemler',
  yasak: 'data-ai-yasak',
} as const;

const EYLEM_TURLERI: readonly AiEylemTuru[] = ['acikla', 'sor', 'taslak', 'ozetle', 'rapor'];

function eylemTuruMu(deger: unknown): deger is AiEylemTuru {
  return EYLEM_TURLERI.includes(deger as AiEylemTuru);
}

/**
 * Sunucunun kayıt başına verdiği eylem listesinin bir satırı (C6 sözleşmesi).
 * Katalog API tiplerini bilmez. Bu yüzden biçim burada yapısal olarak yazılır.
 */
export interface AiEylemManifestSatiri {
  kimlik: string;
  izinli: boolean;
  neden_yok?: string | null;
}

/**
 * Sunucunun eylem listesini AI bağlamına çevirir.
 * İzinli eylemler `eylemler` olur. İzinsiz eylemler nedenleriyle `yasakEylemler` olur.
 * Nedeni olmayan izinsiz eylem hiç gösterilmez.
 */
export function aiEylemManifesti(
  liste: readonly AiEylemManifestSatiri[] | null | undefined,
): Pick<AiBaglami, 'eylemler' | 'yasakEylemler'> {
  const eylemler: AiEylemTuru[] = [];
  const yasakEylemler: AiYasakEylem[] = [];
  for (const satir of liste ?? []) {
    if (!eylemTuruMu(satir.kimlik)) continue;
    if (satir.izinli) eylemler.push(satir.kimlik);
    else if (satir.neden_yok) yasakEylemler.push({ eylem: satir.kimlik, neden: satir.neden_yok });
  }
  return { eylemler, yasakEylemler };
}

function yasaklariOku(deger: string | null): AiYasakEylem[] {
  if (!deger) return [];
  try {
    const liste: unknown = JSON.parse(deger);
    if (!Array.isArray(liste)) return [];
    return liste.filter(
      (x): x is AiYasakEylem =>
        typeof x === 'object' &&
        x !== null &&
        eylemTuruMu((x as AiYasakEylem).eylem) &&
        typeof (x as AiYasakEylem).neden === 'string',
    );
  } catch {
    return [];
  }
}

export type AiOznitelikleri = { tabIndex?: number } & Partial<
  Record<(typeof AI_OZNITELIK)[keyof typeof AI_OZNITELIK], string>
>;

/**
 * Bağlamın geçerli eylemlerini döner.
 * İzinli eylemler verilmezse parçanın varsayılan eylemleri kullanılır. Kapalı eylem izinli sayılmaz.
 */
function gecerliEylemler(
  ai: AiBaglami,
  varsayilanEylemler: readonly AiEylemTuru[],
): { eylemler: AiEylemTuru[]; yasak: readonly AiYasakEylem[] } {
  const yasak = ai.yasakEylemler ?? [];
  const eylemler = (ai.eylemler ?? varsayilanEylemler).filter(
    (e) => !yasak.some((y) => y.eylem === e),
  );
  return { eylemler, yasak };
}

/**
 * Bir alanın AI düğmesine verilecek bağlamı döner. Düğme gerekmiyorsa `null` döner.
 *
 * Düğme yalnız şu durumda çizilir:
 * 1. Bağlamda bir kayıt (nesne) vardır ve bağlam kapalı değildir.
 * 2. En az bir izinli ya da kapalı eylem vardır. Kapalı eylemin nedeni çubukta görünür.
 *
 * Kural `aiOznitelikleri` ile aynıdır. İzinli eylemler verilmezse parçanın varsayılan eylemleri yazılır.
 * `acik` yanlışsa düğme çizilmez. Özellik aynı alana kendi düğmesini koyduysa parçaya bunu verir.
 */
export function aiDugmesiBaglami(
  ai: AiBaglami | undefined,
  varsayilanEylemler: readonly AiEylemTuru[] = [],
  acik = true,
): (AiBaglami & { nesne: AiNesne }) | null {
  if (!acik || !ai || ai.kapali || !ai.nesne) return null;
  const { eylemler, yasak } = gecerliEylemler(ai, varsayilanEylemler);
  if (eylemler.length === 0 && yasak.length === 0) return null;
  return { ...ai, nesne: ai.nesne, eylemler };
}

/**
 * Bir katalog parçasının kök öğesine yayılan öznitelikler.
 * Her parça kökünde `{...aiOznitelikleri('parca-kimligi', ai, varsayilanEylemler)}` kullanır.
 * Kayıt (nesne) yoksa yalnız parça kimliği yazılır ve AI eylemi çıkmaz.
 */
export function aiOznitelikleri(
  parca: string,
  ai?: AiBaglami,
  varsayilanEylemler: readonly AiEylemTuru[] = [],
  /**
   * Doğruysa AI eylemi olan kök klavyeyle odak alabilir (tabIndex 0).
   * İçinde bağlantı ya da düğme olmayan yalın parçalar bunu açar: tutar cümlesi, durum etiketi.
   * Böylece klavye kullanan kişi Alt + Enter ile eylemlere ulaşır.
   */
  odaklanabilir = false,
): AiOznitelikleri {
  const oznitelikler: AiOznitelikleri = { [AI_OZNITELIK.parca]: parca };
  if (!ai || ai.kapali) return oznitelikler;
  if (ai.uretim) oznitelikler[AI_OZNITELIK.uretim] = ai.uretim;
  if (ai.veriZamani) oznitelikler[AI_OZNITELIK.zaman] = ai.veriZamani;
  if (ai.nesne) {
    oznitelikler[AI_OZNITELIK.nesne] = `${ai.nesne.tur}:${ai.nesne.kimlik}`;
    if (ai.konu) oznitelikler[AI_OZNITELIK.konu] = ai.konu;
    const { eylemler, yasak } = gecerliEylemler(ai, varsayilanEylemler);
    // Yalnız kapalı eylem olsa da öznitelik yazılır. Böylece çubuk nedeni gösterebilir.
    if (eylemler.length > 0 || yasak.length > 0) {
      oznitelikler[AI_OZNITELIK.eylemler] = eylemler.join(' ');
      if (odaklanabilir) oznitelikler.tabIndex = 0;
    }
    if (yasak.length > 0) oznitelikler[AI_OZNITELIK.yasak] = JSON.stringify(yasak);
  }
  return oznitelikler;
}

/** Bir öğeden AI bağlamını okur. Kabuk katmanı ve ekran bağlamı bunu kullanır. */
export function aiBaglaminiOku(
  oge: Element,
): (Required<Pick<AiBaglami, 'nesne'>> & AiBaglami) | null {
  const nesne = oge.getAttribute(AI_OZNITELIK.nesne);
  if (!nesne) return null;
  const ayrac = nesne.indexOf(':');
  if (ayrac < 1) return null;
  const eylemler = (oge.getAttribute(AI_OZNITELIK.eylemler) ?? '').split(' ').filter(eylemTuruMu);
  const uretim = oge.getAttribute(AI_OZNITELIK.uretim);
  return {
    nesne: { tur: nesne.slice(0, ayrac), kimlik: nesne.slice(ayrac + 1) },
    konu: oge.getAttribute(AI_OZNITELIK.konu) ?? undefined,
    uretim:
      uretim === 'kural' || uretim === 'yapay-zeka' || uretim === 'ornek' ? uretim : undefined,
    veriZamani: oge.getAttribute(AI_OZNITELIK.zaman) ?? undefined,
    eylemler,
    yasakEylemler: yasaklariOku(oge.getAttribute(AI_OZNITELIK.yasak)),
  };
}

/** Ekrandaki bütün AI kayıtlarını sırayla döner. Asistanın ekran bağlamı (C2) budur. */
export function ekrandakiAiKayitlari(kok: ParentNode = document): AiBaglami[] {
  const sonuc: AiBaglami[] = [];
  const gorulen = new Set<string>();
  for (const oge of Array.from(kok.querySelectorAll(`[${AI_OZNITELIK.nesne}]`))) {
    const baglam = aiBaglaminiOku(oge);
    if (!baglam?.nesne) continue;
    const anahtar = `${baglam.nesne.tur}:${baglam.nesne.kimlik}`;
    if (gorulen.has(anahtar)) continue;
    gorulen.add(anahtar);
    sonuc.push(baglam);
  }
  return sonuc;
}
