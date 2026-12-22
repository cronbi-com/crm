/**
 * Sohbet mesajlarının biçimleri.
 *
 * Ant Design X 2 sohbet verisini `useXChat` ile yönetir. Her mesajın bir rolü ve içeriği vardır.
 * Bizim cevabımız daha zengindir: araç adımları, kaynaklar, kartlar, karar noktası ve aşama.
 * Bu ek bilgi mesajın `cevap` alanında durur. Ekran mesajı `SohbetMesaji` biçiminde alır.
 * Ekran Ant Design X SDK türlerini görmez.
 */
import type { MessageInfo } from '@ant-design/x-sdk';
import type { AsistanKipi, KipliSoru } from '../olaylar';
import type { CevapGorunumu } from './cevap';

/** `useXChat` içinde tutulan mesaj. İçerik düz metindir. Ek bilgi `cevap` alanındadır. */
export interface XSohbetMesaji {
  /**
   * Ekranın kullandığı kalıcı anahtar. SDK kimliği her kanca örneğinde sıfırdan sayılır.
   * Bu yüzden ekran SDK kimliğini değil bu anahtarı kullanır.
   */
  anahtar?: string;
  role: 'user' | 'assistant';
  /** Kullanıcının sorusu ya da asistanın cevap metni. */
  content: string;
  kip: AsistanKipi;
  /** Yalnız asistan mesajında bulunur. */
  cevap?: CevapGorunumu;
  /** İsteğin yalın hata cümlesi. Yoksa ekran genel hata metnini gösterir. */
  hataMetni?: string;
}

/**
 * Yarım kalan çalışmanın kaydı. Sayfa yenilenince çalışma bu kayıtla sürer.
 * Kayıt tarayıcı sekmesinin oturum deposunda durur.
 */
export interface KayitliCalisma {
  oturum: string;
  calismaKodu: string;
  sonSira: number;
  soru: string;
  kip: AsistanKipi;
  cevap: CevapGorunumu;
}

/** `onRequest` girdisi. Yeni soru ya da yarım kalan çalışma verilir. */
export interface SohbetGirdisi {
  soru?: KipliSoru;
  devam?: KayitliCalisma;
  /** Kullanıcı, proje ve rol anahtarı. Örnek: `murat@ornek.test|istoc|sahip`. */
  oturum?: string | null;
}

/** İstek her olaydan sonra bir parça verir. Parça cevabın o anki bütün görünümüdür. */
export interface SohbetParcasi {
  kip: AsistanKipi;
  cevap: CevapGorunumu;
}

/** Ekranın gördüğü mesaj. Ekran yalnız bu biçimi kullanır. */
export interface SohbetMesaji {
  kimlik: string;
  rol: 'kullanici' | 'asistan';
  metin: string;
  kip: AsistanKipi;
  durum: 'bekliyor' | 'tamam' | 'hata';
  cevap?: CevapGorunumu;
  hataMetni?: string;
}

let anahtarSayaci = 0;
/** Yeni mesaj anahtarı verir. Anahtarlar sayfa açık kaldıkça tekrar etmez. */
export function mesajAnahtari(): string {
  anahtarSayaci += 1;
  return `mesaj-${anahtarSayaci}`;
}

/**
 * SDK mesajını ekran mesajına çevirir.
 *
 * 1. `loading` ve `updating` durumları "bekliyor" olur.
 * 2. `error` durumu "hata" olur.
 * 3. Cevapta "durduruldu" sonucu varsa `abort` durumu "tamam" olur. Yoksa "hata" olur.
 *    2. sürüm durdurulunca bu sonucu yazar. 1. sürüm yazmaz.
 * 4. Diğer durumlar "tamam" olur.
 */
export function ekranMesaji(bilgi: MessageInfo<XSohbetMesaji>): SohbetMesaji {
  const m = bilgi.message;
  const durum: SohbetMesaji['durum'] =
    bilgi.status === 'loading' || bilgi.status === 'updating'
      ? 'bekliyor'
      : bilgi.status === 'error'
        ? 'hata'
        : bilgi.status === 'abort'
          ? m.cevap?.sonuc === 'durduruldu'
            ? 'tamam'
            : 'hata'
          : 'tamam';
  return {
    kimlik: m.anahtar ?? String(bilgi.id),
    rol: m.role === 'user' ? 'kullanici' : 'asistan',
    metin: m.role === 'user' ? m.content : '',
    kip: m.kip,
    durum,
    ...(m.cevap ? { cevap: m.cevap } : {}),
    ...(m.hataMetni ? { hataMetni: m.hataMetni } : {}),
  };
}
