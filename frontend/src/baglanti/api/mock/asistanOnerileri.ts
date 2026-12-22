import { ayMetni } from './bicim';
import { gorunenTalepler } from './odemeler';
import { ortakOzeti, rolIcinYonetimOzeti, yonetimOzeti } from './ozet';
import type { Sema } from './tipler';
import { kararlar, musteriler, projeOrtaklari } from './veri';
import type { Baglam } from './yardimci';

/**
 * Örnek asistanın öneri, arama ve geri bildirim kuralları.
 *
 * Öneriler sözleşme C3'e uyar. Her öneri sabit bir kuraldan gelir. Kuralın kimliği `kaynak`
 * alanında yazılır. Öneri yapay zekâ tahmini değildir. Sıra `oncelik` alanıdır.
 * Arama sözleşme C12'ye uyar. Yalnız rolün görebildiği kayıtlar döner. Sonuçta tutar yoktur.
 */

type Oneri = Sema<'AsistanOnerisi'>;
type AramaSonucu = Sema<'AsistanAramaSonucu'>;

/** Önerinin istendiği yer: ekran, ay ve isteğe bağlı kayıt. */
export interface OneriIstegi {
  ekran: string | null;
  ay: string;
  nesne: { tur: string; kimlik: string } | null;
}

function sirala(liste: Oneri[]): Oneri[] {
  return [...liste]
    .sort((a, b) => a.oncelik - b.oncelik || a.kod.localeCompare(b.kod))
    .map((o, sira) => ({ ...o, oncelik: sira + 1 }));
}

/** Seçili kayıt için en üstte duran öneri. Soru kaydın adını değil türünü söyler. */
function kayitOnerisi(nesne: OneriIstegi['nesne']): Oneri | null {
  if (!nesne) return null;
  switch (nesne.tur) {
    case 'hakedis-ayi':
    case 'hakedis-satiri':
      return {
        kod: 'kayit-aciklama',
        soru: 'Bu tutar neden bu kadar?',
        kip: 'sor',
        neden: 'Seçtiğiniz kaydın hesabını adım adım görürsünüz.',
        oncelik: 0,
        kaynak: 'oneri.kayit-aciklama',
      };
    case 'karar':
      return {
        kod: 'kayit-karar',
        soru: 'Hangi kararlar beni bekliyor?',
        kip: 'sor',
        neden: 'Seçtiğiniz karar bekleyen kararlar listesindedir.',
        oncelik: 0,
        kaynak: 'oneri.kayit-karar',
      };
    default:
      return null;
  }
}

/** Ortağın önerileri. Durum ortağın özetinden ve ödeme taleplerinden okunur. */
function ortakOnerileri(b: Baglam, istek: OneriIstegi): Oneri[] {
  const kod = b.ortakKodu;
  if (!kod) return [];
  const ozet = ortakOzeti(kod);
  const liste: Oneri[] = [];
  const belgeBekleyen = gorunenTalepler(b).find((t) => t.belge_durumu === 'bekleniyor');
  if (belgeBekleyen) {
    const ay = ayMetni(belgeBekleyen.ay);
    liste.push({
      kod: 'belge-yukle',
      soru: `${ay} faturanızı yükleyin.`,
      kip: 'islem',
      neden: `${ay} ödemeniz faturanız gelince yapılır.`,
      oncelik: 1,
      kaynak: 'oneri.belge-bekleniyor',
      adres: '/belgeler',
    });
  }
  if (ozet.odeme_bicimi === 'nakit' && ozet.sonraki_seviye_kalan !== null) {
    liste.push({
      kod: 'sonraki-seviye',
      soru: 'Sonraki seviyeye ne kadar kaldı?',
      kip: 'sor',
      neden: 'Bu ay sonraki seviyeye geçebilirsiniz. Asistan kalan tahsilatı söyler.',
      oncelik: 2,
      kaynak: 'oneri.seviye-yakin',
    });
  }
  if (ozet.odeme_bicimi !== 'ucretsiz_kullanim') {
    liste.push({
      kod: 'son-tutar-neden',
      soru: 'Son tutarım neden bu kadar?',
      kip: 'sor',
      neden: 'Asistan tutarın hesabını kurallardan adım adım gösterir.',
      oncelik: 3,
      kaynak: 'oneri.hakedis-aciklama',
    });
    liste.push({
      kod: 'odeme-tarihi',
      soru: 'Ödemem ne zaman yapılacak?',
      kip: 'sor',
      neden: 'Ödeme gününü asistan bu ayın özetinden okur.',
      oncelik: 4,
      kaynak: 'oneri.odeme-gunu',
    });
  }
  if (istek.ekran !== 'bugun') {
    liste.push({
      kod: 'bu-ay-kazanc',
      soru: 'Bu ay ne kadar kazandım?',
      kip: 'sor',
      neden: 'Bu ayın toplamını asistan özetten okur.',
      oncelik: 5,
      kaynak: 'oneri.ay-ozeti',
    });
  }
  return liste;
}

/** Yönetim ekibinin önerileri. Rol yalnız görebildiği bilgiye göre öneri alır. */
function yonetimOnerileri(b: Baglam, istek: OneriIstegi): Oneri[] {
  const ozet = rolIcinYonetimOzeti(yonetimOzeti(b), b.rol);
  const ay = ayMetni(istek.ay);
  const liste: Oneri[] = [];
  const bekleyen = ozet.bekleyen_karar_sayisi ?? 0;
  if (bekleyen > 0) {
    liste.push({
      kod: 'bekleyen-kararlar',
      soru: 'Bekleyen kararları inceleyin.',
      kip: 'islem',
      neden: `${bekleyen} karar onayınızı bekliyor.`,
      oncelik: 1,
      kaynak: 'oneri.karar-bekliyor',
      adres: '/yonetim/kararlar',
    });
  }
  const kapanis = ozet.ay_kapanisi_durumu;
  if (kapanis === 'acik' || kapanis === 'on_kapanis') {
    liste.push({
      kod: 'ay-kapanisi',
      soru: `${ay} kapanışını inceleyin.`,
      kip: 'islem',
      neden: `${ay} henüz kapanmadı. Ödeme talepleri kapanıştan sonra açılır.`,
      oncelik: 2,
      kaynak: 'oneri.kapanis-acik',
      adres: `/yonetim/ay-kapanisi/${istek.ay}`,
    });
  }
  if (ozet.ortaklara_odenecek !== undefined) {
    liste.push({
      kod: 'bu-ay-odeme',
      soru: 'Bu ay ortaklara ne ödeyeceğim?',
      kip: 'sor',
      neden: 'Asistan bu ayın ödeme toplamını özetten okur.',
      oncelik: 3,
      kaynak: 'oneri.odeme-ozeti',
    });
  }
  liste.push({
    kod: 'senaryo',
    soru: 'Prim senaryosunu karşılaştırın.',
    kip: 'islem',
    neden: 'Kural değişikliğinin etkisini yayınlamadan görürsünüz.',
    oncelik: 4,
    kaynak: 'oneri.senaryo',
  });
  if (istek.ekran !== 'bugun') {
    liste.push({
      kod: 'kural-taslagi',
      soru: 'Kadrolu uzman prim kuralı için taslak hazırlayın.',
      kip: 'taslak',
      neden: 'Taslak yalnız öneridir. Kuralı Sahip yayınlar.',
      oncelik: 5,
      kaynak: 'oneri.kural-taslagi',
    });
  }
  return liste;
}

/** Ekrana ve kayda göre sıralı öneriler. En çok dört öneri döner. */
export function onerileriKur(b: Baglam, istek: OneriIstegi): Oneri[] {
  const liste = b.personel ? yonetimOnerileri(b, istek) : ortakOnerileri(b, istek);
  const kayit = kayitOnerisi(istek.nesne);
  const tum = kayit ? [kayit, ...liste.filter((o) => o.soru !== kayit.soru)] : liste;
  return sirala(tum).slice(0, 4);
}

// Arama

/** Aranan metnin en kısa boyu. */
export const ARAMA_EN_AZ = 2;
const EN_COK_SONUC = 12;
const TUR_BASINA = 4;

function sadelestir(metin: string): string {
  return metin
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .trim();
}

function uyar(aranan: string, ...alanlar: Array<string | null | undefined>): boolean {
  return alanlar.some((a) => a && sadelestir(a).includes(aranan));
}

/**
 * Rolün görebildiği kayıtları arar. Sıra türe göredir: ortak, müşteri, ödeme, karar.
 * Ortak rolü yalnız kendi müşterilerini ve ödemelerini görür. Ortak ve karar araması personele açıktır.
 */
export function kayitAra(b: Baglam, sorgu: string): AramaSonucu[] {
  const aranan = sadelestir(sorgu);
  if (aranan.length < ARAMA_EN_AZ) return [];
  const sonuclar: AramaSonucu[] = [];

  if (b.personel) {
    sonuclar.push(
      ...projeOrtaklari(b.proje)
        .filter((o) => uyar(aranan, o.ad, o.kod))
        .slice(0, TUR_BASINA)
        .map((o): AramaSonucu => ({
          tur: 'ortak',
          kimlik: o.kod,
          baslik: o.ad,
          aciklama: `Ortak kodu ${o.kod}.`,
          adres: `/yonetim/ortaklar/${o.kod}`,
        })),
    );
  }

  sonuclar.push(
    ...musteriler
      .filter((m) =>
        b.personel
          ? m.proje === b.proje
          : m.kapatan_kodu === b.ortakKodu || m.tanistiran_kodu === b.ortakKodu,
      )
      .filter((m) => uyar(aranan, m.ad, m.kod))
      .slice(0, TUR_BASINA)
      .map((m): AramaSonucu => ({
        tur: 'musteri',
        kimlik: m.kod,
        baslik: m.ad,
        aciklama: `Müşteri kodu ${m.kod}.`,
        adres: `/musteriler/${m.kod}`,
      })),
  );

  sonuclar.push(
    ...gorunenTalepler(b)
      .filter((t) => uyar(aranan, t.no, t.ortak_adi, ayMetni(t.ay)))
      .slice(0, TUR_BASINA)
      .map((t): AramaSonucu => ({
        tur: 'odeme',
        kimlik: t.no,
        baslik: b.personel
          ? `${t.ortak_adi}, ${ayMetni(t.ay)} ödemesi`
          : `${ayMetni(t.ay)} ödemesi`,
        aciklama: `Ödeme talebi ${t.no}.`,
        adres: b.personel ? `/yonetim/odemeler?ay=${t.ay}` : '/odemeler',
      })),
  );

  if (b.personel) {
    sonuclar.push(
      ...kararlar
        .filter((k) => k.proje === b.proje && uyar(aranan, k.baslik, k.no))
        .slice(0, TUR_BASINA)
        .map((k): AramaSonucu => ({
          tur: 'karar',
          kimlik: k.no,
          baslik: k.baslik,
          aciklama: `Karar ${k.no}.`,
          adres: k.adres,
        })),
    );
  }

  return sonuclar.slice(0, EN_COK_SONUC);
}

// Geri bildirim

/** Örnek sunucunun geri bildirim kayıtları. Yalnız bellekte durur. Sayfa yenilenince silinir. */
const geriBildirimler = new Map<string, Sema<'AsistanGeriBildirimi'> & { sahip: string }>();
let geriBildirimSayaci = 0;

/** Geri bildirimi kaydeder. Aynı cevaba ikinci bildirim öncekinin yerine geçer. */
export function geriBildirimKaydet(
  sahip: string,
  bildirim: Sema<'AsistanGeriBildirimi'>,
): Sema<'AsistanGeriBildirimKaydi'> {
  geriBildirimSayaci += 1;
  geriBildirimler.set(`${sahip}|${bildirim.mesaj}`, { ...bildirim, sahip });
  return { kod: `GB-${String(geriBildirimSayaci).padStart(4, '0')}` };
}
