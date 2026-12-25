import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { ListeAdi, ListeAlani } from '@/baglanti/api/crmListeIslemleri';
import { Acilir } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { CaretDownIcon, PlusIcon } from '@/tasarim/simge';
import { AlanSecenekleri, type AlanOzeti } from './AlanSecenekleri';
import { kosullardaMi, type AlanKurali } from './alanSecimi';
import { AlanSimgesi } from './AlanSimgesi';
import { degerCumlesi } from './cumleler';
import type { SutunDurumu } from './kosul';
import stiller from './liste.module.css';

/**
 * Filtrenin ana ekranı. Kullanıcı bir alana basar, o alanın gerçek verisini görür ve seçer.
 * Geniş pencerede alanlar solda, seçenekler sağdadır. Telefonda seçenekler alanın altında açılır.
 */
export function AlanListesi({
  liste,
  alanlar,
  acikAlan,
  ac,
  durum,
  filtrede,
  ozet,
  hata,
  yaz,
  kosullaraGit,
}: {
  liste: ListeAdi;
  alanlar: readonly ListeAlani[];
  acikAlan: string | null;
  ac: (alan: string | null) => void;
  durum: (alan: string) => SutunDurumu;
  /** Alan filtrede geçiyor mu? Grubun içindeki alan da geçer. */
  filtrede: (alan: string) => boolean;
  ozet: (alan: string) => AlanOzeti | undefined;
  /** Uygulanamayan alanın hata cümlesi. */
  hata: (alan: ListeAlani) => string | null;
  yaz: (alan: string, kural: AlanKurali | null) => void;
  kosullaraGit: () => void;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const kap = useRef<HTMLDivElement>(null);
  const [hepsi, setHepsi] = useState(false);
  // Önce listenin ana alanları görünür. Filtredeki alan ve açık alan hiç gizlenmez.
  const gorunen = alanlar.filter(
    (a, i) => hepsi || i === 0 || a.varsayilan || a.alan === acikAlan || filtrede(a.alan),
  );
  const gizli = alanlar.length - gorunen.length;
  // Telefonda üstteki alan kapanınca satırlar yukarı kayar. Basılan alan ekranda kalır.
  // Pencere açılırken kaymaz. Bölüm düğmeleri ekranda kalır.
  const oncekiAlan = useRef(acikAlan);
  useLayoutEffect(() => {
    if (oncekiAlan.current === acikAlan) return;
    oncekiAlan.current = acikAlan;
    const dugme = kap.current?.querySelector<HTMLElement>('[aria-expanded="true"]');
    const tekSutun = dugme?.offsetWidth === kap.current?.offsetWidth;
    dugme?.scrollIntoView({ block: tekSutun ? 'start' : 'nearest' });
  }, [acikAlan]);

  return (
    <div
      ref={kap}
      className={stiller.alanlar}
      style={{ '--alan-sayisi': gorunen.length + (gizli > 0 ? 1 : 0) } as CSSProperties}
    >
      {gorunen.map((alan, i) => {
        const acik = alan.alan === acikAlan;
        const yeri = durum(alan.alan);
        const kural = yeri.tur === 'tek' ? yeri.kural : null;
        const etkin = filtrede(alan.alan);
        const buHata = hata(alan);
        const adKimligi = `${kimlik}-${i}`;
        return (
          <div key={alan.alan} className={stiller.alanKabi} data-hatali={buHata ? '' : undefined}>
            <button
              type="button"
              id={adKimligi}
              className={stiller.alanSatiri}
              aria-expanded={acik}
              data-etkin={etkin || undefined}
              onClick={(olay) => {
                // İki sütunda bir alan hep açıktır. Sağ taraf boş kalmaz.
                const tekSutun = olay.currentTarget.offsetWidth === kap.current?.offsetWidth;
                ac(acik && tekSutun ? null : alan.alan);
              }}
            >
              <AlanSimgesi liste={liste} alan={alan} dolu={etkin} />
              <span className={stiller.alanYazisi}>
                <span>{alan.ad}</span>
                {kural ? (
                  <span className={stiller.alanDegeri}>{degerCumlesi(t, alan, kural)}</span>
                ) : null}
              </span>
              <CaretDownIcon aria-hidden className={stiller.ok} />
            </button>
            <Acilir acik={acik} className={stiller.alanPaneli}>
              <div role="group" aria-labelledby={adKimligi}>
                {kosullardaMi(yeri) ? (
                  <div className={stiller.secenekler}>
                    <p className={stiller.not}>{t('crm:filtre.kosullarda')}</p>
                    <IkincilDugme onClick={kosullaraGit}>{t('crm:filtre.kosullar')}</IkincilDugme>
                  </div>
                ) : (
                  <AlanSecenekleri
                    alan={alan}
                    kural={kural}
                    ozet={ozet(alan.alan)}
                    hataKimligi={buHata ? `${adKimligi}-hata` : undefined}
                    onDegis={(yeni) => yaz(alan.alan, yeni)}
                  />
                )}
                {buHata ? (
                  <p id={`${adKimligi}-hata`} className={stiller.hata} role="alert">
                    {buHata}
                  </p>
                ) : null}
              </div>
            </Acilir>
          </div>
        );
      })}
      {gizli > 0 ? (
        <button
          type="button"
          className={stiller.alanSatiri}
          onClick={() => {
            // Düğme kaybolur. Odak ilk yeni alana geçer.
            const ilk = alanlar.findIndex((a) => !gorunen.includes(a));
            setHepsi(true);
            requestAnimationFrame(() => {
              kap.current?.querySelectorAll<HTMLElement>('[aria-expanded]')[ilk]?.focus();
            });
          }}
        >
          <PlusIcon aria-hidden size="1.25em" />
          <span className={stiller.alanYazisi}>{t('crm:filtre.dahaAlan', { sayi: gizli })}</span>
        </button>
      ) : null}
    </div>
  );
}
