/**
 * Kişi kartı dosyasını indirir. Telefon ve bilgisayar dosyayı kendi rehberinde açar.
 * Kod verilmezse dosya kullanıcının sorumlu olduğu bütün kişileri taşır.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { dosyaIndir, hataMesaji } from '../ortak/model';
import { kisiKartiGetir } from '../sorgular';

export function useKisiKarti(kod?: string) {
  const { t } = useTranslation();
  const [bekliyor, setBekliyor] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  async function indir() {
    if (bekliyor) return;
    setBekliyor(true);
    setSonuc(null);
    setHata(null);
    try {
      const kart = await kisiKartiGetir(kod);
      if (kart.kisi_sayisi === 0) {
        setSonuc(t('crm:baglanti.telefon.kart.bos'));
        return;
      }
      dosyaIndir(new Blob([kart.icerik], { type: 'text/vcard;charset=utf-8' }), kart.dosya_adi);
      setSonuc(t('crm:baglanti.telefon.kart.indirildi'));
    } catch (h) {
      setHata(hataMesaji(h) ?? t('crm:durum.islemHatasi'));
    } finally {
      setBekliyor(false);
    }
  }

  return { indir, bekliyor, sonuc, hata };
}
