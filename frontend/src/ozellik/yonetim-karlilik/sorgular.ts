/**
 * Karlılık ucunun TanStack Query kancası.
 *
 * Bu dosya Model katmanıdır. Ekran API'yi yalnız bu kancayla çağırır.
 * Bütün tutarlar sunucudan gelir. Burada hesap yapılmaz.
 */
import { useQuery } from '@tanstack/react-query';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';

export type Karlilik = Sema<'Karlilik'>;
export type KarlilikSatiri = Sema<'KarlilikSatiri'>;
export type OrtakKarliligi = Karlilik['ortaklar'][number];
export type AyKarliligi = Karlilik['aylar'][number];

export function useKarlilik() {
  return useQuery({
    queryKey: sorguAnahtari.karlilik(),
    queryFn: async () => {
      const sonuc = await api.GET('/karlilik');
      if (sonuc.data === undefined) {
        throw new Error('Sunucu boş yanıt döndü.');
      }
      return sonuc.data;
    },
  });
}
