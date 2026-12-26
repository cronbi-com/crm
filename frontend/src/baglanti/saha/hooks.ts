import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/baglanti/api';
import { sorguAnahtari } from '@/baglanti/api/sorgular/anahtarlar';
import { CRM_KIPI } from '@/baglanti/kip';
import { useOturum } from '@/baglanti/oturum';
import {
  abone,
  gitmeyenler,
  sahaAc,
  sahaBaglantisi,
  sahaDurumu,
  sahaKapat,
  sekmeleriEsitle,
} from './depo';
import { isleriGonder } from './gonderici';
import type { SahaBaglantisi, SahaDurumu } from './tipler';

/** Bağlantı koptuktan sonra yeniden deneme araları. Son ara tekrar eder. */
const ARALAR_MS = [3_000, 10_000, 30_000, 60_000];

export function useSaha(): SahaDurumu {
  return useSyncExternalStore(abone, sahaDurumu, sahaDurumu);
}

export function useSahaBaglantisi(): SahaBaglantisi {
  return useSyncExternalStore(abone, sahaBaglantisi, sahaBaglantisi);
}

/**
 * Kullanıcı hızlı kayıt açabilir mi? İzni sunucu verir. Sorgu CRM ekranlarıyla ortaktır, ikinci istek gitmez.
 * `etkin` yanlışsa sunucuya sorulmaz. Örneğin satış takibi menüsü olmayan rolde.
 */
export function useHizliKayitIzni(etkin: boolean): boolean {
  const sorgu = useQuery({
    queryKey: sorguAnahtari.crmIzinler(),
    queryFn: async ({ signal }) => {
      const { data } = await api.GET('/crm/izinler', { signal });
      if (!data) throw new Error('İzinler okunamadı.');
      return data;
    },
    staleTime: 60_000,
    retryOnMount: false,
    enabled: etkin && !CRM_KIPI,
  });
  return sorgu.data?.kayit_yazabilir ?? false;
}

/**
 * Cihazdaki bekleyen kayıtları oturumdaki kullanıcıya bağlar ve gönderir. Uygulamada bir kez kurulur.
 * Bağlantı gelince, sayfa yeniden görününce ve belli aralarla yeniden dener. Zamanlanmış iş kurmaz:
 * sayfa kapalıyken hiçbir şey çalışmaz.
 */
export function useSahaEsitleme(): void {
  const { oturum, yukleniyor, hata } = useOturum();
  const istemci = useQueryClient();
  const proje = oturum?.proje;
  const eposta = oturum?.kullanici.eposta;
  const kapandi = !yukleniyor && !hata && !oturum;

  useEffect(() => {
    if (kapandi) sahaKapat();
  }, [kapandi]);

  useEffect(() => {
    if (CRM_KIPI || !proje || !eposta) return undefined;
    sahaAc({ proje, eposta });
    let sira = 0;
    let zaman: ReturnType<typeof setTimeout> | undefined;
    let bekleyen = -1;

    const dene = () => {
      clearTimeout(zaman);
      void isleriGonder().then(() => {
        clearTimeout(zaman);
        const kaldi = sahaDurumu().isler.some((i) => i.durum === 'bekliyor');
        if (!kaldi || sahaBaglantisi() === 'var') {
          sira = 0;
          return;
        }
        zaman = setTimeout(dene, ARALAR_MS[Math.min(sira, ARALAR_MS.length - 1)]);
        sira += 1;
      });
    };
    const hemen = () => {
      sira = 0;
      dene();
    };
    const gorununce = () => {
      if (document.visibilityState === 'visible') hemen();
    };
    // Giden her iş CRM ekranlarındaki veriyi değiştirir. Ekranlar yeniden okur.
    const izle = () => {
      const sayi = gitmeyenler(sahaDurumu()).length;
      if (sayi < bekleyen) void istemci.invalidateQueries({ queryKey: ['crm'] });
      bekleyen = sayi;
    };
    izle();
    const birak = abone(izle);
    const sekmeleriBirak = sekmeleriEsitle();
    window.addEventListener('online', hemen);
    document.addEventListener('visibilitychange', gorununce);
    dene();
    return () => {
      clearTimeout(zaman);
      birak();
      sekmeleriBirak();
      window.removeEventListener('online', hemen);
      document.removeEventListener('visibilitychange', gorununce);
    };
  }, [proje, eposta, istemci]);
}
