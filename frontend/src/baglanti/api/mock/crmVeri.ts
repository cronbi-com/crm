/**
 * CRM örnek verisi. Bütün kişi, kurum, telefon ve e-posta uydurmadır.
 *
 * Kayıtlar elle yazılır. Sayıları, toplamları ve sıradaki işi işleyici hesaplar.
 * Günler `meta.bugun` (18 Kasım 2026 Çarşamba) gününe göre seçildi.
 */
import { CRM_KIPI } from '../../kip';
import type { PostaIletisi } from './crmBaglantiVeri';
import type { GrupBilgisi, Gruplar } from './durumGruplari';
import type { Proje, Sema } from './tipler';

export type KayitTuru = Sema<'CrmKayitTuru'>;

/** Örnek veride adayların ve fırsatların sahibi olan ortaklar. */
const A = 'istoc-cozum-05';
const B = 'istoc-cozum-03';
const C = 'istoc-cozum-01';

/** Şirketin kendi alanlarının ham değerleri. Anahtar, alanın sabit adıdır. */
export type OzelDegerler = Record<string, string | number | boolean>;

export type AdayKaydi = Omit<
  Sema<'CrmAday'>,
  | 'siradaki_is'
  | 'siradaki_is_tarihi'
  | 'siradaki_is_zamani'
  | 'siradaki_is_gecikme_gunu'
  | 'sahip_adi'
  | 'arama_telefonu'
  | 'ozel_alanlar'
  | 'kartvizitler'
  | keyof GrupBilgisi
> & {
  /** Kayda yazılan durum grupları. Yazılmamışsa gruplar genel durumdan bulunur. */
  gruplar?: Partial<Gruplar>;
  /** Şirketin kendi alanlarının değerleri. Alan tanımları `crmYonetimVeri.ts` dosyasındadır. */
  ozel: OzelDegerler;
};
export type FirsatKaydi = Pick<
  Sema<'CrmFirsat'>,
  | 'kod'
  | 'ad'
  | 'kurum_kodu'
  | 'kisi_kodu'
  | 'tutar'
  | 'asama'
  | 'beklenen_kapanis'
  | 'sahip_kodu'
  | 'kayit_tarihi'
  | 'ihtiyac'
  | 'kayip_nedeni'
  | 'surum'
> & { ozel?: OzelDegerler; /** Fırsata dönüşen aday. */ aday_kodu?: string };
export type KisiKaydi = Omit<
  Sema<'CrmKisi'>,
  | 'kurum_adi'
  | 'sehir'
  | 'ilce'
  | 'is_merkezi'
  | 'sahip_adi'
  | 'acik_firsat_sayisi'
  | 'surum'
  | 'ozel_alanlar'
  | 'form_degerleri'
  | 'arama_telefonu'
  | 'kartvizitler'
> & {
  sahip_kodu: string;
  surum?: string;
  ozel?: OzelDegerler;
};
export type KurumKaydi = Pick<
  Sema<'CrmKurum'>,
  'kod' | 'ad' | 'sektor' | 'sehir' | 'ilce' | 'is_merkezi'
> & {
  sahip_kodu: string;
  /** Bu kurumun bağlı olduğu üst kurum. */
  ust_kurum_kodu?: string | null;
  surum?: string;
  ozel?: OzelDegerler;
};
export type GorevKaydi = Omit<
  Sema<'CrmGorev'>,
  | 'zaman'
  | 'kayit_adi'
  | 'sorumlu_adi'
  | 'takvimde'
  | 'takvim_cumlesi'
  | 'ertelenebilir'
  | 'arama_telefonu'
> & {
  /**
   * Görevin tamamlandığı gün. Açık görevde boştur. Sözleşmede yoktur, yanıtta dönmez.
   * Görev hunisi "zamanında tamamlanan" adımını bu günle hesaplar.
   */
  tamamlanma_tarihi?: string | null;
  /** Görevi durum seçimi açtıysa doğrudur. Yeni durum seçilince bu görev kapanır. Yanıtta dönmez. */
  durum_gorevi?: boolean;
  /** Görevi açan kullanıcı. Müşteri desteği “Bugün” sayfasında kendi görevini böyle bulur. Yanıtta dönmez. */
  ekleyen?: string;
};
export type NotKaydi = {
  kod: string;
  kayit_turu: KayitTuru;
  kayit_kodu: string;
  metin: string;
  yazan_kodu: string;
  /** Notu yönetim ekibinden biri yazdıysa o kişinin adı ve e-postası. */
  personel_adi?: string;
  personel_eposta?: string;
  tarih: string;
  /** Notun saati. Örnek: `14:05`. */
  saat: string;
  /** Hiç düzeltilmeyen notta yoktur. O zaman sürüm 1 sayılır. */
  surum?: string;
};
export type HareketKaydi = {
  kod: string;
  kayit_turu: KayitTuru;
  kayit_kodu: string;
  tur: Sema<'CrmHareket'>['tur'];
  /** Görüşmede ne olduğu. */
  ozet?: string;
  /** Görüşme sonucuyla birlikte yazılan not. */
  not_metni?: string;
  /** Notun yazıldığı saat. Yalnız not taşıyan olayda vardır. */
  saat?: string;
  /** Olayı yapan ortağın kodu. */
  yapan_kodu: string;
  /** Olayı yönetim ekibinden biri yaptıysa o kişinin adı ve e-postası. */
  personel_adi?: string;
  personel_eposta?: string;
  /** Durum ve aşama olayında yeni adın kendisi. */
  ek?: string;
  /** Aşama olayı mı? Cümle buna göre kurulur. */
  asama?: boolean;
  /** Hızlı kayıtta verilen ziyaret ya da arama randevusu mu? */
  randevu?: boolean;
  /** Durum olayında grubun ve durumun kodu. Yanıtta dönmez. */
  grup?: string;
  sonuc?: string;
  /** Olay bağlı bir posta kutusundan düştüyse iletinin bilgisi. */
  posta?: PostaIletisi;
  /** CRM'den gönderilen e-postanın gönderim kodu. Cümle gönderimin sonucuna göre kurulur. */
  gonderim?: string;
  /** Teklifin kabul, ret ya da düzeltme kararı. */
  karar?: { teklif: string; durum: string; duzeltme?: boolean };
  tarih: string;
  /** Hiç düzeltilmeyen olayda yoktur. O zaman sürüm 1 sayılır. */
  surum?: string;
};

export const ASAMALAR: ReadonlyArray<
  Pick<Sema<'CrmAsama'>, 'kod' | 'ad' | 'sira' | 'acik' | 'olasilik'>
> = [
  { kod: 'gorusme', ad: 'Görüşme', sira: 1, acik: true, olasilik: 0.2 },
  { kod: 'teklif', ad: 'Teklif', sira: 2, acik: true, olasilik: 0.5 },
  { kod: 'pazarlik', ad: 'Pazarlık', sira: 3, acik: true, olasilik: 0.8 },
  { kod: 'kazanildi', ad: 'Kazanıldı', sira: 4, acik: false, olasilik: 1 },
  { kod: 'kaybedildi', ad: 'Kaybedildi', sira: 5, acik: false, olasilik: 0 },
];

export const ADAY_DURUM_ADLARI: Record<Sema<'CrmAdayDurumu'>, string> = {
  yeni: 'Yeni',
  gorusuluyor: 'Görüşülüyor',
  uygun: 'Uygun',
  kayip: 'Kayıp',
  donustu: 'Fırsata dönüştü',
};

export const KAYNAK_ADLARI: Record<Sema<'CrmAdayKaynagi'>, string> = {
  'web-formu': 'Web formu',
  tavsiye: 'Tavsiye',
  fuar: 'Fuar',
  telefon: 'Telefon',
  diger: CRM_KIPI ? 'Diğer ya da belirtilmemiş' : 'Diğer',
};

export const KAYIP_NEDENLERI: ReadonlyArray<{ kod: Sema<'CrmKayipNedeniKodu'>; ad: string }> = [
  { kod: 'fiyat', ad: 'Fiyat yüksek geldi' },
  { kod: 'rakip', ad: 'Rakibi seçti' },
  { kod: 'zamanlama', ad: 'Zamanı uygun değil' },
  { kod: 'ihtiyac-yok', ad: 'İhtiyacı kalmadı' },
  { kod: 'ulasilamadi', ad: 'Müşteriye ulaşılamadı' },
  { kod: 'diger', ad: 'Başka neden' },
];

const ADAY_IHTIYACLARI: Record<number, string> = {
  2: 'Mağazası için stok takibi istiyor.',
  3: 'İki mağazasını tek yerden yönetmek istiyor.',
  4: 'Servis randevularını takip etmek istiyor.',
};

const ADAY_OZEL_DEGERLERI: Record<number, Record<string, string | number>> = {
  2: { calisan_sayisi: 12, ilgilendigi_paket: 'magaza' },
  3: { calisan_sayisi: 30 },
};

const ISTOC = { sehir: 'İstanbul', ilce: 'Bağcılar', is_merkezi: 'İSTOÇ' };
const OSTIM = { sehir: 'Ankara', ilce: 'Yenimahalle', is_merkezi: 'OSTİM' };
const ADAY_BOLGELERI: Record<number, Pick<AdayKaydi, 'sehir' | 'ilce' | 'is_merkezi'>> = {
  1: ISTOC,
  2: ISTOC,
  4: OSTIM,
  5: ISTOC,
  8: { sehir: 'İstanbul', ilce: 'Şişli', is_merkezi: 'PERPA' },
};

function iletisimOrnegi(no: number, seri: string) {
  const sira = String(no).padStart(2, '0');
  const kod = no === 4 ? '212' : no === 5 ? '850' : '555';
  return {
    telefon: `+90 ${kod} 000 ${seri} ${sira}`,
    telefon_turu: no === 4 ? 'Sabit' : no === 5 ? 'Müşteri hizmetleri' : 'GSM',
    taraf: no === 1 ? 'Satıcı' : no === 2 ? 'Alıcı|Satıcı' : 'Alıcı',
    isletme_turu: no === 2 ? 'Toptancı' : null,
    eposta_turu: 'Kurumsal',
  };
}

function aday(
  no: number,
  ad: string,
  kurum_adi: string,
  kaynak: Sema<'CrmAdayKaynagi'>,
  durum: Sema<'CrmAdayDurumu'>,
  sahip_kodu: string,
  kayit_tarihi: string,
  son_temas_tarihi: string | null,
  telefonVar = true,
): AdayKaydi {
  const sira = String(no).padStart(2, '0');
  return {
    kod: `ADY-00${sira}`,
    ...iletisimOrnegi(no, '01'),
    ...(!telefonVar ? { telefon: null, telefon_turu: null } : {}),
    sektor: no === 1 ? 'Züccaciye' : null,
    unvan: no === 2 ? 'Satış müdürü' : null,
    ...(no === 10
      ? {
          gruplar: {
            arama: 'gorusuldu',
            ilgi: 'ilgileniyor',
            abonelik: 'denemede',
            konu: 'yeni-alici',
          },
        }
      : {}),
    ...(no === 6 ? { gruplar: { arama: 'gorusuldu', ilgi: 'istemiyor', neden: 'fiyat' } } : {}),
    etiket: 'Örnek liste',
    ad,
    kurum_adi,
    eposta: `aday${sira}@ornek.test`,
    kaynak,
    durum,
    sahip_kodu,
    kayit_tarihi,
    son_temas_tarihi,
    ihtiyac: ADAY_IHTIYACLARI[no] ?? null,
    ozel: ADAY_OZEL_DEGERLERI[no] ?? {},
    ...ADAY_BOLGELERI[no],
    surum: '1',
  };
}

export const ADAYLAR: readonly AdayKaydi[] = [
  aday(1, 'Ayşe Korkmaz', 'Korkmaz Züccaciye', 'web-formu', 'yeni', A, '2026-11-16', null),
  aday(
    2,
    'Mehmet Öztürk',
    'Öztürk Hırdavat',
    'tavsiye',
    'gorusuluyor',
    A,
    '2026-11-05',
    '2026-11-12',
  ),
  aday(3, 'Fatma Şahin', 'Şahin Ev Tekstili', 'fuar', 'uygun', A, '2026-10-28', '2026-11-14'),
  aday(4, 'Emre Çelik', 'Çelik Otomotiv', 'telefon', 'gorusuluyor', A, '2026-11-02', '2026-11-09'),
  aday(5, 'Gül Aydın', 'Aydın Oyuncak', 'web-formu', 'yeni', A, '2026-11-17', null),
  aday(6, 'Can Polat', 'Polat Elektrik', 'tavsiye', 'kayip', A, '2026-10-10', '2026-10-24'),
  aday(7, 'Nur Güneş', 'Güneş Bahçe', 'fuar', 'gorusuluyor', A, '2026-11-08', '2026-11-15', false),
  aday(8, 'Ozan Tekin', 'Tekin Matbaa', 'web-formu', 'yeni', B, '2026-11-15', null),
  aday(9, 'İpek Arslan', 'Arslan Çanta', 'tavsiye', 'gorusuluyor', B, '2026-11-04', '2026-11-11'),
  aday(10, 'Kaan Yavuz', 'Yavuz Boya', 'telefon', 'uygun', B, '2026-10-30', '2026-11-13'),
  aday(11, 'Seda Kılıç', 'Kılıç Cam', 'fuar', 'yeni', C, '2026-11-14', null),
  aday(
    12,
    'Barış Erdem',
    'Erdem Plastik',
    'web-formu',
    'gorusuluyor',
    C,
    '2026-11-06',
    '2026-11-10',
  ),
];

export const KURUMLAR: readonly KurumKaydi[] = [
  { kod: 'KRM-0001', ad: 'Akın Mobilya', sektor: 'Mobilya', sehir: 'Bursa', sahip_kodu: A },
  {
    kod: 'KRM-0002',
    ad: 'Demirtaş Lojistik',
    sektor: 'Lojistik',
    ...ISTOC,
    sahip_kodu: A,
  },
  { kod: 'KRM-0003', ad: 'Yıldız Tekstil', sektor: 'Tekstil', sehir: 'Denizli', sahip_kodu: A },
  { kod: 'KRM-0004', ad: 'Poyraz Gıda', sektor: 'Gıda', sehir: 'İzmir', sahip_kodu: A },
  { kod: 'KRM-0005', ad: 'Ege Ambalaj', sektor: 'Ambalaj', sehir: 'Manisa', sahip_kodu: B },
  {
    kod: 'KRM-0006',
    ad: 'Kardelen Kırtasiye',
    sektor: 'Kırtasiye',
    ...OSTIM,
    sahip_kodu: B,
  },
  { kod: 'KRM-0007', ad: 'Bozkurt Yapı', sektor: 'İnşaat', sehir: 'Konya', sahip_kodu: C },
  // Mükerrer örneği: aynı kurum iki adla kaydedilmiş.
  { kod: 'KRM-0009', ad: 'Ege Ambalaj A.Ş.', sektor: 'Ambalaj', sehir: 'Manisa', sahip_kodu: B },
  { kod: 'KRM-0008', ad: 'Deniz Kozmetik', sektor: 'Kozmetik', ...ISTOC, sahip_kodu: C },
];

function kisi(
  no: number,
  ad: string,
  unvan: string | null,
  kurum_kodu: string | null,
  sahip_kodu: string,
): KisiKaydi {
  const sira = String(no).padStart(2, '0');
  return {
    kod: `KSI-00${sira}`,
    ...iletisimOrnegi(no, '02'),
    sektor: no === 1 ? 'Mobilya' : null,
    ad,
    unvan,
    durum: 'Açık',
    etiket: 'Örnek liste',
    kurum_kodu,
    eposta: `kisi${sira}@ornek.test`,
    sahip_kodu,
  };
}

export const KISILER: readonly KisiKaydi[] = [
  kisi(1, 'Selin Akın', 'Satın alma müdürü', 'KRM-0001', A),
  kisi(2, 'Kerem Demirtaş', 'Genel müdür', 'KRM-0002', A),
  kisi(3, 'Elif Yıldız', 'İşletme sahibi', 'KRM-0003', A),
  kisi(4, 'Burak Poyraz', 'Operasyon müdürü', 'KRM-0004', A),
  kisi(5, 'Zeynep Kara', 'Muhasebe sorumlusu', 'KRM-0001', A),
  kisi(6, 'Onur Ege', 'Satış müdürü', 'KRM-0005', B),
  kisi(7, 'Derya Kardelen', 'İşletme sahibi', 'KRM-0006', B),
  kisi(8, 'Hakan Bozkurt', 'Proje müdürü', 'KRM-0007', C),
  kisi(9, 'Aslı Deniz', 'Pazarlama müdürü', 'KRM-0008', C),
  kisi(10, 'Tuna Aksoy', null, null, A),
  // Mükerrer örneği: aynı kişi iki kez kaydedilmiş. E-postası KSI-0006 ile aynıdır.
  { ...kisi(11, 'Onur Ege', 'Satış müdürü', 'KRM-0009', B), eposta: 'kisi06@ornek.test' },
];

const FIRSAT_IHTIYACLARI: Record<number, string> = {
  1: 'Üç mağaza için yıllık paket istiyor.',
  3: 'Mağaza ve depo için tek sistem istiyor.',
  4: 'Beş ek kullanıcı istiyor.',
  5: 'Ek depo için kullanıcı istiyordu.',
  7: 'Bütün şubeler için kurumsal paket istiyor.',
};

function firsat(
  no: number,
  ad: string,
  kurum_kodu: string,
  kisi_kodu: string | null,
  tutar: number,
  asama: Sema<'CrmAsamaKodu'>,
  beklenen_kapanis: string | null,
  sahip_kodu: string,
  kayit_tarihi: string,
): FirsatKaydi {
  return {
    kod: `FRS-00${String(no).padStart(2, '0')}`,
    ad,
    kurum_kodu,
    kisi_kodu,
    tutar,
    asama,
    beklenen_kapanis,
    sahip_kodu,
    kayit_tarihi,
    ihtiyac: FIRSAT_IHTIYACLARI[no] ?? null,
    kayip_nedeni: no === 5 ? 'fiyat' : null,
    surum: '1',
  };
}

export const FIRSATLAR: readonly FirsatKaydi[] = [
  firsat(
    1,
    'Akın Mobilya yıllık paket',
    'KRM-0001',
    'KSI-0001',
    96000,
    'teklif',
    '2026-11-30',
    A,
    '2026-10-20',
  ),
  firsat(
    2,
    'Demirtaş Lojistik başlangıç paketi',
    'KRM-0002',
    'KSI-0002',
    42000,
    'gorusme',
    '2026-12-15',
    A,
    '2026-11-03',
  ),
  firsat(
    3,
    'Yıldız Tekstil mağaza paketi',
    'KRM-0003',
    'KSI-0003',
    128500,
    'pazarlik',
    '2026-11-25',
    A,
    '2026-10-12',
  ),
  firsat(
    4,
    'Poyraz Gıda ek kullanıcı',
    'KRM-0004',
    'KSI-0004',
    18750.5,
    'kazanildi',
    '2026-11-10',
    A,
    '2026-10-05',
  ),
  firsat(
    5,
    'Akın Mobilya ek depo',
    'KRM-0001',
    'KSI-0005',
    31000,
    'kaybedildi',
    '2026-11-05',
    A,
    '2026-09-28',
  ),
  firsat(
    6,
    'Poyraz Gıda yıllık yenileme',
    'KRM-0004',
    'KSI-0004',
    64000,
    'gorusme',
    '2026-12-20',
    A,
    '2026-11-11',
  ),
  firsat(
    7,
    'Ege Ambalaj kurumsal paket',
    'KRM-0005',
    'KSI-0006',
    150000,
    'teklif',
    '2026-12-05',
    B,
    '2026-10-25',
  ),
  firsat(
    8,
    'Kardelen Kırtasiye başlangıç paketi',
    'KRM-0006',
    'KSI-0007',
    24000,
    'kazanildi',
    '2026-11-08',
    B,
    '2026-10-01',
  ),
  firsat(
    9,
    'Bozkurt Yapı şantiye paketi',
    'KRM-0007',
    'KSI-0008',
    88000,
    'pazarlik',
    '2026-11-28',
    C,
    '2026-10-15',
  ),
  firsat(
    10,
    'Deniz Kozmetik mağaza paketi',
    'KRM-0008',
    'KSI-0009',
    56000,
    'gorusme',
    null,
    C,
    '2026-11-09',
  ),
];

function gorev(
  no: number,
  kayit_turu: KayitTuru,
  kayit_kodu: string,
  baslik: string,
  bitis_tarihi: string,
  durum: Sema<'CrmGorev'>['durum'] = 'acik',
  tamamlanma_tarihi: string | null = null,
): GorevKaydi {
  return {
    kod: `GRV-00${String(no).padStart(2, '0')}`,
    baslik,
    bitis_tarihi,
    durum,
    kayit_turu,
    kayit_kodu,
    hatirlatma: true,
    surum: '1',
    tamamlanma_tarihi,
  };
}

export const GOREVLER: readonly GorevKaydi[] = [
  gorev(1, 'aday', 'ADY-0001', 'Adayı arayın.', '2026-11-18'),
  gorev(2, 'aday', 'ADY-0002', 'Fiyat listesini gönderin.', '2026-11-16'),
  gorev(3, 'aday', 'ADY-0003', 'Tanıtım toplantısını planlayın.', '2026-11-20'),
  gorev(4, 'aday', 'ADY-0004', 'Adayı yeniden arayın.', '2026-11-18'),
  gorev(5, 'aday', 'ADY-0005', 'Adayı arayın.', '2026-11-19'),
  gorev(
    6,
    'aday',
    'ADY-0002',
    'Tanışma görüşmesini yapın.',
    '2026-11-12',
    'tamamlandi',
    '2026-11-12',
  ),
  gorev(7, 'firsat', 'FRS-0001', 'Teklifin cevabını sorun.', '2026-11-17'),
  gorev(8, 'firsat', 'FRS-0003', 'Sözleşme taslağını gönderin.', '2026-11-18'),
  gorev(9, 'firsat', 'FRS-0002', 'İhtiyaç listesini çıkarın.', '2026-11-23'),
  gorev(10, 'firsat', 'FRS-0006', 'Yenileme teklifini hazırlayın.', '2026-11-27'),
  gorev(11, 'aday', 'ADY-0008', 'Adayı arayın.', '2026-11-18'),
  gorev(12, 'firsat', 'FRS-0007', 'Teklifi gönderin.', '2026-11-19'),
  gorev(13, 'firsat', 'FRS-0009', 'Fiyatı yeniden görüşün.', '2026-11-21'),
  gorev(14, 'aday', 'ADY-0011', 'Adayı arayın.', '2026-11-17'),
];

function not(
  no: number,
  kayit_turu: KayitTuru,
  kayit_kodu: string,
  metin: string,
  yazan_kodu: string,
  tarih: string,
  saat: string,
): NotKaydi {
  return {
    kod: `NOT-00${String(no).padStart(2, '0')}`,
    kayit_turu,
    kayit_kodu,
    metin,
    yazan_kodu,
    tarih,
    saat,
  };
}

export const NOTLAR: readonly NotKaydi[] = [
  not(1, 'aday', 'ADY-0002', 'İlk görüşmede fiyat listesi istedi.', A, '2026-11-12', '11:20'),
  not(2, 'aday', 'ADY-0002', 'Karar için ortağına danışacak.', A, '2026-11-13', '15:40'),
  not(3, 'aday', 'ADY-0003', 'Fuarda standımıza geldi. Ürünü beğendi.', A, '2026-10-28', '13:05'),
  not(4, 'firsat', 'FRS-0001', 'Teklifi e-postayla gönderdim.', A, '2026-11-10', '09:30'),
  not(
    5,
    'firsat',
    'FRS-0003',
    'İndirim istedi. Yıllık ödemede indirim önerdim.',
    A,
    '2026-11-15',
    '16:10',
  ),
  not(
    6,
    'kurum',
    'KRM-0001',
    'İki mağazası var. Üçüncü mağaza açılacak.',
    A,
    '2026-11-01',
    '14:25',
  ),
  not(7, 'kisi', 'KSI-0001', 'Sabah saatlerinde aranmak istiyor.', A, '2026-11-03', '09:15'),
  not(8, 'firsat', 'FRS-0007', 'Teklif için ürün listesi bekliyor.', B, '2026-11-12', '10:50'),
];

function hareket(
  no: number,
  kayit_turu: KayitTuru,
  kayit_kodu: string,
  tur: HareketKaydi['tur'],
  yapan_kodu: string,
  tarih: string,
  ek?: string,
  asama?: boolean,
): HareketKaydi {
  return {
    kod: `HRK-00${String(no).padStart(2, '0')}`,
    kayit_turu,
    kayit_kodu,
    tur,
    yapan_kodu,
    tarih,
    ...(ek ? { ek } : {}),
    ...(asama ? { asama } : {}),
  };
}

export const HAREKETLER: readonly HareketKaydi[] = [
  hareket(1, 'aday', 'ADY-0001', 'kayit', A, '2026-11-16'),
  hareket(2, 'aday', 'ADY-0002', 'kayit', A, '2026-11-05'),
  hareket(3, 'aday', 'ADY-0002', 'arama', A, '2026-11-12'),
  hareket(4, 'aday', 'ADY-0002', 'durum', A, '2026-11-12', 'Görüşülüyor'),
  hareket(5, 'aday', 'ADY-0003', 'kayit', A, '2026-10-28'),
  hareket(6, 'aday', 'ADY-0003', 'toplanti', A, '2026-11-14'),
  hareket(7, 'aday', 'ADY-0003', 'durum', A, '2026-11-14', 'Uygun'),
  hareket(8, 'aday', 'ADY-0004', 'kayit', A, '2026-11-02'),
  hareket(9, 'aday', 'ADY-0004', 'arama', A, '2026-11-09'),
  hareket(10, 'aday', 'ADY-0005', 'kayit', A, '2026-11-17'),
  hareket(11, 'aday', 'ADY-0006', 'kayit', A, '2026-10-10'),
  hareket(12, 'aday', 'ADY-0006', 'durum', A, '2026-10-24', 'Kayıp'),
  hareket(13, 'aday', 'ADY-0007', 'kayit', A, '2026-11-08'),
  hareket(14, 'aday', 'ADY-0007', 'eposta', A, '2026-11-15'),
  hareket(15, 'firsat', 'FRS-0001', 'kayit', A, '2026-10-20'),
  hareket(16, 'firsat', 'FRS-0001', 'durum', A, '2026-11-10', 'Teklif', true),
  hareket(17, 'firsat', 'FRS-0002', 'kayit', A, '2026-11-03'),
  hareket(18, 'firsat', 'FRS-0003', 'kayit', A, '2026-10-12'),
  hareket(19, 'firsat', 'FRS-0003', 'toplanti', A, '2026-11-15'),
  hareket(20, 'firsat', 'FRS-0003', 'durum', A, '2026-11-15', 'Pazarlık', true),
  hareket(21, 'firsat', 'FRS-0004', 'kayit', A, '2026-10-05'),
  hareket(22, 'firsat', 'FRS-0004', 'durum', A, '2026-11-10', 'Kazanıldı', true),
  hareket(23, 'firsat', 'FRS-0005', 'kayit', A, '2026-09-28'),
  hareket(24, 'firsat', 'FRS-0005', 'durum', A, '2026-11-05', 'Kaybedildi', true),
  hareket(25, 'firsat', 'FRS-0006', 'kayit', A, '2026-11-11'),
  hareket(26, 'aday', 'ADY-0008', 'kayit', B, '2026-11-15'),
  hareket(27, 'firsat', 'FRS-0007', 'kayit', B, '2026-10-25'),
  hareket(28, 'firsat', 'FRS-0009', 'kayit', C, '2026-10-15'),
];

/**
 * Kişilerle bu hafta yapılan görüşmeler. Kişi listesinin zaman çizelgesi bunları sayar.
 * Bu satırlar denetim kaydının başlangıcına eklenmez.
 */
export const KISI_GORUSMELERI: readonly HareketKaydi[] = [
  hareket(29, 'kisi', 'KSI-0001', 'arama', A, '2026-11-16'),
  hareket(30, 'kisi', 'KSI-0001', 'eposta', A, '2026-11-16'),
  hareket(31, 'kisi', 'KSI-0001', 'toplanti', A, '2026-11-18'),
  hareket(32, 'kisi', 'KSI-0003', 'ziyaret', A, '2026-11-17'),
  hareket(33, 'kisi', 'KSI-0006', 'arama', B, '2026-11-17'),
];

export type ZamanKaydi = {
  kayit_turu: KayitTuru;
  kayit_kodu: string;
  tarih: string;
  dakika: number;
};

/** Kayıtlara harcanan süreler. Süreyi kaydın sahibi girmiştir. */
export const ZAMAN_KAYITLARI: readonly ZamanKaydi[] = [
  { kayit_turu: 'firsat', kayit_kodu: 'FRS-0001', tarih: '2026-11-10', dakika: 60 },
  { kayit_turu: 'firsat', kayit_kodu: 'FRS-0003', tarih: '2026-11-12', dakika: 120 },
  { kayit_turu: 'firsat', kayit_kodu: 'FRS-0001', tarih: '2026-11-16', dakika: 45 },
  { kayit_turu: 'firsat', kayit_kodu: 'FRS-0001', tarih: '2026-11-17', dakika: 30 },
  { kayit_turu: 'firsat', kayit_kodu: 'FRS-0003', tarih: '2026-11-16', dakika: 60 },
  { kayit_turu: 'firsat', kayit_kodu: 'FRS-0003', tarih: '2026-11-17', dakika: 90 },
  { kayit_turu: 'firsat', kayit_kodu: 'FRS-0003', tarih: '2026-11-18', dakika: 45 },
  { kayit_turu: 'aday', kayit_kodu: 'ADY-0002', tarih: '2026-11-16', dakika: 20 },
  { kayit_turu: 'aday', kayit_kodu: 'ADY-0004', tarih: '2026-11-18', dakika: 15 },
  { kayit_turu: 'firsat', kayit_kodu: 'FRS-0007', tarih: '2026-11-16', dakika: 50 },
];

/** Ürünün saklanan alanları. Cümleyi ve form değerlerini işleyici kurar. */
export type UrunKaydi = Pick<
  Sema<'CrmUrun'>,
  'kod' | 'ad' | 'birim_fiyat' | 'kdv_orani' | 'ozellikler' | 'etkin' | 'surum'
>;

function urun(no: number, ad: string, birim_fiyat: number, ozellikler: string[] = []): UrunKaydi {
  return {
    kod: `URN-000${no}`,
    ad,
    birim_fiyat,
    kdv_orani: 0.2,
    ozellikler,
    etkin: true,
    surum: '1',
  };
}

/** Segika "Otomasyon" paketinin özellikleri. Kaynak: işletme sahibinin paket listesi. */
const OTOMASYON_OZELLIKLERI = [
  'SGK araçları',
  'SGK sağlık raporu otomatik onaylama',
  'SGK iş kazası takibi',
  'İŞKUR işgücü çizelgesi otomatik bildirimi',
  'MYK takip ve analizi',
  'Entegrasyon',
  'İK araçları',
  'Otomatik Emniyet ve Jandarma kimlik bildirimi',
  'Toplu işlem',
];
const TESVIK_OZELLIKLERI = ['SGK teşvik hesaplama'];

/**
 * Ürün kataloğu. Her projenin kataloğu ayrıdır. Kullanıcı yalnız kendi projesinin ürünlerini görür.
 * Fiyatlar Türk lirasıdır ve KDV hariçtir. Bütün fiyatlar örnek değerdir.
 * Segika'nın üç ürünü Segika paketleridir. Paketlerin özellikleri işletme sahibinin listesinden gelir.
 * Ürün kodu bütün projelerde tektir. Bir kod iki projede birden olmaz.
 */
export const PROJE_URUNLERI: Record<Proje, readonly UrunKaydi[]> = {
  istoc: [
    urun(1, 'Başlangıç paketi (yıllık)', 24000),
    urun(2, 'Mağaza paketi (yıllık)', 48000),
    urun(3, 'Kurumsal paket (yıllık)', 96000),
    urun(4, 'Ek kullanıcı (yıllık)', 3600),
    urun(5, 'Kurulum ve eğitim', 7500),
  ],
  segika: [
    urun(6, 'Teşvik', 30000, TESVIK_OZELLIKLERI),
    urun(7, 'Otomasyon', 60000, OTOMASYON_OZELLIKLERI),
    urun(8, 'Teşvik + Otomasyon', 80000, [...TESVIK_OZELLIKLERI, ...OTOMASYON_OZELLIKLERI]),
  ],
  // Üçüncü örnek projenin kataloğu boştur.
  canli: [],
};

/** Kur tablosu: bir birimin Türk lirası karşılığı. */
export type KurTablosu = Record<Sema<'CrmParaBirimi'>, number>;

/**
 * Örnek kurlar. Her projenin kur tablosu ayrıdır. Teklif kendi projesinin kuruyla çevrilir.
 * Gerçek sunucu kuru kendi kaynağından alır.
 */
export const PROJE_KURLARI: Record<Proje, KurTablosu> = {
  istoc: { TRY: 1, USD: 40, EUR: 44 },
  segika: { TRY: 1, USD: 42, EUR: 48 },
  canli: { TRY: 1, USD: 41, EUR: 45 },
};

/**
 * Teklifin kalemi. Ürünün adı, fiyatı, KDV oranı ve özellikleri teklif kaydedilirken kaleme
 * kopyalanır. Böylece ürün sonradan değişirse kayıtlı teklif değişmez.
 * Başlangıç verisindeki kalemlerde kopya yoktur. Depo kurulurken kopya eklenir.
 */
export type TeklifKalemiKaydi = {
  urun_kodu: string;
  miktar: number;
  iskonto_orani: number;
  urun_adi?: string;
  birim_fiyat?: number;
  kdv_orani?: number;
  ozellikler?: string[];
  /** Fiyatın neyi kapsadığını söyleyen kısa metin. */
  kapsam?: string | null;
};

/** Kaleme ürünün o günkü bilgilerini kopyalar. */
export function kalemiSabitle(
  kalem: TeklifKalemiKaydi,
  urunKaydi: UrunKaydi | undefined,
): TeklifKalemiKaydi {
  return {
    ...kalem,
    urun_adi: kalem.urun_adi ?? urunKaydi?.ad ?? kalem.urun_kodu,
    birim_fiyat: kalem.birim_fiyat ?? urunKaydi?.birim_fiyat ?? 0,
    kdv_orani: kalem.kdv_orani ?? urunKaydi?.kdv_orani ?? 0,
    ozellikler: [...(kalem.ozellikler ?? urunKaydi?.ozellikler ?? [])],
  };
}
export type TeklifKaydi = Pick<
  Sema<'CrmTeklif'>,
  | 'kod'
  | 'firsat_kodu'
  | 'durum'
  | 'para_birimi'
  | 'olusturma_tarihi'
  | 'gecerlilik_tarihi'
  | 'surum'
> & {
  kalemler: TeklifKalemiKaydi[];
  /** Teklif kopyaysa kaynağının kodu. */
  kaynak_teklif?: string | null;
  /** Boşsa kalemler toplanır. `secenek` her kalemi ayrı paket yapar. */
  sunum?: Sema<'CrmTeklifSunumu'>;
  secilen_paket?: number | null;
  kapak_yazisi?: string | null;
  kosullar?: string | null;
  /** Teklif kabul edilince o günkü belge ve gün yazılır. Karar değişirse ikisi de silinir. */
  kabul_belgesi?: string | null;
  kabul_tarihi?: string | null;
};

export const TEKLIFLER: readonly TeklifKaydi[] = [
  {
    kod: 'TKL-0001',
    firsat_kodu: 'FRS-0001',
    durum: 'gonderildi',
    para_birimi: 'TRY',
    olusturma_tarihi: '2026-11-10',
    gecerlilik_tarihi: '2026-11-30',
    kalemler: [{ urun_kodu: 'URN-0002', miktar: 2, iskonto_orani: 0 }],
    surum: '1',
  },
  {
    kod: 'TKL-0002',
    firsat_kodu: 'FRS-0007',
    durum: 'taslak',
    para_birimi: 'TRY',
    olusturma_tarihi: '2026-11-12',
    gecerlilik_tarihi: null,
    kalemler: [{ urun_kodu: 'URN-0003', miktar: 1, iskonto_orani: 0 }],
    surum: '1',
  },
];

/**
 * Teklifin müşteriyle paylaşılan web bağlantısı. Belge, bağlantı oluşturulurken hazırlanır ve saklanır.
 * Gerçek sunucu belirtecin kendisini saklamaz, özetini saklar.
 */
export type TeklifBaglantisiKaydi = {
  belirtec: string;
  teklif_kodu: string;
  olusturma_tarihi: string;
  /** Bağlantının çalıştığı son gün. */
  bitis_tarihi: string;
  iptal: boolean;
  belge_html: string;
  /** Belgenin üretildiği teklifin içerik izi. İz tutmazsa müşteri belgeyi görmez. */
  teklif_izi?: string;
  /** Müşterinin sayfayı ilk açtığı gün. */
  ilk_acilma?: string;
  /** Müşterinin onay günü. */
  onay_gunu?: string;
};

/** Arka planda süren dosya aktarımı. İş bitince `govde` boşalır. */
export interface AktarimKaydi {
  kod: string;
  /** İşi başlatan kullanıcı. İşi yalnız o görür. */
  sahibi: string;
  liste: Sema<'CrmIceAktarmaListesi'>;
  dosya_adi: string;
  durum: Sema<'CrmIceAktarmaIsi'>['durum'];
  toplam: number;
  islenen: number;
  eklenen: number;
  mukerrer: number;
  hatali: number;
  sorunlar: Sema<'CrmIceAktarmaIsi'>['sorunlar'];
  baslangic: string;
  govde: Record<string, unknown>;
}
