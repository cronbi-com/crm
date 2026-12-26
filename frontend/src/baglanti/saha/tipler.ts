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
}

/** Sunucuya gönderilecek tek iş. */
export type IsGovdesi =
  | { tur: 'aday'; alanlar: Alanlar; mukerrer_onayi: boolean }
  | { tur: 'aday-duzelt'; alanlar: Alanlar }
  | { tur: 'not'; metin: string }
  | { tur: 'randevu'; randevu: VerilenRandevu }
  | ({ tur: 'foto' } & SahaFotosu);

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
}

export type Adim = 'telefon' | 'kartvizit' | 'not' | 'randevu' | 'ozet';

/** Ekranda yarım duran kayıt. Yalnız bu cihazda saklanır. */
export interface Taslak {
  musteri: string;
  adim: Adim;
  /** Kişi sunucuda kayıtlı bir müşteriyi seçti. Kartvizit adımı o zaman yoktur. */
  mevcut: boolean;
  /** Taslak daha önce yarım kaldı ve yeniden açıldı. Ekran bunu söyler. */
  yarim?: boolean;
  /** Sunucuya gönderilen son kartvizit. Aynı bilgi ikinci kez gönderilmez. */
  sonKart?: string;
  /** Kartvizitin fotoğrafı sıraya kondu. */
  fotoEklendi?: boolean;
  iletisim: 'telefon' | 'eposta';
  telefon: string;
  eposta: string;
  /** Kartvizitteki alanlar. Telefon ve e-posta burada değildir. */
  kart: Alanlar;
  foto: SahaFotosu | null;
  /** Karttan okunup alana yazılan değerler. Kişi alanı değiştirirse değer ayrılır ve işaret kalkar. */
  okunan?: Record<string, string>;
  /** Kartta okunan ama kurala uymayan alanlar. Kişi bu alanları elle yazar. */
  kontrol?: string[];
  /** Formda yeri olmayan kart bilgisi: adres ve internet adresi. */
  kartEki?: string;
  /** Kişi benzer kaydı gördü ve yeni kayıt istedi. */
  mukerrerOnayi: boolean;
  /** Not alanında yazılı duran, daha eklenmemiş metin. */
  notMetni: string;
  randevu: { tur?: RandevuTuru; tarih?: string; saat?: string };
}

export interface SahaDurumu {
  taslak: Taslak | null;
  musteriler: Record<string, MusteriKaydi>;
  isler: SahaIsi[];
}

/** `yok` cihazın internete, `sunucu-yok` cihazın sunucuya ulaşamadığını söyler. */
export type SahaBaglantisi = 'var' | 'yok' | 'sunucu-yok';
