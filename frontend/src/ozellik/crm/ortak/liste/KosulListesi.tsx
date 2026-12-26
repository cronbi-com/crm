import { Fragment, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import {
  degersizMi,
  EN_COK_KURAL,
  ISLEMLER,
  type Islem,
  type ListeAdi,
  type ListeAlani,
} from '@/baglanti/api/crmListeIslemleri';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { ArrowsDownUpIcon, PencilSimpleIcon, PlusIcon, TrashIcon } from '@/tasarim/simge';
import { AlanSimgesi } from './AlanSimgesi';
import { degerCumlesi, islemAdi, kuralHatasi } from './cumleler';
import { KuralDegeri } from './KuralDegeri';
import stiller from './liste.module.css';
import { komsuyaOdaklan } from './ListePenceresi';
import {
  islemDegistir,
  kuralaCevir,
  taslakGrupMu,
  taslakKurallari,
  yeniGrup,
  yeniKural,
  type Taslak,
  type TaslakKural,
  type TaslakOge,
} from './taslak';

/** İki koşulun arasındaki söz. Basınca "ve" ile "ya da" yer değiştirir. */
function Baglac({ bag, degistir }: { bag: 've' | 'veya'; degistir: () => void }) {
  const { t } = useTranslation();
  const [soz, oteki] =
    bag === 've'
      ? [t('crm:filtre.bag.ve'), t('crm:filtre.bag.veya')]
      : [t('crm:filtre.bag.veya'), t('crm:filtre.bag.ve')];
  const ad = t('crm:filtre.bag.degistir', { soz, oteki });
  return (
    <button type="button" className={stiller.baglac} aria-label={ad} title={ad} onClick={degistir}>
      <span>
        {soz}
        <ArrowsDownUpIcon aria-hidden />
      </span>
    </button>
  );
}

function KosulSatiri({
  liste,
  ad,
  kural,
  alanlar,
  acik,
  hataGoster,
  ac,
  onDegis,
  cikar,
}: {
  liste: ListeAdi;
  ad: string;
  kural: TaslakKural;
  alanlar: readonly ListeAlani[];
  /** Doğruysa koşul düzenlenir. Değilse cümle olarak okunur. */
  acik: boolean;
  hataGoster: boolean;
  ac: () => void;
  onDegis: (yeni: TaslakKural) => void;
  cikar: () => void;
}) {
  const { t } = useTranslation();
  const hataKimligi = useId();
  const alan = alanlar.find((a) => a.alan === kural.alan);
  if (!alan) return null;
  const hata = hataGoster ? kuralHatasi(t, alan.tur, kural.islem, kural.deger) : null;
  const cikarAdi = t('crm:filtre.kuraliCikar', { ad });
  const cop = (
    <IkincilDugme
      yalnizSimge
      icon={<TrashIcon aria-hidden size="1.25em" />}
      aria-label={cikarAdi}
      title={cikarAdi}
      data-parca="cikar"
      onClick={(olay) => {
        komsuyaOdaklan(olay.currentTarget);
        cikar();
      }}
    />
  );
  return (
    <fieldset className={stiller.kural} data-hatali={hata ? '' : undefined}>
      <legend className={stiller.gizli}>{ad}</legend>
      {acik ? (
        <div
          className={stiller.kuralAlanlari}
          data-parca="acik-kosul"
          data-degersiz={degersizMi(kural.islem) || undefined}
        >
          <MarkaliSecim
            etiket={t('crm:filtre.alan')}
            gizliEtiket
            value={kural.alan}
            showSearch={{ optionFilterProp: 'label' }}
            options={alanlar.map((a) => ({ value: a.alan, label: a.ad }))}
            onChange={(yeni) => {
              const secilen = alanlar.find((a) => a.alan === yeni);
              if (secilen) onDegis({ ...yeniKural(secilen), anahtar: kural.anahtar });
            }}
          />
          <MarkaliSecim
            etiket={t('crm:filtre.kosul')}
            gizliEtiket
            value={kural.islem}
            options={ISLEMLER[alan.tur].map((i) => ({ value: i, label: islemAdi(t, alan.tur, i) }))}
            onChange={(yeni) => onDegis(islemDegistir(kural, yeni as Islem, alan))}
          />
          <div className={stiller.kuralDegeri} data-parca="kural-degeri">
            <KuralDegeri
              alan={alan}
              islem={kural.islem}
              deger={kural.deger}
              hataKimligi={hata ? hataKimligi : undefined}
              onDegis={(deger) => onDegis({ ...kural, deger })}
            />
          </div>
          {cop}
        </div>
      ) : (
        <div className={stiller.kosul}>
          <button
            type="button"
            className={stiller.kosulMetni}
            title={t('crm:filtre.etkin.duzenle')}
            onClick={ac}
          >
            <AlanSimgesi liste={liste} alan={alan} dolu />
            <span>
              <strong>{alan.ad}</strong> {degerCumlesi(t, alan, kuralaCevir(kural))}
            </span>
            <PencilSimpleIcon aria-hidden className={stiller.ok} />
          </button>
          {cop}
        </div>
      )}
      {hata ? (
        <p id={hataKimligi} className={stiller.hata} role="alert">
          {hata}
        </p>
      ) : null}
    </fieldset>
  );
}

/**
 * Filtrenin ayrıntılı ekranı. Her koşul bir cümledir. Yalnız basılan koşul düzenlenir.
 * Koşullar "ve" ya da "ya da" ile bağlanır. Grup, birkaç koşulu tek koşul gibi kullanır.
 */
export function KosulListesi({
  liste,
  alanlar,
  taslak,
  acikKosul,
  ac,
  hatalilar,
  degistir,
}: {
  liste: ListeAdi;
  alanlar: readonly ListeAlani[];
  taslak: Taslak;
  acikKosul: string | null;
  ac: (anahtar: string | null) => void;
  /** Uygulama denendiğinde pencerede olan koşullar. Sonradan eklenen boş koşula hemen kızılmaz. */
  hatalilar: readonly string[];
  degistir: (islem: (eski: Taslak) => Taslak) => void;
}) {
  const { t } = useTranslation();
  const kap = useRef<HTMLDivElement>(null);
  // Cümle düzenleme satırına dönüşünce basılan düğme kaybolur. Odak alan kutusuna geçer.
  const oncekiAcik = useRef(acikKosul);
  useEffect(() => {
    if (acikKosul && acikKosul !== oncekiAcik.current) {
      kap.current?.querySelector<HTMLElement>('[data-parca="acik-kosul"] input')?.focus();
    }
    oncekiAcik.current = acikKosul;
  }, [acikKosul]);

  const [ilk] = alanlar;
  if (!ilk) return null;
  const { bag, ogeler } = taslak;
  const dolu = taslakKurallari(taslak).length >= EN_COK_KURAL;
  const ogeyiYaz = (anahtar: string, yeni: TaslakOge | null) =>
    degistir((eski) => ({
      ...eski,
      ogeler: eski.ogeler.flatMap((oge) => (oge.anahtar === anahtar ? (yeni ?? []) : oge)),
    }));
  const ekle = (oge: TaslakOge) => {
    degistir((eski) => ({ ...eski, ogeler: [...eski.ogeler, oge] }));
    ac(taslakGrupMu(oge) ? (oge.kurallar[0]?.anahtar ?? null) : oge.anahtar);
  };
  const oteki = (x: 've' | 'veya') => (x === 've' ? 'veya' : 've');

  return (
    <div ref={kap} className={stiller.satirlar} data-parca="satirlar">
      {ogeler.length === 0 ? <p className={stiller.not}>{t('crm:filtre.kosulYok')}</p> : null}
      {ogeler.map((oge, sira) => {
        const baglac =
          sira > 0 ? (
            <Baglac bag={bag} degistir={() => degistir((e) => ({ ...e, bag: oteki(e.bag) }))} />
          ) : null;
        const satir = (kural: TaslakKural, ad: string, yaz: (yeni: TaslakKural | null) => void) => (
          <KosulSatiri
            liste={liste}
            ad={ad}
            kural={kural}
            alanlar={alanlar}
            acik={acikKosul === kural.anahtar}
            hataGoster={hatalilar.includes(kural.anahtar)}
            ac={() => ac(kural.anahtar)}
            onDegis={yaz}
            cikar={() => yaz(null)}
          />
        );
        if (!taslakGrupMu(oge)) {
          return (
            <Fragment key={oge.anahtar}>
              {baglac}
              {satir(oge, t('crm:filtre.kuralAdi', { sira: sira + 1 }), (yeni) =>
                ogeyiYaz(oge.anahtar, yeni),
              )}
            </Fragment>
          );
        }
        const kurallariYaz = (kurallar: TaslakKural[]) =>
          ogeyiYaz(oge.anahtar, kurallar.length > 0 ? { ...oge, kurallar } : null);
        return (
          <Fragment key={oge.anahtar}>
            {baglac}
            <fieldset className={stiller.grup}>
              <legend className={stiller.gizli}>
                {t('crm:filtre.grupAdi', { sira: sira + 1 })}
              </legend>
              {oge.kurallar.map((kural, ic) => (
                <Fragment key={kural.anahtar}>
                  {ic > 0 ? (
                    <Baglac
                      bag={oge.bag}
                      degistir={() => ogeyiYaz(oge.anahtar, { ...oge, bag: oteki(oge.bag) })}
                    />
                  ) : null}
                  {satir(
                    kural,
                    t('crm:filtre.grupKuralAdi', { grup: sira + 1, sira: ic + 1 }),
                    (yeni) =>
                      kurallariYaz(
                        oge.kurallar.flatMap((k) =>
                          k.anahtar === kural.anahtar ? (yeni ?? []) : k,
                        ),
                      ),
                  )}
                </Fragment>
              ))}
              <EylemSatiri>
                <IkincilDugme
                  icon={<PlusIcon aria-hidden />}
                  disabled={dolu}
                  aria-label={t('crm:filtre.grubaEkle')}
                  onClick={() => {
                    const yeni = yeniKural(ilk);
                    kurallariYaz([...oge.kurallar, yeni]);
                    ac(yeni.anahtar);
                  }}
                >
                  {t('crm:filtre.kosul')}
                </IkincilDugme>
              </EylemSatiri>
            </fieldset>
          </Fragment>
        );
      })}
      <EylemSatiri>
        <IkincilDugme
          icon={<PlusIcon aria-hidden />}
          disabled={dolu}
          aria-label={t('crm:filtre.kuralEkle')}
          data-parca="ekle"
          onClick={() => ekle(yeniKural(ilk))}
        >
          {t('crm:filtre.kosul')}
        </IkincilDugme>
        <IkincilDugme
          icon={<PlusIcon aria-hidden />}
          disabled={dolu}
          aria-label={t('crm:filtre.grupEkle')}
          onClick={() => ekle(yeniGrup(ilk, bag))}
        >
          {t('crm:filtre.grup')}
        </IkincilDugme>
      </EylemSatiri>
      {ogeler.some(taslakGrupMu) ? (
        <p className={stiller.not}>{t('crm:filtre.grupNedir')}</p>
      ) : null}
    </div>
  );
}
