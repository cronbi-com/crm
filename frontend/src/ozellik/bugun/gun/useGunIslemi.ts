import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { tarih } from '@/uygulama/bicim';
import { useGorevIzleri } from '@/uygulama/hooks/useGorevIzleri';
import { yerindeTut, type TutulanSatir } from '@/uygulama/hooks/yerindeTut';
import type { SatirModeli } from '../ortak/satir';
import type { BolumKimligi } from './model';

/** Satırdaki işlemin ekranda görünen hâli. */
export interface SatirIslemi {
  tamam: boolean;
  bekliyor: boolean;
  /** Kayıtta açık görev kalmadıysa doğrudur. Satır yeni takip görevi önerir. */
  siradaki: boolean;
}

export interface GunBolumu {
  kimlik: BolumKimligi;
  baslik: string;
}

type Tutulan = TutulanSatir<SatirModeli> & { bolum: GunBolumu };

/**
 * "Bugün" satırlarında görev bitirme, geri alma, erteleme ve takip görevi ekleme.
 *
 * İşlem yapılan satır sayfadan çıkılana kadar yerinde durur. Liste kaymaz ve odak aynı satırda kalır.
 * Kullanıcı yanlış görevi bitirdiyse kutunun işaretini kaldırır. Görev eski yerine döner.
 */
export function useGunIslemi() {
  const { t } = useTranslation();
  const { izler, degistir, takipEkle, birak } = useGorevIzleri();
  const [tutulanlar, setTutulanlar] = useState<readonly Tutulan[]>([]);
  const [sonuc, setSonuc] = useState('');
  const [hata, setHata] = useState<string | null>(null);
  /** Takip görevi formu açık olan satır. */
  const [takipSatiri, setTakipSatiri] = useState<SatirModeli | null>(null);

  const izi = (satir: SatirModeli) => (satir.gorev ? izler[satir.gorev.kod] : undefined);
  const birakilmayanlar = tutulanlar.filter((x) => izi(x.satir));

  async function yap(
    satir: SatirModeli,
    yer: { bolum: GunBolumu; sira: number },
    degisiklik: Parameters<typeof degistir>[1],
  ) {
    const gorev = satir.gorev;
    if (!gorev || izi(satir)?.bekliyor) return;
    setHata(null);
    setSonuc('');
    if (!izi(satir)) {
      setTutulanlar((onceki) => [
        ...onceki.filter((x) => x.satir.anahtar !== satir.anahtar),
        { satir, ...yer },
      ]);
    }
    try {
      const yeni = await degistir(gorev, degisiklik, izi(satir)?.tamam ?? false);
      if (!yeni) return;
      if (degisiklik.ertele) {
        setSonuc(t('bugun:satir.ertelendi', { tarih: tarih(yeni.bitis_tarihi) }));
      } else if (degisiklik.durum === 'tamamlandi') {
        setSonuc(t('bugun:satir.tamamlandi'));
      } else {
        // Yeniden açılan görev sunucunun listesindeki satırına döner.
        birak(gorev.kod);
        setSonuc(t('bugun:satir.geriAlindi'));
      }
    } catch (h) {
      setHata(h instanceof ApiHatasi ? h.message : t('bugun:satir.islemHatasi'));
    }
  }

  return {
    /** İşlemin sonucunu söyleyen cümle. Ekran okuyucu kendiliğinden okur. */
    sonuc,
    hata,
    islemi: (satir: SatirModeli): SatirIslemi => ({
      tamam: izi(satir)?.tamam ?? false,
      bekliyor: izi(satir)?.bekliyor ?? false,
      siradaki: izi(satir)?.siradaki ?? false,
    }),
    /** Görevi bitirir. Bitmiş görevde işlemi geri alır. */
    bitir: (satir: SatirModeli, bolum: GunBolumu, sira: number) =>
      void yap(satir, { bolum, sira }, { durum: izi(satir)?.tamam ? 'acik' : 'tamamlandi' }),
    ertele: (satir: SatirModeli, bolum: GunBolumu, sira: number, gun: 'yarin' | 'haftaya') =>
      void yap(satir, { bolum, sira }, { ertele: gun }),
    /** Bölümün satırları. İşlem yapılan satır yerinde durur ve sonucunu söyler. */
    satirlar: (kimlik: BolumKimligi, sunucudan: readonly SatirModeli[]): SatirModeli[] => {
      const buradakiler = birakilmayanlar.filter((x) => x.bolum.kimlik === kimlik);
      // Satır başka bir bölümde tutuluyorsa burada ikinci kez çizilmez.
      const baskaBolumde = new Set(
        birakilmayanlar.filter((x) => x.bolum.kimlik !== kimlik).map((x) => x.satir.anahtar),
      );
      return yerindeTut(
        sunucudan.filter((satir) => !baskaBolumde.has(satir.anahtar)),
        buradakiler,
        (satir) => satir.anahtar,
      ).map((satir): SatirModeli => {
        const iz = izi(satir);
        if (!iz?.gorev) return satir;
        if (iz.tamam) {
          return {
            ...satir,
            vurgu: 'bilgi',
            sorumlu: null,
            durum: t(iz.takipEklendi ? 'bugun:satir.takipEklendi' : 'bugun:satir.tamamlandi'),
          };
        }
        return iz.gunDegisti
          ? {
              ...satir,
              vurgu: 'bilgi',
              durum: t('bugun:satir.ertelendi', { tarih: tarih(iz.gorev.bitis_tarihi) }),
            }
          : satir;
      });
    },
    /** Satırı tutulan bölümler. Son işi biten bölüm sunucudan gelmese de ekranda kalır. */
    tutulanBolumler: birakilmayanlar.map((x) => x.bolum),
    takip: {
      satir: takipSatiri,
      ac: setTakipSatiri,
      kapat: () => setTakipSatiri(null),
      ekle: async (alanlar: Record<string, unknown>) => {
        if (!takipSatiri?.gorev) return;
        await takipEkle(takipSatiri.gorev, alanlar);
        setSonuc(t('bugun:satir.takipEklendi'));
      },
    },
  };
}

export type GunIslemi = ReturnType<typeof useGunIslemi>;
