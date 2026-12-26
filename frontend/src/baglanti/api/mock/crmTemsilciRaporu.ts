/**
 * Satış raporunun tarih aralığı, temsilci seçimi ve temsilci başına iş sayıları.
 * Kural backend'deki `temsilci_raporu.py` ile aynıdır.
 * - Aramayı, e-postayı, görüşmeyi ve notu işi yapan kişi alır.
 * - Görevi ve adayı kaydın sorumlusu alır.
 * - Aralık geciken görevi ve hiç aranmamış adayı değiştirmez. Bu iki sayı bugünkü durumdur.
 */
import { http, HttpResponse, type HttpHandler } from 'msw';
import { CRM_KIPI } from '../../kip';
import {
  adayGruplari,
  crmDeposu,
  gorunenGorevler,
  kayitBul,
  gitmeyenEposta,
  satisRaporuBaglami,
} from './crm';
import { donemAraligi } from './crmListeSuzgeci';
import type { FirsatKaydi, KayitTuru } from './crmVeri';
import { tutarMetni } from './bicim';
import type { Sema } from './tipler';
import { meta, ortakHaritasi } from './veri';
import { API, gorebilir, hata, HATALAR, yanit, type Baglam } from './yardimci';

const BUGUN = meta.bugun;
const EN_COK_KAYIT = 200;
const DONEMLER = ['bugun', 'bu-hafta', 'gecen-hafta', 'bu-ay', 'gecen-ay'] as const;

type Olcut = Sema<'CrmTemsilciOlcutu'>;
type Kayit = Sema<'CrmTemsilciKaydi'>;
type Aralik = Sema<'CrmRaporAraligi'> | null;

export interface RaporSuzgeci {
  aralik: Aralik;
  /** Seçilen temsilcinin kodu. Seçim yoksa `null`. */
  sorumlu: string | null;
}

/** "Sorumlu performansı" sayıları. Sayı ile liste aynı işlevden çıkar: `raporFirsatlari`. */
const FIRSAT_OLCUTLERI = {
  'acik-firsat': null,
  'kazanilan-firsat': 'kazanildi',
  'kaybedilen-firsat': 'kaybedildi',
} as const;
type FirsatOlcutu = keyof typeof FIRSAT_OLCUTLERI;
type IsOlcutu = Exclude<Olcut, FirsatOlcutu>;

const OLCUTLER = {
  arama: 'arama_sayisi',
  eposta: 'eposta_sayisi',
  gorusme: 'gorusme_sayisi',
  'biten-gorev': 'biten_gorev_sayisi',
  'geciken-gorev': 'geciken_gorev_sayisi',
  'aranmamis-aday': 'aranmamis_aday_sayisi',
} as const satisfies Record<IsOlcutu, keyof Sema<'CrmTemsilciSatiri'>>;
const OLCUT_ADLARI = Object.keys(OLCUTLER) as IsOlcutu[];
const FIRSAT_OLCUT_ADLARI = Object.keys(FIRSAT_OLCUTLERI) as FirsatOlcutu[];

const HAREKET_ADLARI: Partial<Record<Sema<'CrmHareket'>['tur'], string>> = {
  arama: 'Telefon araması',
  eposta: 'E-posta',
  toplanti: 'Toplantı',
  ziyaret: 'Ziyaret',
};

const gecersiz = (mesaj = 'Başlangıç ve bitiş gününü yeniden seçin.') =>
  hata(400, 'aralik-gecersiz', mesaj);

function gunMu(metin: string | null): metin is string {
  if (!metin || !/^\d{4}-\d{2}-\d{2}$/.test(metin)) return false;
  const gun = new Date(`${metin}T00:00:00Z`);
  return !Number.isNaN(gun.getTime()) && gun.toISOString().slice(0, 10) === metin;
}

export function aralikta(gun: string | null | undefined, aralik: Aralik): boolean {
  return aralik === null || (!!gun && gun >= aralik.baslangic && gun <= aralik.bitis);
}

/** Bu kişinin satırı oturumdaki kullanıcıya açık mı? */
const gorulenMi = (b: Baglam, kod: string) =>
  // Hazır Frappe CRM sitesinde tek proje vardır. Kişinin kodu e-posta adresidir.
  ortakHaritasi.has(kod) && (CRM_KIPI || kod.startsWith(`${b.proje}-`)) && gorebilir(b, kod);

/** İstekteki dönemi ve temsilciyi okur. Geçersizse hata yanıtını döner. */
export function raporSuzgeciOku(
  b: Baglam,
  sorgu: URLSearchParams,
): RaporSuzgeci | ReturnType<typeof hata> {
  const [donem, baslangic, bitis] = ['donem', 'baslangic', 'bitis'].map((ad) => sorgu.get(ad));
  let aralik: Aralik = null;
  if (donem) {
    const secili = DONEMLER.find((d) => d === donem);
    if (!secili || baslangic || bitis) return gecersiz('Dönemi listeden seçin.');
    const [bas, bit] = donemAraligi(secili, BUGUN);
    aralik = { baslangic: bas, bitis: bit };
  } else if (baslangic || bitis) {
    if (!gunMu(baslangic ?? null) || !gunMu(bitis ?? null)) return gecersiz();
    if (String(baslangic) > String(bitis)) {
      return gecersiz('Bitiş günü başlangıç gününden önce olamaz.');
    }
    aralik = { baslangic: String(baslangic), bitis: String(bitis) };
  }
  const sorumlu = sorgu.get('sorumlu') || null;
  if (sorumlu !== null && !gorulenMi(b, sorumlu)) return HATALAR.kayitYok();
  return { aralik, sorumlu };
}

/** Fırsatın kapandığı gün. Geçiş kaydı yoksa beklenen kapanış günü, o da yoksa kayıt günü kullanılır. */
export function kapanisGunu(f: FirsatKaydi): string {
  const gecis = crmDeposu()
    .hareketler.filter(
      (h) =>
        h.kayit_turu === 'firsat' &&
        h.kayit_kodu === f.kod &&
        h.asama &&
        (h.ek === 'Kazanıldı' || h.ek === 'Kaybedildi'),
    )
    .map((h) => h.tarih)
    .sort()
    .at(-1);
  return gecis ?? f.beklenen_kapanis ?? f.kayit_tarihi;
}

const firsatAcikMi = (f: FirsatKaydi) => f.asama !== 'kazanildi' && f.asama !== 'kaybedildi';

/** Rapora giren fırsatlar: her açık fırsat ve kapandığı gün aralıkta olan fırsatlar. */
export function raporFirsatlari(b: Baglam, { aralik, sorumlu }: RaporSuzgeci): FirsatKaydi[] {
  return crmDeposu().firsatlar.filter(
    (f) =>
      gorebilir(b, f.sahip_kodu) &&
      (sorumlu === null || f.sahip_kodu === sorumlu) &&
      (firsatAcikMi(f) || aralikta(kapanisGunu(f), aralik)),
  );
}

function firsatKayitlari(b: Baglam, suzgec: RaporSuzgeci, olcut: FirsatOlcutu): Kayit[] {
  const asama = FIRSAT_OLCUTLERI[olcut];
  // Yakında kapanacak açık fırsat ve en yeni kapanan fırsat öncedir.
  const yon = asama === null ? 1 : -1;
  return raporFirsatlari(b, suzgec)
    .filter((f) => (asama === null ? firsatAcikMi(f) : f.asama === asama))
    .map((f) => ({
      kayit_turu: 'firsat' as const,
      kayit_kodu: f.kod,
      kayit_adi: f.ad || f.kod,
      metin: `Fırsatın tutarı ${tutarMetni(f.tutar)}.`,
      tarih: asama === null ? f.beklenen_kapanis : kapanisGunu(f),
    }))
    .sort(
      (x, y) =>
        yon *
        ((x.tarih ?? '9999').localeCompare(y.tarih ?? '9999') ||
          x.kayit_kodu.localeCompare(y.kayit_kodu)),
    );
}

interface Is extends Kayit {
  olcut: IsOlcutu;
  temsilci: string;
}

/** Kullanıcının görebildiği bütün işler. Sayı ve sayının arkasındaki liste bu işlerden çıkar. */
function isler(b: Baglam, aralik: Aralik): Is[] {
  const depo = crmDeposu();
  const sonuc: Is[] = [];
  function ekle(
    olcut: IsOlcutu,
    temsilci: string,
    tur: KayitTuru,
    kod: string,
    metin: string,
    tarih: string | null,
  ) {
    // Rapor yalnız aday, fırsat, kişi ve kurum işlerini sayar.
    if (tur === 'talep') return;
    const kayit = kayitBul(tur, kod);
    if (!kayit || !gorebilir(b, kayit.sahip) || !gorulenMi(b, temsilci)) return;
    sonuc.push({
      olcut,
      temsilci,
      kayit_turu: tur,
      kayit_kodu: kod,
      kayit_adi: kayit.ad || kod,
      metin,
      tarih,
    });
  }

  for (const h of depo.hareketler) {
    const olcut =
      h.tur === 'arama' || h.tur === 'eposta'
        ? h.tur
        : h.tur === 'toplanti' || h.tur === 'ziyaret'
          ? 'gorusme'
          : null;
    // Yönetim ekibinin işi temsilcinin sayısına girmez. Gelen e-posta da temsilcinin işi değildir.
    if (!olcut || h.personel_eposta || h.posta?.yon === 'gelen' || !aralikta(h.tarih, aralik)) {
      continue;
    }
    if (gitmeyenEposta(h)) continue;
    ekle(
      olcut,
      h.yapan_kodu,
      h.kayit_turu,
      h.kayit_kodu,
      h.ozet ?? HAREKET_ADLARI[h.tur] ?? '',
      h.tarih,
    );
  }
  for (const n of depo.notlar) {
    if (n.personel_eposta || !aralikta(n.tarih, aralik)) continue;
    ekle('gorusme', n.yazan_kodu, n.kayit_turu, n.kayit_kodu, n.metin, n.tarih);
  }
  for (const g of gorunenGorevler(b)) {
    const sahip = kayitBul(g.kayit_turu, g.kayit_kodu)?.sahip ?? '';
    if (g.durum === 'tamamlandi') {
      const gun = g.tamamlanma_tarihi ?? null;
      if (aralikta(gun, aralik)) {
        ekle('biten-gorev', sahip, g.kayit_turu, g.kayit_kodu, g.baslik, gun);
      }
    } else if (g.bitis_tarihi < BUGUN) {
      ekle('geciken-gorev', sahip, g.kayit_turu, g.kayit_kodu, g.baslik, g.bitis_tarihi);
    }
  }
  const aranan = new Set(
    depo.hareketler
      .filter((h) => h.kayit_turu === 'aday' && h.tur === 'arama')
      .map((h) => h.kayit_kodu),
  );
  for (const a of depo.adaylar) {
    if (a.durum === 'kayip' || a.durum === 'donustu' || aranan.has(a.kod)) continue;
    if (adayGruplari(a).arama !== 'aranacak') continue;
    ekle('aranmamis-aday', a.sahip_kodu, 'aday', a.kod, a.kurum_adi ?? '', a.kayit_tarihi);
  }
  return sonuc;
}

const temsilciAdi = (kod: string) => ortakHaritasi.get(kod)?.ad ?? 'Çözüm ortağı';

export const crmTemsilciRaporuIsleyicileri: HttpHandler[] = [
  http.get(`${API}/crm/rapor/temsilciler`, ({ request }) => {
    const b = satisRaporuBaglami();
    if (b instanceof HttpResponse) return b;
    const suzgec = raporSuzgeciOku(b, new URL(request.url).searchParams);
    if (suzgec instanceof HttpResponse) return suzgec;
    const butun = isler(b, suzgec.aralik);
    const secenekler = [...ortakHaritasi.keys()]
      .filter((kod) => gorulenMi(b, kod))
      .map((kod) => ({ kod, ad: temsilciAdi(kod) }))
      .sort((x, y) => x.ad.localeCompare(y.ad, 'tr'));
    return yanit({
      donem: suzgec.aralik,
      secenekler,
      temsilciler: secenekler
        .filter(({ kod }) => suzgec.sorumlu === null || kod === suzgec.sorumlu)
        .map((kisi) => {
          const say = (olcut: IsOlcutu) =>
            butun.filter((i) => i.temsilci === kisi.kod && i.olcut === olcut).length;
          return {
            ...kisi,
            arama_sayisi: say('arama'),
            eposta_sayisi: say('eposta'),
            gorusme_sayisi: say('gorusme'),
            biten_gorev_sayisi: say('biten-gorev'),
            geciken_gorev_sayisi: say('geciken-gorev'),
            aranmamis_aday_sayisi: say('aranmamis-aday'),
          };
        }),
    } satisfies Sema<'CrmTemsilciRaporu'>);
  }),

  http.get(`${API}/crm/rapor/temsilci-kayitlari`, ({ request }) => {
    const b = satisRaporuBaglami();
    if (b instanceof HttpResponse) return b;
    const sorgu = new URL(request.url).searchParams;
    const olcut = OLCUT_ADLARI.find((o) => o === sorgu.get('olcut'));
    const firsatOlcutu = FIRSAT_OLCUT_ADLARI.find((o) => o === sorgu.get('olcut'));
    if (!olcut && !firsatOlcutu) return hata(400, 'olcut-gecersiz', 'Sayıyı listeden seçin.');
    const suzgec = raporSuzgeciOku(b, sorgu);
    if (suzgec instanceof HttpResponse) return suzgec;
    const { sorumlu, aralik } = suzgec;
    if (sorumlu === null) return hata(400, 'sorumlu-gerekli', 'Satış temsilcisini seçin.');
    const sahibi = { kod: sorumlu, ad: temsilciAdi(sorumlu) };
    if (firsatOlcutu) {
      const firsatlar = firsatKayitlari(b, suzgec, firsatOlcutu);
      return yanit({
        donem: aralik,
        olcut: firsatOlcutu,
        sorumlu: sahibi,
        toplam: firsatlar.length,
        kayitlar: firsatlar.slice(0, EN_COK_KAYIT),
      } satisfies Sema<'CrmTemsilciKayitlari'>);
    }
    if (!olcut) return hata(400, 'olcut-gecersiz', 'Sayıyı listeden seçin.');
    // Geciken görevde ve aranmamış adayda en eski iş öncedir. Ötekilerde en yeni iş öncedir.
    const yon = olcut === 'geciken-gorev' || olcut === 'aranmamis-aday' ? 1 : -1;
    const kayitlar = isler(b, aralik)
      .filter((i) => i.temsilci === sorumlu && i.olcut === olcut)
      .sort((x, y) => yon * (x.tarih ?? '').localeCompare(y.tarih ?? ''));
    return yanit({
      donem: aralik,
      olcut,
      sorumlu: sahibi,
      toplam: kayitlar.length,
      kayitlar: kayitlar
        .slice(0, EN_COK_KAYIT)
        .map(({ kayit_turu, kayit_kodu, kayit_adi, metin, tarih }) => ({
          kayit_turu,
          kayit_kodu,
          kayit_adi,
          metin,
          tarih,
        })),
    } satisfies Sema<'CrmTemsilciKayitlari'>);
  }),
];
