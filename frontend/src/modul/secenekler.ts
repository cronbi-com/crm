import type { Oturum } from '@/baglanti/oturum';
import type { ApiSecenegi } from './adresDonusumu';

/**
 * Ev sahibi uygulamanın gezinme köprüsü.
 *
 * Ev sahibinin kendi yönlendiricisi varsa tarayıcı geçmişini o yönetir.
 * Modül bu durumda geçmişe kendisi yazmaz. Her adres değişikliğini bu köprüden ister.
 * Bütün adresler tam yoldur. Örnek: `/panel/crm/adaylar?durum=yeni`.
 * Modül yalnız kendi köklerinin altındaki adresi ister: `tabanYol` ve `ortaklikYolu`.
 */
export interface EvSahibiGezinmesi {
  /** Şu an açık olan adresi verir: yol, arama ve çapa. */
  adres(): string;
  /**
   * Yeni adrese gider. `degistir` doğruysa geçmişe yeni kayıt eklenmez.
   * Ev sahibi gezinmenin bittiğini söz (Promise) ile bildirebilir. Söz, gezinme iptal olsa da çözülür.
   * Modül bu sözü bekler. Böylece art arda gelen iki istek birbirine karışmaz.
   */
  git(adres: string, secenek: { degistir: boolean }): Promise<unknown> | undefined;
  /** Geçmişte `adim` kadar ilerler. Eksi sayı geri gider. */
  adimAt(adim: number): void;
  /** Adres değişince çağrılacak işlevi kaydeder. Dönen işlev kaydı siler. */
  dinle(dinleyici: () => void): () => void;
}

/** Modülün kullanıcıyı öğrenme yolu: hazır oturum ya da oturumu veren işlev. */
export type OturumKaynagi = Oturum | (() => Promise<Oturum | null> | Oturum | null);

export interface CrmModuluSecenekleri {
  /**
   * Modülün ev sahibindeki kök yolu. Örnek: `/panel/crm`.
   * Modülün `/crm/adaylar` adresi tarayıcıda `/panel/crm/adaylar` olur.
   */
  tabanYol: string;
  /**
   * Satış ortaklığı (hakediş) sayfalarının ev sahibindeki kök yolu. Örnek: `/panel/ortaklik`.
   * Uygulamanın `/` adresi tarayıcıda `/panel/ortaklik` olur. `/hakedis/2026-11` adresi
   * `/panel/ortaklik/hakedis/2026-11` olur. Verilmezse modül yalnız satış takibi sayfalarını çizer.
   * İki yarı arasındaki bağlantılar gezinme köprüsünden geçer ve doğru köke gider.
   */
  ortaklikYolu?: string;
  /** API biçimi. Verilmezse REST ve `/api/v1` kullanılır. */
  api?: ApiSecenegi;
  /** CSRF belirtecini verir. Veri değiştiren isteklerde `X-Frappe-CSRF-Token` başlığıyla gider. */
  csrf?: () => string | null | undefined;
  /** Kullanıcının oturumu. Verilmezse modül API'nin `GET oturum` ucunu çağırır. */
  oturum?: OturumKaynagi;
  /** Doğruysa istekleri örnek veri yanıtlar. Yalnız önizleme derlemesinde çalışır. */
  ornekVeri?: boolean;
  /** Arayüz dili. Bugün yalnız `tr` vardır. Başka değer verilirse Türkçe kullanılır. */
  dil?: string;
  /** Ev sahibinin gezinme köprüsü. Verilmezse modül tarayıcı geçmişini kendisi kullanır. */
  gezinme?: EvSahibiGezinmesi;
  /** Açık ekranın adı değişince çağrılır. Ev sahibi sekme başlığını bununla yazar. */
  baslikDegisince?: (baslik: string) => void;
  /** Oturum kapalıysa çağrılır. Ev sahibi kullanıcıyı giriş sayfasına götürür. */
  oturumKapaninca?: () => void;
}

export interface CrmModuluBaglantisi {
  /** Modülü kaldırır: React kökü, yönlendirici, stil ve örnek veri bırakılır. */
  kaldir(): void;
  /** Modül ilk kez çizilince çözülür. Kurulum hata verirse reddedilir. */
  hazir: Promise<void>;
}

/** Cihazda bekleyen satış kayıtları. `crmCihazKayitlari()` verir. */
export interface CrmCihazKayitlari {
  /** Gitmeyen iş, kaydedilmeyen kart ve yarım kalan kayıtların toplamı. */
  bekleyen: number;
  /** Bütün kayıtları ve kart fotoğraflarını bu cihazdan siler. Silinen kayıt geri gelmez. */
  sil: () => Promise<void>;
}

export type { ApiSecenegi };
