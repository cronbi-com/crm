import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useOturum } from '@/baglanti/oturum';
import { tarih } from '@/uygulama/bicim';
import { useGorevIzleri } from '@/uygulama/hooks/useGorevIzleri';
import type { GorevDegisikligi } from '@/uygulama/hooks/useGorevYazma';
import { useNotEkle, type FormVerisi, type Gorev, type KayitTuru } from '../sorgular';
import { cevapGelmediMi, yazmaHatasi } from './model';
import { useYaziSilmeYetkisi } from './silme/useSilmeYetkisi';
import { useIzinler } from './useIzinler';

/**
 * Görevi yerinde tamamlama, geri alma, erteleme, düzenleme ve takip görevi ekleme.
 * Aynı görevin isteği sürerken ikinci istek gönderilmez. Sonuç yalın bir cümleyle döner.
 * Sürüm eskiyse sunucu 409 döner. O zaman sunucunun cümlesi gösterilir ve liste yenilenir.
 */
export function useGorevIslemi() {
  const { t } = useTranslation();
  const { izler, degistir, takipEkle } = useGorevIzleri();
  const { yazabilir } = useIzinler();
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  const tamamMi = (gorev: Gorev): boolean => {
    const iz = izler[gorev.kod];
    return iz?.bekliyor ? iz.tamam : gorev.durum === 'tamamlandi';
  };

  async function gonder(gorev: Gorev, degisiklik: GorevDegisikligi, formSurumu?: string) {
    if (!yazabilir) return null;
    setSonuc(null);
    setHata(null);
    return degistir(gorev, degisiklik, tamamMi(gorev), formSurumu);
  }

  function yap(gorev: Gorev, degisiklik: GorevDegisikligi, cumle: (yeni: Gorev) => string) {
    gonder(gorev, degisiklik).then(
      (yeni) => {
        if (yeni) setSonuc(cumle(yeni));
      },
      (h: unknown) => setHata(yazmaHatasi(t, h)),
    );
  }

  return {
    /** Açık görevi tamamlar. Tamamlanan görevi yeniden açar. */
    degistir: (gorev: Gorev) =>
      yap(gorev, { durum: tamamMi(gorev) ? 'acik' : 'tamamlandi' }, (yeni) =>
        yeni.durum === 'tamamlandi' ? t('crm:gorevler.tamamlandi') : t('crm:gorevler.acildi'),
      ),
    /** Görevi yarına ya da haftaya alır. Yeni günü sunucu hesaplar. */
    ertele: (gorev: Gorev, gun: 'yarin' | 'haftaya') =>
      yap(gorev, { ertele: gun }, (yeni) =>
        t('crm:gorevler.gunuDegisti', { tarih: tarih(yeni.bitis_tarihi) }),
      ),
    /** Formdaki bilgileri yazar. Hata formda gösterilir. */
    duzenle: async (gorev: Gorev, alanlar: FormVerisi, surum: string) => {
      await gonder(gorev, { alanlar }, surum);
      setSonuc(t('crm:gorevler.duzenlendi'));
    },
    /** Biten görevin kaydına sıradaki takip görevini ekler. Hata formda gösterilir. */
    takipEkle: async (gorev: Gorev, alanlar: FormVerisi) => {
      await takipEkle(gorev, alanlar);
      setSonuc(t('crm:gorevler.takipEklendi'));
    },
    /** Kullanıcı görevi tamamlayabiliyorsa doğrudur. İzni sunucu verir. */
    yazabilir,
    bekliyorMu: (gorev: Gorev): boolean => izler[gorev.kod]?.bekliyor ?? false,
    /**
     * Görev kutusu işaretli mi? İstek sürerken kullanıcının seçtiği değer hemen görünür.
     * İstek hata verirse kutu sunucudaki değere geri döner.
     */
    tamamMi,
    /** Görev bu ekranda bittiyse doğrudur. Satır o zaman "Geri alın" düğmesini gösterir. */
    geriAlinabilir: (gorev: Gorev): boolean => tamamMi(gorev) && izler[gorev.kod] !== undefined,
    /** Kayıtta açık görev kalmadıysa doğrudur. Satır yeni takip görevi önerir. */
    siradakiOnerilir: (gorev: Gorev): boolean =>
      tamamMi(gorev) && (izler[gorev.kod]?.siradaki ?? false),
    /** Görevin bu ekrandaki son hâli. Görev bu ekranda değişmediyse `null`. */
    sonHali: (kod: string): Gorev | null => izler[kod]?.gorev ?? null,
    /** Görevde bu ekranda işlem yapıldıysa doğrudur. */
    izliMi: (kod: string): boolean => izler[kod] !== undefined,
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
  const silmeAcik = useYaziSilmeYetkisi();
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
    /** Silmesi kapalı sitede notun silme düğmesi çizilmez. */
    silmeAcik,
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
    /** Yazıyı sıraya koyar. Kayıt bitince çözülür, kaydedilemezse hata verir. */
    yaz: (metin: string) => ekleme.yaz({ kayit_turu: kayitTuru, kayit_kodu: kayitKodu, metin }),
    kaydediyor,
    /** Kaydı süren ve kaydedilemeyen notlar, eskiden yeniye. Liste bunları beklemeden gösterir. */
    bekleyenler: ekleme.bekleyenler.map(({ kimlik, metin, hata: neden }) => ({
      kimlik,
      metin,
      hata: neden === null ? null : yazmaHatasi(t, neden),
      /** Cevap gelmedi. Not kaydedilmiş olabilir. */
      cevapsiz: neden !== null && cevapGelmediMi(neden),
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

/** Yazıyı kendi alanında tutan sayfanın kullandığı tam model. */
export type NotYazimi = ReturnType<typeof useNotIslemi>;
/** Not listesinin ve yazı alanının kullandığı kısım. */
export type NotIslemi = Omit<NotYazimi, 'yaz'>;
