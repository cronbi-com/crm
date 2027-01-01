import { useQuery } from '@tanstack/react-query';
import { useLocation } from '@tanstack/react-router';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { sorguAnahtari } from '@/baglanti/api';
import { useSahaFotosu } from '@/baglanti/saha';
import { HataDurumu } from '@/katalog/HataDurumu';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { MagnifyingGlassMinusIcon, MagnifyingGlassPlusIcon } from '@/tasarim/simge';
import { ekGetir } from '../../sorgular';
import { hataMesaji } from '../model';
import { useFotografAdresi } from './fotografAdresi';
import { ADIM, EN_AZ_OLCEK, EN_COK_OLCEK, type KartFotosu } from './kart';
import stiller from './kartvizit.module.css';
import { yakinlastirmaKur, type Yakinlastirma } from './yakinlastirma';

/**
 * Ekran genişliği değişince kabuk kartı yeniden kurabilir. Yönlendiricinin o anki konum
 * nesnesi aynı kalır. Yeni pencerede nesne değişir. Geçmişe ve adrese bilgi yazılmaz.
 */
const sonDeneme = new WeakMap<object, { kod: string; sayi: number }>();

/**
 * Tek kartın fotoğrafı. Sunucudaki fotoğraf yetkili istekle alınır: `<img src>` oturum taşımaz.
 * Fotoğraf bellekte yalnız ekranda durduğu sürece kalır.
 */
export function KartResmi({ foto, ad }: { foto: KartFotosu; ad: string }) {
  const { t } = useTranslation();
  const [olcek, setOlcek] = useState(EN_AZ_OLCEK);
  const konum = useLocation();
  const [deneme, setDeneme] = useState(() => {
    const onceki = sonDeneme.get(konum);
    return onceki?.kod === foto.kod ? onceki.sayi : 1;
  });
  useEffect(() => {
    if (!konum.hash.startsWith('kartvizit-') || foto.yerel) return;
    if (deneme === 1) sonDeneme.delete(konum);
    else sonDeneme.set(konum, { kod: foto.kod, sayi: deneme });
  }, [deneme, foto.kod, foto.yerel, konum]);
  const [yakin, setYakin] = useState<Yakinlastirma | null>(null);
  // Yeni istek sırasında düğme kalkar. Kişi başka bir alana geçtiyse odağı geri almayın.
  const hatayiGoster = useCallback(
    (kutu: HTMLDivElement | null) => {
      if (!kutu || deneme === 1) return;
      const belge = kutu.ownerDocument;
      if (belge.activeElement !== belge.body && !kutu.contains(belge.activeElement)) return;
      kutu.querySelector('button')?.focus({ preventScroll: true });
      kutu.scrollIntoView?.({ block: 'nearest' });
    },
    [deneme],
  );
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
  const { adres, cizilemedi } = useFotografAdresi(blob);

  // İnternet yokken istek yola çıkmaz, duraklar. Bağlantı gelince kendiliğinden gider.
  const durakladi = !yerel && sorgu.isPaused;

  if (!yerel && sorgu.isFetching) return <YukleniyorDurumu metin={t('kartvizit:aciliyor')} />;
  if (adres === null || (durakladi && !blob) || (!yerel && sorgu.isError)) {
    const tekrarDene = () => {
      if (durakladi) {
        setDeneme((sayi) => sayi + 1);
        return;
      }
      void sorgu.refetch({ cancelRefetch: false }).then(() => setDeneme((sayi) => sayi + 1));
    };
    const baslik =
      deneme === 1 ? t('kartvizit:acilamadi') : t('kartvizit:tekrarAcilamadi', { sayi: deneme });
    const dosyaSorunu = sorgu.isError ? hataMesaji(sorgu.error) : t('kartvizit:dosyaSorunu');
    const aciklama = durakladi ? t('kartvizit:internetYok') : dosyaSorunu;
    return (
      <div ref={hatayiGoster}>
        <HataDurumu
          baslik={baslik}
          aciklama={yerel ? t('kartvizit:yeniCekin') : aciklama}
          {...(yerel ? {} : { tekrarDene })}
          yuzey="yok"
        />
      </div>
    );
  }
  if (!adres) return <YukleniyorDurumu metin={t('kartvizit:aciliyor')} />;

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
        <img
          src={adres}
          alt={ad}
          className={stiller.resim}
          draggable={false}
          onError={cizilemedi}
        />
      </div>
      <EylemSatiri>
        <IkincilDugme
          icon={<MagnifyingGlassPlusIcon aria-hidden size={20} />}
          disabled={olcek >= EN_COK_OLCEK}
          onClick={() => yakin?.olcekle(olcek * ADIM)}
        >
          {t('kartvizit:yakin')}
        </IkincilDugme>
        <IkincilDugme
          icon={<MagnifyingGlassMinusIcon aria-hidden size={20} />}
          disabled={olcek <= EN_AZ_OLCEK}
          onClick={() => yakin?.olcekle(olcek / ADIM)}
        >
          {t('kartvizit:uzak')}
        </IkincilDugme>
      </EylemSatiri>
    </>
  );
}
