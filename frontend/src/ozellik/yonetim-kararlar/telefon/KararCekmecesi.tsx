import { Drawer } from 'antd';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import type { KararSecimi } from '../model';
import type { KararKartVerisi } from '../useKararlar';
import stiller from './KararCekmecesi.module.css';

export interface KararCekmecesiOzellikleri {
  /** Açık karar. `null` ise çekmece kapalıdır. */
  karar: KararKartVerisi | null;
  /** Hangi seçim gönderiliyor? Gönderim yoksa `null` olur. */
  gonderilen: KararSecimi | null;
  /** Sunucunun hata mesajı. Hata yoksa `null` olur. */
  hata: string | null;
  sec: (secim: KararSecimi) => void;
  kapat: () => void;
  /** Çekmece tamamen kapandıktan sonra çalışır. */
  kapandi: () => void;
}

/**
 * Kararı verdiren alt çekmece. Çekmecenin tek ana düğmesi "Onaylayın" düğmesidir.
 * Gönderim sürerken çekmece kapanmaz.
 */
export function KararCekmecesi({
  karar,
  gonderilen,
  hata,
  sec,
  kapat,
  kapandi,
}: KararCekmecesiOzellikleri) {
  const { t } = useTranslation();
  // Kapanma hareketi sürerken son karar gösterilir. Böylece içerik birden boşalmaz.
  const [gosterilen, setGosterilen] = useState<KararKartVerisi | null>(karar);
  if (karar !== null && karar !== gosterilen) setGosterilen(karar);
  const suruyor = gonderilen !== null;

  return (
    <Drawer
      open={karar !== null}
      placement="bottom"
      size="auto"
      title={t('yonetim-kararlar:telefon.cekmece.baslik')}
      onClose={suruyor ? undefined : kapat}
      closable={!suruyor}
      keyboard={!suruyor}
      mask={{ closable: !suruyor }}
      afterOpenChange={(acik) => {
        if (!acik) kapandi();
      }}
      classNames={{ body: stiller.govde, footer: stiller.alt }}
      footer={
        <EylemSatiri>
          <AnaDugme
            onClick={() => sec('onayla')}
            loading={gonderilen === 'onayla'}
            disabled={suruyor}
          >
            {t('yonetim-kararlar:kart.onayla')}
          </AnaDugme>
          <IkincilDugme
            onClick={() => sec('reddet')}
            loading={gonderilen === 'reddet'}
            disabled={suruyor}
          >
            {t('yonetim-kararlar:kart.reddet')}
          </IkincilDugme>
        </EylemSatiri>
      }
    >
      {gosterilen ? (
        <>
          <p className={stiller.kararAdi}>{gosterilen.baslik}</p>
          <p className={stiller.cumle}>{gosterilen.aciklama}</p>
          {gosterilen.etki ? (
            <p className={stiller.tutar}>
              <TutarCumlesi
                deger={gosterilen.etki.tutar}
                kalip={gosterilen.etki.cumle}
                ai={gosterilen.etkiAi}
              />
            </p>
          ) : null}
          <p className={stiller.cumle}>{t('yonetim-kararlar:telefon.cekmece.aciklama')}</p>
          <p className={stiller.cumle}>{t('yonetim-kararlar:telefon.cekmece.geriAlinamaz')}</p>
          {hata !== null ? (
            <UyariKutusu yuzey="yok">{hata || t('yonetim-kararlar:sonuc.hata')}</UyariKutusu>
          ) : null}
        </>
      ) : null}
    </Drawer>
  );
}
