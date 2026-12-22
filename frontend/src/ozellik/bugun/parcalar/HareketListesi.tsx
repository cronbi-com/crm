import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { TarihMetni } from '@/katalog/TarihMetni';
import type { HareketBolumu, HareketSatiri } from '../useBugun';
import { yalnizBaglam } from '../ai';
import { Cumleler } from './Cumleler';
import stiller from './HareketListesi.module.css';

/**
 * Tek satır. Bağlantı yalnız kısa kısımdır: müşteri adı ve tarih.
 * Bağlantının görünmez alanı bütün satırı kaplar. Böylece satırın her yerine dokunulur.
 * Kalan bilgi bağlantının açıklamasıdır.
 * AI düğmesi satırın sonunda durur. Bağlantıdan sonra geldiği için görünmez alanın üstündedir.
 */
function Satir({ satir }: { satir: HareketSatiri }) {
  const ayrintiKimligi = useId();
  const ad = (
    <>
      <span className={stiller.baslik}>{satir.baslik}</span>
      {/* Boşluk erişilebilir adda ad ile tarihi ayırır. */}
      {satir.tarih ? ' ' : null}
      {satir.tarih ? (
        <span className={stiller.ikincil}>
          <TarihMetni deger={satir.tarih} />
        </span>
      ) : null}
    </>
  );
  const icAi = yalnizBaglam(satir.ai);
  return (
    <li
      className={stiller.satir}
      data-tur={satir.etiket?.tur}
      {...aiOznitelikleri('hareket-satiri', satir.ai)}
    >
      <div className={stiller.govde}>
        {satir.adres ? (
          <Link to={satir.adres} className={stiller.baglanti} aria-describedby={ayrintiKimligi}>
            {ad}
          </Link>
        ) : (
          <div className={stiller.ad}>{ad}</div>
        )}
        <div id={ayrintiKimligi} className={stiller.ayrinti}>
          {satir.etiket ? (
            <div>
              <DurumEtiketi
                durum={satir.etiket.tur === 'geri_alma' ? 'uyari' : 'taslak'}
                metin={satir.etiket.metin}
                ai={icAi}
              />
            </div>
          ) : null}
          {satir.katki ? <div className={stiller.ikincil}>{satir.katki}</div> : null}
          <Cumleler cumleler={satir.cumleler} className={stiller.cumle} oge="div" ai={icAi} />
        </div>
      </div>
      {satir.ai ? <AiDugmesi ai={satir.ai} yer="satir" /> : null}
    </li>
  );
}

/**
 * Son hareketler. Her ekranda satır listesidir. En çok üç satır vardır.
 */
export function HareketListesi({ bolum }: { bolum: HareketBolumu }) {
  const baslikKimligi = useId();
  return (
    <section className={stiller.kok} data-bolum="hareketler" aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.bolumBasligi}>
        {bolum.baslik}
      </h2>
      {bolum.satirlar.length === 0 ? (
        <p className={stiller.bos}>{bolum.bos}</p>
      ) : (
        <ul className={stiller.liste} role="list" aria-labelledby={baslikKimligi}>
          {bolum.satirlar.map((satir) => (
            <Satir key={satir.anahtar} satir={satir} />
          ))}
        </ul>
      )}
      <p className={stiller.hepsi}>
        <Link to={bolum.hepsi.adres} className={stiller.hepsiBaglantisi}>
          {bolum.hepsi.metin}
        </Link>
      </p>
    </section>
  );
}
