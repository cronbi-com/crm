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
/** Segika logosu. `resim` iki kat büyük PNG resminin base64 yazısıdır. Resim görünmezse marka adı `yazi` rengiyle yazılır. */
export const LOGO = {
  en: 144,
  boy: 56,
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
  neden?: 'kuyruk' | 'adres' | 'belirsiz' | 'silindi';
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
