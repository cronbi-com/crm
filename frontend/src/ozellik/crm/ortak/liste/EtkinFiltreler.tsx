import { Fragment, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { grupMu } from '@/baglanti/api/crmListeIslemleri';
import { sayi } from '@/uygulama/bicim';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BroomIcon,
  FunnelIcon,
  TreeStructureIcon,
  XIcon,
} from '@/tasarim/simge';
import { bolgeKuraliMi, etkinKosuluCikar } from './bolgeSecimi';
import { AlanSimgesi } from './AlanSimgesi';
import { kisaCumle, ogeCumlesi, yonAdi } from './cumleler';
import { type KosulOgesi, type Sira } from './kosul';
import stiller from './liste.module.css';
import type { ListeDenetimi } from './useListeDenetimi';

/** Filtre düğmesinin kimliği. Çubuk kaybolunca odak bu düğmeye gider. */
export const FILTRE_DUGMESI = 'crm-liste-filtre';

function Parca({
  cumle,
  simge,
  children,
  duzenle,
  cikar,
}: {
  /** Parçanın tam cümlesi. Çıkarma düğmesinin adında geçer. */
  cumle: string;
  simge?: ReactNode;
  /** Görünen kısa söz. */
  children: ReactNode;
  duzenle: () => void;
  cikar: () => void;
}) {
  const { t } = useTranslation();
  return (
    <span className={stiller.parca}>
      <button type="button" className={stiller.parcaMetni} title={cumle} onClick={duzenle}>
        {simge}
        {children}
      </button>
      <button
        type="button"
        className={stiller.parcaKapat}
        aria-label={t('crm:filtre.etkin.cikar', { cumle })}
        title={t('crm:filtre.etkin.cikar', { cumle })}
        onClick={cikar}
      >
        <XIcon aria-hidden />
      </button>
    </span>
  );
}

/**
 * Listenin neden kısa olduğunu söyleyen çubuk. Filtre ya da sıralama varken görünür.
 * Her koşul alanının simgesi ve kısa değeriyle yazar. Tam cümle ipucundadır.
 * Koşula basınca onu düzenleyen pencere açılır, çarpıya basınca koşul kalkar. Çubuk hep tek satırdır.
 */
export function EtkinFiltreler({
  denetim,
  toplam,
  uygulanmaz,
}: {
  denetim: ListeDenetimi;
  /** Filtreye uyan kayıt sayısı. Liste daha gelmediyse `null`. */
  toplam: number | null;
  /** Seçili görünüm filtreyi kullanmıyorsa doğrudur. Çubuk bunu açıkça söyler. */
  uygulanmaz: boolean;
}) {
  const { t } = useTranslation();
  const { kosul, siralar, alanlar } = denetim;
  // Alan adları gelmeden cümle kurulamaz. Çubuk o ana kadar yalnız filtrenin etkin olduğunu söyler.
  const hazir = alanlar.length > 0;
  if (!kosul && siralar.length === 0) return null;

  const simge = (oge: KosulOgesi) => {
    if (grupMu(oge)) return <TreeStructureIcon aria-hidden size="1.25em" />;
    const alan = alanlar.find((a) => a.alan === oge.alan);
    return alan ? <AlanSimgesi liste={denetim.liste} alan={alan} dolu /> : null;
  };
  const siraCumlesi = (sira: Sira) => {
    const alan = alanlar.find((a) => a.alan === sira.alan);
    return alan
      ? t('crm:filtre.cumle.kural', { alan: alan.ad, kosul: yonAdi(t, alan.tur, sira.ters) })
      : null;
  };

  // Kaldırılan parça ekrandan silinir. Odak kaybolmasın diye filtre düğmesine gider.
  function odakla() {
    document.getElementById(FILTRE_DUGMESI)?.focus();
  }

  return (
    <section
      className={stiller.etkin}
      aria-label={t('crm:filtre.etkin.bolge')}
      data-parca="etkin-filtre"
    >
      {kosul ? (
        <p className={stiller.etkinBaslik} role="status">
          <FunnelIcon aria-hidden size="1.25em" weight="fill" />
          <span className={stiller.gizli}>{t('crm:filtre.etkin.baslik')}</span>
          {toplam === null || uygulanmaz ? null : (
            <span>{t('crm:filtre.etkin.sonuc', { sayi: sayi(toplam) })}</span>
          )}
        </p>
      ) : null}
      {hazir ? (
        <div className={stiller.parcalar}>
          {kosul
            ? kosul.kurallar.map((oge, i) => (
                <Fragment key={i}>
                  {/* "Ve" söylenmez, çünkü bütün koşullar birlikte geçerlidir. */}
                  {i > 0 && kosul.bag === 'veya' ? (
                    <span className={stiller.bag}>{t('crm:filtre.bag.veya')}</span>
                  ) : null}
                  <Parca
                    cumle={ogeCumlesi(t, alanlar, oge)}
                    simge={simge(oge)}
                    duzenle={() =>
                      denetim.pencereAc(
                        bolgeKuraliMi(denetim.liste, alanlar, kosul, oge) ? 'bolge' : 'filtre',
                      )
                    }
                    cikar={() => {
                      odakla();
                      denetim.kosulYaz(etkinKosuluCikar(kosul, i, alanlar));
                    }}
                  >
                    {kisaCumle(t, alanlar, oge)}
                  </Parca>
                </Fragment>
              ))
            : null}
          {siralar.length > 0 ? (
            <Parca
              cumle={siralar.flatMap((s) => siraCumlesi(s) ?? []).join(', ')}
              duzenle={() => denetim.pencereAc('sirala')}
              cikar={() => {
                odakla();
                denetim.siralaYaz([]);
              }}
            >
              {siralar.map((s) => (
                <span key={s.alan} className={stiller.sira}>
                  {s.ters ? (
                    <ArrowDownIcon aria-hidden size="1.25em" />
                  ) : (
                    <ArrowUpIcon aria-hidden size="1.25em" />
                  )}
                  {siraCumlesi(s)}
                </span>
              ))}
            </Parca>
          ) : null}
        </div>
      ) : null}
      {kosul ? (
        <button
          type="button"
          className={stiller.temizle}
          aria-label={t('crm:filtre.etkin.kaldir')}
          title={t('crm:filtre.etkin.kaldir')}
          onClick={() => {
            odakla();
            denetim.kosulYaz(null);
          }}
        >
          <BroomIcon aria-hidden size="1.25em" />
        </button>
      ) : null}
      {uygulanmaz ? <p className={stiller.not}>{t('crm:filtre.etkin.uygulanmaz')}</p> : null}
    </section>
  );
}
