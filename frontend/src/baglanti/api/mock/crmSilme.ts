/**
 * CRM'de silme, geri alma ve düzeltme uçları.
 *
 * Örnek API sunucu gibi davranır:
 * - Sahip ve operasyon görebildiği her kaydı siler ve geri alır.
 * - Ortak ve ağ lideri yalnız kendi notunu, görüşmesini ve kendisinin açtığı görevi siler.
 * - Kaydın notu, görevi, görüşmesi ve dosyası onunla gider ve onunla geri gelir.
 * - Kayıt kalıcı silinmez. Silinen kayıt "Silinen kayıtlar" sayfasında durur.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import {
  acikMi,
  crmDeposu,
  denetimYaz,
  formAlanlari,
  elleYazildiMi,
  formuDogrula,
  gorunenTalep,
  govdeOku,
  hareketCumlesi,
  hareketOzeti,
  hareketSatiri,
  izinler,
  izinliBaglam,
  kayitBul,
  kullaniciKimligi,
  sade,
  NOT_EN_UZUN,
  notSatiri,
  sahipBaglami,
  SALT_OKUR,
  silenBaglami,
  sonrakiKod,
  sonrakiSurum,
  SURUM_ESKI,
  yaziIzinleri,
  yazanBaglami,
  type SilinenKaydi,
} from './crm';
import { doluAlanEngeli } from './crmOzelAlan';
import type { EpostaGonderimKaydi } from './crmEpostaVeri';
import { saatDoluMu, saatGectiMi, type RandevuKaydi } from './crmRandevuSaatleri';
import { gorunenFirsat } from './crmTeklif';
import type { HareketKaydi, KayitTuru } from './crmVeri';
import { fark, formFarklari } from './crmDenetimDegerleri';
import type { Sema } from './tipler';
import { meta } from './veri';
import { API, baglamAl, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

type Tur = Sema<'CrmSilinenTuru'>;
type Parca = Sema<'CrmBirlikteSilinen'>;
type Depo = ReturnType<typeof crmDeposu>;

const SAYFA_BOYUTU = 20;
const TUR_ADLARI: Readonly<Record<Tur, string>> = {
  adaylar: 'Aday',
  firsatlar: 'Fırsat',
  kisiler: 'Kişi',
  kurumlar: 'Kurum',
  gorevler: 'Görev',
  teklifler: 'Teklif',
  urunler: 'Ürün',
  'destek/talepler': 'Destek talebi',
  notlar: 'Not',
  hareketler: 'Görüşme',
  'ozel-alanlar': 'Özel alan',
};
const TURLER = new Set<string>(Object.keys(TUR_ADLARI));
/** Bağlı kaydın türü ve silinen türdeki karşılığı. */
const TEKIL = { adaylar: 'aday', firsatlar: 'firsat', kisiler: 'kisi', kurumlar: 'kurum' } as const;

/** Silinecek kaydın bilgisi. `cikar` kaydı depodan alır ve geri koyan işlevi verir. */
interface Hedef {
  /** Kayıtla birlikte duracak, sırada bekleyen e-posta sayısı. */
  bekleyenEposta?: number;
  ad: string;
  surum: string;
  engel: string | null;
  parcalar: Parca[];
  cikar: () => () => void;
  /** Kayıt bağlı olduğu kayıt olmadan geri gelemez. */
  geriEngeli: () => string | null;
  /** Kullanıcı bu kaydı kendisi açtıysa doğrudur. Yalnız görevde anlamlıdır. */
  kendisi: boolean;
}

type ListeAlani = {
  [K in keyof Depo]: Depo[K] extends readonly unknown[] ? K : never;
}[keyof Depo];

/** Uyan satırları depodan alır. Dönen işlev satırları eski yerlerine koyar. */
function ayir<K extends ListeAlani>(alan: K, uyar: (satir: Depo[K][number]) => boolean) {
  const liste = crmDeposu()[alan] as Depo[K][number][];
  const alinan = liste.flatMap((satir, sira) => (uyar(satir) ? [{ satir, sira }] : []));
  // Liste yerinde değişir. Böylece projeye özel ve ortak listeler aynı yoldan geçer.
  for (const { sira } of [...alinan].reverse()) liste.splice(sira, 1);
  return () => {
    const simdiki = crmDeposu()[alan] as Depo[K][number][];
    for (const { satir, sira } of alinan) simdiki.splice(sira, 0, satir);
  };
}

/** Randevu silinmez, kapanır. Bu yüzden silineceklerin arasında sayılmaz. */
const RANDEVU = 'randevu';

const say = (ad: string, liste: readonly unknown[]): Parca[] =>
  liste.length > 0 ? [{ ad, sayi: liste.length }] : [];

const hepsiniKoy = (geriKoyanlar: (() => void)[]) => () => {
  for (const koy of [...geriKoyanlar].reverse()) koy();
};

const ENGELSIZ = { engel: null, parcalar: [], geriEngeli: () => null, kendisi: false };

/** Sıradaki e-postalar gitmez. Kayıt geri gelince "gönderilemedi" yazar ve kullanıcı yeniden gönderebilir. */
function epostalariDurdur(bekleyenler: readonly EpostaGonderimKaydi[]) {
  const { eposta } = crmDeposu();
  eposta.gonderimler = eposta.gonderimler.filter((g) => !bekleyenler.includes(g));
  return () => {
    for (const g of bekleyenler) {
      crmDeposu().eposta.gonderimler.push({ ...g, durum: 'hata', neden: 'silindi' });
    }
  };
}

/** Aday, fırsat, kişi ya da kurum. Notu, görevi, görüşmesi ve dosyası onunla gider. */
function anaKayit(b: Baglam, tur: keyof typeof TEKIL, kod: string): Hedef | null {
  const depo = crmDeposu();
  const tekil = TEKIL[tur];
  const kayit = kayitBul(tekil, kod);
  const satir = depo[tur].find((x) => x.kod === kod);
  if (!kayit || !satir || !gorebilir(b, kayit.sahip)) return null;
  const bagli = (x: { kayit_turu: KayitTuru; kayit_kodu: string }) =>
    x.kayit_turu === tekil && x.kayit_kodu === kod;
  const bekleyenler = depo.eposta.gonderimler.filter(
    (g) => g.durum === 'kuyrukta' && g.kayit_turu === tekil && g.kayit_kodu === kod,
  );
  return {
    ...ENGELSIZ,
    bekleyenEposta: bekleyenler.length,
    ad: kayit.ad,
    surum: satir.surum ?? '1',
    engel: anaEngel(depo, tur, kod),
    parcalar: [
      ...say('not', depo.notlar.filter(bagli)),
      ...say('görev', depo.gorevler.filter(bagli)),
      ...say(
        'görüşme',
        depo.hareketler.filter((h) => bagli(h) && elleYazildiMi(h)),
      ),
      ...say('dosya', depo.ekler.filter(bagli)),
      ...say(
        RANDEVU,
        depo.randevular.filter((r) => tekil === 'aday' && r.aday_kodu === kod),
      ),
    ],
    cikar: () =>
      hepsiniKoy([
        epostalariDurdur(bekleyenler),
        ayir(tur, (x) => x.kod === kod),
        ayir('notlar', bagli),
        ayir('gorevler', bagli),
        ayir('hareketler', bagli),
        ayir('ekler', bagli),
        ayir('randevular', (r) => tekil === 'aday' && r.aday_kodu === kod),
        ayir('kisiBaglari', (x) =>
          tekil === 'kisi' ? x.kisi === kod : x.tur === tekil && x.kayit === kod,
        ),
      ]),
  };
}

/** Ana kaydın neden silinemediği. Silinebiliyorsa `null` döner. */
function anaEngel(depo: Depo, tur: keyof typeof TEKIL, kod: string): string | null {
  if (tur === 'adaylar') {
    if (!depo.adaylar.some((a) => a.kod === kod && a.durum === 'donustu')) return null;
    return depo.firsatlar.some((f) => f.aday_kodu === kod)
      ? 'Bu aday fırsata dönüştü. Aday, fırsatın geçmişidir ve silinmez.'
      : 'Bu aday fırsata dönüştü ve o fırsat silindi. Fırsat geri alınırsa bu adaya bağlanır. Aday bu yüzden silinmez.';
  }
  if (tur === 'firsatlar') {
    const f = depo.firsatlar.find((x) => x.kod === kod);
    if (f?.asama === 'kazanildi') return 'Bu fırsat kazanıldı. Kazanılan fırsat silinmez.';
    const teklifler = depo.teklifler.filter((t) => t.firsat_kodu === kod);
    const silinmeyen = teklifler.find((t) => teklifEngeli(t.durum) !== null);
    if (silinmeyen) {
      // Bu teklif hiç silinemez. "Önce teklifi silin" demek kullanıcıyı çıkmaza götürürdü.
      const soz = kararliMi(silinmeyen.durum) ? 'karara bağlanmış' : 'gönderilmiş';
      const yolu = f?.asama === 'kaybedildi' ? '' : ' Satış olmadıysa fırsatı “Kaybedildi” yapın.';
      return `Bu fırsatın ${soz} teklifi var. Bu fırsat silinmez.${yolu}`;
    }
    return teklifler.length > 0
      ? `Bu fırsatın ${teklifler.length} teklifi var. Önce teklifi silin.`
      : null;
  }
  const alan = tur === 'kisiler' ? 'kisi_kodu' : 'kurum_kodu';
  const ne = tur === 'kisiler' ? 'kişinin' : 'kurumun';
  const firsatlar = depo.firsatlar.filter((f) => f[alan] === kod);
  // Kalıcı engel önce söylenir. Yoksa kullanıcı fırsatı kapatır ve sonra yine silemez.
  const kazanilan = firsatlar.filter((f) => f.asama === 'kazanildi').length;
  if (kazanilan > 0) {
    return `Bu ${ne} ${kazanilan} kazanılan fırsatı var. Satış geçmişi olan kayıt silinmez.`;
  }
  const kanit = depo.teklifler.filter(
    (t) => teklifEngeli(t.durum) !== null && firsatlar.some((f) => f.kod === t.firsat_kodu),
  ).length;
  if (kanit > 0) {
    return `Bu ${ne} gönderilmiş ya da karara bağlanmış ${kanit} teklifi var. Teklif kanıttır, bu kayıt silinmez. Yanlış bilgi varsa kaydı düzeltin.`;
  }
  const acik = firsatlar.filter((f) => acikMi(f)).length;
  if (acik > 0) return `Bu ${ne} ${acik} açık fırsatı var. Önce fırsatı kapatın ya da silin.`;
  const kurumAdi = sade(depo.kurumlar.find((k) => k.kod === kod)?.ad);
  const aday = depo.adaylar.filter(
    (a) =>
      a.durum !== 'kayip' &&
      a.durum !== 'donustu' &&
      (tur === 'kisiler'
        ? depo.kisiBaglari.some((x) => x.tur === 'aday' && x.kayit === a.kod && x.kisi === kod)
        : kurumAdi !== '' && sade(a.kurum_adi) === kurumAdi),
  ).length;
  return aday > 0 ? `Bu ${ne} ${aday} açık adayı var. Önce adayı kapatın ya da silin.` : null;
}

/** Saati geçen ya da bu arada dolan randevu geri açılmaz. Görevi de kalkar. Sayısı döner. */
function acilmayanlariKaldir(depo: Depo, donenler: readonly RandevuKaydi[]): number {
  const acilmayan = donenler.filter((r) => {
    const otekiler = depo.randevular.filter((x) => x !== r);
    return (
      saatGectiMi(r.tarih, r.saat) ||
      saatDoluMu(otekiler, { kod: r.aday_kodu, sahip_kodu: r.sahip_kodu }, r.tarih, r.saat)
    );
  });
  depo.randevular = depo.randevular.filter((r) => !acilmayan.includes(r));
  depo.gorevler = depo.gorevler.filter((g) => !acilmayan.some((r) => r.gorev === g.kod));
  return acilmayan.length;
}

function gorevHedefi(b: Baglam, kod: string): Hedef | null {
  const g = crmDeposu().gorevler.find((x) => x.kod === kod);
  const kayit = g && kayitBul(g.kayit_turu, g.kayit_kodu);
  if (!g || !kayit || !gorebilir(b, kayit.sahip)) return null;
  return {
    ...ENGELSIZ,
    ad: g.baslik,
    surum: g.surum,
    kendisi: g.ekleyen === kullaniciKimligi(b),
    parcalar: say(
      RANDEVU,
      crmDeposu().randevular.filter((r) => r.gorev === kod),
    ),
    geriEngeli: () => ustKayitEngeli(g.kayit_turu, g.kayit_kodu, kayit.ad),
    cikar: () =>
      hepsiniKoy([
        ayir('gorevler', (x) => x.kod === kod),
        ayir('randevular', (r) => r.gorev === kod),
      ]),
  };
}

const ustKayitEngeli = (tur: KayitTuru, kod: string, ad: string) =>
  kayitBul(tur, kod) ? null : `Bağlı olduğu “${ad}” kaydı da silindi. Önce o kaydı geri alın.`;

const GONDERILDI = 'Bu teklif müşteriye gönderildi. Gönderilen teklif kanıttır ve silinmez.';
const KARARLI = 'Bu teklif için karar yazıldı. Karara bağlanan teklif kanıttır ve silinmez.';
const kararliMi = (durum: string) => durum === 'kabul' || durum === 'red';

/** Teklifin neden silinemediği. Yalnız taslak silinir. */
function teklifEngeli(durum: string): string | null {
  if (kararliMi(durum)) return KARARLI;
  return durum === 'taslak' ? null : GONDERILDI;
}

/** Silinecek kaydı bulur. Kullanıcı kaydı göremiyorsa `null` döner. */
function hedefBul(b: Baglam, tur: Tur, kod: string): Hedef | null {
  const depo = crmDeposu();
  switch (tur) {
    case 'adaylar':
    case 'firsatlar':
    case 'kisiler':
    case 'kurumlar':
      return anaKayit(b, tur, kod);
    case 'gorevler':
      return gorevHedefi(b, kod);
    case 'teklifler': {
      const t = depo.teklifler.find((x) => x.kod === kod);
      const firsat = t ? gorunenFirsat(b, t.firsat_kodu) : null;
      if (!t || !firsat) return null;
      return {
        ...ENGELSIZ,
        ad: `${firsat.ad} (${t.kod})`,
        surum: t.surum,
        engel: teklifEngeli(t.durum),
        geriEngeli: () => ustKayitEngeli('firsat', t.firsat_kodu, firsat.ad),
        cikar: () =>
          hepsiniKoy([
            ayir('teklifler', (x) => x.kod === kod),
            ayir('teklifBaglantilari', (x) => x.teklif_kodu === kod),
          ]),
      };
    }
    case 'urunler': {
      const u = depo.urunler.find((x) => x.kod === kod);
      if (!u) return null;
      const sayi = depo.teklifler.filter((t) => t.kalemler.some((k) => k.urun_kodu === kod)).length;
      return {
        ...ENGELSIZ,
        ad: u.ad,
        surum: u.surum,
        engel:
          sayi > 0
            ? `Bu ürün ${sayi} teklifte kullanılıyor. Ürünü silmek yerine satıştan kaldırın.`
            : null,
        cikar: () => ayir('urunler', (x) => x.kod === kod),
      };
    }
    case 'destek/talepler': {
      const t = gorunenTalep(b, kod) ? depo.talepler.find((x) => x.kod === kod) : undefined;
      if (!t) return null;
      const ek = (e: Depo['ekler'][number]) => e.kayit_turu === 'talep' && e.kayit_kodu === kod;
      return {
        ...ENGELSIZ,
        ad: t.konu,
        surum: t.surum,
        parcalar: [
          ...say(
            'mesaj',
            depo.talepMesajlari.filter((m) => m.talep_kodu === kod),
          ),
          ...say('dosya', depo.ekler.filter(ek)),
        ],
        cikar: () =>
          hepsiniKoy([
            ayir('talepler', (x) => x.kod === kod),
            ayir('talepMesajlari', (m) => m.talep_kodu === kod),
            ayir('ekler', ek),
          ]),
      };
    }
    default:
      return null;
  }
}

const parcaListesi = new Intl.ListFormat('tr', { type: 'conjunction' });
const ORTAK_SILEMEZ = 'Bu kaydı siz silemezsiniz. Silinmesini yönetim ekibinden isteyin.';

/** Kullanıcının bu kaydı silmesine engel olan yetki cümlesi. Yetkisi varsa `null` döner. */
function yetkiEngeli(b: Baglam, tur: Tur, hedef: Hedef): string | null {
  if (izinler(b).kayit_silebilir) return null;
  if (tur !== 'gorevler') return ORTAK_SILEMEZ;
  return hedef.kendisi ? null : 'Bu görevi siz açmadınız. Silinmesini yönetim ekibinden isteyin.';
}

function onizleme(b: Baglam, tur: Tur, hedef: Hedef): Sema<'CrmSilmeOnizlemesi'> {
  const engel = yetkiEngeli(b, tur, hedef) ?? hedef.engel;
  const silinecek = hedef.parcalar.filter((p) => p.ad !== RANDEVU);
  const randevu = hedef.parcalar.find((p) => p.ad === RANDEVU);
  const ekler = parcaListesi.format(silinecek.map((p) => `${p.sayi} ${p.ad}`));
  let cumle = `“${hedef.ad}” silinecek.`;
  if (engel) cumle = `“${hedef.ad}” silinemez.`;
  else if (ekler) cumle = `“${hedef.ad}” ve ona bağlı ${ekler} silinecek.`;
  if (!engel && randevu) {
    cumle += ` Müşteriyle verilen ${randevu.sayi} randevu kapanacak. Kaydı geri alırsanız randevu yeniden açılır. Saat geçtiyse ya da dolduysa açılmaz.`;
  }
  if (!engel && hedef.bekleyenEposta) {
    cumle += ` Sırada bekleyen ${hedef.bekleyenEposta} e-posta gitmeyecek.`;
  }
  return {
    silinebilir: engel === null,
    engel,
    birlikte_silinecekler: hedef.parcalar,
    cumle,
  };
}

/** Denetim satırı silinen notun ve görüşmenin metnini taşımaz. O satırda bağlı kayıt yazar. */
function silmeyiDenetle(b: Baglam, s: SilinenKaydi, yapilan: 'sildi' | 'geri aldı') {
  if (s.ust) {
    const ne = s.tur === 'notlar' ? 'notu' : 'görüşmeyi';
    denetimYaz(b, 'silme', `“${s.ust.ad}” kaydındaki ${ne} ${yapilan}.`, s.ust);
    return;
  }
  const turAdi = TUR_ADLARI[s.tur].toLocaleLowerCase('tr');
  denetimYaz(b, 'silme', `“${s.ad}” adlı ${turAdi} kaydını ${yapilan}.`, { kod: s.kod, ad: s.ad });
}

/** Silinen kaydı listeye yazar ve yanıtı kurar. */
function sil(
  b: Baglam,
  tur: Tur,
  kod: string,
  /** `listedekiAd` silinen kayıtlar satırında yazar. Yoksa `ad` yazılır. */
  hedef: Pick<Hedef, 'ad' | 'cikar' | 'geriEngeli'> & { listedekiAd?: string },
  /** Notun ve görüşmenin durduğu kayıt. */
  ust?: { kod: string; ad: string },
): Sema<'CrmSilmeSonucu'> {
  const depo = crmDeposu();
  const geriKoy = hedef.cikar();
  const yeni: SilinenKaydi = {
    silinen_kod: sonrakiKod(
      'SLN',
      depo.silinenler.map((s) => s.silinen_kod),
    ),
    tur,
    kod,
    ad: hedef.listedekiAd ?? hedef.ad,
    silen: kullaniciKimligi(b),
    silen_adi: b.oturum.kullanici.ad,
    zaman: `${meta.bugun}T10:${String(depo.silinenler.length % 60).padStart(2, '0')}:00+03:00`,
    engel: hedef.geriEngeli,
    geriKoy,
    ...(ust ? { ust } : {}),
  };
  depo.silinenler.push(yeni);
  silmeyiDenetle(b, yeni, 'sildi');
  return {
    silinen_kod: yeni.silinen_kod,
    tur,
    ad: hedef.ad,
    cumle: `“${hedef.ad}” silindi.`,
  };
}

const surumOku = (request: Request) => new URL(request.url).searchParams.get('surum');

/** Bir türün silme ve önizleme uçları. Hepsi aynı kuraldan geçer. */
function turUclari(tur: Tur): HttpHandler[] {
  return [
    http.get(`${API}/crm/${tur}/:kod/silme-onizleme`, ({ params }) => {
      const b = baglamAl();
      if (b instanceof HttpResponse) return b;
      if (!izinler(b).kayit_yazabilir) return SALT_OKUR();
      const hedef = hedefBul(b, tur, String(params.kod));
      return hedef ? yanit(onizleme(b, tur, hedef)) : HATALAR.kayitYok();
    }),
    http.delete(`${API}/crm/${tur}/:kod`, ({ params, request }) => {
      const b = silenBaglami();
      if (b instanceof HttpResponse) return b;
      const kod = String(params.kod);
      const hedef = hedefBul(b, tur, kod);
      if (!hedef) return HATALAR.kayitYok();
      const yetki = yetkiEngeli(b, tur, hedef);
      if (yetki) return hata(403, 'silemez', yetki);
      if (hedef.engel) return hata(409, 'silinemez', hedef.engel);
      if (surumOku(request) !== hedef.surum) return SURUM_ESKI();
      return yanit(sil(b, tur, kod, hedef));
    }),
  ];
}

const BASKASININ = 'Bu yazıyı siz yazmadınız. Yalnız kendi yazdığınızı değiştirebilirsiniz.';
const SISTEM_OLAYI = () =>
  hata(409, 'sistem-olayi', 'Bu satırı sistem yazdı. Sistemin yazdığı satır değişmez ve silinmez.');

function notBul(b: Baglam, kod: unknown) {
  const n = crmDeposu().notlar.find((x) => x.kod === String(kod));
  const kayit = n && kayitBul(n.kayit_turu, n.kayit_kodu);
  if (!n || !kayit || !gorebilir(b, kayit.sahip)) return null;
  return {
    n,
    kayit,
    izin: yaziIzinleri(b, { yapan: n.yazan_kodu, personel_eposta: n.personel_eposta }),
  };
}

function hareketBul(b: Baglam, kod: unknown) {
  const h = crmDeposu().hareketler.find((x) => x.kod === String(kod));
  const kayit = h && kayitBul(h.kayit_turu, h.kayit_kodu);
  if (!h || !kayit || !gorebilir(b, kayit.sahip)) return null;
  return {
    h,
    kayit,
    izin: yaziIzinleri(b, { yapan: h.yapan_kodu, personel_eposta: h.personel_eposta }),
  };
}

const kisalt = (metin: string) => (metin.length > 60 ? `${metin.slice(0, 59).trim()}…` : metin);

const SILINEN_TURLER: readonly Tur[] = [
  'adaylar',
  'firsatlar',
  'kisiler',
  'kurumlar',
  'gorevler',
  'teklifler',
  'urunler',
  'destek/talepler',
];

/** Özel alan bir ayardır. Silinen özel alanı yalnız işletme sahibi görür ve geri alır. */
const turGorunurMu = (b: Baglam, tur: Tur) => tur !== 'ozel-alanlar' || izinler(b).ayar_yonetebilir;

export const crmSilmeIsleyicileri: HttpHandler[] = [
  ...SILINEN_TURLER.flatMap(turUclari),

  http.patch(`${API}/crm/notlar/:kod`, async ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const bulunan = notBul(b, params.kod);
    if (!bulunan) return HATALAR.kayitYok();
    const { n, kayit, izin } = bulunan;
    if (!izin.duzenlenebilir) return hata(403, 'not-baskasinin', BASKASININ);
    const govde = await govdeOku(request);
    const metin = typeof govde?.metin === 'string' ? govde.metin.trim() : '';
    if (metin === '') return hata(400, 'not-bos', 'Notu yazın.');
    if (metin.length > NOT_EN_UZUN) {
      return hata(400, 'not-uzun', 'Not en çok 1000 karakter olabilir.');
    }
    const surum = n.surum ?? '1';
    if (govde?.surum !== surum) return SURUM_ESKI();
    const degisen = fark('Not', n.metin, metin);
    n.metin = metin;
    n.surum = sonrakiSurum(surum);
    denetimYaz(
      b,
      'kayit-degisikligi',
      `“${kayit.ad}” kaydındaki notu düzeltti.`,
      {
        kod: n.kayit_kodu,
        ad: kayit.ad,
      },
      degisen,
    );
    return yanit(notSatiri(b, n));
  }),

  http.delete(`${API}/crm/notlar/:kod`, ({ params, request }) => {
    const b = silenBaglami();
    if (b instanceof HttpResponse) return b;
    const bulunan = notBul(b, params.kod);
    if (!bulunan) return HATALAR.kayitYok();
    const { n, kayit, izin } = bulunan;
    if (!izin.silinebilir) return hata(403, 'silemez', BASKASININ);
    // Hızlı kayıt ekranı sürüm göndermez. O ekran yalnız az önce yazdığı notu geri alır.
    if ((surumOku(request) ?? n.surum ?? '1') !== (n.surum ?? '1')) return SURUM_ESKI();
    return yanit(
      sil(
        b,
        'notlar',
        n.kod,
        {
          ad: kisalt(n.metin),
          cikar: () => ayir('notlar', (x) => x.kod === n.kod),
          geriEngeli: () => ustKayitEngeli(n.kayit_turu, n.kayit_kodu, kayit.ad),
        },
        { kod: n.kayit_kodu, ad: kayit.ad },
      ),
    );
  }),

  http.patch(`${API}/crm/hareketler/:kod`, async ({ params, request }) => {
    const b = yazanBaglami();
    if (b instanceof HttpResponse) return b;
    const bulunan = hareketBul(b, params.kod);
    if (!bulunan) return HATALAR.kayitYok();
    const { h, kayit, izin } = bulunan;
    if (!elleYazildiMi(h)) return SISTEM_OLAYI();
    if (!izin.duzenlenebilir) return hata(403, 'gorusme-baskasinin', BASKASININ);
    const govde = await govdeOku(request);
    const sonuc = formuDogrula(b, 'gorusme', govde?.alanlar);
    if (!sonuc.gecerli) return hata(400, 'alan-gecersiz', sonuc.mesaj);
    const surum = h.surum ?? '1';
    if (govde?.surum !== surum) return SURUM_ESKI();
    const degisen = formFarklari(formAlanlari(b, 'gorusme'), { ...h }, sonuc.alanlar);
    h.tur = sonuc.alanlar.tur as HareketKaydi['tur'];
    h.ozet = String(sonuc.alanlar.ozet);
    h.surum = sonrakiSurum(surum);
    denetimYaz(
      b,
      'kayit-degisikligi',
      `“${kayit.ad}” kaydındaki görüşmeyi düzeltti.`,
      {
        kod: h.kayit_kodu,
        ad: kayit.ad,
      },
      degisen,
    );
    return yanit(hareketSatiri(b, h));
  }),

  http.delete(`${API}/crm/hareketler/:kod`, ({ params, request }) => {
    const b = silenBaglami();
    if (b instanceof HttpResponse) return b;
    const bulunan = hareketBul(b, params.kod);
    if (!bulunan) return HATALAR.kayitYok();
    const { h, kayit, izin } = bulunan;
    if (!elleYazildiMi(h)) return SISTEM_OLAYI();
    if (!izin.silinebilir) return hata(403, 'silemez', BASKASININ);
    if (surumOku(request) !== (h.surum ?? '1')) return SURUM_ESKI();
    return yanit(
      sil(
        b,
        'hareketler',
        h.kod,
        {
          ad: kisalt(hareketOzeti(h) ?? hareketCumlesi(b, h)),
          listedekiAd: kisalt(hareketOzeti(h) ?? hareketCumlesi(b, h, true)),
          cikar: () => ayir('hareketler', (x) => x.kod === h.kod),
          geriEngeli: () => ustKayitEngeli(h.kayit_turu, h.kayit_kodu, kayit.ad),
        },
        { kod: h.kayit_kodu, ad: kayit.ad },
      ),
    );
  }),

  http.delete(`${API}/crm/ozel-alanlar/:anahtar`, ({ params }) => {
    const b = sahipBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const alan = depo.ozelAlanlar.find((a) => a.anahtar === String(params.anahtar));
    if (!alan) return HATALAR.kayitYok();
    if (alan.etkin) return hata(409, 'alan-acik', 'Bu alan açık. Önce alanı kapatın.');
    const engel = doluAlanEngeli(alan.anahtar);
    if (engel) return hata(409, 'alan-dolu', engel);
    return yanit(
      sil(b, 'ozel-alanlar', alan.anahtar, {
        ad: alan.etiket,
        cikar: () => ayir('ozelAlanlar', (a) => a.anahtar === alan.anahtar),
        geriEngeli: () => null,
      }),
    );
  }),

  http.get(`${API}/crm/silinenler`, ({ request }) => {
    const b = izinliBaglam('silinenleri_gorebilir');
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const tur = sorgu.get('tur');
    if (tur !== null && !TURLER.has(tur))
      return hata(400, 'tur-gecersiz', 'Listeden bir tür seçin.');
    const sayfa = Math.max(1, Number(sorgu.get('sayfa')) || 1);
    const uyan = crmDeposu()
      .silinenler.filter((s) => (tur === null || s.tur === tur) && turGorunurMu(b, s.tur))
      .reverse();
    return yanit({
      satirlar: uyan.slice((sayfa - 1) * SAYFA_BOYUTU, sayfa * SAYFA_BOYUTU).map((s) => {
        const engel = s.engel();
        return {
          silinen_kod: s.silinen_kod,
          tur: s.tur,
          tur_adi: TUR_ADLARI[s.tur],
          ad: s.ad,
          silen_adi: s.silen_adi,
          silinme_zamani: s.zaman,
          geri_alinabilir: engel === null,
          engel,
        };
      }),
      toplam: uyan.length,
    } satisfies Sema<'CrmSilinenListesi'>);
  }),

  http.post(`${API}/crm/silinenler/:silinen_kod/geri-al`, ({ params }) => {
    const b = silenBaglami();
    if (b instanceof HttpResponse) return b;
    const depo = crmDeposu();
    const s = depo.silinenler.find((x) => x.silinen_kod === String(params.silinen_kod));
    // Silen kişi kendi işini geri alır. Başkasının sildiği kaydın varlığı ortağa söylenmez.
    const gorur = izinler(b).silinenleri_gorebilir || s?.silen === kullaniciKimligi(b);
    if (!s || !gorur || !turGorunurMu(b, s.tur)) return HATALAR.kayitYok();
    const engel = s.engel();
    if (engel) return hata(409, 'geri-alinamaz', engel);
    const eskiler = new Set(depo.randevular);
    s.geriKoy();
    const acilmayan = acilmayanlariKaldir(
      depo,
      depo.randevular.filter((r) => !eskiler.has(r)),
    );
    depo.silinenler = depo.silinenler.filter((x) => x !== s);
    silmeyiDenetle(b, s, 'geri aldı');
    const ek = acilmayan
      ? ` ${acilmayan} randevunun saati geçti ya da doldu. O randevu açılmadı. Müşteriye yeni bir saat verin.`
      : '';
    return yanit({
      tur: s.tur,
      kod: s.kod,
      cumle: `“${s.ad}” geri alındı.${ek}`,
    } satisfies Sema<'CrmGeriAlmaSonucu'>);
  }),
];
