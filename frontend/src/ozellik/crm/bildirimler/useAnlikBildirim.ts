/**
 * "Anlık bildirim" bölümünün ViewModel kancası.
 *
 * Cihaz listesini backend verir. Bu tarayıcının izin durumunu tarayıcı kapısı söyler.
 * İzin sorusu yalnız kullanıcı düğmeye basınca açılır.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  gercekTarayici,
  IzinVerilmedi,
  useCrmKoku,
  type AnlikTarayici,
} from '@/baglanti/anlikBildirim';
import { api, sorguAnahtari, type Sema } from '@/baglanti/api';
import { tarih } from '@/uygulama/bicim';
import { hataMesaji, sayfaDurumu } from '../ortak/model';
import { useBildirimTercihleriSorgusu } from '../sorgular';

type Durum = Sema<'CrmAnlikBildirim'>;

function dolu<T>(veri: T | undefined): T {
  if (veri === undefined) throw new Error('Sunucu boş yanıt döndü.');
  return veri;
}

/** Kullanıcının anlık bildirim açtığı cihazlar. Tercih bölümü de bu listeyi okur. */
export function useAnlikCihazlarSorgusu() {
  return useQuery({
    queryKey: sorguAnahtari.crmAnlikBildirim(),
    queryFn: async ({ signal }) => dolu((await api.GET('/crm/anlik-bildirim', { signal })).data),
  });
}

export function useAnlikBildirim(tarayici: AnlikTarayici = gercekTarayici) {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const kok = useCrmKoku();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [engelli, setEngelli] = useState(() => tarayici.engelli());

  const liste = useAnlikCihazlarSorgusu();
  const tercihler = useBildirimTercihleriSorgusu();
  const buTarayici = useQuery({
    queryKey: sorguAnahtari.crmAnlikBuCihaz(),
    queryFn: () => tarayici.kod().catch(() => null),
    staleTime: 0,
  });

  const yaz = async (veri: Durum) => {
    istemci.setQueryData(sorguAnahtari.crmAnlikBildirim(), veri);
    await istemci.invalidateQueries({ queryKey: sorguAnahtari.crmAnlikBuCihaz() });
  };
  const islem = useMutation({
    mutationFn: async (is: { ad: 'ac' } | { ad: 'kaldir' | 'dene'; kod: string }) => {
      if (is.ad === 'ac') {
        const bilgi = await tarayici.ac(liste.data?.acik_anahtar ?? '', kok);
        await yaz(dolu((await api.POST('/crm/anlik-bildirim/cihazlar', { body: bilgi })).data));
        return t('crm:anlik.acildi');
      }
      const yol = { params: { path: { kod: is.kod } } };
      if (is.ad === 'dene') {
        const { data } = await api.POST('/crm/anlik-bildirim/cihazlar/{kod}/dene', yol);
        await istemci.invalidateQueries({ queryKey: sorguAnahtari.crmAnlikBildirim() });
        return dolu(data).cumle;
      }
      await yaz(dolu((await api.DELETE('/crm/anlik-bildirim/cihazlar/{kod}', yol)).data));
      if (is.kod === buTarayici.data) {
        // Backend kaydı silindi. Tarayıcı aboneliği kalsa bile bu cihaza bildirim gitmez.
        await tarayici.kapat().catch(() => undefined);
        await istemci.invalidateQueries({ queryKey: sorguAnahtari.crmAnlikBuCihaz() });
      }
      return t('crm:anlik.kaldirildi');
    },
    onMutate: () => {
      setSonuc(null);
      setHata(null);
    },
    onSuccess: setSonuc,
    onError: (h) => {
      setEngelli(tarayici.engelli());
      if (h instanceof IzinVerilmedi) setHata(t('crm:anlik.izinVerilmedi'));
      else setHata(hataMesaji(h) ?? t('crm:anlik.acilamadi'));
    },
  });

  const cihazlar = liste.data?.cihazlar ?? [];
  const buCihaz = cihazlar.find((c) => c.kod === buTarayici.data) ?? null;
  const yap = (is: Parameters<typeof islem.mutate>[0]) => {
    if (!islem.isPending) islem.mutate(is);
  };

  return {
    durum: sayfaDurumu(true, liste),
    hataMesaji: hataMesaji(liste.error),
    tekrarDene: () => void liste.refetch(),
    hazir: liste.data?.hazir ?? false,
    cumle: liste.data?.cumle ?? '',
    destek: tarayici.destek(),
    engelli,
    /** Bu tarayıcıda bildirim açık mı? */
    acik: buCihaz !== null,
    /** Doğruysa cihaz açık olsa da bildirim gelmez: hiçbir türde anlık bildirim seçili değildir. */
    turSecilmedi: tercihler.data ? !tercihler.data.turler.some((x) => x.anlik) : false,
    /** Kullanıcının öteki cihazları. */
    otekiler: cihazlar
      .filter((c) => c !== buCihaz)
      .map((c) => ({ kod: c.kod, ad: c.ad, gun: tarih(c.eklendi) })),
    ac: () => yap({ ad: 'ac' }),
    dene: () => buCihaz && yap({ ad: 'dene', kod: buCihaz.kod }),
    kapat: () => buCihaz && yap({ ad: 'kaldir', kod: buCihaz.kod }),
    kaldir: (kod: string) => yap({ ad: 'kaldir', kod }),
    bekliyor: islem.isPending || buTarayici.isPending,
    /** Süren işin adı. Bekleme işareti yalnız basılan düğmede döner. */
    suren: islem.isPending ? islem.variables.ad : null,
    surenKod: islem.isPending && 'kod' in islem.variables ? islem.variables.kod : null,
    sonuc,
    hata,
  };
}

export type AnlikBildirimModeli = ReturnType<typeof useAnlikBildirim>;
