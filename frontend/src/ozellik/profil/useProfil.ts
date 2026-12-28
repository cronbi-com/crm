import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { api, ApiHatasi, sorguAnahtari, type Sema } from '@/baglanti/api';
import { jsonSemaMi, type FormVerisi, type JsonSema } from '@/katalog/semaForm';

export type ProfilKipi = 'ortak' | 'yonetim';

export interface OrtakOzeti {
  ortakKodu: string;
  tur: string;
  turAdi: string;
}

export interface VergiOzeti {
  /** Vergi profilinin kodu. AI düğmesi açıklamayı bu kodla ister. */
  kod: string;
  ad: string;
  aciklama: string;
  belgeTuru: Sema<'BelgeTuru'>;
  /** Sunucunun verdiği oran. Muhasebe belirlemediyse boştur. */
  stopajOrani: number | null;
}

export interface ProfilModeli {
  yukleniyor: boolean;
  hata: boolean;
  yenidenDene: () => void;
  /** Ortak bilgisi gelirse `ortak`, gelmezse `yonetim` olur. Veri yokken boştur. */
  kip: ProfilKipi | null;
  kullanici: Sema<'Kullanici'> | null;
  roller: Sema<'Rol'>[];
  ortak: OrtakOzeti | null;
  /** Türün şeması. `GET /sema/ortak-turu/{tur}` uç noktasından gelir. */
  sema: JsonSema | null;
  baslangic: FormVerisi | undefined;
  vergi: VergiOzeti | null;
  kaydet: (alanlar: FormVerisi) => void;
  kaydediliyor: boolean;
  /** Alan değişince çağrılır. Yeni yazılan daha kaydedilmedi. */
  kayitSonucunuSil: () => void;
  kaydedildi: boolean;
  /** Sunucunun Türkçe hata mesajı. Hata yoksa boştur. */
  kayitHatasi: string | null;
}

async function profilGetir(): Promise<Sema<'Profil'>> {
  const { data } = await api.GET('/profil');
  if (!data) throw new Error('Profil yanıtı boş geldi.');
  return data;
}

async function semaGetir(tur: string): Promise<Sema<'SemaBelgesi'>> {
  const { data } = await api.GET('/sema/ortak-turu/{tur}', { params: { path: { tur } } });
  if (!data) throw new Error('Şema yanıtı boş geldi.');
  return data;
}

async function profilGuncelle(alanlar: FormVerisi): Promise<Sema<'Profil'>> {
  const { data } = await api.PUT('/profil', { body: { alanlar } });
  if (!data) throw new Error('Profil yanıtı boş geldi.');
  return data;
}

/** Profil ekranının durumu ve eylemleri. Ekran yalnız bu değerleri çizer. */
export function useProfil(): ProfilModeli {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const profilSorgusu = useQuery({ queryKey: sorguAnahtari.profil(), queryFn: profilGetir });
  const profil = profilSorgusu.data;
  const tur = profil?.ortak?.tur ?? null;

  const semaSorgusu = useQuery({
    queryKey: sorguAnahtari.ortakTuruSemasi(tur ?? ''),
    queryFn: () => semaGetir(tur ?? ''),
    enabled: tur !== null,
  });

  const kayit = useMutation({
    mutationFn: profilGuncelle,
    onSuccess: (yeni) => {
      istemci.setQueryData(sorguAnahtari.profil(), yeni);
    },
  });

  const hamSema = semaSorgusu.data?.sema;
  const sema = tur !== null && jsonSemaMi(hamSema) ? hamSema : null;
  const semaGecersiz = tur !== null && semaSorgusu.isSuccess && sema === null;

  const ortak = profil?.ortak ?? null;
  const ortakOzeti = useMemo<OrtakOzeti | null>(
    () => (ortak ? { ortakKodu: ortak.ortak_kodu, tur: ortak.tur, turAdi: ortak.tur_adi } : null),
    [ortak],
  );
  const vergi = useMemo<VergiOzeti | null>(() => {
    if (!ortak) return null;
    const v = ortak.vergi_profili;
    return {
      kod: v.kod,
      ad: v.ad,
      aciklama: v.aciklama,
      belgeTuru: v.belge_turu,
      stopajOrani: v.stopaj_orani,
    };
  }, [ortak]);

  const { refetch: profiliYenile } = profilSorgusu;
  const { refetch: semayiYenile } = semaSorgusu;
  const yenidenDene = useCallback(() => {
    void profiliYenile();
    if (tur !== null) void semayiYenile();
  }, [profiliYenile, semayiYenile, tur]);

  const { mutate } = kayit;
  const kaydet = useCallback((alanlar: FormVerisi) => mutate(alanlar), [mutate]);

  const yukleniyor = profilSorgusu.isPending || (tur !== null && semaSorgusu.isPending);
  const hata = profilSorgusu.isError || semaSorgusu.isError || semaGecersiz;

  let kayitHatasi: string | null = null;
  if (kayit.error) {
    kayitHatasi = kayit.error instanceof ApiHatasi ? kayit.error.mesaj : t('profil:form.genelHata');
  }

  return {
    yukleniyor: yukleniyor && !hata,
    hata,
    yenidenDene,
    kip: profil ? (ortak ? 'ortak' : 'yonetim') : null,
    kullanici: profil?.kullanici ?? null,
    roller: profil?.roller ?? [],
    ortak: ortakOzeti,
    sema,
    baslangic: ortak?.alanlar,
    vergi,
    kaydet,
    kaydediliyor: kayit.isPending,
    kaydedildi: kayit.isSuccess,
    kayitSonucunuSil: kayit.reset,
    kayitHatasi,
  };
}
