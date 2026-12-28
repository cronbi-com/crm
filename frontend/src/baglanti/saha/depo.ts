/**
 * Hızlı kaydın bu cihazdaki deposu: yarım kalan kayıt ve gönderilmeyi bekleyen işler.
 *
 * - Bilgi yalnız bu tarayıcıda, kullanıcıya ve projeye özel bir anahtarda durur.
 * - Tamamlanan kayıt silinir. Çıkışta ve başka biri girince cihazdaki bütün kayıtlar silinir.
 * - Deponun sahibi ayrı bir işarette yazar. İşaret değişirse öteki sekmeler depoyu hemen kapatır.
 * - Her değişiklikten önce diskteki son hâl okunur. Bir sekme ötekinin yazdığını ezmez.
 * - Oturumun süresi dolunca hiçbir şey silinmez ama ekrana da verilmez. Aynı kişi yeniden girince
 *   yazılanlar ve kartlar açılır, işler gönderilir.
 * - Her müşterinin hızlı kaydı ayrı durur. İki sekme aynı müşteriyi açarsa aynı taslağı paylaşır.
 * - Kayda yazılırken yarım kalan kişi yedi gün sonra silinir.
 * - Fotoğraflar `fotoDepo.ts` içindedir. Hiçbir kayıtta kalmayan fotoğraf da silinir.
 */
import { dosyaYap } from './dosyaYap';
import { bellegiBosalt, fotolariAyikla, fotolariSil, fotoSil, fotoYaz } from './fotoDepo';
import type {
  Alanlar,
  CekilenYuz,
  IsGovdesi,
  KisiTaslagi,
  MusteriKaydi,
  SahaBaglantisi,
  SahaDurumu,
  SahaFotosu,
  SahaIsi,
  SahaKisisi,
  Taslak,
} from './tipler';

const ONEK = 'sp:saha:';
/** Cihazdaki deponun sahibi. Bütün sekmeler bu işarete bakar. */
const SAHIP = 'sp:saha-sahibi';
/** Yarım kalan kişi bu süreden sonra cihazda durmaz. Süre son değişiklikten sayılır. */
export const KISI_TASLAGI_OMRU_MS = 7 * 24 * 60 * 60 * 1000;
/** Özeti görülmeden kapanan bitmiş kayıt bu süreden sonra silinir. */
const OZET_OMRU_MS = 24 * 60 * 60 * 1000;
const BOS: SahaDurumu = { taslak: null, musteriler: {}, isler: [] };

let anahtar: string | null = null;
let durum: SahaDurumu = BOS;
let baglanti: SahaBaglantisi = 'var';
/** Diskten son okunan ya da diske son yazılan metin. Farklıysa öteki sekme yazmıştır. */
let sonMetin: string | null = null;
/** Son yazma başarılı mı? Değilse kayıt yalnız bu sekmenin belleğindedir. */
let diskGuncel = true;
/** Sahip işareti yazılabildi mi? Yazılamadıysa sekmeler karşılaştırılmaz. */
let isaretli = false;
/** Depo başka hesaba geçince çağrılır. */
let sahipDegisince: (() => void) | undefined;
/** Hızlı kayıt ekranı bu sekmede açık. Ekran kendi müşterisinde kalır. */
let taslakAcik = false;
/** Telefonda yer kalmadı: son fotoğraf yalnız sayfa açık kaldıkça durur. */
let yerYok = false;
/** Ekranı açık olan müşteriler. Biten işleri ekran kapanınca silinir. */
const acikMusteriler = new Set<string>();
/** Kişi penceresi bu sekmede görünen kayıtlar. Bunların boş kalan taslağı pencere kapanınca silinir. */
const acikKisiler = new Set<string>();
const dinleyiciler = new Set<() => void>();

export const sahaDurumu = (): SahaDurumu => durum;
export const sahaBaglantisi = (): SahaBaglantisi => baglanti;
export const sahaYerYok = (): boolean => yerYok;
/** Açık deponun sahibi. Oturum kapalıysa `null` döner. */
export const sahaAnahtari = (): string | null => anahtar;
export const anahtarYap = (kisi: { proje: string; eposta: string }): string =>
  `${ONEK}${kisi.proje}:${kisi.eposta}`;

export function abone(dinleyici: () => void): () => void {
  dinleyiciler.add(dinleyici);
  return () => dinleyiciler.delete(dinleyici);
}

const haberVer = () => dinleyiciler.forEach((d) => d());

/** Tahmin edilemeyen kimlik. `randomUUID` yalnız güvenli adreste (https) vardır. */
export function kimlikUret(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}

function depoda<T>(is: (depo: Storage) => T): T | null {
  try {
    return is(window.localStorage);
  } catch {
    // Depo kapalı ya da dolu olabilir. Kayıt o zaman sayfa açık kaldıkça bellekte durur.
    return null;
  }
}

const yuzler = (kisiler: readonly SahaKisisi[]): CekilenYuz[] =>
  kisiler.flatMap((k) => [k.yuzler.on, k.yuzler.arka].filter((y) => y !== undefined));

const taslakFotolari = (t: Taslak | null): SahaFotosu[] =>
  t
    ? yuzler([
        ...t.kisiler,
        ...(t.silinen?.kisiler ?? []),
        ...(t.sirada ?? []).flatMap((f) => f.kisiler),
      ])
    : [];

/** Cihazdaki bütün hızlı kayıtlar. */
const taslaklar = ({ taslak, oteki }: SahaDurumu): Taslak[] => [
  ...(taslak ? [taslak] : []),
  ...Object.values(oteki ?? {}),
];

/** Taslaklarda ve işlerde duran fotoğrafların kimlikleri. */
const fotoKimlikleri = (d: SahaDurumu): Set<string> =>
  new Set([
    ...taslaklar(d).flatMap((t) => taslakFotolari(t).map((f) => f.foto)),
    ...Object.values(d.kisiTaslaklari ?? {}).flatMap((k) =>
      taslakFotolari(k.taslak).map((f) => f.foto),
    ),
    ...d.isler.flatMap((i) => (i.govde.tur === 'foto' ? [i.govde.foto] : [])),
  ]);

/** Fotoğrafı cihaza yazar ve kimliğini döner. Taslağa ancak yazıldıktan sonra eklenir. */
export async function fotoEkle(foto: Blob): Promise<string> {
  const kimlik = kimlikUret();
  const sahip = anahtar;
  const yazildi = await fotoYaz(sahip ?? '', kimlik, foto);
  if (sahip !== null && (baskasininMi() || anahtar !== sahip)) {
    // Fotoğraf yazılırken hesap değişti. Önceki kişinin fotoğrafı cihazda kalmaz.
    void fotoSil([kimlik]);
    throw new Error('Depo kapandı.');
  }
  if (yerYok === yazildi) {
    yerYok = !yazildi;
    haberVer();
  }
  return kimlik;
}

const bosMu = (d: SahaDurumu): boolean =>
  taslaklar(d).length === 0 &&
  d.isler.length === 0 &&
  Object.keys(d.kisiTaslaklari ?? {}).length === 0;

/** `yarim` yalnız bu sekmenin ekranını anlatır. Cihaza yazılmaz. */
const yarimsiz = (t: Taslak): Taslak => ({ ...t, yarim: undefined });

function sakla(): void {
  const ad = anahtar;
  if (!ad) return;
  const yazilacak = { ...durum, taslak: durum.taslak && yarimsiz(durum.taslak) };
  const metin = bosMu(yazilacak) ? null : JSON.stringify(yazilacak);
  if (diskGuncel && metin === sonMetin) return;
  diskGuncel =
    depoda((depo) => {
      if (metin === null) depo.removeItem(ad);
      else depo.setItem(ad, metin);
      return true;
    }) ?? false;
  if (diskGuncel) sonMetin = metin;
}

/** İşaret başka hesabı gösteriyor mu? Öteki sekmede çıkış ya da giriş yapılmıştır. */
const baskasininMi = (): boolean =>
  anahtar !== null && isaretli && (depoda((depo) => depo.getItem(SAHIP) !== anahtar) ?? false);

/**
 * Bu sekmeyi diskteki son hâle getirir. Öteki sekmenin bitirdiği taslak burada da biter.
 * Depo başka hesaba geçtiyse kapanır ve `false` döner. Eski bilgi yazılmaz ve ekranda kalmaz.
 */
function tazele(): boolean {
  if (anahtar === null) return true;
  if (baskasininMi()) {
    bellegiBosalt();
    sahaKapat();
    sahipDegisince?.();
    return false;
  }
  const ad = anahtar;
  const metin = depoda((depo) => depo.getItem(ad));
  if (!diskGuncel || metin === sonMetin) return true;
  sonMetin = metin;
  durum = temizle(taslakAcik ? benimkiniSec(coz(metin), durum.taslak) : sonuncuyuSec(coz(metin)));
  return true;
}

/** Açık ekran kendi müşterisinin diskteki son hâlini alır. Öteki sekmede bittiyse boş kalır. */
function benimkiniSec(okunan: SahaDurumu, benim: Taslak | null): SahaDurumu {
  if (!benim) return okunan;
  const { [benim.musteri]: son, ...oteki } = okunan.oteki ?? {};
  if (!son || (son.adim === 'ozet' && benim.adim !== 'ozet')) return okunan;
  return { ...okunan, oteki, taslak: { ...son, yarim: benim.yarim ?? false } };
}

/** Silinirse emeği kaybolacak bir hızlı kayıt mı? */
const taslakDolu = (t: Taslak): boolean =>
  t.adim !== 'telefon' ||
  [t.telefon, t.eposta, t.notMetni, ...Object.values(t.kart)].some(doluYazi) ||
  t.kisiler.length > 0 ||
  taslakFotolari(t).length > 0;

/** Ekran açılınca en son yazılan yarım kayıt gelir. Bitmiş kayıt yeniden açılmaz. */
function sonuncuyuSec(okunan: SahaDurumu): SahaDurumu {
  const [son] = taslaklar(okunan)
    .filter((t) => t.adim !== 'ozet' && taslakDolu(t))
    .sort((x, y) => (y.zaman ?? 0) - (x.zaman ?? 0));
  if (!son) return okunan;
  const oteki = Object.fromEntries(
    Object.entries(okunan.oteki ?? {}).filter(([musteri]) => musteri !== son.musteri),
  );
  return { ...okunan, oteki, taslak: { ...son, yarim: true } };
}

/** Yalnız değişen taslağa yeni zaman verir. Diskteki daha yeniyse onu korur. */
function taslagiIsle(eski: SahaDurumu, yeni: SahaDurumu): SahaDurumu {
  const { taslak: t } = yeni;
  if (!t || t === eski.taslak) return yeni;
  const { [t.musteri]: baska, ...oteki } = yeni.oteki ?? {};
  const son = eski.taslak?.musteri === t.musteri ? eski.taslak : baska;
  if (son && (t.zaman ?? 0) < (son.zaman ?? 0))
    return { ...yeni, oteki, taslak: { ...son, yarim: t.yarim ?? false } };
  if (son && JSON.stringify(yarimsiz(son)) === JSON.stringify(yarimsiz(t)))
    return { ...yeni, oteki };
  const taslak = { ...t, zaman: Math.max(Date.now(), (son?.zaman ?? 0) + 1) };
  // Sıradaki firma özet görünür görünmez ayrı taslak olur. Sayfa kapansa da kartları durur.
  const sonraki = t.adim === 'ozet' && !t.sonraki ? siradakiTaslak(t) : null;
  if (!sonraki) return { ...yeni, oteki, taslak };
  return {
    ...yeni,
    oteki: { ...oteki, [sonraki.musteri]: { ...sonraki, zaman: taslak.zaman } },
    taslak: { ...taslak, sonraki: sonraki.musteri },
  };
}

/** Önceki sürümün `localStorage` içinde bıraktığı fotoğrafları taşır. Taşınamayan yerinde kalır. */
async function eskiFotograflariTasi(): Promise<void> {
  const eskiler = [
    ...taslakFotolari(durum.taslak),
    ...durum.isler.flatMap((i) => (i.govde.tur === 'foto' ? [i.govde] : [])),
  ].filter((f) => f.veri);
  for (const { veri = '', foto } of eskiler) {
    const kimlik = foto || kimlikUret();
    if (!(await fotoYaz(anahtar ?? '', kimlik, dosyaYap(veri, 'kartvizit.jpg')))) return;
    const degis = <T extends SahaFotosu>(f: T): T =>
      f.veri === veri ? { ...f, foto: kimlik, veri: undefined } : f;
    sahaDegistir((d) => ({
      ...d,
      taslak: d.taslak && {
        ...d.taslak,
        kisiler: d.taslak.kisiler.map((k) => ({
          ...k,
          yuzler: Object.fromEntries(Object.entries(k.yuzler).map(([yuz, y]) => [yuz, degis(y)])),
        })),
      },
      isler: d.isler.map((i) => (i.govde.tur === 'foto' ? { ...i, govde: degis(i.govde) } : i)),
    }));
  }
}

/** Önceki sürümün taslağında kişi listesi yoktur. Yazılan bilgi ve fotoğraf ilk kişiye geçer. */
interface EskiTaslak extends Partial<Omit<SahaKisisi, 'kimlik' | 'yuzler' | 'alanlar'>> {
  foto?: SahaFotosu | null;
}

function guncelTaslak(eski: Taslak & EskiTaslak): Taslak {
  if (Array.isArray(eski.kisiler)) return eski;
  const { foto, okunan, kontrol, kartEki, ...kalan } = eski;
  const { ad, unvan, telefon, eposta, ...kart } = eski.kart;
  const alanlar: Alanlar = {
    ad,
    unvan,
    telefon: eski.iletisim === 'telefon' ? eski.telefon : telefon,
    eposta: eski.iletisim === 'eposta' ? eski.eposta : eposta,
  };
  const on: CekilenYuz | null = foto
    ? { ...foto, foto: foto.foto || kimlikUret(), okuma: 'okundu', islendi: true, deneme: 1 }
    : null;
  const kisi: SahaKisisi = {
    kimlik: kimlikUret(),
    yuzler: on ? { on } : {},
    alanlar,
    ...(okunan ? { okunan } : {}),
    ...(kontrol ? { kontrol } : {}),
    ...(kartEki ? { kartEki } : {}),
  };
  return { ...kalan, kart, kisiler: eski.adim === 'telefon' && !on ? [] : [kisi] };
}

const doluYazi = (d: unknown): boolean => typeof d === 'string' && d.trim() !== '';
/** Kişinin kendi yazdığı bilgi var mı? Karttan okunup değişmeyen bilgi sayılmaz. */
export const kisiYazildiMi = ({ alanlar, okunan = {} }: SahaKisisi): boolean =>
  Object.entries(alanlar).some(([ad, deger]) => doluYazi(deger) && deger !== okunan[ad]);

/** Silinirse emeği kaybolacak bir kişi taslağı mı? Sunucudaki kartın kopyası tek başına sayılmaz. */
export const kisiTaslagiDolu = ({ taslak, sunucuda }: KisiTaslagi): boolean =>
  taslak.kisiler.some(kisiYazildiMi) || (!sunucuda && taslakFotolari(taslak).length > 0);

/** Süresi geçen ve boş duran kişi taslaklarını ayıklar. Penceresi açık olan boş taslak kalır. */
function kisiTaslaklariniAyikla(hepsi: SahaDurumu['kisiTaslaklari']): SahaDurumu['kisiTaslaklari'] {
  const enEski = Date.now() - KISI_TASLAGI_OMRU_MS;
  const kalan = Object.entries(hepsi ?? {}).filter(
    ([kayit, k]) => k.zaman >= enEski && (acikKisiler.has(kayit) || kisiTaslagiDolu(k)),
  );
  return kalan.length > 0 ? Object.fromEntries(kalan) : undefined;
}

function coz(ham: string | null): SahaDurumu {
  if (!ham) return BOS;
  try {
    const okunan = JSON.parse(ham) as Partial<SahaDurumu>;
    const enEski = Date.now() - OZET_OMRU_MS;
    const hepsi = [okunan.taslak, ...Object.values(okunan.oteki ?? {})]
      .filter((t) => t !== null && t !== undefined)
      .filter((t) => t.adim !== 'ozet' || (t.zaman ?? 0) >= enEski)
      .map(guncelTaslak);
    return {
      taslak: null,
      oteki: Object.fromEntries(hepsi.map((t) => [t.musteri, t])),
      musteriler: okunan.musteriler ?? {},
      isler: Array.isArray(okunan.isler) ? okunan.isler : [],
      kisiTaslaklari: kisiTaslaklariniAyikla(okunan.kisiTaslaklari),
    };
  } catch {
    return BOS;
  }
}

/** Biten işleri ve onların müşterisini siler. Herhangi bir sekmede açık olan müşteri kalır. */
function temizle(d: SahaDurumu): SahaDurumu {
  const acik = new Set([...taslaklar(d).map((t) => t.musteri), ...acikMusteriler]);
  const isler = d.isler.filter((i) => i.durum !== 'bitti' || i.yazilmayan || acik.has(i.musteri));
  const kalan = new Set([...isler.map((i) => i.musteri), ...acik]);
  const musteriler = Object.fromEntries(Object.entries(d.musteriler).filter(([k]) => kalan.has(k)));
  return { ...d, isler, musteriler };
}

export function sahaDegistir(degisim: (d: SahaDurumu) => SahaDurumu): void {
  const okunan = durum;
  if (!tazele()) return;
  const yeni = degisim(durum);
  if (yeni === durum) {
    if (durum !== okunan) haberVer();
    return;
  }
  const onceki = fotoKimlikleri(durum);
  durum = temizle(taslagiIsle(durum, yeni));
  sakla();
  const kalan = fotoKimlikleri(durum);
  const giden = [...onceki].filter((kimlik) => kimlik && !kalan.has(kimlik));
  if (giden.length > 0) void fotoSil(giden);
  if (kalan.size === 0) yerYok = false;
  haberVer();
}

export function baglantiyiYaz(yeni: SahaBaglantisi): void {
  if (yeni === baglanti) return;
  baglanti = yeni;
  haberVer();
}

/** Cihazdaki depoların adları. */
const depoAdlari = (): string[] =>
  depoda((depo) =>
    Array.from({ length: depo.length }, (_, i) => depo.key(i)).filter(
      (ad): ad is string => ad?.startsWith(ONEK) === true,
    ),
  ) ?? [];

function anahtarlariSil(kalacak: string | null): void {
  for (const ad of depoAdlari()) if (ad !== kalacak) depoda((depo) => depo.removeItem(ad));
}

/** Oturumdaki kullanıcının deposunu açar. Cihazda başkasının kaydı varsa silinir. */
export function sahaAc(kisi: { proje: string; eposta: string }): void {
  const yeni = anahtarYap(kisi);
  if (yeni === anahtar) return;
  anahtar = yeni;
  // İşaret önce yazılır. Öteki sekmeler eski kişinin bilgisini diske geri yazamaz.
  isaretli =
    depoda((depo) => {
      depo.setItem(SAHIP, yeni);
      return true;
    }) ?? false;
  anahtarlariSil(yeni);
  sonMetin = depoda((depo) => depo.getItem(yeni));
  diskGuncel = true;
  durum = temizle(sonuncuyuSec(coz(sonMetin)));
  haberVer();
  void eskiFotograflariTasi();
  void fotolariAyikla(yeni, () => {
    // Öteki sekmenin az önce yazdığı taslak da sayılır.
    if (anahtar !== yeni || !tazele()) return null;
    return fotoKimlikleri(durum);
  });
}

/** Çıkış yapılınca cihazdaki bütün kayıtları siler. Dönen söz, fotoğraflar da silinince biter. */
export function sahaSil(): Promise<void> {
  depoda((depo) => depo.removeItem(SAHIP));
  anahtarlariSil(null);
  const fotograflar = fotolariSil();
  anahtar = null;
  diskGuncel = true;
  yerYok = false;
  durum = BOS;
  baglanti = 'var';
  haberVer();
  return fotograflar;
}

/**
 * Oturum kendiliğinden kapanınca depoyu kapatır. Yazılanlar ve kartlar cihazda aynı kişiyi bekler.
 * Ekran hiçbirini görmez. Başka biri girerse `sahaAc` hepsini siler.
 */
export function sahaKapat(): void {
  anahtar = null;
  durum = BOS;
  haberVer();
}

/**
 * Öteki sekme depoyu değiştirdiyse bu sekme de yeni hâli okur. Sekme uykudan dönünce de bakar.
 * Öteki sekmede hesap değiştiyse depo kapanır ve `sahipDegisti` çağrılır.
 */
export function sekmeleriEsitle(sahipDegisti?: () => void): () => void {
  sahipDegisince = sahipDegisti;
  const oku = () => {
    const onceki = durum;
    if (tazele() && durum !== onceki) haberVer();
  };
  const olay = ({ key }: StorageEvent) => {
    if (key === null || key === SAHIP || key === anahtar) oku();
  };
  window.addEventListener('storage', olay);
  // Bitmiş kaydın özeti sayfayla birlikte gider.
  const ayril = () => {
    if (durum.taslak?.adim === 'ozet') taslakYaz(null);
  };
  window.addEventListener('pageshow', oku);
  window.addEventListener('pagehide', ayril);
  document.addEventListener('visibilitychange', oku);
  return () => {
    if (sahipDegisince === sahipDegisti) sahipDegisince = undefined;
    window.removeEventListener('storage', olay);
    window.removeEventListener('pageshow', oku);
    window.removeEventListener('pagehide', ayril);
    document.removeEventListener('visibilitychange', oku);
  };
}

// --- İşler ---------------------------------------------------------------------------------

export function isEkle(musteri: string, govde: IsGovdesi): string {
  const kimlik = kimlikUret();
  const yeni: SahaIsi = { kimlik, musteri, govde, durum: 'bekliyor', denendi: false };
  sahaDegistir((d) => ({ ...d, isler: [...d.isler, yeni] }));
  return kimlik;
}

export function isDegistir(kimlik: string, degisim: Partial<SahaIsi>): void {
  sahaDegistir((d) => ({
    ...d,
    isler: d.isler.map((i) => (i.kimlik === kimlik ? { ...i, ...degisim } : i)),
  }));
}

export function isSil(kimlik: string): void {
  sahaDegistir((d) => ({ ...d, isler: d.isler.filter((i) => i.kimlik !== kimlik) }));
}

/** Müşterinin gitmeyen bütün işlerini siler. */
export function musteriSil(musteri: string): void {
  sahaDegistir((d) => ({ ...d, isler: d.isler.filter((i) => i.musteri !== musteri) }));
}

export function musteriYaz(musteri: string, kayit: MusteriKaydi): void {
  sahaDegistir((d) => ({ ...d, musteriler: { ...d.musteriler, [musteri]: kayit } }));
}

/** Var olan bir kaydın not ya da randevu ekranını açar. Dönen işlev ekranı kapatır. */
export function musteriAc(musteri: string, kayit: MusteriKaydi): () => void {
  acikMusteriler.add(musteri);
  musteriYaz(musteri, kayit);
  return () => {
    acikMusteriler.delete(musteri);
    sahaDegistir((d) => ({ ...d }));
  };
}

/** Notu geri alır. Yola çıkmamış not hemen silinir. Sunucuya giden not oradan da silinir. */
export function notuGeriAl(kimlik: string): void {
  const is = durum.isler.find((i) => i.kimlik === kimlik);
  if (!is) return;
  if (is.durum === 'bekliyor' && !is.denendi) isSil(kimlik);
  else if (is.durum === 'hata') isSil(kimlik);
  else isDegistir(kimlik, { silinecek: true, durum: 'bekliyor' });
}

/**
 * Bu sekmedeki hızlı kaydı değiştirir. İşlev diskteki son hâli alır. Aynı değer dönerse yazılmaz.
 * `null` dönerse kayıt ve fotoğrafları silinir. Öteki müşterilerin kayıtları değişmez.
 */
export function taslakDegistir(degisim: (son: Taslak | null) => Taslak | null): void {
  sahaDegistir((d) => {
    const taslak = degisim(d.taslak);
    return taslak === d.taslak ? d : { ...d, taslak };
  });
}

export const taslakYaz = (taslak: Taslak | null): void => taslakDegistir(() => taslak);

/** Özetteki kaydı bırakır ve sıradaki firmayı açar. Öteki sekme onu bitirdiyse boş başlanır. */
export function siradakiniAc(): void {
  sahaDegistir((d) => {
    const { [d.taslak?.sonraki ?? '']: taslak = null, ...oteki } = d.oteki ?? {};
    return { ...d, taslak, oteki };
  });
}

/**
 * Kayda yazılan yarım kişiyi değiştirir. İşlev diskteki son hâli alır, çünkü öteki sekme yazmış olabilir.
 * `null` dönerse kişi ve kartının fotoğrafı silinir. Aynı değer dönerse hiçbir şey yazılmaz.
 */
export function kisiTaslagiDegistir(
  kayit: string,
  degisim: (son: KisiTaslagi | undefined) => KisiTaslagi | null | undefined,
): void {
  sahaDegistir((d) => {
    const { [kayit]: eski, ...oteki } = d.kisiTaslaklari ?? {};
    const yeni = degisim(eski) ?? undefined;
    if (yeni === eski) return d;
    return { ...d, kisiTaslaklari: yeni ? { ...oteki, [kayit]: yeni } : oteki };
  });
}

export const kisiTaslagiYaz = (kayit: string, taslak: KisiTaslagi | null): void =>
  kisiTaslagiDegistir(kayit, () => taslak);

/** Kişi penceresini açık sayar. Dönen işlev pencereyi kapatır ve boş kalan taslağı siler. */
export function kisiTaslagiAc(kayit: string): () => void {
  const sahip = anahtar;
  acikKisiler.add(kayit);
  return () => {
    acikKisiler.delete(kayit);
    const kalan = durum.kisiTaslaklari?.[kayit];
    if (kalan && anahtar === sahip && !kisiTaslagiDolu(kalan)) kisiTaslagiYaz(kayit, null);
  };
}

/** Hızlı kayıt ekranını açık sayar. Dönen işlev ekranı kapatır. Bitmiş ya da boş kayıt silinir. */
export function taslakAc(): () => void {
  taslakAcik = true;
  return () => {
    taslakDegistir((t) => (t && (t.adim === 'ozet' || !taslakDolu(t)) ? null : t));
    taslakAcik = false;
    // Ekran yeniden açılınca kayıt yarım kaldığını söyler. Kayıt değişmediği için cihaza yazılmaz.
    const { taslak } = durum;
    durum = sonuncuyuSec({
      ...durum,
      taslak: null,
      oteki: { ...durum.oteki, ...(taslak ? { [taslak.musteri]: taslak } : {}) },
    });
    haberVer();
  };
}

export function yeniTaslak(): Taslak {
  return {
    musteri: kimlikUret(),
    adim: 'telefon',
    mevcut: false,
    iletisim: 'telefon',
    telefon: '',
    eposta: '',
    kart: {},
    kisiler: [],
    mukerrerOnayi: false,
    notMetni: '',
    randevu: {},
  };
}

/** Ayrı firmanın kartları bu müşteri bitince yeni bir müşteri olarak hazır açılır. */
function siradakiTaslak({ sirada = [] }: Taslak): Taslak | null {
  const [ilk, ...kalan] = sirada;
  if (!ilk) return null;
  return { ...yeniTaslak(), adim: 'kartvizit', kisiler: ilk.kisiler, sirada: kalan };
}

/** Sunucuya gitmeyi bekleyen ve gidemeyen işler. */
export const gitmeyenler = (d: SahaDurumu): SahaIsi[] => d.isler.filter((i) => i.durum !== 'bitti');

/** Taslakta duran ve gönderme sırasına daha girmemiş kartların sayısı. Çıkışta bunlar da silinir. */
export const kaydedilmeyenKartlar = (d: SahaDurumu): number =>
  taslaklar(d).reduce((toplam, t) => toplam + taslaktakiKartlar(t, d.isler), 0);

function taslaktakiKartlar(t: Taslak, isler: readonly SahaIsi[]): number {
  // Özetteki kayıt bitmiştir. Sıradaki firmanın kartları kendi taslağında sayılır.
  if (t.adim === 'ozet') return 0;
  const giden = new Set(isler.flatMap((i) => (i.govde.tur === 'foto' ? [i.govde.foto] : [])));
  const sirada = t.sonraki ? [] : (t.sirada ?? []);
  return [...t.kisiler, ...sirada.flatMap((f) => f.kisiler)].filter((k) =>
    yuzler([k]).some((y) => !giden.has(y.foto)),
  ).length;
}

/** Hızlı kayıtta yazılı duran ve hiçbir işe girmemiş bilgi var mı? */
export function taslaktaYaziVar(taslak: Taslak): boolean {
  if (taslak.adim === 'ozet') return false;
  if (doluYazi(taslak.notMetni)) return true;
  if (taslak.adim === 'randevu') return Object.values(taslak.randevu).some(doluYazi);
  if (taslak.adim === 'not') return false;
  return (
    [taslak.telefon, taslak.eposta, ...Object.values(taslak.kart)].some(doluYazi) ||
    taslak.kisiler.some(kisiYazildiMi)
  );
}

/** Kaydedilmemiş yazısı duran kayıtların sayısı: hızlı kayıt ve yarım kalan kişiler. Çıkışta silinir. */
export const yarimKayitlar = (d: SahaDurumu): number =>
  // Kartı da olan kayıt kart sayısında söylenir.
  taslaklar(d).filter((t) => taslaktaYaziVar(t) && taslaktakiKartlar(t, d.isler) === 0).length +
  Object.values(d.kisiTaslaklari ?? {}).filter(kisiTaslagiDolu).length;

export interface Silinecekler {
  /** Sunucuya gitmeyen işler. */
  isler: number;
  /** Çekilip kaydedilmeyen kartlar. */
  kartlar: number;
  /** Yazısı yarım kalan kayıtlar. */
  yarim: number;
}

/**
 * Çıkışta silinecek kayıtların sayısı. Diskteki son hâl sayılır, çünkü öteki sekme yazmış ya da
 * bu sayfada depo hiç açılmamış olabilir. Diske yazılamayan kayıt bellekten sayılır.
 */
export function silinecekler(): Silinecekler {
  const diskteki = depoAdlari().map((ad) => coz(depoda((depo) => depo.getItem(ad))));
  const hepsi = anahtar === null ? [durum, ...diskteki] : diskGuncel ? diskteki : [durum];
  const topla = (say: (d: SahaDurumu) => number) => hepsi.reduce((t, d) => t + say(d), 0);
  return {
    isler: topla((d) => gitmeyenler(d).length),
    kartlar: topla(kaydedilmeyenKartlar),
    yarim: topla(yarimKayitlar),
  };
}
