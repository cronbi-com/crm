import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { cihaziEsitle, useCrmKoku } from '@/baglanti/anlikBildirim';
import { api, ApiHatasi, sorguAnahtari, type Sema } from '@/baglanti/api';
import { OTURUM_SORGU_ANAHTARI, useOturumPortu } from '@/baglanti/oturum';

export type Hesap = Sema<'Hesabim'>;
export type KisiAlanlari = Sema<'HesabimGuncelleme'>;
export type ParolaAlanlari = Sema<'ParolaDegistirme'>;

export interface IsDurumu<Girdi> {
  yap: (girdi: Girdi, secenek?: { onSuccess?: () => void }) => void;
  /** Önceki sonucu siler. */
  sifirla: () => void;
  suruyor: boolean;
  oldu: boolean;
  /** Kullanıcının ne yapacağını söyleyen Türkçe metin. Hata yoksa boştur. */
  hata: string | null;
}

export interface HesabimModeli {
  hesap: Hesap | null;
  hata: boolean;
  yenidenDene: () => void;
  /** Hesabı ana uygulama yönetir. O zaman bu sayfa bilgileri yalnız gösterir. */
  anaUygulamada: boolean;
  kisi: IsDurumu<KisiAlanlari>;
  parola: IsDurumu<ParolaAlanlari> & {
    /** Parola değişti ama öteki cihazlardaki oturumlar kapanmadı. */
    oturumlarAcik: boolean;
  };
  digerCihazlar: IsDurumu<void>;
}

function dolu<T>(veri: T | undefined): T {
  if (veri === undefined) throw new Error('Hesap yanıtı boş geldi.');
  return veri;
}

/** Bağlantı istek gittikten sonra kopmuşsa sonuç bilinmez. Her iş için ne yapılacağı ayrı yazılır. */
function hataMetni(hata: Error | null, belirsiz: string, t: TFunction): string | null {
  if (!hata) return null;
  if (!(hata instanceof ApiHatasi)) return t('profil:hesap.genelHata');
  return hata.kod === 'sonuc-belirsiz' ? belirsiz : hata.mesaj;
}

/** "Hesabım" sayfasının durumu ve eylemleri. Kişi yalnız kendi hesabını okur ve yazar. */
export function useHesabim(): HesabimModeli {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const port = useOturumPortu();
  const kok = useCrmKoku();
  const sorgu = useQuery({
    queryKey: sorguAnahtari.hesabim(),
    queryFn: async () => dolu((await api.GET('/hesabim')).data),
  });
  const yaz = (yeni: Hesap) => istemci.setQueryData(sorguAnahtari.hesabim(), yeni);

  const kisi = useMutation({
    mutationFn: async (body: KisiAlanlari) => dolu((await api.PUT('/hesabim', { body })).data),
    onSuccess: (yeni) => {
      yaz(yeni);
      // Menüdeki ad oturumdan gelir.
      void istemci.invalidateQueries({ queryKey: OTURUM_SORGU_ANAHTARI });
    },
  });
  const parola = useMutation({
    mutationFn: async (body: ParolaAlanlari) =>
      dolu((await api.POST('/hesabim/parola', { body })).data),
    // Parola istemcinin belleğinde beklemez.
    gcTime: 0,
    onSuccess: (yeni) => {
      yaz(yeni);
      void cihaziEsitle(kok);
    },
  });
  const digerCihazlar = useMutation({
    mutationFn: async () => {
      await api.POST('/hesabim/diger-oturumlar/kapat');
    },
    onSuccess: () => void cihaziEsitle(kok),
  });

  return {
    hesap: sorgu.data ?? null,
    hata: sorgu.isError,
    yenidenDene: () => void sorgu.refetch(),
    anaUygulamada: port.hesapAnaUygulamada ?? false,
    kisi: {
      yap: kisi.mutate,
      sifirla: kisi.reset,
      suruyor: kisi.isPending,
      oldu: kisi.isSuccess,
      hata: hataMetni(kisi.error, t('profil:hesap.kisiBelirsiz'), t),
    },
    parola: {
      yap: parola.mutate,
      sifirla: parola.reset,
      suruyor: parola.isPending,
      oldu: parola.isSuccess,
      oturumlarAcik: parola.data?.diger_oturumlar_kapandi === false,
      hata: hataMetni(parola.error, t('profil:parola.belirsiz'), t),
    },
    digerCihazlar: {
      yap: digerCihazlar.mutate,
      sifirla: digerCihazlar.reset,
      suruyor: digerCihazlar.isPending,
      oldu: digerCihazlar.isSuccess,
      hata: hataMetni(digerCihazlar.error, t('profil:cihazlar.belirsiz'), t),
    },
  };
}
