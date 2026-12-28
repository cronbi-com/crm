/**
 * Oturum bağlantı noktası.
 *
 * Ekranlar oturumu yalnız bu sözleşme üzerinden görür. Bugünkü uyarlayıcı Frappe
 * oturumudur. Keycloak'a geçişte yalnız uyarlayıcı değişir, ekranlar değişmez.
 */

export const ROLLER = ['sahip', 'muhasebe', 'operasyon', 'destek', 'ag-lideri', 'ortak'] as const;
export type Rol = (typeof ROLLER)[number];

/**
 * Proje kodunun biçimi: küçük harf, rakam ve tire. Kodu backend verir.
 * Frontend kodu bir listeyle sınırlamaz. Yeni bir proje için frontend kodu değişmez.
 */
export const PROJE_KODU_DESENI = /^[a-z0-9-]+$/;

/** Projenin kodu. Örnek: `istoc`, `segika`, `great-doers`. */
export type Proje = string;

export function projeKoduMu(deger: unknown): deger is Proje {
  return typeof deger === 'string' && PROJE_KODU_DESENI.test(deger);
}

export type Oturum = {
  /** `resim` profil resminin adresidir. Backend verir. Resim yoksa boştur. */
  kullanici: { ad: string; eposta: string; resim?: string | null };
  roller: Rol[];
  aktifRol: Rol;
  ortakKodu: string | null;
  /** Ortağın ekranda yazan adı. Backend verir. Kullanıcı ortak değilse boştur. */
  ortakAdi?: string | null;
  proje: Proje;
  /** Projenin ekranda yazan adı. Backend verir. Backend göndermediyse boştur. */
  projeAdi?: string | null;
  /** Kullanıcı yapay zekâ ayarını açabilir mi? Eski backend bu alanı göndermez. O zaman boştur. */
  sistemYoneticisi?: boolean;
};

/** Projenin ekranda yazan adı. Backend ad göndermediyse projenin kodu yazar. Etiket boş kalmaz. */
export function projeAdi(oturum: Pick<Oturum, 'proje' | 'projeAdi'>): string {
  return oturum.projeAdi?.trim() || oturum.proje;
}

export type GirisBilgisi = { eposta: string; parola: string };

/**
 * - `tamam`: sunucudaki tarayıcı oturumu kapandı. Yeniden girerken parola sorulur.
 * - `yarim`: sunucuda bir oturum hâlâ açık. Kişi çıkışı tamamlamalıdır.
 * - `baska-hesap`: kişinin oturumu kapandı ama tarayıcıda başka bir hesap açık.
 * - `acik-hesap`: tarayıcıda bir hesap açık. Kişinin kendi hesabı mı, başkasının mı bilinmiyor.
 * - `izinsiz-hesap`: kişi girdi ama hesabının izni yok. Hesap sunucuda açık kaldı.
 * - `sunucuda-acik`: ekran çıktı ama sunucu eski olduğu için oradaki oturum kapanmadı.
 */
export type CikisDurumu =
  'tamam' | 'yarim' | 'baska-hesap' | 'acik-hesap' | 'izinsiz-hesap' | 'sunucuda-acik';

export interface OturumPortu {
  /** Açık oturumu döndürür. Oturum yoksa `null` döndürür. */
  mevcutOturum(): Promise<Oturum | null>;
  girisYap(bilgi: GirisBilgisi): Promise<Oturum>;
  cikisYap(): Promise<void>;
  /**
   * Çıkıştan ve cihazdaki kişisel bilgiler silindikten sonra çağrılır. Uyarlayıcı burada sayfadan ayrılabilir.
   * Ayrılırsa söz hiç tamamlanmaz. Böylece ekran, sunucu onaylamadan "çıktınız" demez.
   */
  cikistanSonra?(): Promise<void>;
  /** Sunucuda başlatılan çıkışın sonucu. Bekleyen bir çıkış yoksa `null` döner. */
  cikisDurumu?(): CikisDurumu | null;
  /**
   * Yarım kalan çıkışı tamamlar. Tarayıcı sayfadan ayrılır.
   * Sunucuya ulaşılamazsa sayfada kalır ve hata verir. Kişi yeniden dener.
   */
  cikisiTamamla?(): Promise<void>;
  /** Hesabı ana uygulama yönetir. O zaman parola, açık cihazlar ve çıkış burada gösterilmez. */
  readonly hesapAnaUygulamada?: boolean;
  /** Değiştiren isteklerde gönderilecek CSRF belirtecini döndürür. */
  csrfBelirteci(): string | null;
}

/** Uyarlayıcının kendi ürettiği hata kodları. Sunucu başka kodlar da gönderebilir. */
export const OTURUM_HATA_KODLARI = {
  baglantiYok: 'oturum-baglanti-yok',
  /** İstek gitti ama yanıt gelmedi. İşin yapılıp yapılmadığı bilinmez. */
  sonucBelirsiz: 'oturum-sonuc-belirsiz',
  sunucuHatasi: 'oturum-sunucu-hatasi',
  gecersizYanit: 'oturum-gecersiz-yanit',
  hazirDegil: 'oturum-hazir-degil',
} as const;

export type OturumHataKodu = (typeof OTURUM_HATA_KODLARI)[keyof typeof OTURUM_HATA_KODLARI];

/**
 * Oturum işleminde çıkan hata. `kod` ekrandaki çeviri metnini seçer.
 * `mesaj` kısa ve yalın bir Türkçe açıklamadır.
 */
export class OturumHatasi extends Error {
  readonly kod: string;
  readonly mesaj: string;
  readonly durum: number | null;

  constructor(kod: string, mesaj: string, durum: number | null = null) {
    super(mesaj);
    this.name = 'OturumHatasi';
    this.kod = kod;
    this.mesaj = mesaj;
    this.durum = durum;
  }
}

export const YONETIM_ROLLERI: readonly Rol[] = ['sahip', 'muhasebe', 'operasyon', 'destek'];

/** Hakediş ve ödeme bilgisini görebilen roller. Yetkiyi sunucu denetler. */
const HAKEDIS_ROLLERI: readonly Rol[] = ['sahip', 'muhasebe', 'operasyon', 'ag-lideri', 'ortak'];

export function hakedisGorurMu(rol: Rol): boolean {
  return HAKEDIS_ROLLERI.includes(rol);
}

export function yonetimRoluMu(rol: Rol): boolean {
  return YONETIM_ROLLERI.includes(rol);
}

export function rolMu(deger: unknown): deger is Rol {
  return typeof deger === 'string' && (ROLLER as readonly string[]).includes(deger);
}
