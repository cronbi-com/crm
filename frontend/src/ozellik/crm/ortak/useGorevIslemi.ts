import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOturum } from '@/baglanti/oturum';
import {
  useGorevDurumuDegistir,
  useNotEkle,
  type Gorev,
  type GorevDurumu,
  type KayitTuru,
} from '../sorgular';
import { hataMesaji } from './model';
import { useIzinler } from './useIzinler';

/**
 * Görevi tamamlama ve yeniden açma eylemi.
 * İstek sürerken ikinci istek gönderilmez. Sonuç yalın bir cümleyle döner.
 * Sürüm eskiyse sunucu 409 döner. O zaman sunucunun cümlesi gösterilir ve liste yenilenir.
 */
export function useGorevIslemi() {
  const { t } = useTranslation();
  const degisim = useGorevDurumuDegistir();
  const { yazabilir } = useIzinler();
  // Kullanıcının seçtiği değer tıklama anında burada tutulur. Böylece kutu aynı olayda işaretlenir.
  const [bekleyen, setBekleyen] = useState<{ kod: string; durum: GorevDurumu } | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  function degistir(gorev: Gorev) {
    if (bekleyen !== null || !yazabilir) return;
    const durum: GorevDurumu = gorev.durum === 'acik' ? 'tamamlandi' : 'acik';
    setBekleyen({ kod: gorev.kod, durum });
    setSonuc(null);
    setHata(null);
    degisim.mutate(
      { kod: gorev.kod, durum, surum: gorev.surum },
      {
        onSuccess: () =>
          setSonuc(
            durum === 'tamamlandi' ? t('crm:gorevler.tamamlandi') : t('crm:gorevler.acildi'),
          ),
        onError: (h) => setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi')),
        // Liste yenilendikten sonra çağrılır. Böylece kutu arada eski değere dönmez.
        onSettled: () => setBekleyen(null),
      },
    );
  }

  return {
    degistir,
    /** Kullanıcı görevi tamamlayabiliyorsa doğrudur. İzni sunucu verir. */
    yazabilir,
    /** İsteği süren görevin kodu. İstek yoksa `null`. */
    bekleyenKod: bekleyen?.kod ?? null,
    /**
     * Görev kutusu işaretli mi? İstek sürerken kullanıcının seçtiği değer hemen görünür.
     * İstek hata verirse kutu sunucudaki değere geri döner.
     */
    tamamMi: (gorev: Gorev): boolean =>
      bekleyen?.kod === gorev.kod ? bekleyen.durum === 'tamamlandi' : gorev.durum === 'tamamlandi',
    sonuc,
    hata,
  };
}

export type GorevIslemi = ReturnType<typeof useGorevIslemi>;

/**
 * Kayda not ekleme eylemi. Taslak metin burada durur.
 * Not gönderilince alan hemen boşalır ve not sıraya girer. Bağlantı yavaşken de sıradaki not yazılır.
 * Kaydedilemeyen not listede kalır. Kişi onu yeniden gönderir ya da siler.
 */
export function useNotIslemi(kayitTuru: KayitTuru, kayitKodu: string) {
  const { t } = useTranslation();
  const ekleme = useNotEkle(kayitTuru, kayitKodu);
  const { yazabilir } = useIzinler();
  const { oturum } = useOturum();
  const [taslak, setTaslak] = useState('');
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const kaydediyor = ekleme.bekleyenler.some((not) => not.hata === null);

  function gonder(metin: string) {
    setSonuc(null);
    ekleme.ekle(
      { kayit_turu: kayitTuru, kayit_kodu: kayitKodu, metin },
      { onSuccess: () => setSonuc(t('crm:notlar.kaydedildi')) },
    );
  }

  function kaydet() {
    if (!yazabilir) return;
    const metin = taslak.trim();
    if (metin.length === 0) {
      setHata(t('crm:notlar.once'));
      return;
    }
    setHata(null);
    setTaslak('');
    gonder(metin);
  }

  return {
    /** Kullanıcı not yazabiliyorsa doğrudur. İzni sunucu verir. */
    yazabilir,
    /** Notu yazacak kişi. Yazı alanının solunda resmi durur. */
    ben: { ad: oturum?.kullanici.ad ?? '', resim: oturum?.kullanici.resim ?? null },
    taslak,
    taslakDegistir: (metin: string) => {
      setTaslak(metin);
      setHata(null);
      // Yeni not yazılırken eski notun sonucu durmaz. Kişi yeni notu kaydedildi sanmaz.
      setSonuc(null);
    },
    kaydet,
    kaydediyor,
    /** Kaydı süren ve kaydedilemeyen notlar, eskiden yeniye. Liste bunları beklemeden gösterir. */
    bekleyenler: ekleme.bekleyenler.map(({ kimlik, metin, hata: neden }) => ({
      kimlik,
      metin,
      hata: neden === null ? null : (hataMesaji(neden) ?? t('crm:durum.islemHatasi')),
    })),
    yenidenGonder: (kimlik: number) => {
      const not = ekleme.bekleyenler.find((b) => b.kimlik === kimlik);
      if (!not?.hata) return;
      ekleme.sil(kimlik);
      gonder(not.metin);
    },
    sil: ekleme.sil,
    sonuc: kaydediyor ? t('crm:notlar.kaydediliyor') : sonuc,
    hata,
  };
}

export type NotIslemi = ReturnType<typeof useNotIslemi>;
