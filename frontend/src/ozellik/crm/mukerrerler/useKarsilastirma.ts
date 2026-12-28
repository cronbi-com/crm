/**
 * İki kaydı karşılaştırma penceresinin ViewModel kancası.
 *
 * Kullanıcı kalacak kaydı ve her farklı bilgide kalacak değeri seçer.
 * Kurallar sunucudan gelir: zorunlu kayıt, önerilen kayıt ve seçilemeyen alan.
 * Kullanıcı seçmezse kalan kaydın değeri kalır. O değer boşsa öteki kaydın değeri kalır.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiHatasi } from '@/baglanti/api';
import { hataMesaji } from '../ortak/model';
import { useBirlestir } from '../sorgular';
import { karsilastirmaModeli } from './karsilastirmaModeli';
import { useKarsilastirmaSorgusu, type KayitCifti } from './sorgular';

export function useKarsilastirma(cift: KayitCifti, bitti: () => void) {
  const { t } = useTranslation();
  const sorgu = useKarsilastirmaSorgusu(cift);
  const birlestirme = useBirlestir();
  const [kalanSecimi, setKalanSecimi] = useState<string>();
  const [secimler, setSecimler] = useState<Record<string, string>>({});
  const [onayda, setOnayda] = useState(false);

  const model = sorgu.data
    ? karsilastirmaModeli(t, sorgu.data, { ilkKalan: cift.bir, kalanSecimi, secimler })
    : null;

  function birlestir() {
    if (!model || model.engel || birlestirme.isPending) return;
    birlestirme.mutate(
      {
        kayit_turu: cift.tur,
        kaynak_kodu: model.silinen.kod,
        hedef_kodu: model.kalan.kod,
        ...(model.silinen.surum ? { kaynak_surum: model.silinen.surum } : {}),
        ...(model.kalan.surum ? { hedef_surum: model.kalan.surum } : {}),
        alanlar: Object.fromEntries(model.farklar.map((a) => [a.kod, a.secili])),
      },
      {
        onSuccess: bitti,
        onError: (hata) => {
          // Kayıt bu arada değişti. Kullanıcı yeni bilgileri görür ve yeniden seçer.
          if (hata instanceof ApiHatasi && hata.durum === 409) {
            setOnayda(false);
            void sorgu.refetch();
          }
        },
      },
    );
  }

  return {
    sorgu,
    model,
    onayda,
    onayaGec: () => {
      birlestirme.reset();
      setOnayda(true);
    },
    geriDon: () => setOnayda(false),
    kalaniSec: setKalanSecimi,
    degerSec: (alan: string, kod: string) => setSecimler((eski) => ({ ...eski, [alan]: kod })),
    birlestir,
    birlesiyor: birlestirme.isPending,
    hata: birlestirme.error ? (hataMesaji(birlestirme.error) ?? t('crm:durum.islemHatasi')) : null,
  };
}

export type KarsilastirmaModeli = ReturnType<typeof useKarsilastirma>;
