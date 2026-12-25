/**
 * Kişiler ekranı açılınca bağlı rehberi sessizce eşitler ve iş bitince listeyi yeniler.
 * Google ve Microsoft kişi değişikliğini haber vermez. Zamanlanmış iş de yoktur.
 * Bu yüzden rehberdeki değişiklik, kullanıcı kişilerine bakınca gelir. Hata ekranı kesmez.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { sorguAnahtari } from '@/baglanti/api';
import { useBaglantiEsitle, useBaglantilarSorgusu, type Baglanti } from '../sorgular';
import { BEKLEME_SINIRI, REHBER_TAZELIGI, SORMA_ARALIGI } from './baglantiModeli';

export function useRehberTazele(simdi: () => number = Date.now) {
  const istemci = useQueryClient();
  /** Süren eşitlemeler, başlamadan önceki hâliyle. Son eşitleme zamanı değişince iş bitmiştir. */
  const [suren, setSuren] = useState<readonly Baglanti[]>([]);
  const { data } = useBaglantilarSorgusu(suren.length > 0 ? SORMA_ARALIGI : false);
  const { mutateAsync } = useBaglantiEsitle();
  const istendi = useRef(false);

  useEffect(() => {
    if (!data || istendi.current) return;
    istendi.current = true;
    const eskiler = data.baglantilar.filter(
      (b) =>
        b.is === 'kisi' &&
        b.durum === 'bagli' &&
        (!b.son_esitleme || simdi() - Date.parse(b.son_esitleme) > REHBER_TAZELIGI),
    );
    if (eskiler.length === 0) return;
    void Promise.allSettled(eskiler.map((b) => mutateAsync(b.tur))).then((sonuclar) =>
      setSuren(eskiler.filter((_, i) => sonuclar[i]?.status === 'fulfilled')),
    );
  }, [data, mutateAsync, simdi]);

  const kalan = suren.filter((o) =>
    data?.baglantilar.some(
      (b) => b.tur === o.tur && b.durum === 'bagli' && b.son_esitleme === o.son_esitleme,
    ),
  );
  if (kalan.length !== suren.length) setSuren(kalan);

  useEffect(() => {
    if (suren.length === 0) return undefined;
    const sayac = window.setTimeout(() => setSuren([]), BEKLEME_SINIRI);
    return () => {
      window.clearTimeout(sayac);
      void istemci.invalidateQueries({ queryKey: sorguAnahtari.crm() });
    };
  }, [suren, istemci]);
}
