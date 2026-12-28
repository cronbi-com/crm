/**
 * Destek taleplerinin örnek verisi. Bütün kişi, konu ve e-posta uydurmadır.
 *
 * Bu dosya yalnız tipleri ve başlangıç verisini tutar. Kuralları `crmDestek.ts` uygular.
 * Örnek sunucunun "şimdi" anı 18 Kasım 2026 Çarşamba günü saat 10:00'dır.
 */
import type { Proje, Sema } from './tipler';

type Talep = Sema<'CrmTalep'>;

export type TalepKaydi = Pick<
  Talep,
  | 'kod'
  | 'konu'
  | 'durum'
  | 'oncelik'
  | 'kategori'
  | 'tur_adi'
  | 'musteri_adi'
  | 'musteri_eposta'
  | 'kisi_kodu'
  | 'kurum_kodu'
  | 'firsat_kodu'
  | 'aday_kodu'
  | 'sorumlu_kodu'
  | 'takim_adi'
  | 'acilis_zamani'
  | 'surum'
> & {
  /** Talebin çözüldüğü an. Çözülmediyse boştur. Rapor bu anı kullanır. */
  cozum_zamani: string | null;
};

export type TalepMesajiKaydi = Pick<Sema<'CrmTalepMesaji'>, 'kod' | 'tur' | 'zaman' | 'metin'> & {
  talep_kodu: string;
  yazan_adi: string;
  /** Yazan kullanıcı: ortağın kodu ya da `personel:` önekiyle e-posta. Müşteride ve sistemde boştur. */
  yazan: string | null;
  /** Yanıtla giden dosyaların adları. */
  ekler?: string[];
};

export type HazirYanitKaydi = Sema<'CrmHazirYanit'>;

/** Örnek sunucunun "şimdi" anı. Çözüm süresi bu ana göre hesaplanır. */
export const SIMDI = '2026-11-18T10:00:00+03:00';

const A = 'istoc-cozum-05';
const B = 'istoc-cozum-03';
const zaman = (gun: number, saat: string) =>
  `2026-11-${String(gun).padStart(2, '0')}T${saat}:00+03:00`;

type Baglar = Partial<
  Pick<TalepKaydi, 'kisi_kodu' | 'kurum_kodu' | 'firsat_kodu' | 'aday_kodu' | 'cozum_zamani'>
>;

function talep(
  no: number,
  konu: string,
  kategori: TalepKaydi['kategori'],
  oncelik: TalepKaydi['oncelik'],
  durum: TalepKaydi['durum'],
  musteri: [ad: string, eposta: string | null],
  sorumlu_kodu: string | null,
  acilis_zamani: string,
  baglar: Baglar = {},
): TalepKaydi {
  return {
    kod: `TLP-${String(no).padStart(4, '0')}`,
    konu,
    durum,
    oncelik,
    kategori,
    tur_adi: kategori === 'satis-oncesi' ? 'Soru' : 'Sorun',
    musteri_adi: musteri[0],
    musteri_eposta: musteri[1],
    kisi_kodu: null,
    kurum_kodu: null,
    firsat_kodu: null,
    aday_kodu: null,
    cozum_zamani: null,
    ...baglar,
    sorumlu_kodu,
    takim_adi: kategori === 'satis-oncesi' ? 'Satış' : 'Teknik destek',
    acilis_zamani,
    surum: '1',
  };
}

const SELIN: [string, string] = ['Selin Akın', 'kisi01@ornek.test'];

export const TALEPLER: readonly TalepKaydi[] = [
  talep(
    1,
    'Fatura ekranı açılmıyor',
    'satis-sonrasi',
    'yuksek',
    'acik',
    SELIN,
    A,
    zaman(18, '08:30'),
    {
      kisi_kodu: 'KSI-0001',
      kurum_kodu: 'KRM-0001',
    },
  ),
  talep(
    2,
    'Yıllık paket fiyatı',
    'satis-oncesi',
    'orta',
    'yanitlandi',
    SELIN,
    A,
    zaman(17, '11:30'),
    {
      kisi_kodu: 'KSI-0001',
      kurum_kodu: 'KRM-0001',
      firsat_kodu: 'FRS-0001',
    },
  ),
  talep(
    3,
    'Stok sayımı yanlış çıkıyor',
    'satis-sonrasi',
    'acil',
    'acik',
    ['Akın Mobilya deposu', null],
    null,
    zaman(18, '05:00'),
    { kurum_kodu: 'KRM-0001' },
  ),
  talep(
    4,
    'Deneme hesabı istiyor',
    'satis-oncesi',
    'dusuk',
    'beklemede',
    ['Mehmet Öztürk', 'aday02@ornek.test'],
    A,
    zaman(16, '10:00'),
    { aday_kodu: 'ADY-0002' },
  ),
  talep(
    5,
    'Yazıcı ayarı yapılamıyor',
    'satis-sonrasi',
    'orta',
    'cozuldu',
    SELIN,
    A,
    zaman(14, '09:00'),
    {
      kisi_kodu: 'KSI-0001',
      cozum_zamani: zaman(14, '15:00'),
    },
  ),
  talep(
    6,
    'Yeni kullanıcı nasıl eklenir?',
    'satis-sonrasi',
    'dusuk',
    'kapali',
    ['Zeynep Kara', 'kisi05@ornek.test'],
    A,
    zaman(10, '09:00'),
    { kurum_kodu: 'KRM-0001', cozum_zamani: zaman(13, '16:00') },
  ),
  talep(
    7,
    'Paketleri karşılaştırmak istiyor',
    'satis-oncesi',
    'orta',
    'acik',
    ['Ozan Tekin', 'aday08@ornek.test'],
    B,
    zaman(18, '09:00'),
    { aday_kodu: 'ADY-0008' },
  ),
  talep(
    8,
    'Etiket basılmıyor',
    'satis-sonrasi',
    'yuksek',
    'yanitlandi',
    ['Onur Ege', 'kisi06@ornek.test'],
    B,
    zaman(18, '07:00'),
    { kurum_kodu: 'KRM-0005' },
  ),
  talep(
    9,
    'Tanıtım toplantısı istiyor',
    'satis-oncesi',
    'orta',
    'acik',
    ['Ayşe Korkmaz', 'aday01@ornek.test'],
    'personel:operasyon@ornek.test',
    zaman(18, '09:30'),
  ),
  talep(
    10,
    'Fiyat listesi soruyor',
    'satis-oncesi',
    'dusuk',
    'acik',
    ['Hakan Tunç', 'hakan@ornek.test'],
    null,
    zaman(17, '14:00'),
  ),
];

let mesajNo = 0;
function mesaj(
  talepNo: number,
  tur: TalepMesajiKaydi['tur'],
  yazan: [ad: string, kimlik: string | null],
  zamani: string,
  metin: string,
): TalepMesajiKaydi {
  mesajNo += 1;
  return {
    kod: `MSJ-${String(mesajNo).padStart(4, '0')}`,
    talep_kodu: `TLP-${String(talepNo).padStart(4, '0')}`,
    tur,
    yazan_adi: yazan[0],
    yazan: yazan[1],
    zaman: zamani,
    metin,
  };
}

const SEDA: [string, string] = ['Seda Özdemir', A];
const SIBEL: [string, string] = ['Sibel Şahin', B];
const musteri = (ad: string): [string, null] => [ad, null];

export const TALEP_MESAJLARI: readonly TalepMesajiKaydi[] = [
  mesaj(
    1,
    'musteri',
    musteri('Selin Akın'),
    zaman(18, '08:30'),
    'Fatura ekranı bu sabah açılmıyor. Ekran beyaz kalıyor.',
  ),
  mesaj(
    2,
    'musteri',
    musteri('Selin Akın'),
    zaman(17, '11:30'),
    'Yıllık paketin fiyatını öğrenmek istiyorum.',
  ),
  mesaj(
    2,
    'yanit',
    SEDA,
    zaman(17, '16:00'),
    'Merhaba Selin Hanım, fiyat teklifini e-postayla gönderdim.',
  ),
  mesaj(
    3,
    'musteri',
    musteri('Akın Mobilya deposu'),
    zaman(18, '05:00'),
    'Stok sayımı gerçek sayıyla tutmuyor. Sevkiyat durdu.',
  ),
  mesaj(
    4,
    'musteri',
    musteri('Mehmet Öztürk'),
    zaman(16, '10:00'),
    'Programı denemek için bir hesap istiyorum.',
  ),
  mesaj(
    4,
    'yanit',
    SEDA,
    zaman(16, '11:00'),
    'Merhaba, deneme hesabı için vergi numaranızı yazar mısınız?',
  ),
  mesaj(4, 'olay', SEDA, zaman(16, '11:05'), 'Seda Özdemir durumu “Beklemede” yaptı.'),
  mesaj(
    5,
    'musteri',
    musteri('Selin Akın'),
    zaman(14, '09:00'),
    'Yeni yazıcıyı programa tanıtamadım.',
  ),
  mesaj(
    5,
    'yanit',
    SEDA,
    zaman(14, '11:30'),
    'Yazıcı ayarını uzaktan yaptım. Deneme çıktısı alabilirsiniz.',
  ),
  mesaj(5, 'olay', SEDA, zaman(14, '15:00'), 'Seda Özdemir durumu “Çözüldü” yaptı.'),
  mesaj(
    6,
    'musteri',
    musteri('Zeynep Kara'),
    zaman(10, '09:00'),
    'Muhasebe için yeni bir kullanıcı eklemek istiyoruz.',
  ),
  mesaj(
    6,
    'yanit',
    SEDA,
    zaman(10, '12:00'),
    'Kullanıcıyı ekledim. Giriş bilgisi e-postanıza geldi.',
  ),
  mesaj(6, 'ic-not', SEDA, zaman(10, '12:10'), 'Müşteri ek kullanıcı ücretini kabul etti.'),
  mesaj(6, 'olay', SEDA, zaman(13, '16:00'), 'Seda Özdemir durumu “Kapalı” yaptı.'),
  mesaj(
    7,
    'musteri',
    musteri('Ozan Tekin'),
    zaman(18, '09:00'),
    'Başlangıç ve mağaza paketinin farkı nedir?',
  ),
  mesaj(8, 'musteri', musteri('Onur Ege'), zaman(18, '07:00'), 'Etiket yazıcısı çıktı vermiyor.'),
  mesaj(
    8,
    'yanit',
    SIBEL,
    zaman(18, '08:15'),
    'Merhaba, yazıcının sürücüsünü güncelledim. Yeniden dener misiniz?',
  ),
  mesaj(
    9,
    'musteri',
    musteri('Ayşe Korkmaz'),
    zaman(18, '09:30'),
    'Ürünü görmek için kısa bir toplantı rica ediyorum.',
  ),
  mesaj(
    10,
    'musteri',
    musteri('Hakan Tunç'),
    zaman(17, '14:00'),
    'Güncel fiyat listenizi gönderir misiniz?',
  ),
];

/** Önceliğe göre çözüm süresi, dakika. */
export type CozumSureleri = Record<Sema<'CrmTalepOnceligi'>, number>;

/**
 * Her projenin çözüm süreleri ayrıdır. Süre talebin açıldığı andan sayılır.
 * Talep kendi projesinin süresini alır. Örnek: yüksek öncelik İstoç'ta 8, Segika'da 4 saattir.
 */
export const PROJE_COZUM_SURELERI: Record<Proje, CozumSureleri> = {
  istoc: { acil: 240, yuksek: 480, orta: 1440, dusuk: 4320 },
  segika: { acil: 120, yuksek: 240, orta: 720, dusuk: 2880 },
  canli: { acil: 240, yuksek: 480, orta: 1440, dusuk: 4320 },
};

/**
 * Her projenin hazır yanıtları ayrıdır. Kullanıcı yalnız kendi projesinin hazır yanıtlarını görür.
 * Segika'nın örnek kodları 5001'den başlar. Böylece iki projenin kodları karışmaz.
 */
export const PROJE_HAZIR_YANITLARI: Record<Proje, readonly HazirYanitKaydi[]> = {
  istoc: [
    {
      kod: 'HZY-0001',
      baslik: 'Talebinizi aldık',
      icerik:
        'Merhaba {musteri_adi},\n{talep_kodu} numaralı talebinizi aldık. Kısa sürede dönüş yapacağız.\n{sorumlu_adi}',
      kategori: null,
      surum: '1',
    },
    {
      kod: 'HZY-0002',
      baslik: 'Fiyat teklifi gönderildi',
      icerik:
        'Merhaba {musteri_adi},\nFiyat teklifini e-postanıza gönderdik. Sorunuz olursa bu e-postayı yanıtlayabilirsiniz.\n{sorumlu_adi}',
      kategori: 'satis-oncesi',
      surum: '1',
    },
    {
      kod: 'HZY-0003',
      baslik: 'Sorun çözüldü',
      icerik:
        'Merhaba {musteri_adi},\n{talep_kodu} numaralı talebinizdeki sorunu çözdük. Sorun sürerse bu e-postayı yanıtlayın.\n{sorumlu_adi}',
      kategori: 'satis-sonrasi',
      surum: '1',
    },
  ],
  segika: [
    {
      kod: 'HZY-5001',
      baslik: 'Talebinizi aldık',
      icerik:
        'Merhaba {musteri_adi},\n{talep_kodu} numaralı talebinizi Segika destek ekibi aldı. Bugün dönüş yapacağız.\n{sorumlu_adi}',
      kategori: null,
      surum: '1',
    },
    {
      kod: 'HZY-5002',
      baslik: 'Tanıtım günü önerisi',
      icerik:
        'Merhaba {musteri_adi},\nSegika paketlerini kısa bir çevrim içi tanıtımda gösterebiliriz. Uygun gününüzü yazar mısınız?\n{sorumlu_adi}',
      kategori: 'satis-oncesi',
      surum: '1',
    },
  ],
  canli: [],
};
