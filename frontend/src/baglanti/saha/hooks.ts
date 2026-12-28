import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { api } from '@/baglanti/api';
import { sorguAnahtari } from '@/baglanti/api/sorgular/anahtarlar';
import { CRM_KIPI } from '@/baglanti/kip';
import { OTURUM_SORGU_ANAHTARI, oturumuBastanOku, useOturum, type Oturum } from '@/baglanti/oturum';
import {
  abone,
  anahtarYap,
  gitmeyenler,
  sahaAc,
  sahaAnahtari,
  sahaBaglantisi,
  sahaDurumu,
  sahaKapat,
  sahaYerYok,
  sekmeleriEsitle,
} from './depo';
import { fotoOku } from './fotoDepo';
import { isleriGonder, oturumTazelemeyiAyarla } from './gonderici';
import type { SahaBaglantisi, SahaDurumu } from './tipler';

/** Bağlantı koptuktan sonra yeniden deneme araları. Son ara tekrar eder. */
const ARALAR_MS = [3_000, 10_000, 30_000, 60_000];

export function useSaha(): SahaDurumu {
  return useSyncExternalStore(abone, sahaDurumu, sahaDurumu);
}

export function useSahaBaglantisi(): SahaBaglantisi {
  return useSyncExternalStore(abone, sahaBaglantisi, sahaBaglantisi);
}

/** Telefonda yer kalmadıysa doğrudur. Son fotoğraf o zaman yalnız sayfa açıkken durur. */
export function useSahaYerYok(): boolean {
  return useSyncExternalStore(abone, sahaYerYok, sahaYerYok);
}

/** Cihazdaki fotoğraf. Okunana kadar `undefined`, bulunamazsa `null` döner. */
export function useSahaFotosu(kimlik: string | undefined): Blob | null | undefined {
  const [okunan, setOkunan] = useState<{ kimlik: string; foto: Blob | null } | null>(null);
  useEffect(() => {
    if (!kimlik) return undefined;
    let gecerli = true;
    void fotoOku(kimlik)
      .catch(() => null)
      .then((foto) => {
        if (gecerli) setOkunan({ kimlik, foto });
      });
    return () => {
      gecerli = false;
    };
  }, [kimlik]);
  return okunan && okunan.kimlik === kimlik ? okunan.foto : undefined;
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
 *
 * Depo oturumdaki kullanıcının deposu olunca `true` döner. Ekran o zamana kadar çizilmez.
 * Böylece aynı sekmede başka biri girerse öncekinin yazdığı bir an bile görünmez.
 */
export function useSahaEsitleme(): boolean {
  const { oturum, yukleniyor, hata } = useOturum();
  const istemci = useQueryClient();
  const proje = oturum?.proje;
  const eposta = oturum?.kullanici.eposta;
  const kapandi = !yukleniyor && !hata && !oturum;

  useEffect(() => {
    if (kapandi) sahaKapat();
  }, [kapandi]);

  // Depo ekran boyanmadan açılır. Kullanıcı ara bir ekran görmez.
  useLayoutEffect(() => {
    if (!CRM_KIPI && proje && eposta) sahaAc({ proje, eposta });
  }, [proje, eposta]);
  const acik = useSyncExternalStore(abone, sahaAnahtari, sahaAnahtari);

  useEffect(() => {
    if (CRM_KIPI || !proje || !eposta) return undefined;
    let sira = 0;
    let zaman: ReturnType<typeof setTimeout> | undefined;
    let bekleyen = -1;

    oturumTazelemeyiAyarla(async () => {
      await istemci.refetchQueries({ queryKey: OTURUM_SORGU_ANAHTARI });
      const sorgu = istemci.getQueryState<Oturum | null>(OTURUM_SORGU_ANAHTARI);
      const yeni = sorgu?.status === 'success' ? sorgu.data : null;
      // Bu arada başka biri girdiyse önceki kişinin işi onun oturumuyla gitmez.
      if (!yeni) return false;
      return anahtarYap({ proje: yeni.proje, eposta: yeni.kullanici.eposta }) === sahaAnahtari();
    });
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
    const sekmeleriBirak = sekmeleriEsitle(() => oturumuBastanOku(istemci));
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

  return CRM_KIPI || !proje || !eposta || acik === anahtarYap({ proje, eposta });
}
