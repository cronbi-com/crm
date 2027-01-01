import { useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { ListeAdi, ListeAlani } from '@/baglanti/api/crmListeIslemleri';
import { Acilir } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { CaretDownIcon, PlusIcon } from '@/tasarim/simge';
import { AlanSecenekleri, type AlanOzeti } from './AlanSecenekleri';
import { kosullardaMi, type AlanKurali } from './alanSecimi';
import { AlanSimgesi } from './AlanSimgesi';
import { bolgeyiDaralt } from './bolgeSecimi';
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
  filtresiz = ozet,
  genislet,
  bekliyor,
  baslangic,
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
  genislet?: (ad: string, baslangic?: number) => void;
  baslangic?: number;
  bekliyor?: boolean;
  filtresiz?: (alan: string) => AlanOzeti | undefined;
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
  const [genis, setGenis] = useState(false);
  // Aynı kapsayıcı sorgusu yerleşimi ve ekran okuyucu durumunu belirler.
  useLayoutEffect(() => {
    const oge = kap.current;
    if (!oge) return;
    const olc = () =>
      setGenis(getComputedStyle(oge).getPropertyValue('--iki-sutun').trim() === '1');
    olc();
    const gozlemci = new ResizeObserver(olc);
    gozlemci.observe(oge);
    return () => gozlemci.disconnect();
  }, []);
  const [boslar, setBoslar] = useState<Set<string> | null>(null);
  if (!boslar && alanlar.some((a) => filtresiz(a.alan))) {
    setBoslar(
      new Set(
        alanlar
          .filter((a) => {
            const bilgi = filtresiz(a.alan);
            return bilgi && bilgi.bos === bilgi.kayit;
          })
          .map((a) => a.alan),
      ),
    );
  }
  // Pencere açıkken yalnız filtresiz sayılar geldiğinde sırayı kur.
  const { turler, anaAlan, ilk, ortak, sirali } = useMemo(() => {
    const bos = (ad: string) => Number(boslar?.has(ad) ?? false);
    const turler = new Map<string, ListeAlani>();
    for (const ad of ['telefon', 'eposta']) {
      const tur = alanlar.find((a) => a.alan === ad + '_turu');
      if (tur && alanlar.some((a) => a.alan === ad)) turler.set(ad, tur);
    }
    const anaAlan = (ad: string | null) =>
      [...turler].find(([, tur]) => tur.alan === ad)?.[0] ?? ad;
    // Filtre sırası tablo sütunlarının sırasından bağımsızdır.
    const ilk = [
      'taraf',
      'sektor',
      'isletme_turu',
      'telefon',
      'sehir',
      'ilce',
      'is_merkezi',
      liste === 'aday' ? 'adim' : 'durum',
      'sahip_adi',
    ];
    const ortak = (liste === 'aday' || liste === 'kisi') && alanlar.some((a) => a.alan === 'taraf');
    const sira = (ad: string) => (ortak && ilk.includes(ad) ? ilk.indexOf(ad) : ilk.length);
    const sirali = alanlar
      .filter((a) => anaAlan(a.alan) === a.alan)
      .sort((a, b) => sira(a.alan) - sira(b.alan) || bos(a.alan) - bos(b.alan));
    return { turler, anaAlan, ilk, ortak, sirali };
  }, [alanlar, boslar, liste]);
  const etkinMi = (ad: string) => filtrede(ad) || (turler.has(ad) && filtrede(ad + '_turu'));
  const secilen = anaAlan(acikAlan);
  const sehir = durum('sehir');
  const gorunen = sirali.filter(
    (a, i) =>
      hepsi ||
      (ortak ? ilk.includes(a.alan) : i === 0 || a.varsayilan) ||
      a.alan === secilen ||
      etkinMi(a.alan),
  );
  const gizli = sirali.length - gorunen.length;
  // Sütun sayısı değiştiğinde odaklı kutu yeni kaydırma alanının dışında kalabilir.
  useLayoutEffect(() => {
    const odak = kap.current?.querySelector<HTMLElement>(':focus');
    if (!odak) return;
    kap.current
      ?.querySelector<HTMLElement>('[data-parca="filtre-alani"][aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest' });
    odak.scrollIntoView({ block: 'center' });
  }, [genis]);
  // Telefonda üstteki alan kapanınca satırlar yukarı kayar. Basılan alan ekranda kalır.
  // Pencere açılırken kaymaz. Bölüm düğmeleri ekranda kalır.
  const oncekiAlan = useRef(secilen);
  useLayoutEffect(() => {
    if (oncekiAlan.current === secilen) return;
    oncekiAlan.current = secilen;
    const dugme = kap.current?.querySelector<HTMLElement>(
      '[data-parca="filtre-alani"]:is([aria-expanded="true"], [aria-current="true"])',
    );
    const tekSutun = !genis;
    dugme?.scrollIntoView({ block: tekSutun ? 'start' : 'nearest' });
    // Kapanış boyunca eski bölüm hâlâ yer tutabilir.
    if (!tekSutun || !dugme) return;
    const kapanan = kap.current?.querySelector<HTMLElement>(
      '[data-gecis="acilir"][inert]:not(:empty)',
    );
    if (!kapanan) return;
    const hizala = (olay: TransitionEvent) => {
      // Kullanıcı açılan alanda yazmaya başladıysa başlığa geri dönme.
      if (dugme.parentElement?.querySelector('input:focus')) return;
      if (olay.target === kapanan && olay.propertyName === 'opacity') {
        dugme.scrollIntoView({ block: 'start' });
      }
    };
    kapanan.addEventListener('transitionend', hizala);
    return () => kapanan.removeEventListener('transitionend', hizala);
  }, [secilen, genis]);

  const satirlar: ReactNode[] = [];
  for (const [i, alan] of gorunen.entries()) {
    const acik = alan.alan === secilen || (genis && !secilen && i === 0);
    const yeri = durum(alan.alan);
    const kural = yeri.tur === 'tek' ? yeri.kural : null;
    const tur = turler.get(alan.alan);
    const turDurumu = tur && durum(tur.alan);
    const turKurali = turDurumu?.tur === 'tek' ? turDurumu.kural : null;
    const etkin = etkinMi(alan.alan);
    const buHata = hata(alan) || (tur && hata(tur));
    const adKimligi = `${kimlik}-${alan.alan}`;
    const bilgi = ozet(alan.alan);
    const hicYok = boslar?.has(alan.alan) ?? false;
    const geciciBos = !hicYok && bilgi && bilgi.bos === bilgi.kayit;
    const ayrintili = kosullardaMi(yeri) || (turDurumu && kosullardaMi(turDurumu));
    const turAcik =
      tur && turDurumu && (tur.secenekler.length > 0 || turKurali) && (!hicYok || turKurali);
    const panel = acik ? (
      <div role="group" aria-labelledby={adKimligi} data-hatali={buHata ? '' : undefined}>
        {ayrintili ? (
          <div className={stiller.secenekler}>
            <p className={stiller.not}>{t('crm:filtre.kosullarda')}</p>
            <IkincilDugme onClick={kosullaraGit}>{t('crm:filtre.kosullar')}</IkincilDugme>
          </div>
        ) : (
          <>
            {turAcik ? (
              <div role="group" aria-label={tur.ad}>
                <h3 className={stiller.not}>{tur.ad}</h3>
                <AlanSecenekleri
                  alan={tur}
                  bosGizle
                  kural={turKurali}
                  bekliyor={bekliyor}
                  ozet={ozet(tur.alan)}
                  onDegis={(yeni) => yaz(tur.alan, yeni)}
                />
              </div>
            ) : null}
            {turAcik && !geciciBos ? (
              <h3 className={stiller.not}>
                {alan.alan === 'telefon'
                  ? t('crm:filtre.numaraAramasi')
                  : t('crm:filtre.epostaAramasi')}
              </h3>
            ) : null}
            <AlanSecenekleri
              alan={bolgeyiDaralt(alan, sehir)}
              kural={kural}
              ozet={bilgi}
              genislet={genislet}
              baslangic={baslangic}
              bekliyor={bekliyor}
              bosMesaji={geciciBos ? t('crm:filtre.geciciBos') : undefined}
              sadeceBos={hicYok}
              hataKimligi={buHata ? `${adKimligi}-hata` : undefined}
              onDegis={(yeni) => yaz(alan.alan, yeni)}
            />
          </>
        )}
        {buHata ? (
          <p id={`${adKimligi}-hata`} className={stiller.hata} role="alert">
            {buHata}
          </p>
        ) : null}
      </div>
    ) : null;
    satirlar.push(
      <div key={alan.alan} className={stiller.alanKabi}>
        <button
          type="button"
          data-parca="filtre-alani"
          className={stiller.alanSatiri}
          aria-expanded={genis ? undefined : acik}
          aria-current={genis && acik ? true : undefined}
          data-etkin={etkin || undefined}
          onClick={() => ac(acik && !genis ? null : alan.alan)}
        >
          <AlanSimgesi liste={liste} alan={alan} dolu={etkin} />
          <span className={stiller.alanYazisi}>
            <span id={adKimligi}>{alan.ad}</span>
            {hicYok ? <span className={stiller.not}>{t('crm:filtre.alanBos')}</span> : null}
            {tur && turKurali ? (
              <span className={stiller.alanDegeri}>{degerCumlesi(t, tur, turKurali)}</span>
            ) : null}
            {kural ? (
              <span className={stiller.alanDegeri}>{degerCumlesi(t, alan, kural)}</span>
            ) : null}
          </span>
          <CaretDownIcon aria-hidden className={stiller.ok} />
        </button>
        {/* Ekran genişlediğinde panel yerinde kalır. Arama ve odak korunur. */}
        <Acilir acik={acik}>
          <div
            data-parca={genis && acik ? 'alan-paneli' : undefined}
            className={stiller.alanPaneli}
          >
            {panel}
          </div>
        </Acilir>
      </div>,
    );
  }
  return (
    <div ref={kap} className={stiller.alanlar}>
      <div data-parca="alan-listesi" className={stiller.alanListesi}>
        {satirlar}
        {gizli > 0 ? (
          <button
            type="button"
            className={stiller.alanSatiri}
            onClick={() => {
              // Düğme kaybolur. Odak ilk yeni alana geçer.
              const ilkYeni = sirali.findIndex((a) => !gorunen.includes(a));
              setHepsi(true);
              requestAnimationFrame(() => {
                const dugmeler = kap.current?.querySelectorAll<HTMLElement>(
                  '[data-parca="filtre-alani"]',
                );
                dugmeler?.[ilkYeni]?.focus();
              });
            }}
          >
            <PlusIcon aria-hidden size="1.25em" />
            <span className={stiller.alanYazisi}>{t('crm:filtre.dahaAlan', { sayi: gizli })}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
