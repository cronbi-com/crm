import { Avatar, Skeleton } from 'antd';
import { useId } from 'react';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { Grafik } from '@/katalog/Grafik';
import { HataDurumu } from '@/katalog/HataDurumu';
import type { HuniGorunumu } from '../useHuni';
import stiller from './telefon.module.css';

/**
 * Bağlantı hunisi: tıklama, kayıt, müşteri ve tahsilat.
 * Grafik kendi yüzeyinde durur. Grafik görsel yardımdır. Asıl bilgi adım satırlarındaki cümlelerdedir.
 * Her adım satırının sonunda o adımın AI düğmesi durur.
 */
export function HuniBolumu({ h, yukleniyorMetni }: { h: HuniGorunumu; yukleniyorMetni: string }) {
  const baslikKimligi = useId();
  if (h.gizli || h.bos) return null;

  let govde: React.ReactNode;
  if (h.hata) {
    govde = <HataDurumu tekrarDene={h.tekrarDene} />;
  } else if (h.yukleniyor) {
    govde = (
      <div className={stiller.yuzey} aria-busy="true">
        <p className={stiller.ikincil}>{yukleniyorMetni}</p>
        <Skeleton active title={false} paragraph={{ rows: 4 }} />
      </div>
    );
  } else {
    let renkSirasi = 0;
    const adimlar = (
      <ol className={stiller.adimlar} aria-label={h.listeAdi}>
        {h.satirlar.map((s) => {
          const renk = s.olculdu ? String(renkSirasi++) : undefined;
          return (
            <li key={s.adim} className={stiller.adim} {...aiOznitelikleri('huni-adimi', s.ai)}>
              <Avatar className={stiller.sira} size={44} aria-hidden="true">
                {s.sira}
              </Avatar>
              <div className={stiller.adimGovdesi}>
                <h3 className={stiller.adimAdi}>
                  {renk !== undefined ? (
                    <span className={stiller.isaret} data-renk={renk} aria-hidden="true" />
                  ) : null}
                  {s.ad}
                </h3>
                <p className={stiller.cumle}>{s.cumle}</p>
                {s.kayip ? <p className={stiller.kayip}>{s.kayip}</p> : null}
              </div>
              <AiDugmesi ai={s.ai} yer="satir" />
            </li>
          );
        })}
      </ol>
    );
    govde = h.grafikCizilir ? (
      <Grafik ozet={h.ozet} secenek={h.secenek} yukseklik={200} ai={h.grafikAi}>
        {adimlar}
      </Grafik>
    ) : (
      // Bilgi kutusu kartın dışında durur. Kutu içinde kutu olmaz.
      <>
        <BilgiKutusu>{h.ozet}</BilgiKutusu>
        <div className={stiller.yuzey}>{adimlar}</div>
      </>
    );
  }

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <h2 id={baslikKimligi} className={stiller.baslik}>
        {h.baslik}
      </h2>
      <p className={stiller.cumle}>{h.aciklama}</p>
      {h.baglantiCumlesi ? <p className={stiller.ikincil}>{h.baglantiCumlesi}</p> : null}
      {govde}
    </section>
  );
}
