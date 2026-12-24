import {
  NodeCollapseOutlined,
  NodeExpandOutlined,
  RightOutlined,
  TeamOutlined,
} from '@ant-design/icons';
import { Link } from '@tanstack/react-router';
import { Avatar, Tag } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { forwardRef, useId, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { aiOznitelikleri } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { TutarCumlesi } from '@/katalog/TutarCumlesi';
import { KisiAvatari } from '../parcalar/KisiAvatari';
import type { AgSatiri } from '../useAgEkrani';
import type { AgacAcikligiMasaustu } from './useAgacAcikligiMasaustu';
import stiller from './AgacMasaustu.module.css';

interface DalOzellikleri {
  satir: AgSatiri;
  aciklik: AgacAcikligiMasaustu;
  seciliKod: string | null;
  baglantiRef?: Ref<HTMLAnchorElement>;
}

/**
 * Ağdaki tek kişi ve altındakiler.
 * Kişinin satırı yatay durur. Satırın sonunda AI düğmesi vardır.
 * Altındakiler çizgilerle bağlı ve girintili çizilir.
 */
function Dal({ satir, aciklik, seciliKod, baglantiRef }: DalOzellikleri) {
  const { t } = useTranslation();
  const adKimligi = useId();
  const listeKimligi = useId();
  const altVar = satir.altlar.length > 0;
  const acik = altVar && aciklik.acikMi(satir);
  const secili = satir.kod === seciliKod;

  return (
    <div className={stiller.dal} data-acik={acik || undefined} data-ortak-kodu={satir.kod}>
      <div
        className={stiller.kisi}
        data-secili={secili || undefined}
        {...aiOznitelikleri('ag-kisisi', satir.ai)}
      >
        <KisiAvatari
          basHarfler={satir.basHarfler}
          adGizli={satir.adGizli}
          kendisi={satir.kendisi}
        />
        <div className={stiller.kimlik}>
          {satir.baglanti ? (
            <Link
              ref={baglantiRef}
              id={adKimligi}
              to="/ag/$ortakKodu"
              params={{ ortakKodu: satir.baglanti }}
              resetScroll={false}
              className={stiller.ad}
              aria-current={secili ? 'page' : undefined}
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
          {satir.ustMetni ? <p className={stiller.ikincil}>{satir.ustMetni}</p> : null}
        </div>

        <div className={stiller.bilgi}>
          {satir.tutarlar.map((cumle) => (
            <p key={cumle.kalip}>
              <TutarCumlesi kalip={cumle.kalip} deger={cumle.deger} ai={satir.tutarAi} />
            </p>
          ))}
          {satir.musteriMetni ? <p>{satir.musteriMetni}</p> : null}
          {satir.gizliMetni ? <p className={stiller.ikincil}>{satir.gizliMetni}</p> : null}
        </div>

        <div className={stiller.aiYeri}>
          <AiDugmesi ai={satir.ai} yer="satir" />
        </div>

        {altVar ? (
          <div className={stiller.altOzet}>
            <button
              type="button"
              className={stiller.dalTutamagi}
              aria-expanded={acik}
              aria-controls={listeKimligi}
              aria-describedby={adKimligi}
              onClick={() => aciklik.degistir(satir)}
            >
              <span className={stiller.gizli}>
                {`${acik ? t('ag:agac.gizle') : t('ag:agac.goster')}: `}
              </span>
              <span className={stiller.ok} aria-hidden="true">
                <RightOutlined />
              </span>
              <span aria-hidden="true">
                <Avatar.Group max={{ count: 3 }} className={stiller.onizleme}>
                  {satir.altlar.map((alt) => (
                    <KisiAvatari
                      key={alt.kod}
                      basHarfler={alt.basHarfler}
                      adGizli={alt.adGizli}
                      kendisi={false}
                    />
                  ))}
                </Avatar.Group>
              </span>
              <span className={stiller.tutamakSayisi}>
                <TeamOutlined aria-hidden />
                {satir.altSayisiMetni}
              </span>
            </button>
            {satir.derinMetni ? <p className={stiller.ikincil}>{satir.derinMetni}</p> : null}
          </div>
        ) : null}
      </div>

      {altVar ? (
        <div
          className={stiller.altKap}
          data-gecis="acilir"
          data-acik={acik || undefined}
          inert={!acik}
        >
          <ul
            id={listeKimligi}
            className={stiller.altlar}
            aria-label={
              satir.adGizli ? t('ag:agac.gizliAltListe') : t('ag:agac.altListe', { ad: satir.ad })
            }
          >
            {satir.altlar.map((alt) => (
              <li key={alt.kod} className={stiller.altOge}>
                <Dal satir={alt} aciklik={aciklik} seciliKod={seciliKod} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

interface AgacMasaustuOzellikleri {
  satirlar: AgSatiri[];
  baslik: string;
  aciklik: AgacAcikligiMasaustu;
  seciliKod: string | null;
  /** Bu sıradaki üst satırın bağlantısı dışarıya verilir. Odak için kullanılır. */
  odakSirasi: number | null;
}

/**
 * Masaüstü ağacı. Her en üst kişi kendi yüzeyinde bir gruptur.
 * Grubun içinde çizgiler üst kişiyi alt kişilere bağlar. Seçili kişinin satırı tonludur.
 */
export const AgacMasaustu = forwardRef<HTMLAnchorElement, AgacMasaustuOzellikleri>(
  function AgacMasaustu({ satirlar, baslik, aciklik, seciliKod, odakSirasi }, ref) {
    const baslikKimligi = useId();
    const { t } = useTranslation();
    return (
      <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
        <div className={stiller.bolumBasi}>
          <div className={stiller.bolumMetni}>
            <h2 id={baslikKimligi} className={stiller.baslik}>
              {baslik}
            </h2>
            <p className={stiller.ikincil}>{t('ag:agMasaustu.cizgiAciklamasi')}</p>
          </div>
          {/* Ağacın görünümü: açık dallar ya da kapalı dallar. İkonlar ağacın şeklini gösterir. */}
          <SekmeGrubu
            className={stiller.toplu}
            aria-label={t('ag:agMasaustu.gorunumBaslik')}
            value={aciklik.toplu ?? ''}
            onChange={(deger) => {
              if (deger === 'acik') aciklik.hepsiniAc(satirlar);
              else aciklik.hepsiniKapat();
            }}
            options={[
              {
                value: 'acik',
                label: t('ag:agMasaustu.acikGorunum'),
                icon: <NodeExpandOutlined aria-hidden="true" />,
              },
              {
                value: 'kapali',
                label: t('ag:agMasaustu.kapaliGorunum'),
                icon: <NodeCollapseOutlined aria-hidden="true" />,
              },
            ]}
          />
        </div>
        <ul className={stiller.gruplar} aria-labelledby={baslikKimligi}>
          {satirlar.map((satir, sira) => (
            <li key={satir.kod} className={stiller.grup}>
              <Dal
                satir={satir}
                aciklik={aciklik}
                seciliKod={seciliKod}
                baglantiRef={sira === odakSirasi ? ref : undefined}
              />
            </li>
          ))}
        </ul>
      </section>
    );
  },
);
