/**
 * Hızlı kaydın bu cihazdaki deposu: yarım kalan kayıt ve gönderilmeyi bekleyen işler.
 *
 * - Bilgi yalnız bu tarayıcıda, kullanıcıya ve projeye özel bir anahtarda durur.
 * - Tamamlanan kayıt silinir. Çıkışta ve başka biri girince cihazdaki bütün kayıtlar silinir.
 * - Oturumun süresi dolunca yarım kalan taslak silinir. Kişinin kaydettiği ama gitmeyen işler kalır:
 *   aynı kişi yeniden girince gönderilir.
 */
import type {
  IsGovdesi,
  MusteriKaydi,
  SahaBaglantisi,
  SahaDurumu,
  SahaIsi,
  Taslak,
} from './tipler';

const ONEK = 'sp:saha:';
const BOS: SahaDurumu = { taslak: null, musteriler: {}, isler: [] };

let anahtar: string | null = null;
let durum: SahaDurumu = BOS;
let baglanti: SahaBaglantisi = 'var';
/** Ekranı açık olan müşteriler. Biten işleri ekran kapanınca silinir. */
const acikMusteriler = new Set<string>();
const dinleyiciler = new Set<() => void>();

export const sahaDurumu = (): SahaDurumu => durum;
export const sahaBaglantisi = (): SahaBaglantisi => baglanti;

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

/** Yer kalmadıysa fotoğraflar cihazda saklanmaz. Yazılar saklanır. */
function fotografsiz(d: SahaDurumu): SahaDurumu {
  return {
    ...d,
    taslak: d.taslak && { ...d.taslak, foto: null },
    isler: d.isler.map((i) =>
      i.govde.tur === 'foto' ? { ...i, govde: { ...i.govde, veri: '' } } : i,
    ),
  };
}

function sakla(): void {
  const ad = anahtar;
  if (!ad) return;
  // Özet ekranındaki kayıt tamamlanmıştır. Yeniden açılınca yeni müşteriyle başlanır.
  const taslak = durum.taslak?.adim === 'ozet' ? null : durum.taslak;
  const yazilacak = { ...durum, taslak };
  if (!taslak && yazilacak.isler.length === 0) {
    depoda((depo) => depo.removeItem(ad));
    return;
  }
  const yazildi = depoda((depo) => {
    depo.setItem(ad, JSON.stringify(yazilacak));
    return true;
  });
  if (!yazildi) depoda((depo) => depo.setItem(ad, JSON.stringify(fotografsiz(yazilacak))));
}

function yukle(ad: string): SahaDurumu {
  const ham = depoda((depo) => depo.getItem(ad));
  if (!ham) return BOS;
  try {
    const okunan = JSON.parse(ham) as Partial<SahaDurumu>;
    return {
      taslak: okunan.taslak ? { ...okunan.taslak, yarim: true } : null,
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
  durum = temizle(yeni);
  sakla();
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
}

/** Çıkış yapılınca cihazdaki bütün kayıtları siler. */
export function sahaSil(): void {
  anahtarlariSil(null);
  anahtar = null;
  durum = BOS;
  baglanti = 'var';
  haberVer();
}

/** Oturum kendiliğinden kapanınca yarım taslağı siler ve depoyu kapatır. */
export function sahaKapat(): void {
  anahtar = null;
  depoda((depo) => {
    const adlar = Array.from({ length: depo.length }, (_, i) => depo.key(i));
    for (const ad of adlar) {
      if (!ad?.startsWith(ONEK)) continue;
      const kalan = { ...yukle(ad), taslak: null };
      if (kalan.isler.length > 0) depo.setItem(ad, JSON.stringify(kalan));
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
    foto: null,
    mukerrerOnayi: false,
    notMetni: '',
    randevu: {},
  };
}

/** Sunucuya gitmeyi bekleyen ve gidemeyen işler. */
export const gitmeyenler = (d: SahaDurumu): SahaIsi[] => d.isler.filter((i) => i.durum !== 'bitti');
