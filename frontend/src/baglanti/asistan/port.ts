/**
 * Asistan bağlantı noktası. Yalnız sözleşmedir.
 *
 * 1. sürüm `oneriler` ve `sor` işleridir. Bu işler değişmez.
 * 2. sürüm isteğe bağlı `calisma` bölümüdür. Her çalışmanın bir kodu olur.
 * Olaylar sıra numarasıyla gelir. Akış koparsa son sıradan sonra sürer. Çalışma durdurulabilir.
 *
 * Kurallar:
 * - Ekranın temel işi asistan olmadan da çalışır.
 * - Asistan yalnız taslak hazırlar. Kural yayınlayamaz. Ödeme onaylayamaz.
 * - Asistanın her cevabı kaynağını gösterir. Cevap en az bir `kaynak` olayı içerir.
 * - Asistan özel düşüncesini göstermez. `adim` olayları yalnız gerçek araç adımlarıdır.
 * - Örnek veri ya da simülasyon cevabı açıkça etiketlenir. Gerçek işlem gibi gösterilmez.
 */

/** Ekranda görünen bir kayıt. Tutar ya da gizli alan taşımaz. */
export type AsistanEkranKaydi = {
  tur: string;
  kimlik: string;
  /** Kaydın yalın adı. Örnek: "Kasım 2026 hakedişi". */
  konu?: string;
};

export type AsistanBaglami = {
  /** Sorunun sorulduğu ekranın kimliği. Örnek: `ortak-bugun`. */
  ekranKimligi: string;
  /** `YYYY-AA` biçiminde ay. Örnek: `2026-11`. */
  ay?: string;
  ortakKodu?: string;
  /** Sorunun ilgili olduğu kayıt (sözleşme C2). Sunucu yetkiyi yeniden denetler. */
  nesne?: { tur: string; kimlik: string };
  /** Ekranın adres süzgeçleri. */
  suzgec?: Readonly<Record<string, string>>;
  /** Ekranda görünen kayıtlar (sözleşme C2). */
  kayitlar?: readonly AsistanEkranKaydi[];
};

export type OnerilenSoru = {
  kimlik: string;
  /** Ekranda gösterilen soru. Örnek: "Bu ay neden az kazandım?" */
  metin: string;
};

export type AsistanSorusu = {
  metin: string;
  baglam: AsistanBaglami;
  /** Önerilen sorudan geldiyse onun kimliği. */
  oneriKimligi?: string;
  /** Aynı konuşmadaki son çalışmanın kodu. Sunucu önceki soru ve cevabı bu kodla bulur. */
  oncekiCalisma?: string;
};

/** Gerçek bir araç adımı. Özel düşünce değildir. */
export type AsistanAdimOlayi = {
  tur: 'adim';
  arac: string;
  durum: 'basladi' | 'bitti' | 'hata';
  ozet: string;
  /** Adımın sırası. 1'den başlar. */
  sira?: number;
  /** Araca verilen girdiler. Ad ve değer düz metindir. Girdi tamamlanınca gelir. */
  girdi?: Readonly<Record<string, string>>;
  /** Aracın sonucunu anlatan kısa cümle. */
  sonuc?: string;
};

export type AsistanMetinOlayi = { tur: 'metin'; parca: string };

/**
 * Yapılandırılmış kart. Yalnız onaylı katalogdaki bir kartın kimliği ve verisidir.
 * Asla JSX ya da HTML taşımaz. Ekran veriyi katalog tanımıyla doğrulayıp çizer.
 */
export type AsistanKartOlayi = { tur: 'kart'; katalogKimligi: string; veri: unknown };

export type AsistanKaynakOlayi = {
  tur: 'kaynak';
  baslik: string;
  adres: string;
  /** Kaynağın türü. Örnek: `hakedis_satiri`. */
  kaynakTuru?: string;
};

/** Çalışmanın nasıl bittiği. */
export type AsistanCalismaSonucu = 'tamam' | 'durduruldu' | 'hata';

export type AsistanBittiOlayi = { tur: 'bitti'; sonuc?: AsistanCalismaSonucu };

/** Çalışmanın başladığını bildirir. Çalışma kodunu taşır. */
export type AsistanCalismaBasladiOlayi = { tur: 'calisma_basladi'; calismaKodu: string };

/**
 * Çalışmanın aşaması. Sunucu bildirir. `yavas` aşamasını istemci koyar.
 * İstemci uzun süre olay alamazsa `yavas` olur. Bu sahte ilerleme değildir.
 */
export type AsistanAsamasi = 'kuyrukta' | 'calisiyor' | 'bekliyor' | 'yavas';

export type AsistanDurumOlayi = { tur: 'durum'; asama: AsistanAsamasi };

/**
 * İnsan kararı gereken nokta. Asistan kararı vermez.
 * Ekran yalnız kararın verileceği normal ekranın bağlantısını gösterir.
 */
export type AsistanKararGerekliOlayi = {
  tur: 'karar_gerekli';
  kararKodu: string;
  kararTuru: 'onay' | 'secim' | 'eksik_bilgi';
  ozet: string;
  /** Uygulama içi yol. Örnek: `/yonetim/kararlar`. */
  adres: string;
  eylemMetni: string;
};

export type AsistanHataOlayi = {
  tur: 'hata';
  kod: string;
  mesaj: string;
  yenidenDenenebilir: boolean;
};

export type AsistanOlayi =
  | AsistanAdimOlayi
  | AsistanMetinOlayi
  | AsistanKartOlayi
  | AsistanKaynakOlayi
  | AsistanBittiOlayi
  | AsistanCalismaBasladiOlayi
  | AsistanDurumOlayi
  | AsistanKararGerekliOlayi
  | AsistanHataOlayi;

export type AsistanSoruSecenekleri = { sinyal?: AbortSignal };

/** Sıra numaralı olay. `sira` çalışma içinde artarak gider. 1'den başlar. */
export type SiraliAsistanOlayi = { sira: number; olay: AsistanOlayi };

/**
 * Bağlantı noktasının 2. sürümü. Her soru bir çalışma olur.
 *
 * 1. `baslat` çalışmayı sıraya alır ve kodunu döner.
 * 2. `devamEt` verilen sıradan sonraki olayları akış olarak verir. Akış `bitti` ile kapanır.
 * 3. `iptalEt` sunucudan çalışmayı durdurmasını ister. Akış `sonuc: durduruldu` ile kapanır.
 *
 * Aynı sıra iki kez gelirse ekran yok sayar. Böylece kaldığı yerden sürmek güvenlidir.
 */
export interface AsistanCalismaPortu {
  baslat(
    soru: AsistanSorusu,
    secenekler?: AsistanSoruSecenekleri,
  ): Promise<{ calismaKodu: string }>;
  devamEt(
    calismaKodu: string,
    sonSira: number,
    secenekler?: AsistanSoruSecenekleri,
  ): AsyncIterable<SiraliAsistanOlayi>;
  iptalEt(calismaKodu: string): Promise<void>;
}

/** Bir cevap için geri bildirim (sözleşme C11). */
export type AsistanGeriBildirimi = {
  /** Cevabın kodu. Çalışma kodu ya da mesaj anahtarıdır. */
  mesaj: string;
  deger: 'iyi' | 'kotu';
  /** İsteğe bağlı kısa neden. */
  neden?: string;
};

/** Kullanıcının görebildiği bir kayıt (sözleşme C12). Tutar taşımaz. */
export type AsistanKayitSonucu = {
  tur:
    | 'ortak'
    | 'musteri'
    | 'odeme'
    | 'karar'
    // Müşteri kayıtları `GET /crm/ara` ucundan gelir.
    | 'aday'
    | 'firsat'
    | 'kisi'
    | 'kurum'
    | 'teklif';
  kimlik: string;
  baslik: string;
  aciklama: string;
  /** Uygulama içi yol. */
  adres: string;
};

export interface AsistanPortu {
  oneriler(baglam: AsistanBaglami): Promise<OnerilenSoru[]>;
  /** Geri bildirimi kaydeder. Yoksa ekran geri bildirim düğmelerini göstermez. */
  geriBildirim?(bildirim: AsistanGeriBildirimi): Promise<void>;
  /** Kayıt arar. Yoksa "Ara" kipi yalnız sayfaları arar. */
  kayitAra?(sorgu: string, secenekler?: AsistanSoruSecenekleri): Promise<AsistanKayitSonucu[]>;
  /**
   * Cevabı olay akışı olarak verir. Akış `bitti` olayıyla kapanır.
   * Kullanıcı durdurursa `sinyal` iptal edilir. Uyarlayıcı isteği keser ve akışı bitirir.
   */
  sor(soru: AsistanSorusu, secenekler?: AsistanSoruSecenekleri): AsyncIterable<AsistanOlayi>;
  /** 2. sürüm. Yoksa ekran `sor` işini kullanır. */
  calisma?: AsistanCalismaPortu;
}
