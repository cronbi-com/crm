import { useSyncExternalStore } from 'react';
import {
  yeniKonusmaKodu,
  type AsistanKipi,
  type KaliciKonusmaDurumu,
  type KonusmaKaydi,
  type KonusmaListesi,
  type SohbetMesaji,
} from '@/baglanti/asistan';

/**
 * Konuşma deposu. Konuşma listesinin kalıcı yeridir.
 *
 * Liste `useAsistanKonusmalari` (Ant Design X `useXConversations`) ile yönetilir.
 * Her değişiklik buraya da yazılır. Kullanıcı sayfa değiştirince liste kaybolmaz.
 * Sayfa yenilenince liste silinir. Mesajlar burada durmaz. Mesajları sohbet kancası saklar.
 * Liste bir oturuma aittir. Kullanıcı, proje ya da rol değişince silinir.
 * Böylece ortak cihazda sonraki kişi önceki kişinin konuşmalarını görmez.
 */
export type NiyetKipi = 'ara' | AsistanKipi;

/** Ekranın gördüğü mesaj. Biçim bağlantı katmanından gelir. */
export type Mesaj = SohbetMesaji;

export interface DepoDurumu extends KaliciKonusmaDurumu {
  kip: NiyetKipi;
}

function ilkDurum(oturum: string | null = null): DepoDurumu {
  const ilk: KonusmaKaydi = { kimlik: yeniKonusmaKodu(), no: 1 };
  return { konusmalar: [ilk], aktif: ilk.kimlik, kip: 'sor', oturum };
}

let durum: DepoDurumu = ilkDurum();
const dinleyiciler = new Set<() => void>();

function degistir(yeni: DepoDurumu): void {
  durum = yeni;
  for (const d of dinleyiciler) d();
}

export const konusmaDeposu = {
  durum: (): DepoDurumu => durum,

  abone(dinleyici: () => void): () => void {
    dinleyiciler.add(dinleyici);
    return () => {
      dinleyiciler.delete(dinleyici);
    };
  },

  /**
   * Oturumu bildirir. Oturum değişirse bütün konuşmalar silinir.
   * Sayfa açılınca oturum bir an boştur. Bu sırada soru sorulmadıysa liste aynen kalır.
   * Böylece etkin konuşmanın kodu değişmez. Yarım kalan çalışma doğru konuşmada sürer.
   */
  oturumAyarla(oturum: string | null): void {
    if (durum.oturum === oturum) return;
    const bos = durum.oturum === null && durum.konusmalar.every((k) => k.baslik === undefined);
    degistir(bos ? { ...durum, oturum } : ilkDurum(oturum));
  },

  kipSec(kip: NiyetKipi): void {
    degistir({ ...durum, kip });
  },

  /** Konuşma listesini ve etkin konuşmayı yazar. */
  kaydet(liste: KonusmaListesi): void {
    degistir({ ...durum, konusmalar: liste.konusmalar, aktif: liste.aktif });
  },

  /** Yalnız testler için. */
  sifirla(): void {
    degistir(ilkDurum());
  },
};

export function useKonusmaDeposu(): DepoDurumu {
  return useSyncExternalStore(konusmaDeposu.abone, konusmaDeposu.durum, konusmaDeposu.durum);
}
