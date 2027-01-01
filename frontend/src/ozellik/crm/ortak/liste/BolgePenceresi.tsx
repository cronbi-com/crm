import type { TFunction } from 'i18next';
import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EN_COK_KURAL,
  kosulUzunMu,
  type ListeAdi,
  type ListeKosulu,
} from '@/baglanti/api/crmListeIslemleri';
import { sadeMetin } from '@/baglanti/api/sadeMetin';
import { AnaDugme } from '@/katalog/AnaDugme';
import { BosDurum } from '@/katalog/BosDurum';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliCokluSecim, MarkaliSecim } from '@/katalog/MarkaliSecim';
import { AlanSecenekleri, KayitSayisi, type AlanOzeti } from './AlanSecenekleri';
import {
  BOLGE_ALAN_ADLARI,
  BOS_BOLGE,
  bolgeAlanlari,
  bolgeFiltrede,
  bolgeOku,
  bolgeyiYaz,
  iliDegistir,
  ilSayisiKaynagi,
  ildekiler,
  type BolgeAlanlari,
  type BolgeSecimi,
} from './bolgeSecimi';
import { AlanlarYok, OzetHatasi } from './FiltreDurumlari';
import { GosterDugmesi } from './FiltrePenceresi';
import { kuralSayisi } from './kosul';
import { ListePenceresi } from './ListePenceresi';
import type { ListeDenetimi } from './useListeDenetimi';
import { useListeOzeti } from './useListeOzeti';
import stiller from './liste.module.css';

/** `il` boşsa bütün iller demektir. Seçim kutusu boş değeri böyle taşır. */
const BUTUN_ILLER = '';
/** Kullanıcı "istanbul" yazınca "İstanbul" bulunur. */
const turkceArama = {
  filterOption: (yazilan: string, secenek?: { label?: ReactNode }) =>
    typeof secenek?.label === 'string' && sadeMetin(secenek.label).includes(sadeMetin(yazilan)),
};

interface Taslak {
  secim: BolgeSecimi;
  /** İl değişince kalkan seçimlerin adları. Kullanıcı neyin kalktığını okur. */
  kalkanlar: readonly string[];
}

/** Bölgenin nereye yazılacağını söyler. Fırsat ve kişi bölgesini kurumundan alır. */
function bosAciklama(t: TFunction, liste: ListeAdi): string {
  if (liste === 'aday') return t('crm:bolge.bos.aday');
  if (liste === 'kurum') return t('crm:bolge.bos.kurum');
  return t('crm:bolge.bos.kurumdan');
}

/** Koşulun uygulanamama nedeni. Uygulanabiliyorsa `null` döner. */
function engel(t: TFunction, kosul: ListeKosulu | null): string | null {
  if (kuralSayisi(kosul) > EN_COK_KURAL) return t('crm:filtre.sinir', { sayi: EN_COK_KURAL });
  return kosul && kosulUzunMu(kosul) ? t('crm:filtre.hata.uzun') : null;
}

/**
 * Bölge filtresi: şehir, ilçe ve iş merkezi. Alanların adını sunucu verir. Şehir (il) seçilince öteki iki liste o ile göre daralır.
 * İş merkezi il seçmeden de seçilir. Böylece İSTOÇ tek dokunuşla bulunur.
 * Seçim, ayrıntılı filtredeki koşulların yanına yazılır.
 */
export function BolgePenceresi({
  denetim,
  sayili = true,
}: {
  denetim: ListeDenetimi;
  /** Açık görünüm filtreyi kullanmıyorsa yanlıştır. O zaman düğme kayıt sayısı söylemez. */
  sayili?: boolean;
}) {
  const { t } = useTranslation();
  const { kosul } = denetim;
  const acik = denetim.pencere === 'bolge';
  const alanlar = bolgeAlanlari(denetim.alanlar);
  const [taslak, setTaslak] = useState<Taslak | null>(null);
  /** Koşul burada düzenlenemiyorsa doğrudur. */
  const [ayrintili, setAyrintili] = useState(false);
  const [ayrintiliAc, setAyrintiliAc] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [oncekiAcik, setOncekiAcik] = useState(false);
  // Pencere her açılışta etkin filtreyle başlar. Kapanırken içerik değişmez, ekran zıplamaz.
  if (acik !== oncekiAcik) {
    setOncekiAcik(acik);
    if (acik) {
      const secim = bolgeOku(kosul);
      setTaslak(secim ? { secim, kalkanlar: [] } : null);
      setAyrintili(secim === null);
      setHata(null);
    }
  }
  const secim = taslak?.secim ?? BOS_BOLGE;
  const yeniKosul = ayrintili ? kosul : bolgeyiYaz(kosul, secim);
  const canli = useListeOzeti(denetim, yeniKosul, acik && !ayrintili, undefined, BOLGE_ALAN_ADLARI);
  const secimVar = secim.ilceler.length + secim.merkezler.length > 0;
  const bolgesiz = useListeOzeti(
    denetim,
    bolgeyiYaz(kosul, BOS_BOLGE),
    acik && !ayrintili && secimVar,
    undefined,
    BOLGE_ALAN_ADLARI,
  );
  /** O il seçilince gelecek kayıt sayısı. Bilinmiyorsa yazılmaz. */
  const ilSayisi = (il: string): number | undefined => {
    const kaynak = alanlar && ilSayisiKaynagi(secim, il, alanlar);
    const ozet = kaynak === 'canli' ? canli : kaynak === 'bolgesiz' ? bolgesiz : null;
    // Yeni sayı yoldayken eski seçimin sayısı yazılmaz.
    const alan = ozet?.bekliyor === false ? ozet.alan('sehir') : undefined;
    return alan && (alan.degerler.find((d) => d.kod === il)?.sayi ?? 0);
  };
  const bos =
    alanlar !== null &&
    Object.values(alanlar).every((a) => a.secenekler.length === 0) &&
    bolgeyiYaz(null, secim) === null;

  const degistir = (yeni: Taslak) => {
    setHata(null);
    setTaslak(yeni);
  };

  function uygula() {
    const neden = engel(t, yeniKosul);
    if (neden) {
      setHata(neden);
      return;
    }
    denetim.pencereKapat();
    denetim.kosulYaz(yeniKosul);
  }

  const kapat = <IkincilDugme onClick={denetim.pencereKapat}>{t('crm:bolge.kapat')}</IkincilDugme>;
  let alt = kapat;
  let govde = <AlanlarYok denetim={denetim} />;
  if (ayrintili) {
    govde = (
      <p className={stiller.not}>
        {t(bolgeFiltrede(kosul) ? 'crm:bolge.ayrintili' : 'crm:bolge.veyaVar')}
      </p>
    );
    alt = (
      <>
        {kapat}
        <AnaDugme
          onClick={() => {
            setAyrintiliAc(true);
            denetim.pencereKapat();
          }}
        >
          {t('crm:bolge.ayrintiliAc')}
        </AnaDugme>
      </>
    );
  } else if (bos) {
    govde = (
      <BosDurum baslik={t('crm:bolge.bos.baslik')} aciklama={bosAciklama(t, denetim.liste)} />
    );
  } else if (alanlar) {
    govde = (
      <BolgeAlani
        alanlar={alanlar}
        taslak={{ secim, kalkanlar: taslak?.kalkanlar ?? [] }}
        ozet={canli.alan}
        bekliyor={canli.bekliyor}
        ilSayisi={ilSayisi}
        degistir={degistir}
      />
    );
    alt = (
      <>
        <OzetHatasi
          birinci={canli.yenidenDene}
          ikinci={bolgesiz.yenidenDene}
          internetYok={canli.durakladi || bolgesiz.durakladi}
        />
        {hata ? (
          <p className={stiller.hata} role="alert">
            {hata}
          </p>
        ) : null}
        {/* Seçim yokken de basılır. Kapanan düğme klavye odağını kaybettirirdi. */}
        <IkincilDugme onClick={() => degistir({ secim: BOS_BOLGE, kalkanlar: [] })}>
          {t('crm:filtre.temizle')}
        </IkincilDugme>
        <GosterDugmesi
          canli={canli}
          eksik={!sayili || engel(t, yeniKosul) !== null}
          onClick={uygula}
        />
      </>
    );
  }

  return (
    <ListePenceresi
      yerlesimiKoru
      acik={acik}
      kapat={denetim.pencereKapat}
      baslik={t('crm:bolge.baslik')}
      genislik="34rem"
      alt={alt}
      kapaninca={() => {
        // İki pencere üst üste açılmaz. Ayrıntılı filtre, bu pencere kalkınca gelir.
        if (!ayrintiliAc) return;
        setAyrintiliAc(false);
        denetim.pencereAc('filtre');
      }}
    >
      {govde}
    </ListePenceresi>
  );
}

function BolgeAlani({
  alanlar,
  taslak: { secim, kalkanlar },
  ozet,
  bekliyor,
  ilSayisi,
  degistir,
}: {
  alanlar: BolgeAlanlari;
  taslak: Taslak;
  ozet: (alan: string) => AlanOzeti | undefined;
  bekliyor: boolean;
  ilSayisi: (il: string) => number | undefined;
  degistir: (yeni: Taslak) => void;
}) {
  const { t } = useTranslation();
  const merkezBasligi = useId();
  const secenekler = (liste: readonly { kod: string; ad: string }[]) =>
    liste.map((s) => ({ value: s.kod, label: s.ad }));
  // Listede olmayan etkin seçim de görünür. Kullanıcı onu kaldırabilir.
  const seciliyleTamamla = (
    liste: readonly { kod: string; ad: string }[],
    secili: readonly string[],
  ) => [
    ...liste,
    ...secili.filter((kod) => !liste.some((s) => s.kod === kod)).map((kod) => ({ kod, ad: kod })),
  ];
  const ilceler = seciliyleTamamla(ildekiler(alanlar.ilce.secenekler, secim.il), secim.ilceler);
  const merkezler = ildekiler(alanlar.is_merkezi.secenekler, secim.il);
  const merkezOzeti = ozet('is_merkezi');
  const ilceOzeti = bekliyor ? undefined : ozet('ilce');
  const ilceSayisi = (kod: string) =>
    ilceOzeti && (ilceOzeti.degerler.find((d) => d.kod === kod)?.sayi ?? 0);
  /** Açık listede ad ve kayıt sayısı görünür. Sayı bilinmiyorsa yalnız ad yazar. */
  const satir =
    (sayisi: (kod: string) => number | undefined) =>
    ({ label, value }: { label?: ReactNode; value?: string | number }) => {
      const adet = value === BUTUN_ILLER ? undefined : sayisi(String(value));
      return (
        <span className={stiller.bolgeSecenegi}>
          <span>{label}</span>
          {adet === undefined ? null : <KayitSayisi adet={adet} />}
        </span>
      );
    };
  return (
    <div className={stiller.filtre}>
      <div className={stiller.bolgeKutulari}>
        <MarkaliSecim
          etiket={alanlar.sehir.ad}
          value={secim.il ?? BUTUN_ILLER}
          showSearch={turkceArama}
          optionRender={satir(ilSayisi)}
          options={[
            { value: BUTUN_ILLER, label: t('crm:bolge.butunIller') },
            ...secenekler(
              seciliyleTamamla(alanlar.sehir.secenekler, secim.il === null ? [] : [secim.il]),
            ),
          ]}
          onChange={(deger) =>
            degistir(iliDegistir(secim, deger === BUTUN_ILLER ? null : deger, alanlar))
          }
        />
        <MarkaliCokluSecim
          etiket={alanlar.ilce.ad}
          value={[...secim.ilceler]}
          disabled={ilceler.length === 0 || (secim.il === null && secim.ilceler.length === 0)}
          placeholder={
            secim.il === null
              ? t('crm:bolge.onceIl')
              : ilceler.length === 0
                ? t('crm:bolge.ilceYok')
                : t('crm:bolge.butunIlceler')
          }
          showSearch={turkceArama}
          optionRender={satir(ilceSayisi)}
          options={secenekler(ilceler)}
          onChange={(deger) => degistir({ secim: { ...secim, ilceler: deger }, kalkanlar: [] })}
        />
      </div>
      {/* Yeri baştan durur. Ekran okuyucu sonradan gelen metni böyle okur. */}
      <p className={stiller.kalkanlar} role="status" data-parca="kalkan-secim">
        {kalkanlar.length === 0
          ? null
          : secim.il === null
            ? t('crm:bolge.ilceKalkti', { adlar: kalkanlar.join(', ') })
            : t('crm:bolge.kalkti', { il: secim.il, adlar: kalkanlar.join(', ') })}
      </p>
      <section className={stiller.bolgeMerkezleri} aria-labelledby={merkezBasligi}>
        <h3 id={merkezBasligi}>{alanlar.is_merkezi.ad}</h3>
        {merkezler.length === 0 && secim.merkezler.length === 0 ? (
          <p className={stiller.not}>
            {secim.il === null
              ? t('crm:bolge.merkezYok')
              : t('crm:bolge.ildeMerkezYok', { il: secim.il })}
          </p>
        ) : (
          <AlanSecenekleri
            alan={{ ...alanlar.is_merkezi, secenekler: merkezler }}
            kural={
              secim.merkezler.length > 0 ? { islem: 'biri', deger: [...secim.merkezler] } : null
            }
            // "Boş" satırı burada sorulmaz. O koşul ayrıntılı filtrededir.
            ozet={merkezOzeti && { ...merkezOzeti, bos: 0 }}
            bekliyor={bekliyor}
            onDegis={(kural) =>
              degistir({
                secim: {
                  ...secim,
                  merkezler: Array.isArray(kural?.deger) ? kural.deger.map(String) : [],
                },
                kalkanlar: [],
              })
            }
          />
        )}
      </section>
    </div>
  );
}
