/**
 * Yönetim uçlarının örnek API işleyicileri: kararlar, ay kapanışı ve ödeme talepleri.
 *
 * Örnek API sunucu gibi davranır:
 * - Yönetim uçları ortağa ve ağ liderine 403 döner.
 * - Karar vermeyi, ön kapanışı başlatmayı ve ayı kapatmayı yalnız Sahip yapar.
 * - Ödeme taleplerini Sahip ve muhasebe açar. Toplu onayı yalnız Sahip yapar.
 *
 * Ay kapanışı bir durum makinesidir: açık, ön kapanış, onaylı, ödeme talebi açıldı.
 * Akışı göstermek için önceki ay (Ekim 2026) açık başlar. Ekim 2026 bitti. Bu yüzden
 * kapatılabilir. Üretilen veri dosyaları değişmez. Başlangıç durumu burada kurulur.
 * Kasım 2026 bitmedi. Bu ay için başlatma isteği 409 döner.
 *
 * Değişiklikler bellekte tutulur. Sayfa yenilenince her şey baştan başlar.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import type { Proje, Rol, Sema } from './tipler';
import {
  ayKapanislari,
  kararlar,
  meta,
  odemeTalepleri,
  ortakHaritasi,
  projesi,
  vergiProfilleri,
} from './veri';
import { AY_DESENI, ayEkle, ayMetni, tutarMetni } from './bicim';
import {
  API,
  baglamAl,
  hata,
  HATALAR,
  ONCEKI_AY,
  personelBaglami,
  yanit,
  type Baglam,
  type OrnekYanit,
} from './yardimci';
import { hataYanitiMi, kararIzi, taslakBaginiDenetle } from './taslakDeposu';
import { izinli, izinsiz } from './eylemler';

type AyKapanisi = Sema<'AyKapanisi'>;
type Karar = Sema<'Karar'>;
type KapanisDurumu = Sema<'AyKapanisiDurumu'>;
type KapanisIslemi = Sema<'AyKapanisiIslemi'>;
type KapanisAdimi = Sema<'AyKapanisiAdimi'>;
type Fark = Sema<'AyKapanisiFarki'>;
type OdemeTalebi = Sema<'OdemeTalebi'>;
type YonetimOdemeTalebi = Sema<'YonetimOdemeTalebi'>;

/** Veri dosyasındaki kapanış kaydı. Fark ve geçmiş alanları dosyada yoktur. */
type KapanisDosyaKaydi = Pick<
  AyKapanisi,
  | 'ay'
  | 'durum'
  | 'ortak_sayisi'
  | 'toplam_hakedis'
  | 'duzeltme_toplami'
  | 'kapatilabilir'
  | 'engeller'
  | 'baslatan'
  | 'baslatma_tarihi'
> & { proje: Proje };

/** Veri dosyasındaki karar kaydı. Neden, etki ve seçenekler işleyicide eklenir. */
type KararDosyaKaydi = Pick<
  Karar,
  | 'no'
  | 'tur'
  | 'baslik'
  | 'aciklama'
  | 'durum'
  | 'olusturma_tarihi'
  | 'son_tarih'
  | 'etki_tutari'
  | 'adres'
> & { proje: Proje };

/** Kapanışın bellekteki hali. */
export type KapanisKaydi = KapanisDosyaKaydi & { farklar: Fark[]; gecmis: KapanisAdimi[] };

/** Kapanış akışını göstermek için açık başlayan ay. */
export const GOSTERIM_AYI = ONCEKI_AY;

const dosyaKapanislari = ayKapanislari as unknown as KapanisDosyaKaydi[];
const dosyaKararlari = kararlar as unknown as KararDosyaKaydi[];

/** Karar durumları yerinde değişir. Böylece özet ucu da yeni durumu görür. */
const ilkKararDurumlari = new Map(dosyaKararlari.map((k) => [k, k.durum] as const));
const degisenKapanislar = new Map<string, KapanisKaydi>();
const onaylananTalepler = new Set<string>();
const bekletilenTalepler = new Set<string>();

const GUN_ADLARI = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

function anahtar(proje: Proje, ay: string): string {
  return `${proje}|${ay}`;
}

function yuvarla(sayi: number): number {
  return Math.round(sayi * 100) / 100;
}

function ayinIlkGunu(ay: string): string {
  return `${ay}-01`;
}

/** "2026-11-30" → "30 Kasım 2026 Pazartesi". */
function tarihMetni(gun: string): string {
  const [yil = 0, ay = 1, gunNo = 1] = gun.split('-').map(Number);
  const gunAdi = GUN_ADLARI[new Date(Date.UTC(yil, ay - 1, gunNo)).getUTCDay()];
  const [ayAdi] = ayMetni(gun.slice(0, 7)).split(' ');
  return `${gunNo} ${ayAdi} ${yil} ${gunAdi}`;
}

/** Bitmiş eski ayların geçmişi. Kayıtta tek gün olduğu için bütün adımlar o gündedir. */
function eskiGecmis(k: KapanisDosyaKaydi): KapanisAdimi[] {
  const gecmis: KapanisAdimi[] = [{ durum: 'acik', tarih: ayinIlkGunu(k.ay), kisi: null }];
  if (k.durum === 'acik' || !k.baslatma_tarihi) return gecmis;
  const sira: KapanisDurumu[] = ['on_kapanis', 'onayli', 'odeme_talebi_acildi'];
  for (const durum of sira) {
    gecmis.push({ durum, tarih: k.baslatma_tarihi, kisi: k.baslatan });
    if (durum === k.durum) break;
  }
  return gecmis;
}

/** Gösterim ayı açık ve kapatılabilir başlar. Diğer aylar dosyadaki gibidir. */
function baslangicKaydi(k: KapanisDosyaKaydi): KapanisKaydi {
  if (k.ay === GOSTERIM_AYI) {
    return {
      ...k,
      durum: 'acik',
      kapatilabilir: true,
      engeller: [],
      baslatan: null,
      baslatma_tarihi: null,
      duzeltme_toplami: 0,
      farklar: [],
      gecmis: [{ durum: 'acik', tarih: ayinIlkGunu(k.ay), kisi: null }],
    };
  }
  return { ...k, farklar: [], gecmis: eskiGecmis(k) };
}

/** Projenin ayının kapanışını bulur. Kayıt yoksa `undefined` döner. */
export function ayKapanisiBul(proje: Proje, ay: string): KapanisKaydi | undefined {
  const degisen = degisenKapanislar.get(anahtar(proje, ay));
  if (degisen) return degisen;
  const kayit = dosyaKapanislari.find((k) => k.proje === proje && k.ay === ay);
  return kayit ? baslangicKaydi(kayit) : undefined;
}

/** Testler her testten sonra çağırabilir. Bütün yönetim değişikliklerini geri alır. */
export function ayKapanislariniSifirla(): void {
  degisenKapanislar.clear();
  onaylananTalepler.clear();
  bekletilenTalepler.clear();
  for (const [kayit, durum] of ilkKararDurumlari) kayit.durum = durum;
}

// ---------------------------------------------------------------------------
// Kapanış durum makinesi
// ---------------------------------------------------------------------------

const ISLEM_ROLLERI: Record<KapanisIslemi, readonly Rol[]> = {
  on_kapanis: ['sahip'],
  kapat: ['sahip'],
  odeme_talebi_ac: ['sahip', 'muhasebe'],
};

function sonrakiIslem(k: KapanisKaydi): KapanisIslemi | null {
  switch (k.durum) {
    case 'acik':
      return k.kapatilabilir ? 'on_kapanis' : null;
    case 'on_kapanis':
      return 'kapat';
    case 'onayli':
      return 'odeme_talebi_ac';
    case 'odeme_talebi_acildi':
      return null;
  }
}

function kapanisYaniti(k: KapanisKaydi, rol: Rol): AyKapanisi {
  const { proje: _proje, ...geri } = k;
  void _proje;
  const islem = sonrakiIslem(k);
  return {
    ...geri,
    sonraki_islem: islem,
    islem_yapabilir: islem !== null && ISLEM_ROLLERI[islem].includes(rol),
  };
}

function ayTalepleri(proje: Proje, ay: string): OdemeTalebi[] {
  return odemeTalepleri
    .filter((t) => t.ay === ay && projesi(t.ortak_kodu) === proje)
    .sort((x, y) => x.no.localeCompare(y.no));
}

/**
 * Sunucunun yeniden hesabını taklit eder. Sonuç her zaman aynıdır.
 * Nakit ödenen ilk ortakta bir iade, üçüncüsünde geç gelen bir tahsilat bulunur.
 */
function farklariHesapla(proje: Proje, ay: string): Fark[] {
  const nakit = ayTalepleri(proje, ay).filter((t) => t.odeme_bicimi === 'nakit');
  const farklar: Fark[] = [];
  const iade = nakit[0];
  if (iade) {
    const fark = -yuvarla(iade.tutar * 0.1);
    farklar.push({
      ortak_kodu: iade.ortak_kodu,
      ortak_adi: iade.ortak_adi,
      onceki_tutar: iade.tutar,
      yeni_tutar: yuvarla(iade.tutar + fark),
      fark,
      aciklama: 'Bir müşteri bir faturayı iade etti. Bu faturanın hakedişi geri alındı.',
    });
  }
  const gecTahsilat = nakit[2];
  if (gecTahsilat) {
    const fark = yuvarla(gecTahsilat.tutar * 0.05);
    farklar.push({
      ortak_kodu: gecTahsilat.ortak_kodu,
      ortak_adi: gecTahsilat.ortak_adi,
      onceki_tutar: gecTahsilat.tutar,
      yeni_tutar: yuvarla(gecTahsilat.tutar + fark),
      fark,
      aciklama: `Bir müşterinin ödemesi ${ayMetni(ay)} ayının son günü geldi. İlk hesapta bu ödeme yoktu.`,
    });
  }
  return farklar;
}

function talepleriAcikMi(proje: Proje, ay: string): boolean {
  return ayKapanisiBul(proje, ay)?.durum === 'odeme_talebi_acildi';
}

// ---------------------------------------------------------------------------
// Kararlar
// ---------------------------------------------------------------------------

function kararAyi(adres: string): string | null {
  return /[?&]ay=(\d{4}-\d{2})/.exec(adres)?.[1] ?? null;
}

function kararNedeni(k: KararDosyaKaydi): string {
  switch (k.tur) {
    case 'odeme_talebi':
      return k.son_tarih
        ? `Ödemeler ${tarihMetni(k.son_tarih)} günü yapılır. Onayınız olmadan ödeme başlamaz.`
        : 'Onayınız olmadan ödeme başlamaz.';
    case 'kural_seti':
      return 'Taslak kural onayınız olmadan yürürlüğe girmez.';
    case 'politika':
      return 'İki belge farklı şey söylüyor. Hangisinin geçerli olduğuna siz karar verin.';
    case 'ay_kapanisi':
      return 'Ay kapanmadan ödeme talepleri açılmaz. Kapanışı ay kapanışı ekranında yapın.';
  }
}

function kararEtkisi(k: KararDosyaKaydi): Sema<'KararEtkisi'> | null {
  if (k.etki_tutari === null) return null;
  switch (k.tur) {
    case 'odeme_talebi': {
      // Ön kapanış farkları toplamı değiştirir. Güncel toplam kapanış kaydındadır.
      const ay = kararAyi(k.adres);
      const kapanis = ay ? ayKapanisiBul(k.proje, ay) : undefined;
      const tutar = kapanis?.toplam_hakedis ?? k.etki_tutari;
      return { tutar, cumle: 'Ortaklara KDV hariç toplam {{tutar}} ödenecek.' };
    }
    case 'ay_kapanisi':
      return { tutar: k.etki_tutari, cumle: 'Bu ay ortaklara {{tutar}} hakediş yazıldı.' };
    default:
      return k.etki_tutari < 0
        ? {
            tutar: Math.abs(k.etki_tutari),
            cumle: 'Bu taslakla şirket {{tutar}} daha az ödeme yapardı.',
          }
        : {
            tutar: k.etki_tutari,
            cumle: 'Bu taslakla şirket {{tutar}} daha fazla ödeme yapardı.',
          };
  }
}

/** Karar bekliyorsa ve son gün bugünden önceyse karar gecikmiştir. */
function gecikti(k: KararDosyaKaydi): boolean {
  return k.durum === 'bekliyor' && k.son_tarih !== null && k.son_tarih < meta.bugun;
}

/** Kararın yapay zekâ eylemleri. Taslağı yalnız kararı verebilen Sahip ister. */
function kararEylemleri(k: KararDosyaKaydi, rol: Rol, secebilir: boolean): Karar['eylemler'] {
  let taslak = izinli('taslak', true);
  if (!secebilir) {
    if (rol !== 'sahip') {
      taslak = izinsiz('taslak', 'Kararı yalnız Sahip verir. Bu yüzden taslak hazırlanmaz.');
    } else if (k.tur === 'ay_kapanisi') {
      taslak = izinsiz('taslak', 'Bu karar ay kapanışı ekranında verilir.');
    } else {
      taslak = izinsiz('taslak', 'Bu karar verildi. Yeni taslak gerekmez.');
    }
  }
  return [izinli('acikla'), izinli('sor'), izinli('rapor'), taslak];
}

function kararYaniti(k: KararDosyaKaydi, rol: Rol): Karar {
  const { proje: _proje, ...geri } = k;
  void _proje;
  const secebilir = rol === 'sahip' && k.durum === 'bekliyor' && k.tur !== 'ay_kapanisi';
  return {
    ...geri,
    gecikti: gecikti(k),
    neden: kararNedeni(k),
    etki: kararEtkisi(k),
    secenekler: secebilir ? ['onayla', 'reddet'] : [],
    eylemler: kararEylemleri(k, rol, secebilir),
  };
}

/**
 * Kapanışın son günü. Veri dosyasındaki eski kapanışlar sonraki ayın 1. günü başladı.
 * Örnek API kapanışa sonraki ayın 5. gününe kadar süre verir.
 */
function kapanisSonGunu(ay: string): string {
  return `${ayEkle(ay, 1)}-05`;
}

/** Gösterim ayı kapanmadıysa kapanış kararı kuyruğa girer. */
function kapanisKarari(proje: Proje): KararDosyaKaydi | null {
  const kapanis = ayKapanisiBul(proje, GOSTERIM_AYI);
  if (!kapanis || kapanis.durum === 'odeme_talebi_acildi') return null;
  const ayAdi = ayMetni(GOSTERIM_AYI);
  return {
    proje,
    no: `K-AK-${GOSTERIM_AYI}`,
    tur: 'ay_kapanisi',
    baslik: `${ayAdi} ayını kapatın`,
    aciklama: `${ayAdi} ayı bitti. Bu ayın hakedişleri kapanış bekliyor.`,
    durum: 'bekliyor',
    olusturma_tarihi: ayinIlkGunu(meta.bu_ay),
    son_tarih: kapanisSonGunu(GOSTERIM_AYI),
    etki_tutari: kapanis.toplam_hakedis,
    adres: `/yonetim/ay-kapanisi/${GOSTERIM_AYI}`,
  };
}

/** Projenin kuyruktaki kararları. Ödeme kararı, o ayın talepleri açılınca görünür. */
function projeKararlari(proje: Proje): KararDosyaKaydi[] {
  const liste = dosyaKararlari.filter((k) => {
    if (k.proje !== proje) return false;
    if (k.tur !== 'odeme_talebi') return true;
    const ay = kararAyi(k.adres);
    return ay === null || talepleriAcikMi(proje, ay);
  });
  const kapanis = kapanisKarari(proje);
  if (kapanis) liste.push(kapanis);
  return liste.sort((x, y) => {
    if (x.durum !== y.durum) return x.durum === 'bekliyor' ? -1 : 1;
    if (x.tur === 'ay_kapanisi') return -1;
    if (y.tur === 'ay_kapanisi') return 1;
    return x.no.localeCompare(y.no);
  });
}

/** Projenin bir kararı, rolün göreceği biçimde. Taslak ucu bu kararı okur. */
export function kararBul(proje: Proje, no: string, rol: Rol): Karar | undefined {
  const kayit = projeKararlari(proje).find((k) => k.no === no);
  return kayit ? kararYaniti(kayit, rol) : undefined;
}

/** Karar listesinde ilk sıradaki bekleyen kararın numarası. Bekleyen karar yoksa `null`. */
export function ilkBekleyenKararNo(proje: Proje): string | null {
  return projeKararlari(proje).find((k) => k.durum === 'bekliyor')?.no ?? null;
}

/** Bekleyen karar sayısı. Özet ucu da bu sayıyı kullanabilir. */
export function bekleyenKararSayisi(proje: Proje): number {
  return projeKararlari(proje).filter((k) => k.durum === 'bekliyor').length;
}

// ---------------------------------------------------------------------------
// Vergi ve ödeme talepleri
// ---------------------------------------------------------------------------

type VergiEki = { hukuki_bicim: string; kdv_orani: number | null; stopaj_orani?: number | null };

/**
 * Vergi profillerinin yönetim ayrıntısı. Oranlar örnektir. Mali müşavir onaylamalıdır.
 * Stopaj oranı verilmezse veri dosyasındaki değer kullanılır. Dosyada oran muhasebeye bırakıldı.
 */
const VERGI_EKLERI: Record<string, VergiEki> = {
  fatura: { hukuki_bicim: 'Şirket', kdv_orani: 0.2, stopaj_orani: 0 },
  'serbest-meslek': { hukuki_bicim: 'Serbest meslek sahibi kişi', kdv_orani: 0.2 },
  'gider-pusulasi': { hukuki_bicim: 'Vergi kaydı olmayan kişi', kdv_orani: 0 },
  bordro: { hukuki_bicim: 'Şirketin çalışanı', kdv_orani: 0 },
  'ucretsiz-kullanim': { hukuki_bicim: 'Müşteri şirket', kdv_orani: 0 },
};

export function vergiProfiliAyrintisi(
  profil: Sema<'VergiProfili'>,
  ortakSayisi: number,
): Sema<'VergiProfiliAyrintisi'> {
  const ek = VERGI_EKLERI[profil.kod];
  return {
    ...profil,
    hukuki_bicim: ek?.hukuki_bicim ?? '',
    kdv_orani: ek?.kdv_orani ?? null,
    stopaj_orani: ek?.stopaj_orani !== undefined ? ek.stopaj_orani : profil.stopaj_orani,
    ortak_sayisi: ortakSayisi,
  };
}

function profilAyrintisi(kod: string): Sema<'VergiProfiliAyrintisi'> | undefined {
  const profil = vergiProfilleri.find((v) => v.kod === kod);
  return profil ? vergiProfiliAyrintisi(profil, 0) : undefined;
}

/** Yüzde biçimi: 0,2 → "Yüzde 20". */
function yuzdeMetni(oran: number): string {
  return `Yüzde ${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2 }).format(oran * 100)}`;
}

/** Vergi dökümünü yalın cümlelerle yazar. Sayılar talebin kendi alanlarıdır. */
function vergiCumlesi(
  kdvHaric: number,
  kdvOrani: number | null,
  kdvTutari: number | null,
  stopajOrani: number | null,
  stopajTutari: number | null,
  odenecek: number,
): string {
  const parcalar = [`KDV hariç tutar ${tutarMetni(kdvHaric)}.`];
  if (kdvOrani === null || kdvTutari === null) parcalar.push('KDV oranını muhasebe belirleyecek.');
  else if (kdvOrani === 0) parcalar.push('KDV yok.');
  else parcalar.push(`${yuzdeMetni(kdvOrani)} KDV olarak ${tutarMetni(kdvTutari)} eklenir.`);
  if (stopajOrani === null || stopajTutari === null) {
    parcalar.push('Stopaj oranını muhasebe belirleyecek.');
  } else if (stopajOrani === 0) parcalar.push('Stopaj yok.');
  else
    parcalar.push(`${yuzdeMetni(stopajOrani)} stopaj olarak ${tutarMetni(stopajTutari)} düşülür.`);
  parcalar.push(`Ortağa ${tutarMetni(odenecek)} ödenir.`);
  return parcalar.join(' ');
}

function talepDurumu(t: OdemeTalebi): YonetimOdemeTalebi['durum'] {
  if (t.durum !== 'bekliyor') return t.durum;
  if (onaylananTalepler.has(t.no)) return 'onaylandi';
  if (bekletilenTalepler.has(t.no)) return 'bekletildi';
  return 'bekliyor';
}

function talepSecenekleri(
  durum: YonetimOdemeTalebi['durum'],
  rol: Rol,
): YonetimOdemeTalebi['secenekler'] {
  if (rol !== 'sahip') return [];
  if (durum === 'bekliyor') return ['onayla', 'beklet'];
  if (durum === 'bekletildi') return ['onayla'];
  return [];
}

function yonetimTalebi(t: OdemeTalebi, proje: Proje, rol: Rol): YonetimOdemeTalebi {
  const fark = ayKapanisiBul(proje, t.ay)?.farklar.find((f) => f.ortak_kodu === t.ortak_kodu);
  const tutar = fark ? fark.yeni_tutar : t.tutar;
  const profilKodu =
    t.odeme_bicimi === 'bordro'
      ? 'bordro'
      : (ortakHaritasi.get(t.ortak_kodu)?.vergi_profili_kodu ?? 'fatura');
  const vergi = profilAyrintisi(profilKodu);
  const kdvOrani = vergi?.kdv_orani ?? null;
  const stopajOrani = vergi?.stopaj_orani ?? null;
  const kdvTutari = kdvOrani === null ? null : yuvarla(tutar * kdvOrani);
  const stopajTutari = stopajOrani === null ? null : yuvarla(tutar * stopajOrani);
  const odenecek = yuvarla(tutar + (kdvTutari ?? 0) - (stopajTutari ?? 0));
  const durum = talepDurumu(t);
  return {
    ...t,
    tutar,
    kdv_haric_tutar: tutar,
    kdv_orani: kdvOrani,
    kdv_tutari: kdvTutari,
    stopaj_orani: stopajOrani,
    stopaj_tutari: stopajTutari,
    odenecek_tutar: odenecek,
    belge_turu: vergi?.belge_turu ?? 'fatura',
    durum,
    vergi_cumlesi: vergiCumlesi(tutar, kdvOrani, kdvTutari, stopajOrani, stopajTutari, odenecek),
    secenekler: talepSecenekleri(durum, rol),
    vadesi_geldi: true,
  };
}

/** Başka aylarda onay bekleyen talepler. Eski ay önce gelir. */
function digerAylar(proje: Proje, ay: string): Sema<'YonetimOdemeTalebiListesi'>['diger_aylar'] {
  const aylar = new Map<string, { ay: string; talep_sayisi: number; toplam: number }>();
  for (const t of odemeTalepleri) {
    if (t.ay === ay || projesi(t.ortak_kodu) !== proje || talepDurumu(t) !== 'bekliyor') continue;
    if (!talepleriAcikMi(proje, t.ay)) continue;
    const k = aylar.get(t.ay) ?? { ay: t.ay, talep_sayisi: 0, toplam: 0 };
    k.talep_sayisi += 1;
    k.toplam = yuvarla(k.toplam + t.tutar);
    aylar.set(t.ay, k);
  }
  return [...aylar.values()].sort((x, y) => x.ay.localeCompare(y.ay));
}

// ---------------------------------------------------------------------------
// İstek yardımcıları
// ---------------------------------------------------------------------------

const TALEP_DURUMLARI = ['bekliyor', 'bekletildi', 'onaylandi', 'odendi'] as const;
const BELGE_DURUMLARI = ['bekleniyor', 'geldi', 'gerekmiyor'] as const;

function listedeMi<T extends string>(liste: readonly T[], deger: string): deger is T {
  return (liste as readonly string[]).includes(deger);
}

function yalnizSahip(b: Baglam): OrnekYanit | null {
  return b.rol === 'sahip' ? null : hata(403, 'yalniz-sahip', 'Bu işi yalnız Sahip rolü yapar.');
}

async function govdeOku(istek: Request): Promise<Record<string, unknown> | null> {
  try {
    const govde: unknown = await istek.json();
    return typeof govde === 'object' && govde !== null ? (govde as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const gecersizGovde = () => hata(400, 'gecersiz-govde', 'İstek eksik ya da yanlış.');

export const yonetimIsleyicileri: HttpHandler[] = [
  http.get(`${API}/yonetim/kararlar`, () => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const liste = projeKararlari(b.proje).map((k) => kararYaniti(k, b.rol));
    return yanit({
      kararlar: liste,
      bekleyen_sayisi: liste.filter((k) => k.durum === 'bekliyor').length,
    } satisfies Sema<'KararListesi'>);
  }),

  http.patch(`${API}/yonetim/kararlar`, async ({ request }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const yasak = yalnizSahip(b);
    if (yasak) return yasak;
    const govde = await govdeOku(request);
    const secim = govde?.secim;
    if (typeof govde?.no !== 'string' || (secim !== 'onayla' && secim !== 'reddet')) {
      return gecersizGovde();
    }
    const kayit = projeKararlari(b.proje).find((k) => k.no === govde.no);
    if (!kayit) return HATALAR.kayitYok();
    if (kayit.tur === 'ay_kapanisi') {
      return hata(409, 'kapanis-ekraninda', 'Bu kararı ay kapanışı ekranında verin.');
    }
    if (kayit.durum !== 'bekliyor') {
      return hata(409, 'karar-verildi', 'Bu karar daha önce verildi.');
    }
    // Onay bir asistan taslağından geliyorsa taslağın sürümü denetlenir.
    const taslak = taslakBaginiDenetle(b.proje, govde.taslak, {
      tur: 'karar',
      kod: kayit.no,
      iz: kararIzi(kayit),
      ayniMi: (u) => u.tur === 'karar' && u.no === kayit.no && u.secim === secim,
    });
    if (hataYanitiMi(taslak)) return taslak;
    kayit.durum = secim === 'onayla' ? 'onaylandi' : 'reddedildi';
    taslak?.onaylandi();
    return yanit(kararYaniti(kayit, b.rol) satisfies Karar);
  }),

  http.get(`${API}/yonetim/ay-kapanisi/:ay`, ({ params }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const ay = String(params.ay);
    if (!AY_DESENI.test(ay)) return HATALAR.ayGecersiz();
    const kapanis = ayKapanisiBul(b.proje, ay);
    if (!kapanis) return HATALAR.kayitYok();
    return yanit(kapanisYaniti(kapanis, b.rol) satisfies AyKapanisi);
  }),

  http.patch(`${API}/yonetim/ay-kapanisi/:ay`, async ({ params, request }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const ay = String(params.ay);
    if (!AY_DESENI.test(ay)) return HATALAR.ayGecersiz();
    const govde = await govdeOku(request);
    const islem = govde?.islem;
    if (islem !== 'kapat' && islem !== 'odeme_talebi_ac') return gecersizGovde();
    if (!ISLEM_ROLLERI[islem].includes(b.rol)) {
      return hata(403, 'islem-yetkisi-yok', 'Bu adımı yapma izniniz yok.');
    }
    const kapanis = ayKapanisiBul(b.proje, ay);
    if (!kapanis) return HATALAR.kayitYok();
    if (sonrakiIslem(kapanis) !== islem) {
      return hata(409, 'sira-disi', 'Kapanış bu adıma hazır değil. Sayfayı yenileyin.');
    }
    const yeniDurum: KapanisDurumu = islem === 'kapat' ? 'onayli' : 'odeme_talebi_acildi';
    const yeni: KapanisKaydi = {
      ...kapanis,
      durum: yeniDurum,
      kapatilabilir: false,
      gecmis: [
        ...kapanis.gecmis,
        { durum: yeniDurum, tarih: meta.bugun, kisi: b.oturum.kullanici.ad },
      ],
    };
    degisenKapanislar.set(anahtar(b.proje, ay), yeni);
    return yanit(kapanisYaniti(yeni, b.rol) satisfies AyKapanisi);
  }),

  http.post(`${API}/ay-kapanisi/:ay/baslat`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    if (b.rol !== 'sahip') {
      return hata(403, 'yalniz-sahip', 'Ay kapanışını yalnız Sahip rolü başlatabilir.');
    }
    const ay = String(params.ay);
    if (!AY_DESENI.test(ay)) return HATALAR.ayGecersiz();
    const kapanis = ayKapanisiBul(b.proje, ay);
    if (!kapanis) return HATALAR.kayitYok();
    if (kapanis.durum !== 'acik') {
      return hata(409, 'ay-acik-degil', 'Bu ayın kapanışı daha önce başladı.');
    }
    if (!kapanis.kapatilabilir) {
      return hata(409, 'ay-kapatilamaz', kapanis.engeller[0] ?? 'Bu ay şimdi kapatılamaz.');
    }
    const farklar = farklariHesapla(b.proje, ay);
    const duzeltme = yuvarla(farklar.reduce((toplam, f) => toplam + f.fark, 0));
    const yeni: KapanisKaydi = {
      ...kapanis,
      durum: 'on_kapanis',
      kapatilabilir: true,
      baslatan: b.oturum.kullanici.ad,
      baslatma_tarihi: meta.bugun,
      farklar,
      duzeltme_toplami: duzeltme,
      toplam_hakedis: yuvarla(kapanis.toplam_hakedis + duzeltme),
      gecmis: [
        ...kapanis.gecmis,
        { durum: 'on_kapanis', tarih: meta.bugun, kisi: b.oturum.kullanici.ad },
      ],
    };
    degisenKapanislar.set(anahtar(b.proje, ay), yeni);
    return yanit(kapanisYaniti(yeni, b.rol) satisfies AyKapanisi);
  }),

  http.get(`${API}/yonetim/odemeler`, ({ request }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const ay = sorgu.get('ay') ?? GOSTERIM_AYI;
    if (!AY_DESENI.test(ay)) return HATALAR.ayGecersiz();
    const durum = sorgu.get('durum');
    const belge = sorgu.get('belge');
    if (durum !== null && !listedeMi(TALEP_DURUMLARI, durum)) {
      return hata(
        400,
        'durum-gecersiz',
        'Durum bekliyor, bekletildi, onaylandi ya da odendi olmalı.',
      );
    }
    if (belge !== null && !listedeMi(BELGE_DURUMLARI, belge)) {
      return hata(400, 'belge-gecersiz', 'Belge durumu bekleniyor, geldi ya da gerekmiyor olmalı.');
    }
    const kapanis = ayKapanisiBul(b.proje, ay);
    const acik = kapanis?.durum === 'odeme_talebi_acildi';
    const liste = acik
      ? ayTalepleri(b.proje, ay)
          .map((t) => yonetimTalebi(t, b.proje, b.rol))
          .filter(
            (t) =>
              (durum === null || t.durum === durum) && (belge === null || t.belge_durumu === belge),
          )
      : [];
    const bekleyenler = liste.filter((t) => t.durum === 'bekliyor');
    return yanit({
      ay,
      ay_kapanisi_durumu: kapanis?.durum ?? 'acik',
      talepler_acik: acik,
      odeme_talepleri: liste,
      talep_sayisi: liste.length,
      bekleyen_sayisi: bekleyenler.length,
      bekleyen_toplam: yuvarla(bekleyenler.reduce((toplam, t) => toplam + t.odenecek_tutar, 0)),
      toplu_onay_yapabilir: b.rol === 'sahip' && bekleyenler.length > 0,
      // Örnek veride taksitli talep ve eksi bakiye yoktur.
      planlanan_talepler: [],
      planlanan_toplam: 0,
      diger_aylar: digerAylar(b.proje, ay),
      devreden_bakiyeler: [],
    } satisfies Sema<'YonetimOdemeTalebiListesi'>);
  }),

  http.patch(`${API}/yonetim/odemeler`, async ({ request }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const yasak = yalnizSahip(b);
    if (yasak) return yasak;
    const govde = await govdeOku(request);
    const nolar = govde?.nolar;
    if (
      !Array.isArray(nolar) ||
      nolar.length === 0 ||
      !nolar.every((no): no is string => typeof no === 'string')
    ) {
      return gecersizGovde();
    }
    const talepler: YonetimOdemeTalebi[] = [];
    for (const no of nolar) {
      const talep = odemeTalepleri.find((t) => t.no === no && projesi(t.ortak_kodu) === b.proje);
      if (!talep || !talepleriAcikMi(b.proje, talep.ay)) return HATALAR.kayitYok();
      const ayrinti = yonetimTalebi(talep, b.proje, b.rol);
      if (ayrinti.durum !== 'bekliyor') {
        return hata(409, 'talep-beklemiyor', `${no} numaralı talep onay beklemiyor.`);
      }
      talepler.push(ayrinti);
    }
    for (const t of talepler) {
      onaylananTalepler.add(t.no);
      bekletilenTalepler.delete(t.no);
    }
    return yanit({
      onaylanan_sayisi: talepler.length,
      onaylanan_toplam: yuvarla(talepler.reduce((toplam, t) => toplam + t.odenecek_tutar, 0)),
    } satisfies Sema<'TopluOnaySonucu'>);
  }),

  http.patch(`${API}/yonetim/odemeler/:no`, async ({ params, request }) => {
    const b = personelBaglami();
    if (b instanceof HttpResponse) return b;
    const yasak = yalnizSahip(b);
    if (yasak) return yasak;
    const govde = await govdeOku(request);
    const islem = govde?.islem;
    if (islem !== 'onayla' && islem !== 'beklet') return gecersizGovde();
    const no = String(params.no);
    const talep = odemeTalepleri.find((t) => t.no === no && projesi(t.ortak_kodu) === b.proje);
    if (!talep || !talepleriAcikMi(b.proje, talep.ay)) return HATALAR.kayitYok();
    const once = yonetimTalebi(talep, b.proje, b.rol);
    if (!once.secenekler.includes(islem)) {
      return hata(409, 'islem-yapilamaz', `${no} numaralı talepte bu iş yapılamaz.`);
    }
    if (islem === 'onayla') {
      onaylananTalepler.add(no);
      bekletilenTalepler.delete(no);
    } else {
      bekletilenTalepler.add(no);
    }
    return yanit(yonetimTalebi(talep, b.proje, b.rol) satisfies YonetimOdemeTalebi);
  }),
];
