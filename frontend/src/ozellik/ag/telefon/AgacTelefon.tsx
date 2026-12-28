import { DownOutlined, TeamOutlined, UpOutlined } from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Avatar, Tag } from 'antd';
import { forwardRef, useId, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri, UCLU_EYLEMLER } from '@/katalog/ai';
import { AiBaslikSatiri } from '@/katalog/AiDugmesi';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import type { AgSatiri } from '../useAgEkrani';
import { KisiAvatari } from '../parcalar/KisiAvatari';
import type { AgacAcikligi } from './useAgacAcikligi';
import stiller from './AgacTelefon.module.css';

interface DalOzellikleri {
  satir: AgSatiri;
  aciklik: AgacAcikligi;
  baglantiRef?: Ref<HTMLAnchorElement>;
}

/**
 * Ağdaki tek kişi ve altındakiler.
 * Kişinin ad satırının sağında AI düğmesi durur.
 * Altındakiler kişinin grubunun içinde, çizgilerle bağlı çizilir.
 */
function Dal({ satir, aciklik, baglantiRef }: DalOzellikleri) {
  const { t } = useTranslation();
  const adKimligi = useId();
  const listeKimligi = useId();
  const altVar = satir.altlar.length > 0;
  const acik = altVar && aciklik.acikMi(satir);

  return (
    <div className={stiller.dal} data-ortak-kodu={satir.kod} data-acik={acik || undefined}>
      <div className={stiller.kisi} {...aiOznitelikleri('ag-kisisi', satir.ai)}>
        <AiBaslikSatiri ai={satir.ai} varsayilanEylemler={UCLU_EYLEMLER}>
          <div className={stiller.kimlik}>
            <KisiAvatari
              basHarfler={satir.basHarfler}
              adGizli={satir.adGizli}
              kendisi={satir.kendisi}
            />
            <div className={stiller.adlar}>
              {satir.baglanti ? (
                <Link
                  ref={baglantiRef}
                  id={adKimligi}
                  to="/ag/$ortakKodu"
                  params={{ ortakKodu: satir.baglanti }}
                  className={stiller.ad}
                >
                  {satir.ad}
                </Link>
              ) : (
                <p id={adKimligi} className={stiller.adMetni}>
                  {satir.ad}
                </p>
              )}
              <div className={stiller.etiketler}>
                <Tag className={stiller.etiket} data-kendisi={satir.kendisi || undefined}>
                  {satir.seviyeMetni}
                </Tag>
                {satir.turAdi ? <Tag className={stiller.etiket}>{satir.turAdi}</Tag> : null}
              </div>
            </div>
          </div>
        </AiBaslikSatiri>

        <div className={stiller.bilgi}>
          {satir.ustMetni ? <p className={stiller.ustMetni}>{satir.ustMetni}</p> : null}
          {satir.tutarlar.map((cumle) => (
            <p key={cumle.kalip} className={stiller.cumle}>
              <TutarCumlesi kalip={cumle.kalip} deger={cumle.deger} ai={satir.tutarAi} />
            </p>
          ))}
          {satir.musteriMetni ? <p className={stiller.cumle}>{satir.musteriMetni}</p> : null}
          {satir.gizliMetni ? <p className={stiller.gizli}>{satir.gizliMetni}</p> : null}
        </div>

        {altVar ? (
          <div className={stiller.altOzet}>
            <div className={stiller.altSayisi}>
              <Tag className={stiller.sayiEtiketi} icon={<TeamOutlined aria-hidden="true" />}>
                {satir.altSayisiMetni}
              </Tag>
              {acik ? null : (
                <Avatar.Group max={{ count: 3 }} className={stiller.onizleme} aria-hidden="true">
                  {satir.altlar.map((alt) => (
                    <KisiAvatari
                      key={alt.kod}
                      basHarfler={alt.basHarfler}
                      adGizli={alt.adGizli}
                      kendisi={false}
                    />
                  ))}
                </Avatar.Group>
              )}
            </div>
            {satir.derinMetni ? <p className={stiller.gizli}>{satir.derinMetni}</p> : null}
            <IkincilDugme
              className={stiller.acKapa}
              aria-expanded={acik}
              aria-controls={listeKimligi}
              aria-describedby={adKimligi}
              icon={acik ? <UpOutlined aria-hidden="true" /> : <DownOutlined aria-hidden="true" />}
              onClick={() => aciklik.degistir(satir)}
            >
              {acik ? t('ag:agac.gizle') : t('ag:agac.goster')}
            </IkincilDugme>
          </div>
        ) : null}
      </div>

      {altVar ? (
        <ul
          id={listeKimligi}
          hidden={!acik}
          className={stiller.altlar}
          aria-label={
            satir.adGizli ? t('ag:agac.gizliAltListe') : t('ag:agac.altListe', { ad: satir.ad })
          }
        >
          {satir.altlar.map((alt) => (
            <li key={alt.kod} className={stiller.altOge}>
              <Dal satir={alt} aciklik={aciklik} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

interface AgacTelefonOzellikleri {
  satirlar: AgSatiri[];
  baslik: string;
  aciklik: AgacAcikligi;
  /** Bu sıradaki üst satırın bağlantısı dışarıya verilir. Odak için kullanılır. */
  odakSirasi: number | null;
}

/**
 * Telefon ağacı. Her en üst kişi kendi yüzeyinde bir gruptur.
 * Gruplar boşlukla ayrılır. Grubun içinde çizgiler üst ve alt kişiyi bağlar.
 */
export const AgacTelefon = forwardRef<HTMLAnchorElement, AgacTelefonOzellikleri>(
  function AgacTelefon({ satirlar, baslik, aciklik, odakSirasi }, ref) {
    const baslikKimligi = useId();
    const { t } = useTranslation();
    return (
      <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
        <div className={stiller.bolumBasi}>
          <h2 id={baslikKimligi} className={stiller.baslik}>
            {baslik}
          </h2>
          <p className={stiller.aciklama}>{t('ag:agac.cizgiAciklamasi')}</p>
        </div>
        <ul className={stiller.gruplar} aria-labelledby={baslikKimligi}>
          {satirlar.map((satir, sira) => (
            <li key={satir.kod} className={stiller.grup}>
              <Dal
                satir={satir}
                aciklik={aciklik}
                baglantiRef={sira === odakSirasi ? ref : undefined}
              />
            </li>
          ))}
        </ul>
      </section>
    );
  },
);
