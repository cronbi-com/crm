/**
 * Düzenleme formunun dayandığı kayıt: değerler ve sürüm form açılırken birlikte saklanır.
 *
 * Sayfa kaydı arkada yenileyebilir. Form yine açıldığı andaki sürümü gönderir.
 * Kayıt o arada değiştiyse sunucu isteği reddeder ve kimsenin bilgisi ezilmez.
 * Kullanıcı yeni bilgileri kendisi getirir. Sürüm yalnız o zaman ilerler.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ApiHatasi } from '@/baglanti/api';
import type { Birlesme } from './kayitBirlestir';
import { crmYenile, type FormVerisi, type Gorev } from '../sorgular';

export interface KayitHali {
  degerler: FormVerisi;
  surum: string;
}

interface Acilis {
  taban: KayitHali;
  /** Form her değişince yeni ilk değerlerle baştan kurulur. */
  baslangic: FormVerisi;
  sira: number;
  /** Getirilen yeni bilgilerin özeti. Kullanıcı yeni bilgi getirmediyse `null`. */
  yenilenme: Pick<Birlesme, 'cakisan' | 'yenilenen'> | null;
}

export function useAcilisKaydi(acik: boolean, guncel: KayitHali | null) {
  const istemci = useQueryClient();
  const [acilis, setAcilis] = useState<Acilis | null>(null);
  const [acikti, setAcikti] = useState(false);
  const [eskidi, setEskidi] = useState(false);
  const [okuma, setOkuma] = useState<'yok' | 'suruyor' | 'bitti'>('yok');

  if (acik && !acikti && guncel) {
    setAcikti(true);
    setEskidi(false);
    setOkuma('yok');
    setAcilis({
      taban: guncel,
      baslangic: guncel.degerler,
      sira: (acilis?.sira ?? 0) + 1,
      yenilenme: null,
    });
  } else if (!acik && acikti) {
    // Kapanan formun değerleri kapanış hareketi bitene kadar durur.
    setAcikti(false);
  }

  /** Okunan yeni kayıt. Okuma bitmeden ya da kayıt aynıysa `null`. */
  const yeni =
    okuma === 'bitti' && acilis && guncel && guncel.surum !== acilis.taban.surum ? guncel : null;

  return {
    surum: acilis?.taban.surum ?? '',
    taban: acilis?.taban.degerler,
    baslangic: acilis?.baslangic,
    sira: acilis?.sira ?? 0,
    yenilenme: acilis?.yenilenme ?? null,
    /** Kayıt form açıkken değişti. Yeni bilgiler gelene kadar kaydetme yolu kapalıdır. */
    eskidi,
    okunuyor: okuma === 'suruyor',
    okunamadi: okuma === 'bitti' && !yeni,
    /** Kayıt silindi ya da açık listeden çıktı. Yeniden okumak onu geri getirmez. */
    bulunamadi: okuma === 'bitti' && !guncel,
    yeni,
    /** Hata eski sürümden geldiyse formu bekletir ve `true` döner. */
    eskidiMi: (hata: unknown): boolean => {
      if (!(hata instanceof ApiHatasi) || hata.kod !== 'surum-eski') return false;
      setEskidi(true);
      return true;
    },
    getir: async () => {
      setOkuma('suruyor');
      try {
        await crmYenile(istemci);
      } finally {
        setOkuma('bitti');
      }
    },
    /** Formu yeni kayda dayandırır. Değerleri çağıran birleştirir (`birlestir`). */
    dayandir: (kayit: KayitHali, { degerler, cakisan, yenilenen }: Birlesme) => {
      setAcilis({
        taban: kayit,
        baslangic: degerler,
        sira: (acilis?.sira ?? 0) + 1,
        yenilenme: { cakisan, yenilenen },
      });
      setEskidi(false);
      setOkuma('yok');
    },
    /** İki tarafın da değiştirdiği alanda kayıttaki bilgiyi forma yazar. Öteki alanlar kalır. */
    kayittakiniKullan: (ad: string, formdaki: FormVerisi) =>
      setAcilis(
        (eski) =>
          eski && {
            ...eski,
            baslangic: { ...formdaki, [ad]: eski.taban.degerler[ad] ?? null },
            sira: eski.sira + 1,
            yenilenme: eski.yenilenme && {
              ...eski.yenilenme,
              cakisan: eski.yenilenme.cakisan.filter((x) => x !== ad),
            },
          },
      ),
  };
}

export type AcilisKaydi = ReturnType<typeof useAcilisKaydi>;

/** Görev formunun dayandığı kayıt. Görev listeden düştüyse `null`. */
export const gorevFormu = (gorev: Gorev | undefined): KayitHali | null =>
  gorev
    ? {
        degerler: {
          baslik: gorev.baslik,
          bitis_tarihi: gorev.bitis_tarihi,
          hatirlatma: gorev.hatirlatma,
        },
        surum: gorev.surum,
      }
    : null;
