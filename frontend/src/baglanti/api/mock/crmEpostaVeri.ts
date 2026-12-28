/**
 * E-posta şablonunun hazır metinleri: alıcı kitleleri, değer kartları ve ürün tanıtımları.
 *
 * Metinlerin kaynağı `cronbi-com/segika-web` deposudur (MIT lisansı). Kaynak dosyalar
 * `src/data/mailing.ts` ve `src/data/site.ts` dosyalarıdır. Gerçek sunucuda bu metinler Frappe kaydıdır.
 */
import type { Proje } from './tipler';

export interface EpostaKarti {
  kod: string;
  baslik: string;
  metin: string;
  /** Kartın altındaki sayılı cümle. */
  sayiCumlesi?: string;
}

export type ImzaAlani = 'ad' | 'unvan' | 'telefon' | 'eposta';
export interface EpostaTaslagi {
  alanlar: Record<string, unknown>;
  metinler: Record<string, string>;
  cc?: string[];
  bcc?: string[];
  ekler?: string[];
  randevu_baglantisi?: boolean;
}

export const EN_COK_KART = 3;
export const SITE_ADRESI = 'https://www.segika.com';
/** Segika logosu. Çizim koda gömülüdür. SVG göstermeyen e-posta programında `yazi` görünür. */
export const LOGO = {
  en: 140,
  boy: 40,
  kutu: '0 0 291 83',
  cizim:
    '<path fill="#000000" d="M154.6 0.6C155.6 0.8 157 0.8 157.9 1.2C163.5 3.9 163.2 11.1 157.9 13.8C157 14.3 155.4 14.3 154.5 14.5C153.4 14.3 152.1 14.3 151.1 13.9C145.3 11.5 145.5 4.1 150.9 1.3C151.9 0.7 153.6 0.8 154.6 0.6ZM170.5 5.2L183.3 5.2L183.3 35.6C186.1 33.8 193.9 22.4 196.4 19L212 19.4L194.6 40.5L212.3 61.6L196.5 61.4C193.6 57.8 186.3 46.4 183.3 44.4L183.2 61.5L170.6 61.5L170.5 5.2ZM40.4 23L26.2 23.1C24.9 15.6 13.8 16.3 14.9 23.1C15.1 24.3 15.3 25 16.2 25.9C18.2 27.8 20.9 28.3 23.4 29.2C31.6 32.2 41.1 35.4 41 45.9C40.9 68.2 0.5 67.2 1 45.4L14.8 45.8C16.6 56.7 32.3 50.2 26.1 43.4C24.3 41.4 21.3 40.6 18.9 39.8C10 37 1 34.1 1 23.1C0.9 6.6 23.3 3.4 34.4 11.3C36.2 12.6 37.6 14.5 38.8 16.4C40 18.2 40 20.9 40.4 23ZM88.8 43.6L59.7 43.5C59.8 44.5 59.8 45.8 60.2 46.6C61.8 50.6 67.1 52.7 71.1 50.8C72.6 50.2 73.6 48.8 74.5 47.5L88.1 47.4C87.8 49.8 86.5 51.6 85.2 53.6C80.8 60.5 71.1 63.5 63.1 61.9C62.5 61.8 62 61.4 61.4 61.1C56.2 59.4 52.2 56.6 49.2 51.9C48.5 50.8 48.3 49 47.9 47.8C46.6 43.7 46.1 38.4 47.2 34.1C50.1 22.6 59.6 17.9 70.9 18.9C73.6 19.2 77 19.7 79.4 21.2C83.7 23.9 86.5 28 88.1 32.8C89.2 36 89.6 40.2 88.8 43.6ZM125.1 24.1L125.2 19.2L138.6 19.1C137.7 29.2 138.4 40.7 138.4 50.9C138.4 56.2 138.8 61.8 137.9 67.1C137.8 67.8 137.3 68.4 137.1 69C134.9 76.8 128.2 81.8 120.1 82.5C118.1 82.7 116.1 82.3 114.1 82.2C107.8 81.8 99.9 78.9 97.1 72.7C96.1 70.5 95.7 68.3 94.8 66.1L107.8 65.9C108.7 67.4 109.6 69 111.1 69.8C115.9 72.6 122.4 71.2 124.8 66.1C125.8 64 125.5 59 125.3 56.6C123 56.8 118.7 64.1 108.1 61.9C107 61.7 105.6 60.8 104.6 60.3C85.4 50 92.2 14 116.9 19.1C121.4 20 122.7 23.2 125.1 24.1ZM246.9 25.1L246.8 19L260 19L259.8 61.5L247 61.6L246.7 56.1C245.9 56.5 245.5 57.2 244.8 57.9C242.5 60 239.6 61.2 236.6 61.8C232.9 62.6 229.4 62.1 226.1 60.3C225.7 60 225.1 60.1 224.6 59.8C223.1 58.8 221.4 57.3 220.2 55.9C214.5 49.2 213.8 38.9 216.8 30.9C217 30.3 217 29.7 217.2 29.1C217.9 27.8 218.9 26.6 219.8 25.4C220.8 23.8 222.4 22.1 224.1 21.1C226.5 19.8 229 19.2 231.7 18.9C238.5 18 242.4 20.1 246.9 25.1ZM161 19L160.9 61.6L148.2 61.6L147.9 19L161 19ZM59.7 36.2L76.1 36.2C75.8 35 75.5 33.5 74.9 32.4C71.7 26.5 61.3 27.7 59.7 36.2ZM237.5 29.8C226.2 31.3 225.4 44.6 233.4 49.8C234.4 50.4 236.3 50.5 237.5 50.9C238.6 50.5 240.6 50.4 241.6 49.8C243.3 48.8 245 47.2 245.9 45.4C247.6 42 246.8 35 243.9 32.3C242 30.7 239.9 30.2 237.5 29.8ZM114 30.1C104.4 32.8 104.3 48.1 113.9 50.2C115.3 50.6 116.2 50.9 117.7 50.4C128 48.2 127.4 32.8 119.1 30.3C117.4 29.8 115.7 29.9 114 30.1Z"/><path fill="#2cbc63" d="M279.8 43C290.1 42.9 294.4 55.9 285.4 61.1C285 61.3 284.8 61.8 284.4 61.9C283.6 62.2 282.5 62.2 281.6 62.3C273.4 63.6 268.1 54.3 272.8 47.1C273.3 46.4 273.7 45.7 274.4 45.2C276 44.1 277.9 43.5 279.8 43Z"/>',
  yazi: [
    { metin: 'Segika', renk: '#000000' },
    { metin: '.', renk: '#2cbc63' },
  ],
};
export const KAYIT_ADRESI = 'https://app.segika.com/register';
export const TALEP_TESEKKURU = 'Segika hakkında bilgi istediğiniz için teşekkür ederiz.';
export const OLCEK_KAYNAGI =
  'Segika’nın kendi aylık işlem kayıtları, Aralık 2026. Bu sayılar SGK’nın Türkiye geneli verisi değildir.';

export const ILETISIM = {
  adres: [
    'İstoç Ticaret Merkezi',
    'Öksüzoğulları Plaza Kat 4 No 41',
    'Mahmutbey, Bağcılar, İstanbul',
  ],
  telefon: '(0212) 909 99 41',
  telefonHref: 'tel:+902129099941',
  eposta: 'sgk@turksab.com',
};

export const SOSYAL = [
  {
    ad: 'LinkedIn',
    href: 'https://www.linkedin.com/company/sgktesvik/',
  },
  {
    ad: 'Instagram',
    href: 'https://www.instagram.com/sgktesvikcom/',
  },
  {
    ad: 'Facebook',
    href: 'https://www.facebook.com/sgktesvikcom',
  },
];

export const KARTLAR: readonly EpostaKarti[] = [
  {
    kod: 'tesvik',
    baslik: 'Hiçbir çalışanın teşviki kaçmasın.',
    metin: 'Segika yürürlükteki teşvikleri çalışan bazında hesaplar. Raporları da hazırlar.',
    sayiCumlesi: '650 milyon TL+ teşviki Segika her ay hesaplar.',
  },
  {
    kod: 'vizite',
    baslik: 'Sağlık raporları SMS onayı beklemez.',
    metin: 'Segika sağlık raporlarını otomatik onaylar. İş kazası kayıtlarını da takip eder.',
    sayiCumlesi: '19 bin+ sağlık raporunu Segika her ay onaylar.',
  },
  {
    kod: 'iskur',
    baslik: 'SGK’dan İŞKUR’a tek tuş.',
    metin: 'Segika aylık işgücü çizelgesini SGK verisinden hazırlar. Siz onay verirsiniz.',
  },
  {
    kod: 'kimlik',
    baslik: 'Kimlik bildirimi kendiliğinden gider.',
    metin:
      'Segika işe giriş ve çıkışları SGK verisinden izler. Bildirimi Emniyete veya Jandarmaya gönderir.',
    sayiCumlesi: '13 bin+ çalışanın kimlik bildirimini Segika her ay yapar.',
  },
  {
    kod: 'araclar',
    baslik: 'Bütün siciller tek panelde.',
    metin:
      'Borç, emanet, tahakkuk ve hizmet listesi tek yerden alınır. SGK ekranlarının çoğu Segika’dan açılır.',
    sayiCumlesi: '100 bin+ sicilde Segika her ay çalışır.',
  },
  {
    kod: 'is-kazasi',
    baslik: 'İş kazası kaydını kaçırmayın.',
    metin:
      'Yeni iş kazası kaydı çıkınca yetkiliye e-posta gider. İş kazası SGK’ya en geç 3 iş günü içinde bildirilir.',
  },
  {
    kod: 'ik',
    baslik: 'Deneme süresi dolmadan haber alın.',
    metin:
      '2 aylık deneme ve 6 aylık iş güvencesi süresi takip edilir. Süreye 10 günden az kalan çalışan bulunur.',
  },
  {
    kod: 'myk',
    baslik: 'Süresi dolan MYK belgesini önceden görün.',
    metin:
      'Segika çalışanların MYK belgesini sorgular. Belge, teşvik süresini 6 aya kadar uzatabilir.',
  },
  {
    kod: 'bordro',
    baslik: 'Bordro programınızla çalışır.',
    metin: 'Segika Luca, Logo, Mikro, ETA, Zirve, Orca, SAP ve Canias programlarından veri alır.',
  },
  {
    kod: 'firma',
    baslik: 'Segika her ay kullanılıyor.',
    metin: '2,4 milyon+ çalışanın SGK işini Segika her ay yürütür.',
    sayiCumlesi: '34 bin+ firma her ay Segika kullanır.',
  },
];

export const URUN_TANITIMLARI = [
  {
    kod: 'tesvik',
    ad: 'SGK Teşvik Programı',
    ozet: 'Segika yürürlükteki teşvikleri çalışan bazında hesaplar. Raporları da hazırlar.',
    href: 'https://www.segika.com/sgk-tesvik-programi/',
  },
  {
    kod: 'vizite',
    ad: 'SGK Vizite Programı',
    ozet: 'Segika sağlık raporlarını otomatik onaylar. İş kazası kayıtlarını da takip eder.',
    href: 'https://www.segika.com/sgk-vizite-programi/',
  },
  {
    kod: 'iskur',
    ad: 'İŞKUR Bildirimi Programı',
    ozet: 'Segika aylık işgücü çizelgesini SGK verisinden hazırlar. Siz onay verirsiniz.',
    href: 'https://www.segika.com/iskur-bildirimi-programi/',
  },
  {
    kod: 'kimlik',
    ad: 'Kimlik Bildirimi Programı',
    ozet: 'Segika işe giriş ve çıkışları SGK verisinden izler. Bildirimi Emniyete veya Jandarmaya gönderir.',
    href: 'https://www.segika.com/kimlik-bildirimi-programi/',
  },
  {
    kod: 'araclar',
    ad: 'SGK Araçları ve Raporlar',
    ozet: 'Borç, emanet, tahakkuk ve hizmet listesi tek yerden alınır. SGK ekranlarının çoğu Segika’dan açılır.',
    href: 'https://www.segika.com/sgk-araclari-ve-raporlar/',
  },
  {
    kod: 'ik',
    ad: 'İnsan Kaynakları Araçları',
    ozet: 'Segika İK ekibinin her ay yaptığı hesapları hazırlar.',
    href: 'https://www.segika.com/insan-kaynaklari-araclari/',
  },
  {
    kod: 'myk',
    ad: 'MYK Analizi ve Takibi',
    ozet: 'Segika çalışanların MYK belgesini sorgular. Belge, teşvik süresini 6 aya kadar uzatabilir.',
    href: 'https://www.segika.com/program-ozellikleri/myk-analizi-ve-takibi/',
  },
];

export const KITLELER = [
  {
    kod: 'mali-musavir',
    ad: 'Mali müşavir',
    konu: 'Müşterilerinizin SGK teşvikleri tek panelde',
    giris:
      'Her müşterinin SGK teşvikini elle izlemek zaman alır.\nSegika yürürlükteki teşvikleri çalışan bazında hesaplar. Bütün sicilleri tek panelde görürsünüz.',
    kapanis:
      'Segika’yı kısa bir çevrim içi tanıtımda gösterebiliriz. Çalışan sayınıza göre fiyat teklifi de hazırlarız.\nUygun zamanı yazmak için bu e-postayı yanıtlayabilirsiniz.',
    kartlar: ['tesvik', 'araclar', 'bordro'],
    urunler: ['tesvik', 'araclar'],
  },
  {
    kod: 'ik-yonetici',
    ad: 'İK süreç yöneticisi',
    konu: 'Aylık SGK işlerini Segika hazırlasın',
    giris:
      'SGK işleri İK ekibinde her ay tekrar eder.\nSegika sağlık raporlarını otomatik onaylar. Aylık İŞKUR çizelgesini de SGK verisinden hazırlar.',
    kapanis:
      'Segika’yı kısa bir çevrim içi tanıtımda gösterebiliriz. Çalışan sayınıza göre fiyat teklifi de hazırlarız.\nUygun zamanı yazmak için bu e-postayı yanıtlayabilirsiniz.',
    kartlar: ['vizite', 'iskur', 'ik'],
    urunler: ['vizite', 'iskur', 'ik'],
  },
  {
    kod: 'ik-calisan',
    ad: 'İK çalışanı',
    konu: 'Sağlık raporu ve İŞKUR işleri için kısa bir not',
    giris:
      'Sağlık raporu onayı ve İŞKUR çizelgesi her ay zaman alır.\nSegika sağlık raporlarını otomatik onaylar. İŞKUR çizelgesini hazırlar, siz onay verirsiniz.',
    kapanis:
      'Segika’yı kısa bir çevrim içi tanıtımda gösterebiliriz. Çalışan sayınıza göre fiyat teklifi de hazırlarız.\nUygun zamanı yazmak için bu e-postayı yanıtlayabilirsiniz.',
    kartlar: ['vizite', 'iskur', 'kimlik'],
    urunler: ['vizite', 'iskur'],
  },
  {
    kod: 'muhasebe-muduru',
    ad: 'Muhasebe müdürü',
    konu: 'SGK teşvik hesabı için kısa bir not',
    giris:
      'Segika yürürlükteki teşvikleri çalışan bazında hesaplar.\nBildirilen ve hesaplanan teşvik arasındaki farkı raporda görürsünüz. Borç ve tahakkuk bilgisini de tek yerden alırsınız.',
    kapanis:
      'Segika’yı kısa bir çevrim içi tanıtımda gösterebiliriz. Çalışan sayınıza göre fiyat teklifi de hazırlarız.\nUygun zamanı yazmak için bu e-postayı yanıtlayabilirsiniz.',
    kartlar: ['tesvik', 'araclar', 'firma'],
    urunler: ['tesvik', 'araclar'],
  },
];

/** E-posta ayarlarının gizli olmayan alanları. */
export type EpostaAyarAlanlari = Record<string, string>;

export interface EpostaGonderimKaydi {
  kod: string;
  durum: 'kuyrukta' | 'gonderildi' | 'teslim' | 'hata';
  neden?: 'kuyruk' | 'adres' | 'belirsiz';
  zaman: string;
  /** Gönderimin sıraya girdiği an (ms). Sonuç bu andan kısa süre sonra yazılır. */
  an?: number;
  tur?: 'tanitim' | 'teklif' | 'kisa' | 'destek';
  kayit_turu?: 'aday' | 'firsat' | 'talep';
  kayit_kodu?: string;
  /** Destek yanıtının akıştaki kodu. */
  mesaj?: string;
  alici_adresi?: string;
  teklif?: string | null;
  teklif_izi?: string;
  anahtar: string | null;
  /** Alıcı, konu ve metin. Aynı anahtarla gelen isteğin aynı e-posta olduğu bununla anlaşılır. */
  icerik?: string;
  /** E-postaya eklenen teklif belgesi. Yeniden gönderilen e-posta aynı belgeyi taşır. */
  belge_html?: string;
}

export interface EpostaDurumu {
  alanlar: EpostaAyarAlanlari;
  /** Gizli anahtarlar yalnız "kayıtlı mı" bilgisiyle tutulur. Örnek sunucu değeri saklamaz. */
  apiAnahtariVar: boolean;
  webhookAnahtariVar: boolean;
  surum: string;
  gonderimler: EpostaGonderimKaydi[];
  /** Kullanıcıların kendi imzaları. Anahtar kullanıcının e-posta adresidir. */
  imzalar: Record<string, Partial<Record<ImzaAlani, string>>>;
  /** E-posta taslakları. Anahtar kullanıcıyı, kaydı ve teklifi taşır. */
  taslaklar: Record<string, EpostaTaslagi>;
}

/** İstoç'un örnek kurulumu: gönderim Frappe'nin "Mailgun" adlı e-posta hesabıyla yapılır. */
function istocBaslangici(): EpostaDurumu {
  return {
    alanlar: {
      gonderim_yolu: 'frappe-hesabi',
      eposta_hesabi: 'Mailgun',
      gonderen_adi: 'Segika',
      gonderen_adresi: 'satis@ornek.test',
      gonderen_kisi: 'kullanici',
      yanit_adresi: 'satis@ornek.test',
      api_tabani: 'https://api.mailgun.net',
      alan_adi: 'mg.ornek.test',
      imza_unvani: 'Satış danışmanı',
      imza_telefonu: '(0555) 000 00 00',
      firma_adi: 'Örnek Yazılım A.Ş.',
      firma_adresi: 'Örnek Mahallesi Örnek Sokak No 1\nBağcılar, İstanbul',
      firma_telefonu: '(0212) 000 00 00',
      firma_sitesi: 'https://www.ornek.test',
      posta_sunuculari: 'ornek.test = mail.ornek.test',
      teklif_kosullari:
        'Fiyatlara KDV dahildir.\nTeknik destek ücretsizdir.\nYıllık alımda 1 yıl boyunca zam uygulanmaz.',
      // Yardım ekranının iletişim kişileri. Adresler örnektir ve `.test` alan adındadır.
      yardim_muhasebe_adi: 'Elif Aksoy',
      yardim_muhasebe_eposta: 'muhasebe@ornek.test',
      yardim_operasyon_adi: 'Kerem Polat',
      yardim_operasyon_eposta: 'operasyon@ornek.test',
      yardim_sahip_adi: 'Murat Bey',
      yardim_sahip_eposta: 'murat@ornek.test',
    },
    apiAnahtariVar: false,
    webhookAnahtariVar: false,
    surum: '1',
    gonderimler: [],
    imzalar: {},
    taslaklar: {},
  };
}

/**
 * Segika'nın örnek kurulumu. Gönderen adresi, firma bilgisi ve teklif koşulları İstoç'tan farklıdır.
 * Gönderim kaydında bir örnek satır vardır. Segika'nın örnek kodları 5001'den başlar.
 */
function segikaBaslangici(): EpostaDurumu {
  return {
    alanlar: {
      gonderim_yolu: 'frappe-hesabi',
      eposta_hesabi: 'Segika Mailgun',
      gonderen_adi: 'Segika',
      gonderen_adresi: 'satis@segika.ornek.test',
      gonderen_kisi: 'kullanici',
      yanit_adresi: 'destek@segika.ornek.test',
      api_tabani: 'https://api.eu.mailgun.net',
      alan_adi: 'mg.segika.ornek.test',
      imza_unvani: 'Segika danışmanı',
      imza_telefonu: '(0555) 000 05 00',
      firma_adi: 'Segika Örnek A.Ş.',
      firma_adresi: 'Örnek Ticaret Merkezi Kat 4\nBağcılar, İstanbul',
      firma_telefonu: '(0212) 000 05 00',
      firma_sitesi: 'https://segika.ornek.test',
      teklif_kosullari: 'Fiyatlara KDV dahildir.\nKurulum ve eğitim ücretsizdir.',
      // Segika'nın yardım kişileri İstoç'tan farklıdır. Operasyonun adı girilmemiştir.
      // İşletme sahibinin adresi bilerek boştur. Böylece ekran girilmemiş adresi de gösterir.
      yardim_muhasebe_adi: 'Segika muhasebe ekibi',
      yardim_muhasebe_eposta: 'muhasebe@segika.ornek.test',
      yardim_operasyon_eposta: 'destek@segika.ornek.test',
    },
    apiAnahtariVar: false,
    webhookAnahtariVar: false,
    surum: '1',
    gonderimler: [
      {
        kod: 'EPG-5001',
        durum: 'gonderildi',
        zaman: '2026-11-16T14:30:00+03:00',
        anahtar: 'segika-ornek-1',
      },
    ],
    imzalar: {},
    taslaklar: {},
  };
}

/**
 * Yeni kurulmuş bir projenin başlangıcı: hiçbir ayar girilmemiştir. Üçüncü örnek proje böyle başlar.
 * Yardım ekranının üç adresi de boştur. Ekran adreslerin girilmediğini söyler.
 */
function bosBaslangic(): EpostaDurumu {
  return {
    alanlar: { gonderim_yolu: 'frappe-hesabi', gonderen_kisi: 'kullanici' },
    apiAnahtariVar: false,
    webhookAnahtariVar: false,
    surum: '1',
    gonderimler: [],
    imzalar: {},
    taslaklar: {},
  };
}

/**
 * Projenin e-posta durumunun başlangıcı. Her projenin ayarı, imzaları ve gönderim kaydı ayrıdır.
 * Kullanıcı yalnız kendi projesinin ayarını görür ve değiştirir.
 */
export function epostaBaslangici(proje: Proje): EpostaDurumu {
  if (proje === 'segika') return segikaBaslangici();
  return proje === 'istoc' ? istocBaslangici() : bosBaslangic();
}
