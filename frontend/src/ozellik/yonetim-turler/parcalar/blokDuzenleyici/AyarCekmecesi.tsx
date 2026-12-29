import { Drawer } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SemaForm, type FormVerisi } from '@/katalog/semaForm';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import type { BlokGorunumu } from '../../useKuralSurumu';
import { degiskenleriOku, KosulKurucu } from '../kosulKurucu';
import { alansizSema, jsonLogicAlani, kosulHatasi } from './bloklar';
import stiller from './BlokDuzenleyici.module.css';

export interface AyarCekmecesiOzellikleri {
  blok: BlokGorunumu | null;
  onKapat: () => void;
  /** Kaydı yapar. Hata varsa sunucunun cümlesini döner. */
  onKaydet: (ayarlar: FormVerisi) => Promise<string | null>;
  kaydediliyor: boolean;
}

function nesneMi(deger: unknown): deger is Record<string, unknown> {
  return typeof deger === 'object' && deger !== null && !Array.isArray(deger);
}

function CekmeceIcerigi({
  blok,
  onKapat,
  onKaydet,
  kaydediliyor,
}: Omit<AyarCekmecesiOzellikleri, 'blok'> & { blok: BlokGorunumu }) {
  const { t } = useTranslation();
  const [hata, setHata] = useState<{ metin: string; sayac: number } | null>(null);
  const hataKutusu = useRef<HTMLDivElement>(null);
  const kosulAlani = jsonLogicAlani(blok.ayarSemasi);
  const [kosul, setKosul] = useState<unknown>(kosulAlani ? blok.ayarlar[kosulAlani] : undefined);

  const formSemasi = kosulAlani ? alansizSema(blok.ayarSemasi, kosulAlani) : blok.ayarSemasi;
  const kosulSemasi = kosulAlani ? blok.ayarSemasi.properties?.[kosulAlani] : undefined;
  const sonucSemasi = formSemasi.properties?.sonuc;
  // Önizleme formdaki canlı sonucu kullanır. Form değişmediyse kayıtlı sonuç görünür.
  const [canliSonuc, setCanliSonuc] = useState<Record<string, unknown> | undefined>(undefined);
  const kayitliSonuc = nesneMi(blok.ayarlar.sonuc) ? blok.ayarlar.sonuc : undefined;
  const sonuc = canliSonuc ?? kayitliSonuc;
  const degiskenler = degiskenleriOku(kosulSemasi);

  // Hata her gösterildiğinde odak hata kutusuna gider. Ekran okuyucu cümleyi hemen okur.
  useEffect(() => {
    if (hata) hataKutusu.current?.focus();
  }, [hata]);

  function hataGoster(metin: string) {
    setHata((onceki) => ({ metin, sayac: (onceki?.sayac ?? 0) + 1 }));
  }

  async function gonder(veri: FormVerisi) {
    if (kosulAlani) {
      const eksik = kosulHatasi(kosul, degiskenler);
      if (eksik) {
        hataGoster(eksik);
        return;
      }
    }
    setHata(null);
    const ayarlar = kosulAlani ? { ...veri, [kosulAlani]: kosul } : veri;
    const sonucMesaji = await onKaydet(ayarlar);
    if (sonucMesaji) {
      hataGoster(sonucMesaji);
    } else {
      onKapat();
    }
  }

  return (
    <div className={stiller.cekmece}>
      <p className={stiller.ikincilParagraf}>{t('yonetim-turler:blok.simdikiHali')}</p>
      <p className={stiller.paragraf}>{blok.aciklama}</p>
      {kosulAlani ? (
        <section
          className={stiller.cekmece}
          aria-label={kosulSemasi?.title ?? t('yonetim-turler:blok.kosulBaslik')}
        >
          <h3 className={stiller.altBaslik}>
            {kosulSemasi?.title ?? t('yonetim-turler:blok.kosulBaslik')}
          </h3>
          <p className={stiller.ikincilParagraf}>{t('yonetim-turler:blok.onizlemeNotu')}</p>
          <KosulKurucu
            degiskenler={degiskenler}
            deger={kosul}
            onDegis={setKosul}
            devreDisi={kaydediliyor}
            sonuc={sonuc ?? {}}
            sonucSemasi={sonucSemasi}
          />
        </section>
      ) : null}
      <SemaForm
        sema={formSemasi}
        baslangic={blok.ayarlar}
        onGonder={(veri) => void gonder(veri)}
        onDegis={(veri) => setCanliSonuc(nesneMi(veri.sonuc) ? veri.sonuc : undefined)}
        gonderEtiketi={t('yonetim-turler:blok.ayarlariKaydedin')}
        devreDisi={kaydediliyor}
        formKimligi={`blok-ayarlari-${blok.anahtar.replace(/[^a-zA-Z0-9]/g, '-')}`}
      />
      {hata ? (
        <div
          key={hata.sayac}
          ref={hataKutusu}
          role="alert"
          tabIndex={-1}
          className={stiller.hataKutusu}
        >
          <UyariKutusu yuzey="yok">{hata.metin}</UyariKutusu>
        </div>
      ) : null}
    </div>
  );
}

/** Bloğun ayarlarını sunucunun şemasından çizilen formla değiştirir. */
export function AyarCekmecesi({ blok, onKapat, onKaydet, kaydediliyor }: AyarCekmecesiOzellikleri) {
  const { t } = useTranslation();
  const yasam = useKapanincaKaldir(blok !== null);
  return (
    <Drawer
      open={blok !== null}
      onClose={onKapat}
      title={blok ? t('yonetim-turler:blok.cekmeceBasligi', { ad: blok.ad }) : undefined}
      placement="right"
      rootClassName={stiller.katmanKoku}
      closable={{ 'aria-label': t('yonetim-turler:blok.cekmeceyiKapatin') }}
      size="min(100vw, 40rem)"
      {...yasam}
    >
      {blok ? (
        <CekmeceIcerigi
          key={blok.anahtar}
          blok={blok}
          onKapat={onKapat}
          onKaydet={onKaydet}
          kaydediliyor={kaydediliyor}
        />
      ) : null}
    </Drawer>
  );
}
