import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from './crm.module.css';
import { DisaAktar } from './DisaAktar';
import type { DisaAktarilanListe } from '../sorgular';
import { GorunumSecici, type GorunumSecenegi } from './GorunumSecici';
import { Suzgec } from './Suzgec';

/** Listenin görünüm seçimi. `icerik` boşsa kart listesi çizilir. */
export interface ListeGorunumu {
  etiket: string;
  baslik: string;
  secenekler: readonly GorunumSecenegi[];
  secili: string;
  sec: (kod: string) => void;
  /** Seçili görünümün içeriği. Varsayılan liste görünümünde `null` verilir. */
  icerik: ReactNode | null;
}

export interface ListeModeli {
  yukleniyor: boolean;
  hata: boolean;
  yetkiYok: boolean;
  hataMesaji: string | undefined;
  tekrarDene: () => void;
  ara: string | undefined;
  bos: boolean;
  aramaSonucu: string | null;
  aramadaYok: boolean;
  aramaYap: (ara: string) => void;
  temizle: () => void;
}

export interface ListeMetinleri {
  baslik: string;
  soru: string;
  suzgecBasligi: string;
  araEtiketi: string;
  listeBasligi: string;
  aramadaYok: string;
  aramadaYokAciklama: string;
  bosBaslik: string;
  bosAciklama: string;
}

/**
 * Aramalı kart listesinin sayfa iskeleti. Kişiler ve kurumlar bu iskeleti kullanır.
 * Dört veri durumunu çizer: yükleniyor, boş, hata ve yetkisiz.
 */
export function ListeSayfasi({
  model,
  metinler,
  eylem,
  disaAktar,
  gorunum,
  children,
}: {
  model: ListeModeli;
  metinler: ListeMetinleri;
  /** Süzgecin altındaki ek eylem. Örneğin mükerrer kayıtlar bağlantısı. */
  eylem?: ReactNode;
  /** Verilirse liste dışa aktarılabilir. */
  disaAktar?: DisaAktarilanListe;
  /** Verilirse liste birden çok görünümle açılır. Görünüm adreste durur. */
  gorunum?: ListeGorunumu;
  /** Kartlar. `<li>` öğeleridir. */
  children: ReactNode;
}) {
  const { t } = useTranslation();
  let govde: ReactNode;
  if (model.yukleniyor) {
    govde = <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} />;
  } else if (model.yetkiYok) {
    govde = <BilgiKutusu>{t('crm:durum.yetkiYok')}</BilgiKutusu>;
  } else if (model.hata) {
    govde = (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  } else if (model.bos) {
    govde = <BosDurum baslik={metinler.bosBaslik} aciklama={metinler.bosAciklama} />;
  } else if (model.aramadaYok) {
    govde = (
      <BosDurum
        baslik={metinler.aramadaYok}
        aciklama={metinler.aramadaYokAciklama}
        eylem={<IkincilDugme onClick={model.temizle}>{t('crm:suzgec.temizle')}</IkincilDugme>}
      />
    );
  } else {
    govde = (
      <div className={stiller.bolum}>
        {model.aramaSonucu ? (
          <p className={stiller.cumle} aria-live="polite">
            {model.aramaSonucu}
          </p>
        ) : null}
        {gorunum ? (
          <GorunumSecici
            etiket={gorunum.etiket}
            baslik={gorunum.baslik}
            secenekler={gorunum.secenekler}
            secili={gorunum.secili}
            sec={gorunum.sec}
          >
            {gorunum.icerik ?? (
              <ul className={stiller.liste} aria-label={metinler.listeBasligi}>
                {children}
              </ul>
            )}
          </GorunumSecici>
        ) : (
          <ul className={stiller.liste} aria-label={metinler.listeBasligi}>
            {children}
          </ul>
        )}
      </div>
    );
  }
  const suzgecGorunur = !model.yukleniyor && !model.yetkiYok && !model.hata && !model.bos;
  return (
    <div className={stiller.sayfa}>
      <SayfaBasligi baslik={metinler.baslik} aciklama={metinler.soru} />
      {suzgecGorunur ? (
        <Suzgec
          key={model.ara ?? ''}
          baslik={metinler.suzgecBasligi}
          araEtiketi={metinler.araEtiketi}
          ara={model.ara}
          aramaYap={model.aramaYap}
          secili={Boolean(model.ara)}
          temizle={model.temizle}
        />
      ) : null}
      {suzgecGorunur && (eylem || disaAktar) ? (
        <div className={stiller.eylemler}>
          {eylem}
          {disaAktar ? <DisaAktar tur={disaAktar} /> : null}
        </div>
      ) : null}
      {govde}
    </div>
  );
}
