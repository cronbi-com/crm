import { useSyncExternalStore, type ComponentType } from 'react';

/**
 * Kabuk yuvaları.
 *
 * Bir özellik kabuğu düzenlemeden kabuğa parça ekler.
 * Özellik `src/ozellik/<ad>/yuvalar.ts` dosyasında `yuvaKaydet()` çağırır.
 * Kabuk bu dosyaları açılışta yükler.
 */
export type YuvaAdi = 'niyet-yuzeyi' | 'calisma-seridi' | 'karar-kuyrugu' | 'denetci' | 'cikis';

const kayitlar = new Map<YuvaAdi, ComponentType>();
const dinleyiciler = new Set<() => void>();

function bildir(): void {
  for (const dinleyici of dinleyiciler) {
    dinleyici();
  }
}

function abone(dinleyici: () => void): () => void {
  dinleyiciler.add(dinleyici);
  return () => {
    dinleyiciler.delete(dinleyici);
  };
}

/** Yuvaya bileşen kaydeder. Aynı yuvaya yeni kayıt eskisinin yerine geçer. */
export function yuvaKaydet(ad: YuvaAdi, bilesen: ComponentType): void {
  kayitlar.set(ad, bilesen);
  bildir();
}

/** Yuvadaki bileşeni döner. Kayıt yoksa `null` döner. */
export function useYuva(ad: YuvaAdi): ComponentType | null {
  return useSyncExternalStore(
    abone,
    () => kayitlar.get(ad) ?? null,
    () => kayitlar.get(ad) ?? null,
  );
}

/** Yalnız testler için: bütün kayıtları siler. */
export function yuvalariSifirla(): void {
  kayitlar.clear();
  bildir();
}
