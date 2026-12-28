/**
 * "Bugün" sayfasının örnek uçları: `GET /bugun` ve `GET /bugun/bolumler/{bolum}`.
 *
 * Örnek API sunucu gibi davranır:
 * - Sayfa "Bugün ne yapmalıyım?" sorusuna cevap verir. Bütün cümleleri ve sayıları sunucu yazar.
 * - Satırlar öteki örnek uçlarla aynı depodan okunur. Böylece sayılar listelerle aynıdır.
 * - Ortak ve ağ lideri yalnız kendi kayıtlarının işlerini görür.
 * - Sahip ve operasyon projenin işlerini sorumlusuyla görür. Muhasebe yalnız para işlerini görür.
 * - Proje oturumdan gelir. Başka projenin kaydı hiçbir satırda yer almaz.
 * - Aynı iş yalnız bir bölümde görünür. Sıra: önce bunlar, bugünün işleri, bekleyenler, yeniler.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { ayMetni, haftaGunluTarih, tutarMetni } from './bicim';
import { GUNDEM } from './bugunGundemVeri';
import {
  acikMi,
  aramaTelefonu,
  crmDeposu,
  gorunenFirsatlar,
  gorunenGorevler,
  kayitBul,
  kullaniciKimligi,
  ortakAdi,
} from './crm';
import { cozumBitisi, gorunenTalepler as gorunenDestekTalepleri } from './crmDestek';
import { SIMDI, type TalepKaydi } from './crmDestekVeri';
import { randevuGoreviMi } from './crmGorevDegisimi';
import type { GorevKaydi } from './crmVeri';
import { gorunenTalepler as gorunenOdemeTalepleri } from './odemeler';
import { ortakOzeti, yonetimOzeti } from './ozet';
import type { Rol, Sema } from './tipler';
import { kararlar as kararDosyasi, meta } from './veri';
import {
  API,
  baglamAl,
  BU_AY,
  gorebilir,
  HATALAR,
  ONCEKI_AY,
  yanit,
  type Baglam,
} from './yardimci';
import { ayKapanisiBul, kararBul } from './yonetim';

type Baglanti = Sema<'SayfaBaglantisi'>;
type Satir = Sema<'BugunSatiri'>;
type BolumKimligi = Sema<'BugunBolumKimligi'>;
type KayitTuru = Sema<'CrmKayitTuru'>;

const BUGUN = meta.bugun;
const SIMDI_MS = Date.parse(SIMDI);
const DAKIKA = 60_000;
const GUN = 24 * 60 * DAKIKA;
const UC_SAAT = 3 * 60 * DAKIKA;
/** Bir bölümün en çok satırı. Fazlası süzülmüş listede durur. */
export const SATIR_SINIRI = 7;

/** Satış ve destek işlerini gören roller. Muhasebe bu işleri görmez. */
const SATIS_ROLLERI: readonly Rol[] = ['sahip', 'operasyon', 'ag-lideri', 'ortak'];
/** Müşteri desteği aynı CRM kayıtlarını okur ama günü yalnız kendi işlerinden kurulur. */
const destekMi = (b: Baglam) => b.rol === 'destek';
/** CRM kayıtlarından iş satırı çıkar mı? Muhasebenin günü yalnız para işidir. */
const satisRoluMu = (b: Baglam) => SATIS_ROLLERI.includes(b.rol) || destekMi(b);
const ortakMi = (b: Baglam) => !b.personel;

const BOLUMLER: Record<Rol, readonly BolumKimligi[]> = {
  sahip: ['once', 'isler', 'bekleyenler', 'yeniler', 'para'],
  muhasebe: ['once', 'bekleyenler', 'para'],
  operasyon: ['once', 'isler', 'bekleyenler', 'yeniler'],
  // Müşteri desteğinin günü taleple başlar. Yanıt bekleyen talep, günün görevlerinden önce gelir.
  destek: ['once', 'bekleyenler', 'isler'],
  'ag-lideri': ['once', 'isler', 'bekleyenler', 'yeniler', 'para'],
  ortak: ['once', 'isler', 'bekleyenler', 'yeniler', 'para'],
};

const BASLIKLAR: Record<BolumKimligi, string> = {
  once: 'Önce bunlar',
  isler: 'Bugünün işleri',
  bekleyenler: 'Yanıt bekleyenler',
  yeniler: 'Yeni gelenler',
  para: 'Bugün para',
};

/** Uygulamanın içindeki bir sayfaya giden bağlantı. Adresi ön yüz kendi tablosundan kurar. */
export function bag(
  metin: string,
  adres_kimligi: string,
  parametreler: Record<string, string> = {},
  arama: Record<string, string> = {},
): Baglanti {
  return { metin, adres_kimligi, parametreler, arama };
}

/** Bir CRM kaydının sayfası. */
export function kayitBaglantisi(tur: KayitTuru, kod: string): Baglanti {
  switch (tur) {
    case 'aday':
      return bag('Adayı açın', 'crm-aday', { adayKodu: kod });
    case 'firsat':
      return bag('Fırsatı açın', 'crm-firsat', { firsatKodu: kod });
    case 'kisi':
      return bag('Kişiyi açın', 'crm-kisi', { kisiKodu: kod });
    case 'kurum':
      return bag('Kurumu açın', 'crm-kurum', { kurumKodu: kod });
    case 'talep':
      return bag('Talebi açın', 'crm-destek-talep', { talepKodu: kod });
  }
}

/** İki gün arasındaki gün sayısı. Günler `2026-11-18` biçimindedir. */
export function gunFarki(once: string, sonra: string): number {
  return Math.round((Date.parse(`${sonra}T00:00:00Z`) - Date.parse(`${once}T00:00:00Z`)) / GUN);
}

/** Günü geriye sayar. Hafta sonu atlanır. Örnek: pazartesinin önceki iş günü cumadır. */
export function oncekiIsGunu(gun: string): string {
  let ms = Date.parse(`${gun}T00:00:00Z`);
  do {
    ms -= GUN;
  } while ([0, 6].includes(new Date(ms).getUTCDay()));
  return new Date(ms).toISOString().slice(0, 10);
}

/** Süreyi yalın yazar: "45 dakika", "3 saat", "2 gün". */
function sureMetni(ms: number): string {
  if (ms >= GUN) return `${Math.floor(ms / GUN)} gün`;
  if (ms >= 60 * DAKIKA) return `${Math.floor(ms / (60 * DAKIKA))} saat`;
  return `${Math.max(1, Math.floor(ms / DAKIKA))} dakika`;
}

/** Anı İstanbul saatiyle `09:30` biçiminde yazar. */
function saatMetni(ms: number): string {
  return new Date(ms + UC_SAAT).toISOString().slice(11, 16);
}

/** Geçmiş günü yalın söyler: "Bugün", "Dün" ya da günün tam yazımı. */
function gunSozu(gun: string): string {
  const fark = gunFarki(gun, BUGUN);
  if (fark === 0) return 'Bugün';
  if (fark === 1) return 'Dün';
  return `${haftaGunluTarih(gun)} günü`;
}

/**
 * Sıralamada kullanılan satır. `oncelik` büyükse satır öncedir.
 * `talepKodu` aynı talebin iki bölümde görünmesini önler.
 */
type SiraliSatir = Satir & { oncelik: number; talepKodu?: string };

/** Satırın açtığı sayfa. Aynı kayıt bir bölümde iki kez görünmesin diye kullanılır. */
const hedefAnahtari = (s: Satir) =>
  `${s.baglanti.adres_kimligi}|${JSON.stringify(s.baglanti.parametreler)}`;

/** Aynı kaydı açan satırlardan yalnız ilki kalır. Örnek: yeni gelen ve yeni atanan aynı aday. */
function kayitBasinaTek(satirlar: SiraliSatir[]): SiraliSatir[] {
  const gorulen = new Set<string>();
  return satirlar.filter((s) => {
    const anahtar = hedefAnahtari(s);
    if (gorulen.has(anahtar)) return false;
    gorulen.add(anahtar);
    return true;
  });
}

function satir(
  alanlar: Pick<Satir, 'anahtar' | 'tur' | 'tur_adi' | 'baslik' | 'durum_cumlesi' | 'vurgu'> &
    Partial<Satir> & { baglanti: Baglanti; oncelik?: number; talepKodu?: string },
): SiraliSatir {
  return {
    kayit_adi: null,
    sorumlu_cumlesi: null,
    saat: null,
    tutar: null,
    gorev: null,
    // Görünen satırların telefonunu `sozlesmeSatiri` doldurur.
    telefon: null,
    kayit: null,
    oncelik: 0,
    ...alanlar,
  };
}

/** Kullanıcının kendi işi mi? Yönetim ekibi projenin işini görür ve sorumlusunu okur. */
const sorumlu = (b: Baglam, sahipKodu: string) =>
  b.personel ? `Sorumlusu ${ortakAdi(sahipKodu)}.` : null;

function talepSorumlusu(b: Baglam, t: TalepKaydi): string | null {
  if (!b.personel || t.sorumlu_kodu === null) return null;
  const kullanici = crmDeposu().kullanicilar.find(
    (k) => (k.ortak_kodu ?? `personel:${k.eposta}`) === t.sorumlu_kodu,
  );
  return kullanici ? `Sorumlusu ${kullanici.ad}.` : null;
}

// ---------------------------------------------------------------------------
// Satır kaynakları
// ---------------------------------------------------------------------------

/** Rolün gününe giren görevler. Müşteri desteğine yalnız kendi görevleri gelir. */
function gununGorevleri(b: Baglam): GorevKaydi[] {
  const ben = kullaniciKimligi(b);
  return gorunenGorevler(b).filter((g) => !destekMi(b) || g.ekleyen === ben);
}

function gorevSatirlari(b: Baglam, zaman: 'gecikti' | 'bugun'): SiraliSatir[] {
  if (!satisRoluMu(b)) return [];
  return gununGorevleri(b)
    .filter((g) => g.durum === 'acik')
    .filter((g) => (zaman === 'gecikti' ? g.bitis_tarihi < BUGUN : g.bitis_tarihi === BUGUN))
    .sort((x, y) => x.bitis_tarihi.localeCompare(y.bitis_tarihi) || x.kod.localeCompare(y.kod))
    .map((g) => {
      const kayit = kayitBul(g.kayit_turu, g.kayit_kodu);
      const gecikme = gunFarki(g.bitis_tarihi, BUGUN);
      return satir({
        anahtar: `gorev-${g.kod}`,
        tur: 'gorev',
        tur_adi: 'Görev',
        baslik: g.baslik,
        kayit_adi: kayit?.ad ?? null,
        sorumlu_cumlesi: kayit ? sorumlu(b, kayit.sahip) : null,
        durum_cumlesi: zaman === 'gecikti' ? `${gecikme} gün gecikti.` : 'Günü bugün.',
        vurgu: zaman,
        gorev: {
          kod: g.kod,
          surum: g.surum,
          kayit_turu: g.kayit_turu,
          kayit_kodu: g.kayit_kodu,
          ertelenebilir: !randevuGoreviMi(g),
        },
        baglanti: kayitBaglantisi(g.kayit_turu, g.kayit_kodu),
        oncelik: gecikme * GUN,
      });
    });
}

function talepSatiri(
  b: Baglam,
  t: TalepKaydi,
  ek: Pick<Satir, 'durum_cumlesi' | 'vurgu'> & { saat?: string; oncelik?: number },
): SiraliSatir {
  return satir({
    anahtar: `talep-${t.kod}`,
    tur: 'talep',
    tur_adi: 'Destek talebi',
    baslik: t.konu,
    kayit_adi: t.musteri_adi,
    sorumlu_cumlesi: talepSorumlusu(b, t),
    baglanti: kayitBaglantisi('talep', t.kod),
    talepKodu: t.kod,
    ...ek,
  });
}

/** Rolün gününe giren talepler. Müşteri desteğine kendi talepleri ve sorumlusu olmayanlar gelir. */
function destekTalepleri(b: Baglam): TalepKaydi[] {
  if (!satisRoluMu(b)) return [];
  const ben = kullaniciKimligi(b);
  return gorunenDestekTalepleri(b).filter(
    (t) => !destekMi(b) || t.sorumlu_kodu === null || t.sorumlu_kodu === ben,
  );
}

/** Çözüm süresi geçen talepler. */
function suresiGecenTalepler(b: Baglam): SiraliSatir[] {
  return destekTalepleri(b).flatMap((t) => {
    const bitis = cozumBitisi(t);
    if (bitis === null || bitis >= SIMDI_MS) return [];
    const gecikme = SIMDI_MS - bitis;
    return [
      talepSatiri(b, t, {
        durum_cumlesi: `Çözüm süresi ${sureMetni(gecikme)} önce doldu.`,
        vurgu: 'gecikti',
        oncelik: gecikme,
      }),
    ];
  });
}

/** Çözüm süresi bugün dolacak talepler. Satırın saati sürenin dolduğu saattir. */
function bugunDolanTalepler(b: Baglam): SiraliSatir[] {
  return destekTalepleri(b).flatMap((t) => {
    const bitis = cozumBitisi(t);
    if (bitis === null || bitis < SIMDI_MS) return [];
    if (new Date(bitis + UC_SAAT).toISOString().slice(0, 10) !== BUGUN) return [];
    return [
      talepSatiri(b, t, {
        durum_cumlesi: 'Çözüm süresi bu saatte doluyor.',
        vurgu: 'bugun',
        saat: saatMetni(bitis),
      }),
    ];
  });
}

/** Bizden yanıt bekleyen talepler: durumu "açık" olan talep. */
function yanitBekleyenTalepler(b: Baglam): SiraliSatir[] {
  return destekTalepleri(b)
    .filter((t) => t.durum === 'acik')
    .sort((x, y) => x.acilis_zamani.localeCompare(y.acilis_zamani))
    .map((t) =>
      talepSatiri(b, t, {
        durum_cumlesi: `Yanıt bekliyor. Talep ${sureMetni(SIMDI_MS - Date.parse(t.acilis_zamani))} önce açıldı.`,
        vurgu: 'bekliyor',
      }),
    );
}

/** Önceki iş gününden beri açılan ve hâlâ kapanmamış talepler. */
function yeniTalepler(b: Baglam, sinir: string): SiraliSatir[] {
  return destekTalepleri(b)
    .filter((t) => cozumBitisi(t) !== null && t.acilis_zamani.slice(0, 10) >= sinir)
    .sort((x, y) => y.acilis_zamani.localeCompare(x.acilis_zamani))
    .map((t) =>
      talepSatiri(b, t, {
        durum_cumlesi: `${gunSozu(t.acilis_zamani.slice(0, 10))} açıldı.`,
        vurgu: 'yeni',
      }),
    );
}

/** Beklenen kapanış günü geçen açık fırsatlar. */
function gecikenFirsatlar(b: Baglam): SiraliSatir[] {
  // Müşteri desteği fırsatın kapanış gününü değiştiremez. Bu iş ona yazılmaz.
  if (!satisRoluMu(b) || destekMi(b)) return [];
  return gorunenFirsatlar(b)
    .filter((f) => acikMi(f) && f.beklenen_kapanis !== null && f.beklenen_kapanis < BUGUN)
    .map((f) => {
      const gecikme = gunFarki(f.beklenen_kapanis ?? BUGUN, BUGUN);
      return satir({
        anahtar: `firsat-${f.kod}`,
        tur: 'firsat',
        tur_adi: 'Fırsat',
        baslik: 'Kapanış gününü güncelleyin.',
        kayit_adi: f.ad,
        sorumlu_cumlesi: sorumlu(b, f.sahip_kodu),
        durum_cumlesi: `Beklenen kapanış günü ${gecikme} gün önceydi.`,
        vurgu: 'gecikti',
        tutar: f.tutar,
        baglanti: kayitBaglantisi('firsat', f.kod),
        oncelik: gecikme * GUN,
      });
    });
}

/** Projenin bekleyen kararları, rolün göreceği biçimde. Kararı yalnız Sahip verir. */
export function bekleyenKararlar(b: Baglam) {
  const numaralar = [
    ...kararDosyasi.filter((k) => k.proje === b.proje).map((k) => k.no),
    `K-AK-${ONCEKI_AY}`,
  ];
  return numaralar
    .map((no) => kararBul(b.proje, no, b.rol))
    .filter((k) => k !== undefined)
    .filter((k) => k.durum === 'bekliyor');
}

/**
 * Karar satırları. Kararları Sahip görür. Muhasebe yalnız ay kapanışı işini görür.
 * Ay kapanışı satırı kapanış sayfasına, öteki kararlar karar listesine gider.
 */
export function kararSatirlari(b: Baglam, hangisi: 'geciken' | 'bekleyen'): SiraliSatir[] {
  if (b.rol !== 'sahip' && b.rol !== 'muhasebe') return [];
  return bekleyenKararlar(b)
    .filter((k) => b.rol === 'sahip' || k.tur === 'ay_kapanisi')
    .filter((k) => (hangisi === 'geciken' ? k.gecikti : !k.gecikti))
    .map((k) => {
      const gecikme = k.son_tarih ? gunFarki(k.son_tarih, BUGUN) : 0;
      let durum = k.tur === 'ay_kapanisi' ? 'Kapanış bekliyor.' : 'Onayınızı bekliyor.';
      if (k.gecikti) durum = `Son gün ${gecikme} gün önceydi.`;
      else if (k.son_tarih) durum = `Son gün ${haftaGunluTarih(k.son_tarih)}.`;
      const kapanis = k.tur === 'ay_kapanisi';
      return satir({
        anahtar: `karar-${k.no}`,
        tur: kapanis ? 'ay-kapanisi' : 'karar',
        tur_adi: kapanis ? 'Ay kapanışı' : 'Karar',
        baslik: `${k.baslik}.`,
        durum_cumlesi: durum,
        vurgu: k.gecikti ? 'gecikti' : 'bekliyor',
        // Karar ve ay kapanışı açıklanabilir. Ekran bu satırda yapay zekâ düğmesini çizer.
        kayit: kapanis
          ? { nesne: 'ay-kapanisi', kimlik: ONCEKI_AY }
          : { nesne: 'karar', kimlik: k.no },
        baglanti: kapanis
          ? bag('Ay kapanışını açın', 'yonetim-ay-kapanisi', { ay: ONCEKI_AY })
          : bag('Kararları açın', 'yonetim-kararlar'),
        oncelik: gecikme * GUN,
      });
    });
}

/** Ayın ödeme talepleri açıldı mı? Talepler ay kapanışı bitince açılır. */
const talepleriAcik = (b: Baglam, ay: string) =>
  ayKapanisiBul(b.proje, ay)?.durum === 'odeme_talebi_acildi';

/** Ödenmemiş ödeme talepleri, aya göre toplanır. Yalnız muhasebe için. */
function odemeAylari(b: Baglam) {
  const aylar = new Map<string, { ay: string; adet: number; toplam: number; tarih: string }>();
  for (const t of gorunenOdemeTalepleri(b)) {
    if (t.durum === 'odendi') continue;
    const ay = aylar.get(t.ay) ?? { ay: t.ay, adet: 0, toplam: 0, tarih: t.odeme_tarihi };
    ay.adet += 1;
    ay.toplam += t.tutar;
    aylar.set(t.ay, ay);
  }
  return [...aylar.values()]
    .map((a) => ({ ...a, toplam: Math.round(a.toplam * 100) / 100 }))
    .sort((x, y) => x.ay.localeCompare(y.ay));
}

function odemeTalebiSatirlari(b: Baglam, hangisi: 'geciken' | 'bekleyen'): SiraliSatir[] {
  if (b.rol !== 'muhasebe') return [];
  // Kapanışı bitmeyen ayın talepleri henüz açılmadı. O ayın işi ay kapanışıdır.
  return odemeAylari(b)
    .filter((a) => talepleriAcik(b, a.ay))
    .filter((a) => (hangisi === 'geciken' ? a.tarih < BUGUN : a.tarih >= BUGUN))
    .map((a) => {
      const gecikme = gunFarki(a.tarih, BUGUN);
      return satir({
        anahtar: `odeme-talebi-${a.ay}`,
        tur: 'odeme-talebi',
        tur_adi: 'Ödeme',
        baslik: `${ayMetni(a.ay)} ödemelerini yapın.`,
        kayit_adi: `${a.adet} ödeme talebi`,
        durum_cumlesi:
          hangisi === 'geciken'
            ? `Ödeme günü ${gecikme} gün önceydi.`
            : `Ödeme günü ${haftaGunluTarih(a.tarih)}.`,
        vurgu: hangisi === 'geciken' ? 'gecikti' : 'bekliyor',
        tutar: a.toplam,
        baglanti: bag(
          'Ödeme taleplerini açın',
          'yonetim-odemeler',
          {},
          { ay: a.ay, durum: 'bekliyor' },
        ),
        oncelik: gecikme * GUN,
      });
    });
}

/** Onay bekleyen abonelik ödeme bildirimleri. Muhasebe onaylar ya da reddeder. */
function odemeBildirimiSatirlari(b: Baglam): SiraliSatir[] {
  if (b.rol !== 'muhasebe') return [];
  return crmDeposu()
    .odemeBildirimleri.filter((o) => o.durum === 'onay-bekliyor')
    .map((o) =>
      satir({
        anahtar: `odeme-bildirimi-${o.kod}`,
        tur: 'odeme-bildirimi',
        tur_adi: 'Ödeme bildirimi',
        baslik: 'Ödeme bildirimini inceleyin.',
        kayit_adi: `${o.bildiren_adi}, dekont ${o.dekont_no}`,
        durum_cumlesi: `${tutarMetni(o.tutar)} ödeme ${haftaGunluTarih(o.odeme_tarihi)} günü yapıldı.`,
        vurgu: 'bekliyor',
        tutar: o.tutar,
        baglanti: bag('Aboneliği açın', 'crm-abonelik'),
      }),
    );
}

/** Ortağın kesmesi gereken belgeler. */
function belgeSatirlari(b: Baglam): SiraliSatir[] {
  if (!ortakMi(b)) return [];
  return gorunenOdemeTalepleri(b)
    .filter((t) => t.durum !== 'odendi' && t.belge_durumu === 'bekleniyor')
    .map((t) =>
      satir({
        anahtar: `belge-${t.no}`,
        tur: 'belge',
        tur_adi: 'Belge',
        baslik: `${ayMetni(t.ay)} belgenizi kesin.`,
        kayit_adi: `Ödeme talebi ${t.no}`,
        durum_cumlesi: 'Ödeme için belgeniz bekleniyor.',
        vurgu: 'bekliyor',
        tutar: t.tutar,
        kayit: { nesne: 'odeme', kimlik: t.no },
        baglanti: bag('Belgeleri açın', 'belgeler'),
      }),
    );
}

/** Kullanıcının bugünkü saatli işleri. Saat sırasıyla gelir. */
function gundemSatirlari(b: Baglam): SiraliSatir[] {
  if (!satisRoluMu(b)) return [];
  const ben = kullaniciKimligi(b);
  return GUNDEM.filter((g) => g.proje === b.proje && g.kullanici === ben)
    .sort((x, y) => x.saat.localeCompare(y.saat))
    .map((g) => {
      const kayit = g.kayit_turu && g.kayit_kodu ? kayitBul(g.kayit_turu, g.kayit_kodu) : null;
      const gorunur = kayit !== null && gorebilir(b, kayit.sahip);
      return satir({
        anahtar: `gundem-${g.kod}`,
        tur: 'gorusme',
        tur_adi: g.tur_adi,
        baslik: g.baslik,
        kayit_adi: gorunur ? kayit.ad : null,
        durum_cumlesi: g.cumle,
        vurgu: 'bugun',
        saat: g.saat,
        baglanti:
          gorunur && g.kayit_turu && g.kayit_kodu
            ? kayitBaglantisi(g.kayit_turu, g.kayit_kodu)
            : bag('Fırsatları açın', 'crm-firsatlar'),
      });
    });
}

/** Önceki iş gününden beri gelen adaylar. */
function yeniAdaylar(b: Baglam, sinir: string): SiraliSatir[] {
  if (!satisRoluMu(b)) return [];
  return crmDeposu()
    .adaylar.filter((a) => gorebilir(b, a.sahip_kodu) && a.kayit_tarihi >= sinir)
    .sort((x, y) => y.kayit_tarihi.localeCompare(x.kayit_tarihi) || x.kod.localeCompare(y.kod))
    .map((a) =>
      satir({
        anahtar: `aday-${a.kod}`,
        tur: 'aday',
        tur_adi: 'Aday',
        baslik: a.ad,
        kayit_adi: a.kurum_adi,
        sorumlu_cumlesi: sorumlu(b, a.sahip_kodu),
        durum_cumlesi: `${gunSozu(a.kayit_tarihi)} geldi.`,
        vurgu: 'yeni',
        baglanti: kayitBaglantisi('aday', a.kod),
      }),
    );
}

/** Kullanıcıya yeni atanan kayıtlar: okunmamış atama bildirimleri. */
function yeniAtamalar(b: Baglam, sinir: string): SiraliSatir[] {
  if (!satisRoluMu(b)) return [];
  const ben = kullaniciKimligi(b);
  return crmDeposu()
    .bildirimler.filter(
      (x) => x.alici === ben && x.tur === 'atama' && !x.okundu && x.tarih >= sinir,
    )
    .filter((x) => x.kayit_turu !== 'teklif')
    .map((x) =>
      satir({
        anahtar: `atama-${x.kod}`,
        tur: x.kayit_turu === 'firsat' ? 'firsat' : x.kayit_turu === 'talep' ? 'talep' : 'aday',
        tur_adi: 'Atama',
        baslik: x.cumle,
        durum_cumlesi: `${gunSozu(x.tarih)} size atandı.`,
        vurgu: 'yeni',
        baglanti:
          x.kayit_turu === 'teklif'
            ? bag('Bildirimleri açın', 'crm-bildirimler')
            : kayitBaglantisi(x.kayit_turu, x.kayit_kodu),
      }),
    );
}

/**
 * Ortağın bu ayki kazancının cümlesi. Ödeme biçimine göre değişir:
 * nakit ortak hakediş, kadrolu uzman prim, mevcut müşteri ücretsiz ay kazanır.
 * Mevcut müşteri tutar görmez.
 */
export function kazancCumlesi(ozet: Sema<'OrtakOzeti'>): { cumle: string; tutar: number | null } {
  if (ozet.odeme_bicimi === 'ucretsiz_kullanim') {
    const ay = ozet.ucretsiz_kullanim?.bu_ay_ucretsiz_ay ?? 0;
    return {
      cumle: ay > 0 ? `Bu ay ${ay} ücretsiz ay kazandınız.` : 'Bu ay ücretsiz ay kazanmadınız.',
      tutar: null,
    };
  }
  const tutar = ozet.bu_ay_hakedis;
  return {
    cumle:
      ozet.odeme_bicimi === 'bordro'
        ? `Bu ay ${tutarMetni(tutar)} prim kazandınız.`
        : `Bu ay ${tutarMetni(tutar)} kazandınız.`,
    tutar,
  };
}

function paraSatirlari(b: Baglam): SiraliSatir[] {
  if (ortakMi(b) && b.ortakKodu) {
    const ozet = ortakOzeti(b.ortakKodu);
    const { cumle, tutar } = kazancCumlesi(ozet);
    const kazanc = satir({
      anahtar: 'kazanc',
      tur: 'hakedis',
      tur_adi: 'Hakediş',
      baslik: `${ayMetni(BU_AY)} kazancınız`,
      durum_cumlesi: cumle,
      vurgu: 'bilgi',
      tutar,
      // Mevcut müşterinin hakediş ayı yoktur. Bu yüzden açıklanacak kayıt da yoktur.
      kayit: tutar === null ? null : { nesne: 'hakedis-ayi', kimlik: BU_AY },
      baglanti: bag('Ayın hakedişini açın', 'hakedis-ay', { ay: BU_AY }),
    });
    const odemeler = gorunenOdemeTalepleri(b)
      .filter((t) => t.durum !== 'odendi')
      .sort((x, y) => x.odeme_tarihi.localeCompare(y.odeme_tarihi))
      .map((t) =>
        satir({
          anahtar: `odeme-${t.no}`,
          tur: 'odeme-talebi',
          tur_adi: 'Ödeme',
          baslik: `${ayMetni(t.ay)} ödemeniz`,
          durum_cumlesi: `${tutarMetni(t.tutar)} ödeme ${haftaGunluTarih(t.odeme_tarihi)} günü bekleniyor.`,
          vurgu: 'bilgi',
          tutar: t.tutar,
          kayit: { nesne: 'odeme', kimlik: t.no },
          baglanti: bag('Ödemelerinizi açın', 'odemeler'),
        }),
      );
    return [kazanc, ...odemeler];
  }
  if (b.rol === 'muhasebe') {
    return odemeAylari(b).map((a) =>
      satir({
        anahtar: `odenecek-${a.ay}`,
        tur: 'odeme-talebi',
        tur_adi: 'Ödeme',
        baslik: `${ayMetni(a.ay)} ödemeleri`,
        durum_cumlesi: `${a.adet} ortağa toplam ${tutarMetni(a.toplam)} ödenecek. Ödeme günü ${haftaGunluTarih(a.tarih)}.`,
        vurgu: 'bilgi',
        tutar: a.toplam,
        baglanti: talepleriAcik(b, a.ay)
          ? bag('Ödeme taleplerini açın', 'yonetim-odemeler', {}, { ay: a.ay })
          : bag('Ay kapanışını açın', 'yonetim-ay-kapanisi', { ay: a.ay }),
      }),
    );
  }
  if (b.rol === 'sahip') {
    const ozet = yonetimOzeti(b);
    const tahsilat = ozet.tahsilat ?? 0;
    const odenecek = ozet.ortaklara_odenecek ?? 0;
    return [
      satir({
        anahtar: 'tahsilat',
        tur: 'tahsilat',
        tur_adi: 'Tahsilat',
        baslik: `${ayMetni(BU_AY)} tahsilatı`,
        durum_cumlesi: `Bu ay müşterilerden ${tutarMetni(tahsilat)} tahsil edildi.`,
        vurgu: 'bilgi',
        tutar: tahsilat,
        baglanti: bag('Karlılığı açın', 'yonetim-karlilik'),
      }),
      satir({
        anahtar: 'odenecek',
        tur: 'hakedis',
        tur_adi: 'Hakediş',
        baslik: 'Ortaklara ödenecek tutar',
        durum_cumlesi: `${ayMetni(BU_AY)} için ortaklara ${tutarMetni(odenecek)} ödenecek.`,
        vurgu: 'bilgi',
        tutar: odenecek,
        kayit: { nesne: 'ay-kapanisi', kimlik: BU_AY },
        baglanti: bag('Ay kapanışını açın', 'yonetim-ay-kapanisi', { ay: BU_AY }),
      }),
    ];
  }
  return [];
}

// ---------------------------------------------------------------------------
// Bölümler
// ---------------------------------------------------------------------------

interface Gun {
  once: SiraliSatir[];
  isler: SiraliSatir[];
  bekleyenler: SiraliSatir[];
  yeniler: SiraliSatir[];
  para: SiraliSatir[];
}

/** Günün bütün satırlarını kurar. Bir talep yalnız ilk girdiği bölümde kalır. */
function gunuKur(b: Baglam): Gun {
  const sinir = oncekiIsGunu(BUGUN);
  const gorulen = new Set<string>();
  const tekrarsiz = (satirlar: SiraliSatir[]) =>
    satirlar.filter((s) => {
      if (!s.talepKodu) return true;
      if (gorulen.has(s.talepKodu)) return false;
      gorulen.add(s.talepKodu);
      return true;
    });

  // Müşteri desteğinde talepler her zaman görevlerden önce gelir.
  const talepOnce = (x: SiraliSatir, y: SiraliSatir) =>
    destekMi(b) ? Number(y.tur === 'talep') - Number(x.tur === 'talep') : 0;
  const once = tekrarsiz(
    [
      ...suresiGecenTalepler(b),
      ...gorevSatirlari(b, 'gecikti'),
      ...gecikenFirsatlar(b),
      ...kararSatirlari(b, 'geciken'),
      ...odemeTalebiSatirlari(b, 'geciken'),
    ].sort((x, y) => talepOnce(x, y) || y.oncelik - x.oncelik),
  );
  const saatli = tekrarsiz([...gundemSatirlari(b), ...bugunDolanTalepler(b)]).sort(
    (x, y) => talepOnce(x, y) || (x.saat ?? '').localeCompare(y.saat ?? ''),
  );
  const isler = [...saatli, ...gorevSatirlari(b, 'bugun')];
  const bekleyenler = tekrarsiz([
    ...yanitBekleyenTalepler(b),
    ...kararSatirlari(b, 'bekleyen'),
    ...odemeBildirimiSatirlari(b),
    ...odemeTalebiSatirlari(b, 'bekleyen'),
    ...belgeSatirlari(b),
  ]);
  const yeniler = kayitBasinaTek(
    tekrarsiz([...yeniAdaylar(b, sinir), ...yeniAtamalar(b, sinir), ...yeniTalepler(b, sinir)]),
  );
  return { once, isler, bekleyenler, yeniler, para: paraSatirlari(b) };
}

/** Rolden beklenen şey. Cümle buna göre kurulur. */
const BEKLENEN: Record<Rol, string> = {
  sahip: 'yanıtınızı ya da onayınızı',
  muhasebe: 'onayınızı ya da ödemenizi',
  operasyon: 'yanıtınızı',
  destek: 'yanıtınızı',
  'ag-lideri': 'yanıtınızı',
  ortak: 'yanıtınızı',
};

function buyukHarfle(metin: string): string {
  return metin.charAt(0).toLocaleUpperCase('tr') + metin.slice(1);
}

function bolumCumlesi(b: Baglam, kimlik: BolumKimligi, adet: number): string {
  switch (kimlik) {
    case 'once':
      return adet > 0 ? `Geciken ${adet} iş var.` : 'Geciken iş yok.';
    case 'isler':
      if (b.personel && !destekMi(b))
        return adet > 0 ? `Bugün ${adet} iş var.` : 'Bugün için planlı iş yok.';
      return adet > 0 ? `Bugün ${adet} işiniz var.` : 'Bugün için planlı işiniz yok.';
    case 'bekleyenler': {
      const ne = BEKLENEN[b.rol];
      return adet > 0 ? `${adet} iş ${ne} bekliyor.` : `${buyukHarfle(ne)} bekleyen iş yok.`;
    }
    case 'yeniler': {
      const sinir = oncekiIsGunu(BUGUN);
      const ne = gunFarki(sinir, BUGUN) === 1 ? 'Dünden' : `${haftaGunluTarih(sinir)} gününden`;
      return adet > 0 ? `${ne} beri ${adet} yeni kayıt geldi.` : `${ne} beri yeni kayıt gelmedi.`;
    }
    case 'para':
      return ortakMi(b)
        ? 'Kazancınız ve beklenen ödemeniz.'
        : b.rol === 'muhasebe'
          ? 'Yapılacak ödemeler.'
          : 'Bu ayın tahsilatı ve ortaklara ödenecek tutar.';
  }
}

/**
 * Muhasebenin ödeme listesi. Önceki ayın kapanışı bitmediyse ödeme talepleri açılmamıştır.
 * O zaman bağlantı ay kapanışı sayfasına gider.
 */
function muhasebeListesi(b: Baglam, metin: string, arama: Record<string, string>): Baglanti {
  return talepleriAcik(b, ONCEKI_AY)
    ? bag(metin, 'yonetim-odemeler', {}, { ay: ONCEKI_AY, ...arama })
    : bag('Ay kapanışını açın', 'yonetim-ay-kapanisi', { ay: ONCEKI_AY });
}

function tumBaglantisi(b: Baglam, kimlik: BolumKimligi): Baglanti | null {
  const muhasebe = b.rol === 'muhasebe';
  if (destekMi(b) && kimlik !== 'isler') {
    return bag('Açık destek taleplerini açın', 'crm-destek', {}, { durum: 'acik' });
  }
  switch (kimlik) {
    case 'once':
      return muhasebe
        ? muhasebeListesi(b, 'Ödeme taleplerini açın', {})
        : bag('Bütün görevleri açın', 'crm-gorevler');
    case 'isler':
      return bag('Bütün görevleri açın', 'crm-gorevler');
    case 'bekleyenler':
      return muhasebe
        ? muhasebeListesi(b, 'Bekleyen ödeme taleplerini açın', { durum: 'bekliyor' })
        : bag('Açık destek taleplerini açın', 'crm-destek', {}, { durum: 'acik' });
    case 'yeniler':
      return bag('Yeni adayları açın', 'crm-adaylar', {}, { adim: 'arama' });
    case 'para':
      if (ortakMi(b)) return bag('Ödemelerinizi açın', 'odemeler');
      return muhasebe
        ? muhasebeListesi(b, 'Ödeme taleplerini açın', {})
        : bag('Ay kapanışını açın', 'yonetim-ay-kapanisi', { ay: BU_AY });
  }
}

/** Sıralama alanlarını atar. Yanıtta yalnız sözleşmedeki alanlar kalır. */
export function sozlesmeSatiri(s: SiraliSatir): Satir {
  const { oncelik: _oncelik, talepKodu: _talepKodu, ...geri } = s;
  void _oncelik;
  void _talepKodu;
  return geri;
}

/**
 * Satırdaki kaydın telefonu. Fırsatta ve talepte bağlı kişinin numarasıdır. Kurumun numarası yoktur.
 * Müşteri "Aramayın" dediyse numara boştur. Bu kural `aramaTelefonu` işlevindedir.
 */
function satirTelefonu(b: Baglam, s: Satir): string | null {
  if (!satisRoluMu(b)) return null;
  const { adayKodu, firsatKodu, kisiKodu, talepKodu } = s.baglanti.parametreler;
  const d = crmDeposu();
  const talep = talepKodu ? d.talepler.find((t) => t.kod === talepKodu) : undefined;
  const firsat = firsatKodu ? d.firsatlar.find((f) => f.kod === firsatKodu) : undefined;
  const kisi = d.kisiler.find((k) => k.kod === (kisiKodu ?? firsat?.kisi_kodu ?? talep?.kisi_kodu));
  const aday = d.adaylar.find((a) => a.kod === (adayKodu ?? talep?.aday_kodu));
  if (kisi?.telefon && gorebilir(b, kisi.sahip_kodu)) return aramaTelefonu(b, 'kisi', kisi.kod);
  return aday?.telefon && gorebilir(b, aday.sahip_kodu) ? aramaTelefonu(b, 'aday', aday.kod) : null;
}

/** Dönen satırdan fazla kayıt varsa bunu söyleyen cümle. Örnek: "8 işin ilk 7 tanesi görünüyor." */
export function fazlasiCumlesi(toplam: number, sinir: number, ne: 'iş' | 'karar'): string | null {
  if (toplam <= sinir) return null;
  return `${toplam} ${ne === 'iş' ? 'işin' : 'kararın'} ilk ${sinir} tanesi görünüyor.`;
}

function bolumYaniti(b: Baglam, kimlik: BolumKimligi): Sema<'BugunBolumu'> {
  const satirlar = gunuKur(b)[kimlik];
  return {
    kimlik,
    baslik: BASLIKLAR[kimlik],
    cumle: bolumCumlesi(b, kimlik, satirlar.length),
    toplam: satirlar.length,
    satirlar: satirlar
      .slice(0, SATIR_SINIRI)
      .map((s) => ({ ...sozlesmeSatiri(s), telefon: satirTelefonu(b, s) })),
    fazlasi_cumlesi: fazlasiCumlesi(satirlar.length, SATIR_SINIRI, 'iş'),
    tumu: tumBaglantisi(b, kimlik),
  };
}

/** Sıradaki iş: günü en yakın açık görev ya da açık fırsatın kapanış günü. */
function siradakiIs(b: Baglam): { cumle: string; baglanti: Baglanti } | null {
  if (!satisRoluMu(b)) return null;
  const adaylar: { gun: string; ne: string; baglanti: Baglanti }[] = [
    ...gununGorevleri(b)
      .filter((g) => g.durum === 'acik' && g.bitis_tarihi > BUGUN)
      .map((g) => ({
        gun: g.bitis_tarihi,
        ne: `“${g.baslik}” görevinin günü.`,
        baglanti: kayitBaglantisi(g.kayit_turu, g.kayit_kodu),
      })),
    ...(destekMi(b) ? [] : gorunenFirsatlar(b))
      .filter((f) => acikMi(f) && f.beklenen_kapanis !== null && f.beklenen_kapanis > BUGUN)
      .map((f) => ({
        gun: f.beklenen_kapanis ?? '',
        ne: `“${f.ad}” fırsatının kapanış günü.`,
        baglanti: kayitBaglantisi('firsat', f.kod),
      })),
  ].sort((x, y) => x.gun.localeCompare(y.gun));
  const ilk = adaylar[0];
  if (!ilk) return null;
  return {
    cumle: `Sıradaki iş ${haftaGunluTarih(ilk.gun)} günü. ${ilk.ne}`,
    baglanti: ilk.baglanti,
  };
}

/**
 * Günün özet cümlesi. Görüşme kullanıcının kendi saatli işidir. Öteki işler görev ve taleptir.
 * Yönetim ekibi projenin işlerini görür. Bu yüzden cümle "ekibinizin" der.
 */
function ozetCumlesi(b: Baglam, gun: Gun): string {
  const gorusme = gun.isler.filter((s) => s.tur === 'gorusme').length;
  const diger = gun.isler.length - gorusme;
  const bekleyen = gun.bekleyenler.length;
  const ek = [
    gun.once.length > 0 ? `geciken ${gun.once.length} iş` : '',
    bekleyen > 0 ? `sizi bekleyen ${bekleyen} iş` : '',
  ].filter(Boolean);
  const ikinci = ek.length > 0 ? `${buyukHarfle(ek.join(' ve '))} var.` : '';
  if (!BOLUMLER[b.rol].includes('isler')) return ikinci;
  const bugunku = [
    gorusme > 0 ? `${gorusme} görüşmeniz` : '',
    diger > 0 ? (b.personel && !destekMi(b) ? `ekibinizin ${diger} işi` : `${diger} işiniz`) : '',
  ].filter(Boolean);
  const ilk =
    bugunku.length > 0 ? `Bugün ${bugunku.join(' ve ')} var.` : 'Bugün için planlı işiniz yok.';
  return ikinci ? `${ilk} ${ikinci}` : ilk;
}

/** Ana eylem ekrandaki ilk dolu bölümün işidir. */
function anaEylem(b: Baglam, gun: Gun): Baglanti | null {
  const isler: [SiraliSatir | undefined, string] = [gun.isler[0], 'Sıradaki işi açın'];
  const bekleyenler: [SiraliSatir | undefined, string] = [
    gun.bekleyenler[0],
    'Bekleyen ilk işi açın',
  ];
  const secim: [SiraliSatir | undefined, string][] = [
    [gun.once[0], 'En çok geciken işi açın'],
    ...(destekMi(b) ? [bekleyenler, isler] : [isler, bekleyenler]),
  ];
  for (const [ilk, metin] of secim) {
    if (ilk) return { ...ilk.baglanti, metin };
  }
  return null;
}

function cerceveYaniti(b: Baglam): Sema<'Bugun'> {
  const gun = gunuKur(b);
  const isSayisi = gun.once.length + gun.isler.length + gun.bekleyenler.length + gun.yeniler.length;
  const bolumler = BOLUMLER[b.rol];
  if (isSayisi === 0) {
    const siradaki = siradakiIs(b);
    const baslik = 'Bugün bekleyen işiniz yok.';
    return {
      tarih: BUGUN,
      ozet_cumlesi: baslik,
      ana_eylem: null,
      bolumler:
        bolumler.includes('para') && gun.para.length > 0
          ? [{ kimlik: 'para', baslik: BASLIKLAR.para }]
          : [],
      bos_gun: {
        baslik,
        cumle: 'Geciken iş, bugünün işi ve yanıt bekleyen iş yok.',
        siradaki_cumle: siradaki?.cumle ?? null,
        baglanti: siradaki?.baglanti ?? null,
      },
    };
  }
  return {
    tarih: BUGUN,
    ozet_cumlesi: ozetCumlesi(b, gun),
    ana_eylem: anaEylem(b, gun),
    bolumler: bolumler.map((kimlik) => ({ kimlik, baslik: BASLIKLAR[kimlik] })),
    bos_gun: null,
  };
}

export const bugunIsleyicileri: HttpHandler[] = [
  http.get(`${API}/bugun`, () => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    return yanit(cerceveYaniti(b));
  }),

  http.get(`${API}/bugun/bolumler/:bolum`, ({ params }) => {
    const b = baglamAl();
    if (b instanceof HttpResponse) return b;
    const kimlik = BOLUMLER[b.rol].find((k) => k === String(params.bolum));
    if (!kimlik) return HATALAR.kayitYok();
    return yanit(bolumYaniti(b, kimlik));
  }),
];
