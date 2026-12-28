import type { Sema } from '@/baglanti/api';

/** Formun alanları. Anahtarları sunucunun şeması belirler. */
export type Alanlar = Record<string, unknown>;
export type RandevuTuru = Sema<'CrmRandevuTurKodu'>;
export type VerilenRandevu = Sema<'CrmYeniRandevu'>;

/** Müşterinin sunucudaki kaydı. `kod` boşsa aday daha kaydedilmemiştir. */
export interface MusteriKaydi {
  tur: Sema<'CrmKayitTuru'>;
  kod: string | null;
  ad: string;
  /** Adayın ana kişisinin bu cihazdaki kimliği. Kartı "ana" işaretiyle gider. */
  ana?: string;
  /** Kişilerin sunucudaki kodları. Kaydın kendi kişisi "ana" yazılır. Anahtar cihazdaki kimliktir. */
  kisiler?: Record<string, string>;
}

export type Yuz = Sema<'CrmKartYuzu'>;
export type KartBilgisi = Sema<'YzKartvizit'>;

/** Kartın çekilen bir yüzü. Fotoğrafın kendisi IndexedDB'dedir. */
export interface CekilenYuz extends SahaFotosu {
  /**
   * Okumanın durumu. `kapali` kart okumanın bu sitede açık olmadığını, `cok-kart` fotoğrafta
   * birden çok kart olduğunu söyler.
   */
  okuma: 'bekliyor' | 'okundu' | 'okunmadi' | 'cok-kart' | 'kapali' | 'cevrimdisi';
  /** Sunucunun yazdığı neden. */
  cumle?: string | undefined;
  /** Fotoğraf okundu ama üstünde yazı bulunamadı. Kart yeniden çekilir. */
  bulanik?: boolean;
  sonuc?: KartBilgisi | undefined;
  /** Okunan bilgi kişinin alanlarına yazıldı. */
  islendi?: boolean;
  /** Bu yüzün kaçıncı fotoğrafı olduğu. */
  deneme: number;
}

/** Kaydedilecek kişi. Kartı varsa `kimlik` kartın da kimliğidir. */
export interface SahaKisisi {
  kimlik: string;
  yuzler: Partial<Record<Yuz, CekilenYuz>>;
  /** ad, unvan, kurum_adi, telefon, eposta */
  alanlar: Alanlar;
  /** Karttan okunup alana yazılan değerler. Kişi alanı değiştirirse işaret kalkar. */
  okunan?: Record<string, string>;
  /** İmlecin durduğu alana yazılmayan değerler. İmleç çıkınca yazılır. */
  kalan?: Record<string, string>;
  /** Kartta okunan ama kurala uymayan alanlar. Kişi bu alanları elle yazar. */
  kontrol?: string[];
  /** Karttaki bütün numaralar. */
  telefonlar?: string[];
  /** Formda yeri olmayan kart bilgisi: adres ve internet adresi. */
  kartEki?: string;
}

/** Sunucuya gönderilecek tek iş. */
export type IsGovdesi =
  | { tur: 'aday'; alanlar: Alanlar; mukerrer_onayi: boolean }
  | { tur: 'aday-duzelt'; alanlar: Alanlar }
  | { tur: 'not'; metin: string }
  | { tur: 'randevu'; randevu: VerilenRandevu }
  | ({ tur: 'foto'; kart?: { kimlik: string; yuz: Yuz } } & SahaFotosu)
  /** Adayın öteki kişisi. */
  | { tur: 'kisi'; kisi: string; alanlar: Sema<'CrmYeniKayitKisisi'>['alanlar'] }
  /** Gönderilmiş kişinin düzeltmesi. Yalnız `onceki` bilgiden farklı olan alan değişir. */
  | {
      tur: 'kisi-duzelt';
      kisi: string;
      onceki: Sema<'CrmYeniKayitKisisi'>['alanlar'];
      alanlar: Sema<'CrmYeniKayitKisisi'>['alanlar'];
    }
  /** Not ve randevu bundan sonra bu kişi için yazılır. */
  | { tur: 'ana-kisi'; kisi: string; ad: string; telefon?: string; eposta?: string };

/** Fotoğrafın kendisi IndexedDB'dedir. Burada yalnız kimliği durur. */
export interface SahaFotosu {
  foto: string;
  /** Önceki sürümün sakladığı fotoğraf (data URL). Depo açılınca IndexedDB'ye taşınır. */
  veri?: string | undefined;
}

export interface IsHatasi {
  durum: number;
  kod: string;
  mesaj: string;
}

export interface SahaIsi {
  /** İsteğin `Idempotency-Key` başlığı. Yeniden göndermede değişmez, bu yüzden çift kayıt açılmaz. */
  kimlik: string;
  /** İşin ait olduğu müşterinin bu cihazdaki kimliği. */
  musteri: string;
  govde: IsGovdesi;
  durum: 'bekliyor' | 'bitti' | 'hata';
  /** İstek en az bir kez yola çıktıysa doğrudur. Sunucu onu almış olabilir. */
  denendi: boolean;
  /** Kişi notu geri aldı. Not sunucuya ulaştıysa oradan da silinir. */
  silinecek?: boolean;
  /** Sunucunun verdiği kod. Notu geri almak için gerekir. */
  sonucKodu?: string;
  hata?: IsHatasi;
  /** Kişi zaten kayıtlıydı ve yazılan bilginin bir bölümü değişmedi. Kullanıcı görene kadar durur. */
  yazilmayan?: YazilmayanBilgi | undefined;
}

/** Sunucunun yazmadığı bilgi. */
export interface YazilmayanBilgi {
  /** Bilginin duran hâlini gösteren sayfanın kaydı. Kullanıcı o sayfayı göremiyorsa boştur. */
  kayit: { tur: Sema<'CrmKayitTuru'>; kod: string } | null;
  alanlar: Partial<Sema<'CrmYeniKayitKisisi'>['alanlar']>;
}

export type Adim = 'telefon' | 'kartvizit' | 'not' | 'randevu' | 'ozet';

/** Kontrol adımının ekranı. Yazılmadıysa ekranı kartların durumu belirler. */
export type KontrolEkrani =
  { tur: 'kisi'; kimlik: string } | { tur: 'kim' } | { tur: 'iletisim'; kimlik: string };

export interface SiradakiFirma {
  kurum: string;
  kisiler: SahaKisisi[];
}

/** Ekranda yarım duran kayıt. Yalnız bu cihazda saklanır. */
export interface Taslak {
  musteri: string;
  /** Son değişikliğin zamanı, milisaniye. Eski hâl yeni hâlin üstüne yazılmaz. Depo yazar. */
  zaman?: number;
  adim: Adim;
  /** Kişi sunucuda kayıtlı bir müşteriyi seçti. Kartvizit adımı o zaman yoktur. */
  mevcut: boolean;
  /** Taslak daha önce yarım kaldı ve yeniden açıldı. Ekran bunu söyler. */
  yarim?: boolean;
  /** Sunucuya gönderilen son kartvizit. Aynı bilgi ikinci kez gönderilmez. */
  sonKart?: string;
  iletisim: 'telefon' | 'eposta';
  telefon: string;
  eposta: string;
  /** Bütün kişilerin ortak alanları: firma, şehir, kaynak, satış temsilcisi ve şirketin kendi alanları. */
  kart: Alanlar;
  /** Çekim sırasıyla kişiler. Sıra hiç değişmez. Kartsız yolda tek kişi vardır. */
  kisiler: SahaKisisi[];
  /** En çok konuşulan kişi. Not ve randevu onun için yazılır. */
  ana?: string | undefined;
  ekran?: KontrolEkrani | undefined;
  /** "Bu iki fotoğraf aynı kişinin mi?" sorusunun cevaplanan çiftleri. */
  cevaplar?: string[];
  /** Kişi "Hepsi aynı firma" dedi. */
  tekFirma?: boolean;
  /** Ayrı kaydedilecek firmalar. Bu müşteri bitince sırayla açılır. */
  sirada?: SiradakiFirma[];
  /** Özet ekranında: sıradaki firmanın hazır bekleyen taslağı. Depo açar. */
  sonraki?: string | undefined;
  /** Son silinen kart. "Geri alın" bunu geri getirir. */
  silinen?: { kisiler: SahaKisisi[] } | undefined;
  /** Kişi benzer kaydı gördü ve yeni kayıt istedi. */
  mukerrerOnayi: boolean;
  /** Not alanında yazılı duran, daha eklenmemiş metin. */
  notMetni: string;
  randevu: { tur?: RandevuTuru; tarih?: string; saat?: string };
}

/** `kaydedildi`: ilk yanıt kayboldu, kişinin yeni mi eski mi olduğu bilinmiyor. */
export type KisiSonucu = 'eklendi' | 'kayitliydi' | 'kaydedildi' | 'duzeltilmedi';

export interface KaydedilenKisi {
  ad: string;
  /** Kullanıcı kişinin sayfasını göremiyorsa boştur. */
  kod: string | null;
  ana: boolean;
  sonuc: KisiSonucu;
  /** Kişi zaten kayıtlıydı. Bu bilgi ona yazılmadı. */
  yazilmayan?: Partial<Sema<'CrmYeniKayitKisisi'>['alanlar']> | undefined;
}

/**
 * Var olan bir kayda yazılırken yarım kalan kişi ve kartı. "Kişi ekleyin" penceresi bunu saklar.
 * Anahtarı kaydın türü, kodu ve kartıdır.
 */
export interface KisiTaslagi {
  /** Son değişikliğin zamanı, milisaniye. Eski taslak cihazdan silinir. */
  zaman: number;
  taslak: Taslak;
  /** Kartın fotoğrafı sunucudadır. Yalnız kişinin yazdığı bilgi korunur. */
  sunucuda?: boolean | undefined;
  /**
   * İsteğin kimliği taslakla birlikte üretilir. İki sekme aynı taslağı gönderse de tek kişi açılır.
   * `giden` yola çıkan bilgidir. Sunucu kesin yanıt verene kadar durur, çünkü kişi kaydedilmiş olabilir.
   */
  istek: { kimlik: string; giden?: Sema<'CrmYeniKayitKisisi'>['alanlar'] | undefined };
  /** Sunucunun kaydettiği kişi. Bundan sonra yalnız düzeltme ve fotoğraf gönderilir. */
  kayitli?: KaydedilenKisi | undefined;
  /** Kişi ilk bilgiyle kaydedildi. Sonradan yazılan düzeltme daha gitmedi. */
  duzeltilecek?: boolean | undefined;
  /** Sunucuya giden fotoğraflar. */
  gidenler?: string[] | undefined;
}

export interface SahaDurumu {
  /** Bu sekmede açık olan hızlı kayıt. */
  taslak: Taslak | null;
  /** Öteki müşterilerin yarım kalan hızlı kayıtları. Başka sekmede açık olabilirler. */
  oteki?: Record<string, Taslak> | undefined;
  /** Kayıtlara yazılırken yarım kalan kişiler. */
  kisiTaslaklari?: Record<string, KisiTaslagi> | undefined;
  musteriler: Record<string, MusteriKaydi>;
  isler: SahaIsi[];
}

/**
 * `yok` cihazın internete, `sunucu-yok` cihazın sunucuya ulaşamadığını söyler.
 * `oturum-yok` sunucunun giriş istediğini söyler.
 */
export type SahaBaglantisi = 'var' | 'yok' | 'sunucu-yok' | 'oturum-yok';
