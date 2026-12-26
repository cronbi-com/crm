import { useEffect, useId, useRef } from 'react';
import { UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { BaglantiSatiri, KopyaHedefi } from '../useBaglantilar';
import stiller from './BaglantiOgesi.module.css';

export interface BaglantiOgesiEtiketleri {
  adres: string;
  metin: string;
  adresKopyala: string;
  metinKopyala: string;
  paylas: string;
}

export interface BaglantiOgesiOzellikleri {
  satir: BaglantiSatiri;
  etiketler: BaglantiOgesiEtiketleri;
  /** true ise bağlantıyı kopyalama düğmesi ekranın ana düğmesidir. */
  anaDugme: boolean;
  paylasilabilir: boolean;
  kopyala: (kod: string, hedef: KopyaHedefi) => void;
  paylas: (kod: string) => void;
}

function Duyuru({ satir, hedef }: { satir: BaglantiSatiri; hedef: KopyaHedefi }) {
  const metin = satir.duyuruHedefi === hedef ? satir.duyuru : null;
  return (
    <p
      role="status"
      className={stiller.duyuru}
      data-hata={metin && satir.duyuruHata ? 'evet' : undefined}
    >
      {metin}
    </p>
  );
}

/**
 * Tek bağlantı: adres, süre, kopyalama düğmeleri, paylaşım metni ve sayılar.
 * Başlık satırının sağında bağlantının AI düğmesi durur.
 */
export function BaglantiOgesi({
  satir,
  etiketler,
  anaDugme,
  paylasilabilir,
  kopyala,
  paylas,
}: BaglantiOgesiOzellikleri) {
  const baslikKimligi = useId();
  const baslikRef = useRef<HTMLHeadingElement>(null);
  const KopyalaDugmesi = anaDugme ? AnaDugme : IkincilDugme;

  useEffect(() => {
    if (satir.odakla) baslikRef.current?.focus();
  }, [satir.odakla]);

  return (
    <article className={stiller.kok} aria-labelledby={baslikKimligi} data-baglanti={satir.kod}>
      <AiBaslikSatiri ai={satir.ai} varsayilanEylemler={UCLU_EYLEMLER}>
        <h2 id={baslikKimligi} ref={baslikRef} tabIndex={-1} className={stiller.baslik}>
          {satir.baslik}
        </h2>
      </AiBaslikSatiri>

      <div className={stiller.grup}>
        <p className={stiller.etiket}>{etiketler.adres}</p>
        <p className={stiller.adres} translate="no">
          {satir.adres}
        </p>
        <p className={stiller.gecerlilik}>{satir.gecerlilik}</p>
        <EylemSatiri>
          <KopyalaDugmesi onClick={() => kopyala(satir.kod, 'adres')}>
            {etiketler.adresKopyala}
          </KopyalaDugmesi>
          {paylasilabilir ? (
            <IkincilDugme onClick={() => paylas(satir.kod)}>{etiketler.paylas}</IkincilDugme>
          ) : null}
        </EylemSatiri>
        <Duyuru satir={satir} hedef="adres" />
      </div>

      <div className={stiller.grup}>
        <p className={stiller.etiket}>{etiketler.metin}</p>
        <p className={stiller.metin}>{satir.paylasimMetni}</p>
        <EylemSatiri>
          <IkincilDugme onClick={() => kopyala(satir.kod, 'metin')}>
            {etiketler.metinKopyala}
          </IkincilDugme>
        </EylemSatiri>
        <Duyuru satir={satir} hedef="metin" />
      </div>

      <div className={stiller.sayilar}>
        <p>{satir.tiklama}</p>
        <p>{satir.tanistirma}</p>
        {satir.satis ? <p>{satir.satis}</p> : null}
        <p>{satir.olusturma}</p>
      </div>
    </article>
  );
}
