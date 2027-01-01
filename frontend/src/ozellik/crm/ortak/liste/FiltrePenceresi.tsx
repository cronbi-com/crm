import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EN_COK_KURAL,
  grupMu,
  kosulUzunMu,
  type ListeAlani,
  type ListeKosulu,
} from '@/baglanti/api/crmListeIslemleri';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { sayi } from '@/uygulama/bicim';
import { ListChecksIcon, TreeStructureIcon } from '@/tasarim/simge';
import { AlanListesi } from './AlanListesi';
import { hazirMi } from './alanSecimi';
import { kuralHatasi } from './cumleler';
import { AlanlarYok, OzetHatasi } from './FiltreDurumlari';
import { sutunDurumu } from './kosul';
import { KosulListesi } from './KosulListesi';
import stiller from './liste.module.css';
import { ListePenceresi } from './ListePenceresi';
import {
  alaniYaz,
  kosulaCevir,
  tamamlar,
  taslakDurumu,
  taslakKur,
  taslakKurallari,
  type Taslak,
  type TaslakKural,
} from './taslak';
import type { ListeDenetimi } from './useListeDenetimi';
import { useListeOzeti } from './useListeOzeti';

type Bolum = 'alanlar' | 'kosullar';

/** Filtre hazır seçimlerle anlatılamıyorsa pencere "Koşullar" bölümünde açılır. */
const ilkBolum = (kosul: ListeKosulu | null): Bolum =>
  (kosul?.kurallar ?? []).every(
    (oge) => !grupMu(oge) && hazirMi(oge) && sutunDurumu(kosul, oge.alan).tur === 'tek',
  )
    ? 'alanlar'
    : 'kosullar';

/** İlk açılan alan: filtredeki alan, yoksa verisi en çok şey söyleyen seçimli alan. */
function ilkAlan(kosul: ListeKosulu | null, alanlar: readonly ListeAlani[]): string | null {
  const [oge] = kosul?.kurallar ?? [];
  if (oge && !grupMu(oge)) return oge.alan;
  return (alanlar.find((a) => a.tur === 'secim') ?? alanlar[0])?.alan ?? null;
}

/**
 * Filtre penceresi. Kullanıcı alanı seçer, o alanın gerçek verisini görür ve satıra basar.
 * Alttaki düğme, basınca kaç kaydın geleceğini söyler.
 * "Koşullar" bölümü "ya da" ve grup gibi ayrıntılı koşullar içindir.
 */
export function FiltrePenceresi({
  denetim,
  sayili = true,
}: {
  denetim: ListeDenetimi;
  /** Açık görünüm filtreyi kullanmıyorsa yanlıştır. O zaman düğme kayıt sayısı söylemez. */
  sayili?: boolean;
}) {
  const { t } = useTranslation();
  const { alanlar, kosul } = denetim;
  const acik = denetim.pencere === 'filtre';
  const [taslak, setTaslak] = useState<Taslak | null>(null);
  const [bolum, setBolum] = useState<Bolum>('alanlar');
  const [acikAlan, setAcikAlan] = useState<string | null>(null);
  const [acikKosul, setAcikKosul] = useState<string | null>(null);
  const [hatalilar, setHatalilar] = useState<readonly string[]>([]);
  const [uzun, setUzun] = useState(false);
  const [bildirim, setBildirim] = useState('');
  const kosulaOdaklan = useRef(false);
  const icerik = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (bolum === 'kosullar' && kosulaOdaklan.current) {
      kosulaOdaklan.current = false;
      icerik.current
        ?.querySelector<HTMLElement>(
          '[data-parca="satirlar"] fieldset :is(input,button):not([disabled])',
        )
        ?.focus();
    }
  }, [bolum]);
  // Uygulanamayan filtrede odak ilk hatalı değere gider. Uzun listede hata ekranın dışında kalabilir.
  useEffect(() => {
    if (hatalilar.length === 0) return;
    const deger = '[data-hatali] [data-parca="kural-degeri"]';
    const kutu =
      icerik.current?.querySelector<HTMLElement>(`${deger} [aria-invalid="true"]`) ??
      icerik.current?.querySelector<HTMLElement>(`${deger} :is(input, button)`);
    kutu?.focus();
  }, [hatalilar]);
  const [oncekiAcik, setOncekiAcik] = useState(false);
  // Pencere her açılışta etkin filtreyle başlar. Kapanırken içerik değişmez, ekran zıplamaz.
  if (acik !== oncekiAcik) {
    setOncekiAcik(acik);
    if (acik) setTaslak(null);
  }
  if (acik && acik === oncekiAcik && !taslak && alanlar.length > 0) {
    setTaslak(taslakKur(kosul, alanlar));
    setBildirim('');
    setBolum(ilkBolum(kosul));
    setAcikAlan(ilkAlan(kosul, alanlar));
    setAcikKosul(null);
    setHatalilar([]);
    setUzun(false);
  }
  const filtresiz = useListeOzeti(denetim, null, acik);
  const canli = useListeOzeti(
    denetim,
    taslak ? kosulaCevir(tamamlar(taslak, alanlar)) : kosul,
    acik,
    bolum === 'alanlar' ? acikAlan : null,
  );

  const kurallar = taslak ? taslakKurallari(taslak) : [];
  const dolu = kurallar.length >= EN_COK_KURAL;
  const degistir = (islem: (eski: Taslak) => Taslak) => {
    setUzun(false);
    setBildirim('');
    setTaslak((eski) => (eski ? islem(eski) : eski));
  };
  const alanHatasi = (alan: ListeAlani) => {
    const kural = kurallar.find((k) => k.alan === alan.alan && hatalilar.includes(k.anahtar));
    return kural ? kuralHatasi(t, alan.tur, kural.islem, kural.deger) : null;
  };

  const eksikMi = (kural: TaslakKural) => {
    const alan = alanlar.find((a) => a.alan === kural.alan);
    return !alan || kuralHatasi(t, alan.tur, kural.islem, kural.deger) !== null;
  };

  function uygula() {
    if (!taslak) return;
    const hatali = kurallar.filter(eksikMi);
    const [ilk] = hatali;
    if (ilk) {
      // Hata, kullanıcının düzeltebileceği yerde açılır.
      const alandan = hazirMi(ilk) && taslakDurumu(taslak, ilk.alan).tur === 'tek';
      if (bolum === 'alanlar' && !alandan) setBolum('kosullar');
      setAcikAlan(ilk.alan);
      setAcikKosul(ilk.anahtar);
      setHatalilar(hatali.map((kural) => kural.anahtar));
      return;
    }
    const yeni = kosulaCevir(taslak);
    if (yeni && kosulUzunMu(yeni)) {
      setUzun(true);
      return;
    }
    denetim.pencereKapat();
    denetim.kosulYaz(yeni);
  }

  let govde: ReactNode = <AlanlarYok denetim={denetim} />;
  if (taslak && alanlar.length > 0) {
    govde = (
      <div ref={icerik} className={stiller.filtre}>
        <SekmeGrubu<string>
          aria-label={t('crm:filtre.bolum')}
          className={stiller.bolumSecimi}
          blok
          value={bolum}
          options={[
            {
              value: 'alanlar',
              icon: <ListChecksIcon aria-hidden />,
              label: t('crm:filtre.alanlar'),
            },
            {
              value: 'kosullar',
              icon: <TreeStructureIcon aria-hidden />,
              label: t('crm:filtre.kosullar'),
            },
          ]}
          onChange={(x) => setBolum(x === 'kosullar' ? 'kosullar' : 'alanlar')}
        />
        {bolum === 'alanlar' ? (
          <AlanListesi
            liste={denetim.liste}
            alanlar={alanlar}
            acikAlan={acikAlan}
            ac={(ad) => {
              setBildirim('');
              setAcikAlan(ad);
            }}
            genislet={canli.genislet}
            bekliyor={canli.bekliyor}
            baslangic={canli.baslangic}
            durum={(alan) => taslakDurumu(taslak, alan)}
            filtrede={(alan) => kurallar.some((k) => k.alan === alan)}
            ozet={canli.alan}
            filtresiz={filtresiz.alan}
            hata={alanHatasi}
            yaz={(alan, kural) => {
              // Sınır dolunca yeni alan eklenmez. Var olan alan değişebilir.
              if (dolu && kural && taslakDurumu(taslak, alan).tur === 'yok') return;
              const kalkanlar: string[] = [];
              const yeni = alaniYaz(taslak, alanlar, alan, kural, kalkanlar);
              degistir(() => yeni);
              if (kalkanlar.length && Array.isArray(kural?.deger)) {
                setBildirim(
                  t('crm:bolge.kalkti', {
                    il: kural.deger.join(', '),
                    adlar: kalkanlar.join(', '),
                  }),
                );
              }
            }}
            kosullaraGit={() => {
              kosulaOdaklan.current = true;
              setBolum('kosullar');
            }}
          />
        ) : (
          <KosulListesi
            liste={denetim.liste}
            alanlar={alanlar}
            taslak={taslak}
            acikKosul={acikKosul}
            ac={setAcikKosul}
            hatalilar={hatalilar}
            degistir={degistir}
          />
        )}
        {dolu ? (
          <p className={stiller.not}>{t('crm:filtre.sinir', { sayi: EN_COK_KURAL })}</p>
        ) : null}
      </div>
    );
  }

  return (
    <ListePenceresi
      yerlesimiKoru
      acik={acik}
      kapat={denetim.pencereKapat}
      baslik={t('crm:filtre.baslik')}
      genislik="46rem"
      alt={
        <>
          <OzetHatasi
            birinci={canli.yenidenDene}
            ikinci={filtresiz.yenidenDene}
            internetYok={canli.durakladi || filtresiz.durakladi}
          />
          <p role="status" className={stiller.kalkanlar} data-parca="kalkan-secim">
            {bildirim}
          </p>
          {uzun ? (
            <p className={stiller.hata} role="alert">
              {t('crm:filtre.hata.uzun')}
            </p>
          ) : null}
          {/* Filtre boşken de basılır. Kapanan düğme klavye odağını kaybettirirdi. */}
          <IkincilDugme onClick={() => degistir((eski) => ({ ...eski, ogeler: [] }))}>
            {t('crm:filtre.temizle')}
          </IkincilDugme>
          <GosterDugmesi
            canli={canli}
            eksik={!sayili || kurallar.some(eksikMi)}
            disabled={!taslak}
            onClick={uygula}
          />
        </>
      }
    >
      {govde}
    </ListePenceresi>
  );
}

/** Ana düğme. Basınca kaç kaydın geleceğini söyler. Sayı bilinmiyorsa "Uygulayın" yazar. */
export function GosterDugmesi({
  canli,
  eksik,
  ...ozellikler
}: {
  canli: Pick<ReturnType<typeof useListeOzeti>, 'toplam' | 'bekliyor'> & { durakladi?: boolean };
  /** Doğruysa düğme sayı sözü vermez: değer eksiktir ya da görünüm filtreyi kullanmaz. */
  eksik: boolean;
  disabled?: boolean;
  onClick?: () => void;
  htmlType?: 'submit';
}) {
  const { t } = useTranslation();
  const toplam = eksik || canli.bekliyor ? null : canli.toplam;
  const yazi =
    toplam === null ? t('crm:filtre.uygula') : t('crm:filtre.goster', { sayi: sayi(toplam) });
  return (
    <>
      <AnaDugme {...ozellikler} data-parca="uygula" aria-busy={canli.bekliyor && !canli.durakladi}>
        {yazi}
      </AnaDugme>
      {/* Sayı değişince ekran okuyucu düğmeye dönmeden duyar. */}
      <span className={stiller.gizli} role="status">
        {toplam === null || canli.bekliyor
          ? null
          : t('crm:filtre.etkin.sonuc', { sayi: sayi(toplam) })}
      </span>
    </>
  );
}
