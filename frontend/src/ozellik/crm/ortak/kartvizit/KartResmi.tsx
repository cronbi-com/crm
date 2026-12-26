import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sorguAnahtari } from '@/baglanti/api';
import { useSahaFotosu } from '@/baglanti/saha';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon } from '@/tasarim/simge';
import { ekGetir } from '../../sorgular';
import { hataMesaji } from '../model';
import { ADIM, EN_AZ_OLCEK, EN_COK_OLCEK, type KartFotosu } from './kart';
import stiller from './kartvizit.module.css';
import { yakinlastirmaKur, type Yakinlastirma } from './yakinlastirma';

/**
 * Tek kartın fotoğrafı. Sunucudaki fotoğraf yetkili istekle alınır: `<img src>` oturum taşımaz.
 * Fotoğraf bellekte yalnız ekranda durduğu sürece kalır.
 */
export function KartResmi({ foto, ad }: { foto: KartFotosu; ad: string }) {
  const { t } = useTranslation();
  const [olcek, setOlcek] = useState(EN_AZ_OLCEK);
  const [yakin, setYakin] = useState<Yakinlastirma | null>(null);
  const sahneyiKur = useCallback((sahne: HTMLDivElement | null) => {
    if (!sahne) return undefined;
    const kol = yakinlastirmaKur(sahne, setOlcek);
    setYakin(kol);
    return kol.birak;
  }, []);
  const yerel = foto.yerel ?? false;
  const cihazdaki = useSahaFotosu(yerel ? foto.kod : undefined);
  const sorgu = useQuery({
    queryKey: sorguAnahtari.crmKartFotografi(foto.kod),
    queryFn: () => ekGetir(foto.kod),
    enabled: !yerel,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const blob = yerel ? cihazdaki : sorgu.data;
  const bagla = useCallback(
    (resim: HTMLImageElement | null) => {
      if (!resim || !blob) return undefined;
      // Sunucu dosyayı indirme türüyle verir. Fotoğrafın gerçek türünü tarayıcı kendisi okur.
      const adres = URL.createObjectURL(blob.slice(0, blob.size, 'image/jpeg'));
      resim.src = adres;
      return () => URL.revokeObjectURL(adres);
    },
    [blob],
  );

  if (yerel ? cihazdaki === null : sorgu.isError) {
    return (
      <HataDurumu
        baslik={t('kartvizit:acilamadi')}
        aciklama={yerel ? t('kartvizit:yeniCekin') : hataMesaji(sorgu.error)}
        {...(yerel ? {} : { tekrarDene: () => void sorgu.refetch() })}
        yuzey="yok"
      />
    );
  }
  if (!blob) return <YukleniyorDurumu metin={t('kartvizit:aciliyor')} />;

  return (
    <>
      <div
        ref={sahneyiKur}
        className={stiller.sahne}
        role="region"
        aria-label={t('kartvizit:sahne')}
        tabIndex={0}
        data-olcek={olcek.toFixed(1)}
        onDoubleClick={(olay) => yakin?.degistir(olay)}
      >
        <img ref={bagla} alt={ad} className={stiller.resim} draggable={false} />
      </div>
      <div className={stiller.satir}>
        <IkincilDugme
          className={stiller.dugme}
          icon={<MagnifyingGlassPlusIcon aria-hidden size={20} />}
          disabled={olcek >= EN_COK_OLCEK}
          onClick={() => yakin?.olcekle(olcek * ADIM)}
        >
          {t('kartvizit:yakin')}
        </IkincilDugme>
        <IkincilDugme
          className={stiller.dugme}
          icon={<MagnifyingGlassMinusIcon aria-hidden size={20} />}
          disabled={olcek <= EN_AZ_OLCEK}
          onClick={() => yakin?.olcekle(olcek / ADIM)}
        >
          {t('kartvizit:uzak')}
        </IkincilDugme>
      </div>
    </>
  );
}
