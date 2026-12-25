/**
 * Ülkeler ve telefon kodları.
 *
 * Tabloda yalnız ISO ülke kodu ve arama kodu durur. Ülkenin adını tarayıcı Türkçe verir.
 * Aynı kodu birden çok ülke kullanıyorsa ana ülke önce yazılır. Numaradan ülke bulunurken o seçilir.
 */
const KODLAR = `
TR90 US1 CA1 RU7 KZ7 GB44 GG44 IM44 JE44 IT39 VA39 NO47 SJ47 FI358 AX358 AU61 CX61 CC61 MA212 EH212
RE262 YT262 GP590 BL590 MF590 CW599 BQ599
AD376 AE971 AF93 AG1268 AI1264 AL355 AM374 AO244 AR54 AS1684 AT43 AW297 AZ994
BA387 BB1246 BD880 BE32 BF226 BG359 BH973 BI257 BJ229 BM1441 BN673 BO591 BR55 BS1242 BT975 BW267 BY375 BZ501
CD243 CF236 CG242 CH41 CI225 CK682 CL56 CM237 CN86 CO57 CR506 CU53 CV238 CY357 CZ420
DE49 DJ253 DK45 DM1767 DO1809 DZ213 EC593 EE372 EG20 ER291 ES34 ET251 FJ679 FK500 FM691 FO298 FR33
GA241 GD1473 GE995 GF594 GH233 GI350 GL299 GM220 GN224 GQ240 GR30 GT502 GU1671 GW245 GY592
HK852 HN504 HR385 HT509 HU36 ID62 IE353 IL972 IN91 IO246 IQ964 IR98 IS354 JM1876 JO962 JP81
KE254 KG996 KH855 KI686 KM269 KN1869 KP850 KR82 KW965 KY1345 LA856 LB961 LC1758 LI423 LK94 LR231 LS266 LT370 LU352 LV371 LY218
MC377 MD373 ME382 MG261 MH692 MK389 ML223 MM95 MN976 MO853 MP1670 MQ596 MR222 MS1664 MT356 MU230 MV960 MW265 MX52 MY60 MZ258
NA264 NC687 NE227 NF672 NG234 NI505 NL31 NP977 NR674 NU683 NZ64 OM968
PA507 PE51 PF689 PG675 PH63 PK92 PL48 PM508 PR1787 PS970 PT351 PW680 PY595 QA974 RO40 RS381 RW250
SA966 SB677 SC248 SD249 SE46 SG65 SH290 SI386 SK421 SL232 SM378 SN221 SO252 SR597 SS211 ST239 SV503 SX1721 SY963 SZ268
TC1649 TD235 TG228 TH66 TJ992 TK690 TL670 TM993 TN216 TO676 TT1868 TV688 TW886 TZ255
UA380 UG256 UY598 UZ998 VC1784 VE58 VG1284 VI1340 VN84 VU678 WF681 WS685 XK383 YE967 ZA27 ZM260 ZW263
`;

/** Kullanıcının arayabileceği başka adlar. */
const TAKMA_ADLAR: Readonly<Record<string, string>> = {
  US: 'ABD USA Amerika',
  GB: 'İngiltere UK Britanya İskoçya Galler',
  AE: 'BAE Dubai',
  NL: 'Hollanda',
  CZ: 'Çek Cumhuriyeti',
  KR: 'Kore',
  MK: 'Makedonya',
  DE: 'Almanya',
};
/** Resmî adı uzun olan yerler kısa adla görünür. */
const KISA_ADLILAR = new Set(['HK', 'MO', 'PS']);

export interface Ulke {
  /** ISO 3166-1 iki harfli kod. Örneğin `TR`. */
  iso: string;
  ad: string;
  /** Artı işareti olmadan arama kodu. Örneğin `90`. */
  kod: string;
  bayrak: string;
  /** Aramada bakılan sade metin. */
  aranan: string;
}

export const VARSAYILAN_ULKE = 'TR';

/** Türkçe harfleri sadeleştirir. "turkiye" yazan kişi de "Türkiye" seçeneğini bulur. */
export function sadelestir(metin: string): string {
  return metin
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replaceAll('ı', 'i')
    .trim();
}

function ulkeAdi(iso: string): string {
  const style = KISA_ADLILAR.has(iso) ? 'short' : 'long';
  return new Intl.DisplayNames('tr', { type: 'region', style }).of(iso) ?? iso;
}

function bayrakYaz(iso: string): string {
  return String.fromCodePoint(...[...iso].map((harf) => 0x1f1a5 + harf.charCodeAt(0)));
}

/** Tablo sırasıyla ülkeler. Ortak kodda ana ülke öndedir. */
const TABLO: readonly Ulke[] = KODLAR.trim()
  .split(/\s+/)
  .map((satir) => {
    const iso = satir.slice(0, 2);
    const ad = ulkeAdi(iso);
    return {
      iso,
      ad,
      kod: satir.slice(2),
      bayrak: bayrakYaz(iso),
      aranan: sadelestir(`${ad} ${TAKMA_ADLAR[iso] ?? ''}`),
    };
  });

/** Listede görünen sıra: Türkiye önde, ötekiler Türkçe alfabeyle. */
export const ULKELER: readonly Ulke[] = [...TABLO].sort((a, b) => {
  if (a.iso === VARSAYILAN_ULKE) return -1;
  if (b.iso === VARSAYILAN_ULKE) return 1;
  return a.ad.localeCompare(b.ad, 'tr');
});

const ISOYA_GORE = new Map(TABLO.map((ulke) => [ulke.iso, ulke]));

export function ulkeBul(iso: string): Ulke | undefined {
  return ISOYA_GORE.get(iso);
}

/** Rakamların başındaki koda uyan ülke. En uzun kod kazanır, ortak kodda ana ülke gelir. */
export function koddanUlke(rakamlar: string): Ulke | undefined {
  let bulunan: Ulke | undefined;
  for (const ulke of TABLO) {
    if (rakamlar.startsWith(ulke.kod) && ulke.kod.length > (bulunan?.kod.length ?? 0)) {
      bulunan = ulke;
    }
  }
  return bulunan;
}

/** Yazılan söz ülkenin adında, takma adında ya da arama kodunda geçiyor mu? */
export function ulkeUyarMi(ulke: Ulke, yazilan: string): boolean {
  const soz = sadelestir(yazilan);
  if (soz === '') return true;
  const kod = soz.replace(/^(?:\+|00)\s*/, '');
  if (/^\d+$/.test(kod)) return ulke.kod.startsWith(kod);
  return ulke.aranan
    .split(' ')
    .some((_, sira, sozler) => sozler.slice(sira).join(' ').startsWith(soz));
}
