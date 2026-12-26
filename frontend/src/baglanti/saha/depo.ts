/**
 * Hızlı kaydın bu cihazdaki deposu: yarım kalan kayıt ve gönderilmeyi bekleyen işler.
 *
 * - Bilgi yalnız bu tarayıcıda, kullanıcıya ve projeye özel bir anahtarda durur.
 * - Tamamlanan kayıt silinir. Çıkışta ve başka biri girince cihazdaki bütün kayıtlar silinir.
 * - Oturumun süresi dolunca yarım kalan yazı silinir. Çekilen kartlar ve gitmeyen işler kalır:
 *   aynı kişi yeniden girince kartlar açılır, işler gönderilir.
 * - Fotoğraflar `fotoDepo.ts` içindedir. Hiçbir kayıtta kalmayan fotoğraf da silinir.
 */
import { dosyaYap } from './dosyaYap';
import { fotolariAyikla, fotolariSil, fotoSil, fotoYaz } from './fotoDepo';
import type {
  Alanlar,
  CekilenYuz,
  IsGovdesi,
  MusteriKaydi,
  SahaBaglantisi,
  SahaDurumu,
  SahaFotosu,
  SahaIsi,
  SahaKisisi,
  Taslak,
} from './tipler';

const ONEK = 'sp:saha:';
const BOS: SahaDurumu = { taslak: null, musteriler: {}, isler: [] };

let anahtar: string | null = null;
let durum: SahaDurumu = BOS;
let baglanti: SahaBaglantisi = 'var';
/** Telefonda yer kalmadı: son fotoğraf yalnız sayfa açık kaldıkça durur. */
let yerYok = false;
/** Ekranı açık olan müşteriler. Biten işleri ekran kapanınca silinir. */
const acikMusteriler = new Set<string>();
const dinleyiciler = new Set<() => void>();

export const sahaDurumu = (): SahaDurumu => durum;
export const sahaBaglantisi = (): SahaBaglantisi => baglanti;
export const sahaYerYok = (): boolean => yerYok;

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

/** Taslakta ve işlerde duran fotoğrafların kimlikleri. */
const fotoKimlikleri = (d: SahaDurumu): Set<string> =>
  new Set([
    ...taslakFotolari(d.taslak).map((f) => f.foto),
    ...d.isler.flatMap((i) => (i.govde.tur === 'foto' ? [i.govde.foto] : [])),
  ]);

/** Fotoğrafı cihaza yazar ve kimliğini döner. Taslağa ancak yazıldıktan sonra eklenir. */
export async function fotoEkle(foto: Blob): Promise<string> {
  const kimlik = kimlikUret();
  const yazildi = await fotoYaz(anahtar ?? '', kimlik, foto);
  if (yerYok === yazildi) {
    yerYok = !yazildi;
    haberVer();
  }
  return kimlik;
}

function sakla(): void {
  const ad = anahtar;
  if (!ad) return;
  // Özet ekranındaki kayıt tamamlanmıştır. Yeniden açılınca sıradaki firmayla ya da boş başlanır.
  const taslak = durum.taslak?.adim === 'ozet' ? siradakiTaslak(durum.taslak) : durum.taslak;
  const yazilacak = { ...durum, taslak };
  if (!taslak && yazilacak.isler.length === 0) {
    depoda((depo) => depo.removeItem(ad));
    return;
  }
  depoda((depo) => depo.setItem(ad, JSON.stringify(yazilacak)));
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

function yukle(ad: string): SahaDurumu {
  const ham = depoda((depo) => depo.getItem(ad));
  if (!ham) return BOS;
  try {
    const okunan = JSON.parse(ham) as Partial<SahaDurumu>;
    return {
      taslak: okunan.taslak ? { ...guncelTaslak(okunan.taslak), yarim: true } : null,
      musteriler: okunan.musteriler ?? {},
      isler: Array.isArray(okunan.isler) ? okunan.isler : [],
    };
  } catch {
    return BOS;
  }
}

/** Biten işleri ve onların müşterisini siler. Ekranda açık olan müşteri kalır. */
function temizle(d: SahaDurumu): SahaDurumu {
  const acik = d.taslak?.musteri;
  const isler = d.isler.filter(
    (i) => i.durum !== 'bitti' || i.musteri === acik || acikMusteriler.has(i.musteri),
  );
  const kalan = new Set([...isler.map((i) => i.musteri), ...acikMusteriler, acik]);
  const musteriler = Object.fromEntries(Object.entries(d.musteriler).filter(([k]) => kalan.has(k)));
  return { ...d, isler, musteriler };
}

export function sahaDegistir(degisim: (d: SahaDurumu) => SahaDurumu): void {
  const yeni = degisim(durum);
  if (yeni === durum) return;
  const onceki = fotoKimlikleri(durum);
  durum = temizle(yeni);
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

function anahtarlariSil(kalacak: string | null): void {
  depoda((depo) => {
    const adlar = Array.from({ length: depo.length }, (_, i) => depo.key(i));
    for (const ad of adlar) if (ad?.startsWith(ONEK) && ad !== kalacak) depo.removeItem(ad);
  });
}

/** Oturumdaki kullanıcının deposunu açar. Cihazda başkasının kaydı varsa silinir. */
export function sahaAc(kisi: { proje: string; eposta: string }): void {
  const yeni = `${ONEK}${kisi.proje}:${kisi.eposta}`;
  if (yeni === anahtar) return;
  anahtar = yeni;
  anahtarlariSil(yeni);
  durum = temizle(yukle(yeni));
  haberVer();
  void eskiFotograflariTasi();
  void fotolariAyikla(yeni, () => (anahtar === yeni ? fotoKimlikleri(durum) : new Set()));
}

/** Çıkış yapılınca cihazdaki bütün kayıtları siler. */
export function sahaSil(): void {
  anahtarlariSil(null);
  void fotolariSil();
  anahtar = null;
  yerYok = false;
  durum = BOS;
  baglanti = 'var';
  haberVer();
}

/** Oturum kendiliğinden kapanınca yarım yazıyı siler ve depoyu kapatır. Çekilen kartlar kalır. */
export function sahaKapat(): void {
  anahtar = null;
  depoda((depo) => {
    const adlar = Array.from({ length: depo.length }, (_, i) => depo.key(i));
    for (const ad of adlar) {
      if (!ad?.startsWith(ONEK)) continue;
      const okunan = yukle(ad);
      const kalan = taslakFotolari(okunan.taslak).length > 0 ? okunan : { ...okunan, taslak: null };
      if (kalan.taslak || kalan.isler.length > 0) depo.setItem(ad, JSON.stringify(kalan));
      else depo.removeItem(ad);
    }
  });
  durum = BOS;
  haberVer();
}

/** Öteki sekme depoyu değiştirdiyse bu sekme de yeni hâli okur. */
export function sekmeleriEsitle(): () => void {
  const oku = (olay: StorageEvent) => {
    if (!anahtar || olay.key !== anahtar) return;
    // Öteki sekmenin taslağı bu sekmenin açık ekranını değiştirmez.
    const { taslak } = durum;
    durum = temizle({ ...yukle(anahtar), ...(taslak ? { taslak } : {}) });
    haberVer();
  };
  window.addEventListener('storage', oku);
  return () => window.removeEventListener('storage', oku);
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

export function taslakYaz(taslak: Taslak | null): void {
  sahaDegistir((d) => ({ ...d, taslak }));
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
export function siradakiTaslak({ sirada = [] }: Taslak): Taslak | null {
  const [ilk, ...kalan] = sirada;
  if (!ilk) return null;
  return { ...yeniTaslak(), adim: 'kartvizit', kisiler: ilk.kisiler, sirada: kalan };
}

/** Sunucuya gitmeyi bekleyen ve gidemeyen işler. */
export const gitmeyenler = (d: SahaDurumu): SahaIsi[] => d.isler.filter((i) => i.durum !== 'bitti');

/** Taslakta duran ve gönderme sırasına daha girmemiş kartların sayısı. Çıkışta bunlar da silinir. */
export function kaydedilmeyenKartlar({ taslak, isler }: SahaDurumu): number {
  if (!taslak) return 0;
  const sirada = new Set(isler.flatMap((i) => (i.govde.tur === 'foto' ? [i.govde.foto] : [])));
  return [...taslak.kisiler, ...(taslak.sirada ?? []).flatMap((f) => f.kisiler)].filter((k) =>
    yuzler([k]).some((y) => !sirada.has(y.foto)),
  ).length;
}
