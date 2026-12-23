/**
 * Büyük örnek veri. Yalnız test isteyince üretilir. Uygulamanın örnek verisi değişmez.
 *
 * - Birim testi `buyukVeriEkle` işlevini çağırır.
 * - Tarayıcı testi sayfa açılmadan önce `sp-ornek-buyuk-veri` anahtarına aday sayısını yazar.
 *   Öteki listelerin sayısı aday sayısına göre seçilir.
 *
 * Üretim rastgele değildir. Aynı sayı her seferinde aynı kayıtları verir.
 * Kayıtlar oturumdaki projenin ortaklarına yazılır. Başka projenin kullanıcısı bu kayıtları görmez.
 */
import { crmDeposu } from './crm';
import type { AdayKaydi, FirsatKaydi, GorevKaydi, KisiKaydi, KurumKaydi } from './crmVeri';
import { ornekProje } from './oturumDurumu';
import type { Sema } from './tipler';
import { meta, ortakHaritasi } from './veri';

export const BUYUK_VERI_ANAHTARI = 'sp-ornek-buyuk-veri';
/** Kod dört hanelidir. Bir listede bundan çok kayıt olamaz. */
const EN_BUYUK_KOD = 9999;

export interface BuyukVeriSayilari {
  aday?: number;
  kisi?: number;
  kurum?: number;
  gorev?: number;
  firsat?: number;
}

const ADLAR = [
  'Ahmet',
  'Aylin',
  'Berk',
  'Buse',
  'Cem',
  'Ceren',
  'Deniz',
  'Ebru',
  'Emir',
  'Esra',
  'Furkan',
  'Gamze',
  'Gökhan',
  'Hande',
  'İlker',
  'İrem',
  'Kemal',
  'Lale',
  'Mert',
  'Melis',
  'Nazlı',
  'Okan',
  'Özge',
  'Pelin',
  'Rıza',
  'Sevgi',
  'Sinan',
  'Tülay',
  'Umut',
  'Yasemin',
] as const;
const SOYADLAR = [
  'Acar',
  'Altın',
  'Bayram',
  'Bulut',
  'Çakır',
  'Çetin',
  'Doğan',
  'Duman',
  'Erkan',
  'Güler',
  'Işık',
  'Karaca',
  'Koç',
  'Kurt',
  'Özkan',
  'Sarı',
  'Soylu',
  'Taş',
  'Turan',
  'Uçar',
  'Uysal',
  'Ünal',
  'Yalçın',
  'Yaman',
  'Yıldırım',
  'Yücel',
  'Zengin',
] as const;
const SEKTORLER = [
  'Tekstil',
  'Gıda',
  'Mobilya',
  'Ambalaj',
  'Kırtasiye',
  'Elektrik',
  'Yapı',
  'Kozmetik',
  'Oyuncak',
  'Hırdavat',
  'Züccaciye',
] as const;
const SEHIRLER = ['İstanbul', 'Ankara', 'İzmir', 'Bursa', 'Konya', 'Adana', 'Kayseri'] as const;
const UNVANLAR = ['Satın alma müdürü', 'Genel müdür', 'İşletme sahibi', null] as const;
const KAYNAKLAR: readonly Sema<'CrmAdayKaynagi'>[] = ['web-formu', 'tavsiye', 'fuar', 'telefon'];
const ADAY_DURUMLARI: readonly Sema<'CrmAdayDurumu'>[] = [
  'yeni',
  'gorusuluyor',
  'yeni',
  'uygun',
  'gorusuluyor',
  'kayip',
];
const ASAMALAR: readonly Sema<'CrmAsamaKodu'>[] = [
  'gorusme',
  'teklif',
  'gorusme',
  'pazarlik',
  'kazanildi',
  'teklif',
  'kaybedildi',
];
const GOREV_BASLIKLARI = [
  'Müşteriyi arayın.',
  'Fiyat listesini gönderin.',
  'Tanıtım toplantısını planlayın.',
  'Teklifi hazırlayın.',
  'Sözleşmeyi gönderin.',
] as const;

const sec = <T>(liste: readonly T[], sira: number): T => liste[sira % liste.length] as T;
const dortHane = (no: number) => String(no).padStart(4, '0');

/** Bugünden `gun` gün sonrası. Eksi değer geçmiş gündür. */
function gunEkle(gun: number): string {
  const tarih = new Date(`${meta.bugun}T00:00:00Z`);
  tarih.setUTCDate(tarih.getUTCDate() + gun);
  return tarih.toISOString().slice(0, 10);
}

/** Kullanılmayan kodları sırayla verir. Kod listede varsa atlanır. */
function kodUretici(onek: string, kullanilan: readonly string[]): () => string {
  const dolu = new Set(kullanilan);
  let no = 100;
  return () => {
    do no += 1;
    while (dolu.has(`${onek}-${dortHane(no)}`));
    if (no > EN_BUYUK_KOD) throw new Error(`Büyük örnek veri: ${onek} kodları tükendi.`);
    return `${onek}-${dortHane(no)}`;
  };
}

/** Projenin örnek ortakları. İlk ortak, "ortak" rolünde görünen ortaktır. */
function sahipler(proje: string): string[] {
  const bilinen = ['05', '03', '01']
    .map((no) => `${proje}-cozum-${no}`)
    .filter((kod) => ortakHaritasi.has(kod));
  return bilinen.length > 0 ? bilinen : [`${proje}-cozum-05`];
}

/**
 * Depoya istenen sayıda kayıt ekler. Kayıtlar oturumdaki projeye yazılır.
 * Görevler üretilen adaylara ve fırsatlara bağlanır. Fırsatlar üretilen kurumlara bağlanır.
 */
export function buyukVeriEkle(sayilar: BuyukVeriSayilari): void {
  const depo = crmDeposu();
  const ortaklar = sahipler(ornekProje());

  const kurumKodu = kodUretici(
    'KRM',
    depo.kurumlar.map((k) => k.kod),
  );
  const kurumlar: KurumKaydi[] = [];
  for (let i = 0; i < (sayilar.kurum ?? 0); i += 1) {
    const sektor = sec(SEKTORLER, i);
    kurumlar.push({
      kod: kurumKodu(),
      ad: `${sec(SOYADLAR, i * 5)} ${sektor} ${i + 1}`,
      sektor,
      sehir: sec(SEHIRLER, i * 3),
      sahip_kodu: sec(ortaklar, i),
    });
  }

  const kisiKodu = kodUretici(
    'KSI',
    depo.kisiler.map((k) => k.kod),
  );
  const kisiler: KisiKaydi[] = [];
  for (let i = 0; i < (sayilar.kisi ?? 0); i += 1) {
    // Kişi kendi ortağının kurumuna bağlanır. Böylece ortak kurumun adını görür.
    const sahip = sec(ortaklar, i);
    const kurum = i % 6 === 5 ? undefined : kurumlar.filter((k) => k.sahip_kodu === sahip)[i % 17];
    kisiler.push({
      kod: kisiKodu(),
      ad: `${sec(ADLAR, i)} ${sec(ADLAR, i * 7 + 3)} ${sec(SOYADLAR, i * 11)}`,
      unvan: sec(UNVANLAR, i),
      kurum_kodu: kurum?.kod ?? null,
      telefon: `+90 555 2${dortHane(i).slice(0, 2)} ${dortHane(i).slice(2)} 02`,
      eposta: `buyuk-kisi-${dortHane(i + 1)}@ornek.test`,
      sahip_kodu: sahip,
    });
  }

  const adayKodu = kodUretici(
    'ADY',
    depo.adaylar.map((a) => a.kod),
  );
  const adaylar: AdayKaydi[] = [];
  for (let i = 0; i < (sayilar.aday ?? 0); i += 1) {
    const soyad = sec(SOYADLAR, i * 11);
    adaylar.push({
      kod: adayKodu(),
      ad: `${sec(ADLAR, i)} ${sec(ADLAR, i * 7 + 3)} ${soyad}`,
      kurum_adi: `${soyad} ${sec(SEKTORLER, i)} ${i + 1}`,
      telefon:
        i % 9 === 8 ? null : `+90 555 1${dortHane(i).slice(0, 2)} ${dortHane(i).slice(2)} 01`,
      eposta: `buyuk-aday-${dortHane(i + 1)}@ornek.test`,
      kaynak: sec(KAYNAKLAR, i),
      durum: sec(ADAY_DURUMLARI, i),
      sahip_kodu: sec(ortaklar, i),
      kayit_tarihi: gunEkle(-((i % 45) + 1)),
      son_temas_tarihi: i % 3 === 0 ? null : gunEkle(-(i % 20)),
      ihtiyac: null,
      ozel: {},
      surum: '1',
    });
  }

  const firsatKodu = kodUretici(
    'FRS',
    depo.firsatlar.map((f) => f.kod),
  );
  const firsatlar: FirsatKaydi[] = [];
  for (let i = 0; i < (kurumlar.length > 0 ? (sayilar.firsat ?? 0) : 0); i += 1) {
    const kurum = sec(kurumlar, i * 3);
    const asama = sec(ASAMALAR, i);
    firsatlar.push({
      kod: firsatKodu(),
      ad: `${kurum.ad} ${i % 2 === 0 ? 'yıllık paket' : 'ek kullanıcı'}`,
      kurum_kodu: kurum.kod,
      kisi_kodu: null,
      tutar: 12000 + (i % 40) * 3500,
      asama,
      beklenen_kapanis: i % 5 === 4 ? null : gunEkle((i % 60) + 3),
      sahip_kodu: kurum.sahip_kodu,
      kayit_tarihi: gunEkle(-((i % 50) + 2)),
      ihtiyac: null,
      kayip_nedeni: asama === 'kaybedildi' ? 'fiyat' : null,
      surum: '1',
    });
  }

  const gorevKodu = kodUretici(
    'GRV',
    depo.gorevler.map((g) => g.kod),
  );
  const gorevler: GorevKaydi[] = [];
  const baglanacak = adaylar.length + firsatlar.length;
  for (let i = 0; i < (baglanacak > 0 ? (sayilar.gorev ?? 0) : 0); i += 1) {
    // Görevlerin çoğu adaya, kalanı fırsata bağlanır.
    const firsataMi = firsatlar.length > 0 && (adaylar.length === 0 || i % 4 === 3);
    const tamam = i % 5 === 4;
    const gun = (i % 50) - 12;
    gorevler.push({
      kod: gorevKodu(),
      baslik: sec(GOREV_BASLIKLARI, i),
      bitis_tarihi: gunEkle(gun),
      durum: tamam ? 'tamamlandi' : 'acik',
      kayit_turu: firsataMi ? 'firsat' : 'aday',
      kayit_kodu: firsataMi ? sec(firsatlar, i * 7).kod : sec(adaylar, i * 13).kod,
      hatirlatma: false,
      surum: '1',
      tamamlanma_tarihi: tamam ? gunEkle(Math.min(gun, 0)) : null,
    });
  }

  depo.kurumlar.push(...kurumlar);
  depo.kisiler.push(...kisiler);
  depo.adaylar.push(...adaylar);
  depo.firsatlar.push(...firsatlar);
  depo.gorevler.push(...gorevler);
}

/** Aday sayısından öteki listelerin sayısını seçer. Oranlar gerçek bir kurulumdan alındı. */
export function buyukVeriSayilari(aday: number): Required<BuyukVeriSayilari> {
  return {
    aday,
    kisi: Math.round(aday * 0.42),
    kurum: Math.round(aday * 0.31),
    gorev: Math.round(aday * 0.175),
    firsat: Math.round(aday * 0.17),
  };
}

/**
 * Tarayıcı testi için: anahtarda geçerli bir sayı varsa büyük örnek veriyi ekler.
 * Anahtar yoksa hiçbir şey üretilmez. Örnek API başlarken bir kez çağrılır.
 */
export function tarayicidaBuyukVeriEkle(): void {
  let deger: string | null = null;
  try {
    deger = window.localStorage.getItem(BUYUK_VERI_ANAHTARI);
  } catch {
    // Depo kapalıysa büyük veri üretilmez.
  }
  const aday = deger !== null && /^\d{1,4}$/.test(deger) ? Number(deger) : 0;
  if (aday > 0) buyukVeriEkle(buyukVeriSayilari(aday));
}
