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
/** Segika logosu. `resim` iki kat büyük PNG resminin base64 yazısıdır. Resmi göstermeyen e-posta programında `yazi` görünür. */
export const LOGO = {
  en: 140,
  boy: 40,
  resim:
    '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',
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
