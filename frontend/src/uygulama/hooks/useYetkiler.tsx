import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { api, type Sema } from '@/baglanti/api';
import { useOturum } from '@/baglanti/oturum';
import { yetkiAnahtari } from './yetkiAnahtari';

/**
 * Ekranın bölüm, blok ve alan izinleri. İzinler sunucudan gelir.
 *
 * Anahtar üç katmanlıdır: `bugun.<bolum>`, `bugun.<bolum>.<blok>` ve
 * `bugun.<bolum>.<blok>.<alan>`. Alt anahtar yalnız bütün üst anahtarları da verildiyse açıktır.
 * Bu bir kolaylıktır. Asıl yetki sunucudadır. Sunucu izin verilmeyen veriyi göndermez.
 */

export type YetkiEkrani = Sema<'YetkiEkrani'>;

const EKRANLAR: readonly YetkiEkrani[] = ['bugun'];

export type YetkilerDurumu =
  | { durum: 'yukleniyor' }
  | { durum: 'hata'; tekrarDene: () => void }
  | { durum: 'hazir'; izinler: ReadonlySet<string> };

/**
 * Anahtar ve bütün üst anahtarları izinlerde varsa doğrudur.
 * Örneğin `bugun.rakamlar.sirket.tahsilat` için `bugun.rakamlar` ve `bugun.rakamlar.sirket` gerekir.
 */
export function yetkiliMi(izinler: ReadonlySet<string>, anahtar: string): boolean {
  const parcalar = anahtar.split('.');
  if (parcalar.length < 2) return false;
  for (let i = 2; i <= parcalar.length; i += 1) {
    if (!izinler.has(parcalar.slice(0, i).join('.'))) return false;
  }
  return true;
}

/** Ekranın izinlerini sunucudan okur. Oturum gelmeden istek gitmez. */
export function useYetkiler(ekran: YetkiEkrani): YetkilerDurumu {
  const { oturum } = useOturum();
  const rol = oturum?.aktifRol ?? null;
  const sorgu = useQuery({
    queryKey: yetkiAnahtari(ekran, rol),
    queryFn: async () => {
      const { data } = await api.GET('/yetkiler', { params: { query: { ekran } } });
      if (!data) throw new Error('Yetkiler boş geldi.');
      return new Set(data.izinler) as ReadonlySet<string>;
    },
    enabled: rol !== null,
  });
  if (sorgu.isError) return { durum: 'hata', tekrarDene: () => void sorgu.refetch() };
  if (sorgu.isPending) return { durum: 'yukleniyor' };
  return { durum: 'hazir', izinler: sorgu.data };
}

function ekranBul(anahtar: string): YetkiEkrani | null {
  const ilk = anahtar.split('.')[0];
  return EKRANLAR.find((e) => e === ilk) ?? null;
}

/**
 * İzin verilen içeriği çizer. İzin yoksa ya da izinler yükleniyorsa hiçbir şey çizmez.
 * Ekran anahtarın ilk parçasından okunur. Örnek: `<Yetkili anahtar="bugun.olaylar.liste">`.
 */
export function Yetkili({ anahtar, children }: { anahtar: string; children: ReactNode }) {
  const ekran = ekranBul(anahtar);
  const durum = useYetkiler(ekran ?? 'bugun');
  if (ekran === null) return null;
  if (durum.durum !== 'hazir' || !yetkiliMi(durum.izinler, anahtar)) return null;
  return <>{children}</>;
}
