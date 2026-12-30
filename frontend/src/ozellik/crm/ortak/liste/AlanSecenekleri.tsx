import { Input } from 'antd';
import type { TFunction } from 'i18next';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { METIN_EN_UZUN, type Donem, type ListeAlani } from '@/baglanti/api/crmListeIslemleri';
import { sadeMetin } from '@/baglanti/api/sadeMetin';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { sayi, tutar } from '@/uygulama/bicim';
import {
  CheckCircleIcon,
  CheckSquareIcon,
  CircleIcon,
  MagnifyingGlassIcon,
  SquareIcon,
} from '@/tasarim/simge';
import { gunKurali, gunUclari, sayiKurali, sayiUclari, type AlanKurali } from './alanSecimi';
import { degerCumlesi, donemAdi } from './cumleler';
import { GunKutusu, SayiKutusu } from './KuralDegeri';
import stiller from './liste.module.css';

export type AlanOzeti = Sema<'CrmListeAlanOzeti'>;

/** Bundan çok seçenek varsa listenin üstünde arama kutusu çıkar. */
const ARAMA_SINIRI = 8;
/** Üç satır: gün, hafta ve ay. Üç sütun: geçmiş, şimdi ve gelecek. */
const DONEM_IZGARASI: readonly Donem[] = [
  'dun',
  'bugun',
  'yarin',
  'gecen-hafta',
  'bu-hafta',
  'gelecek-hafta',
  'gecen-ay',
  'bu-ay',
  'gelecek-ay',
];
const kucuk = (metin: string) => metin.toLocaleLowerCase('tr');
/** Satır tek başına durur, bu yüzden büyük harfle başlar. */
const basHarf = (metin: string) => metin.charAt(0).toLocaleUpperCase('tr') + metin.slice(1);
/** Aralık satırının kısa adı. Sayı ile birimi satır sonunda birbirinden ayrılmaz. */
function dilimAdi(t: TFunction, alan: ListeAlani, kural: AlanKurali): string {
  const [enAz, enCok] = sayiUclari(kural);
  const yaz = (x: number | null) => (alan.tur === 'tutar' ? tutar(x ?? 0) : sayi(x ?? 0));
  const ad =
    kural.islem === 'arasinda'
      ? t('crm:filtre.dilim', { bas: yaz(enAz), bit: yaz(enCok) })
      : degerCumlesi(t, alan, kural);
  return basHarf(ad).replace(/ ₺/g, '\u00a0₺');
}

/** Kayıt sayısı. Göz yalnız sayıyı görür, ekran okuyucu "3 kayıt" der. */
export function KayitSayisi({ adet }: { adet: number }) {
  const { t } = useTranslation();
  return (
    <span className={stiller.adet}>
      {sayi(adet)} <span className={stiller.gizli}>{t('crm:filtre.kayit')}</span>
    </span>
  );
}

/** Tek seçenek satırı: işaret, ad, oran çubuğu ve kayıt sayısı. Yeniden basınca seçim kalkar. */
function Secenek({
  ad,
  secili,
  coklu = false,
  adet,
  hepsi,
  bas,
}: {
  ad: string;
  secili: boolean;
  /** Doğruysa birden çok satır seçilebilir. İşaret karedir. */
  coklu?: boolean;
  /** Sayılar gelmediyse yazılmaz. Satır yine seçilir. */
  adet: number | undefined;
  /** Listedeki kayıt sayısı. Çubuk, seçeneğin bu sayıdaki payıdır. */
  hepsi: number;
  bas: () => void;
}) {
  const Dolu = coklu ? CheckSquareIcon : CheckCircleIcon;
  const Bos = coklu ? SquareIcon : CircleIcon;
  return (
    <button
      type="button"
      className={stiller.secenek}
      aria-pressed={secili}
      data-bos={adet === 0 || undefined}
      onClick={bas}
    >
      {secili ? (
        <Dolu aria-hidden size="1.375em" weight="fill" />
      ) : (
        <Bos aria-hidden size="1.375em" />
      )}
      <span className={stiller.secenekAdi}>{ad}</span>
      {adet === undefined ? null : (
        <>
          <span className={stiller.oran} aria-hidden="true">
            <span style={{ inlineSize: `${hepsi > 0 ? (adet / hepsi) * 100 : 0}%` }} />
          </span>
          <KayitSayisi adet={adet} />
        </>
      )}
    </button>
  );
}

function MetinSecenekleri({ alan, kural, ozet, onDegis }: Ozellikler) {
  const { t } = useTranslation();
  const degerler = ozet?.degerler ?? [];
  const sayi = degerler.length;
  const metinler: Record<string, [string, string]> = {
    kurum_adi: [t('crm:filtre.kurumAra'), t('crm:filtre.sikKurum', { sayi })],
    unvan: [t('crm:filtre.unvanAra'), t('crm:filtre.sikUnvan', { sayi })],
    telefon: [t('crm:filtre.telefonAra'), t('crm:filtre.sikTelefon', { sayi })],
    eposta: [t('crm:filtre.epostaAra'), t('crm:filtre.sikEposta', { sayi })],
  };
  const metin = metinler[alan.alan];
  const secili = kural?.islem === 'esit' ? kucuk(String(kural.deger)) : null;
  return (
    <>
      <Input
        type="search"
        className={stiller.kontrol}
        prefix={<MagnifyingGlassIcon aria-hidden />}
        aria-label={t('crm:filtre.ara', { ad: alan.ad })}
        placeholder={metin?.[0] ?? t('crm:filtre.arayin')}
        maxLength={METIN_EN_UZUN}
        autoComplete="off"
        value={kural?.islem === 'icerir' && typeof kural.deger === 'string' ? kural.deger : ''}
        onChange={(olay) => {
          const { value } = olay.target;
          onDegis(value === '' ? null : { islem: 'icerir', deger: value });
        }}
      />
      {metin && sayi > 0 ? <h3 className={stiller.not}>{metin[1]}</h3> : null}
      {degerler.map((d) => (
        <Secenek
          key={d.kod}
          ad={d.kod}
          secili={secili === kucuk(d.kod)}
          adet={d.sayi}
          hepsi={ozet?.kayit ?? 0}
          bas={() => onDegis(secili === kucuk(d.kod) ? null : { islem: 'esit', deger: d.kod })}
        />
      ))}
    </>
  );
}

function SecimSecenekleri({ alan, kural, ozet, onDegis }: Ozellikler) {
  const { t } = useTranslation();
  const [ara, setAra] = useState('');
  const [tumunuGoster, setTumunuGoster] = useState(false);
  const secili =
    kural?.islem === 'biri' && Array.isArray(kural.deger) ? (kural.deger as string[]) : [];
  // Listeden kalkmış seçim kaybolmaz. Kullanıcı onu görür ve kaldırabilir.
  const kalkanlar = secili
    .filter((kod) => !alan.secenekler.some((s) => s.kod === kod))
    .map((kod) => ({ kod, ad: kod }));
  const hepsi = [...alan.secenekler, ...kalkanlar];
  if (hepsi.length === 0) return <p className={stiller.not}>{t('crm:filtre.secenekYok')}</p>;
  const sayilar = new Map(ozet?.degerler.map((d) => [d.kod, d.sayi]));
  const aranan = sadeMetin(ara);
  const sirali = hepsi
    .filter((s) => sadeMetin(s.ad).includes(aranan))
    .sort(
      (a, b) =>
        Number(secili.includes(b.kod)) - Number(secili.includes(a.kod)) ||
        (sayilar.get(b.kod) ?? 0) - (sayilar.get(a.kod) ?? 0),
    );
  const ilk = sirali
    .filter((s) => secili.includes(s.kod) || !ozet || (sayilar.get(s.kod) ?? 0) > 0)
    .slice(0, Math.max(10, secili.length));
  const gorunen = tumunuGoster || aranan ? sirali : ilk;
  const yaz = (yeni: string[]) => onDegis(yeni.length > 0 ? { islem: 'biri', deger: yeni } : null);
  return (
    <>
      {hepsi.length > ARAMA_SINIRI ? (
        <Input
          type="search"
          className={stiller.kontrol}
          prefix={<MagnifyingGlassIcon aria-hidden />}
          aria-label={t('crm:filtre.secenekAra')}
          placeholder={t('crm:filtre.arayin')}
          value={ara}
          onChange={(olay) => setAra(olay.target.value)}
        />
      ) : null}
      {gorunen.map((s) => (
        <Secenek
          key={s.kod}
          ad={s.ad}
          coklu
          secili={secili.includes(s.kod)}
          adet={ozet ? (sayilar.get(s.kod) ?? 0) : undefined}
          hepsi={ozet?.kayit ?? 0}
          bas={() =>
            yaz(secili.includes(s.kod) ? secili.filter((kod) => kod !== s.kod) : [...secili, s.kod])
          }
        />
      ))}
      {gorunen.length < sirali.length ? (
        <IkincilDugme onClick={() => setTumunuGoster(true)}>
          {t('crm:filtre.hepsiniGoster')}
        </IkincilDugme>
      ) : null}
      {sirali.length === 0 ? (
        <p className={stiller.not}>{t('crm:filtre.secenekBulunamadi')}</p>
      ) : null}
    </>
  );
}

function SayiSecenekleri({ alan, kural, ozet, hataKimligi, onDegis }: Ozellikler) {
  const { t } = useTranslation();
  const [enAz, enCok] = sayiUclari(kural);
  const dilimler = ozet?.dilimler ?? [];
  return (
    <>
      {dilimler.map((d) => {
        const buKural = sayiKurali(d.en_az, d.en_cok);
        if (!buKural) return null;
        const secili = kural !== null && d.en_az === enAz && d.en_cok === enCok;
        return (
          <Secenek
            key={`${d.en_az}-${d.en_cok}`}
            ad={dilimAdi(t, alan, buKural)}
            secili={secili}
            adet={d.sayi}
            hepsi={ozet?.kayit ?? 0}
            bas={() => onDegis(secili ? null : buKural)}
          />
        );
      })}
      <div className={stiller.cift}>
        <SayiKutusu
          etiket={t('crm:filtre.enAz')}
          birim={alan.tur === 'tutar' ? 'tl' : undefined}
          yazili
          deger={enAz}
          hataKimligi={hataKimligi}
          onDegis={(x) => onDegis(sayiKurali(x, enCok))}
        />
        <SayiKutusu
          etiket={t('crm:filtre.enCok')}
          birim={alan.tur === 'tutar' ? 'tl' : undefined}
          yazili
          deger={enCok}
          hataKimligi={hataKimligi}
          onDegis={(x) => onDegis(sayiKurali(enAz, x))}
        />
      </div>
    </>
  );
}

function TarihSecenekleri({ kural, ozet, hataKimligi, onDegis }: Ozellikler) {
  const { t } = useTranslation();
  const uclar = gunUclari(kural);
  return (
    <>
      <div className={stiller.donemler}>
        {DONEM_IZGARASI.map((donem) => {
          const adet = ozet?.degerler.find((d) => d.kod === donem)?.sayi;
          const secili = kural?.islem === 'donem' && kural.deger === donem;
          return (
            <button
              key={donem}
              type="button"
              className={stiller.donem}
              aria-pressed={secili}
              data-bos={adet === 0 || undefined}
              onClick={() => onDegis(secili ? null : { islem: 'donem', deger: donem })}
            >
              <span>{donemAdi(t, donem)}</span>
              {adet === undefined ? null : <KayitSayisi adet={adet} />}
            </button>
          );
        })}
      </div>
      <div className={stiller.cift} data-tur="tarih">
        <GunKutusu
          etiket={t('crm:filtre.ilkGun')}
          deger={uclar[0]}
          hataKimligi={hataKimligi}
          onDegis={(gun) => onDegis(gunKurali(uclar, 0, gun))}
        />
        <GunKutusu
          etiket={t('crm:filtre.sonGun')}
          deger={uclar[1]}
          hataKimligi={hataKimligi}
          onDegis={(gun) => onDegis(gunKurali(uclar, 1, gun))}
        />
      </div>
    </>
  );
}

function EvetHayirSecenekleri({ kural, ozet, onDegis }: Ozellikler) {
  const { t } = useTranslation();
  const satir = (deger: boolean, kod: string, ad: string) => {
    const secili = kural?.islem === 'esit' && kural.deger === deger;
    return (
      <Secenek
        ad={ad}
        secili={secili}
        adet={ozet?.degerler.find((d) => d.kod === kod)?.sayi}
        hepsi={ozet?.kayit ?? 0}
        bas={() => onDegis(secili ? null : { islem: 'esit', deger })}
      />
    );
  };
  return (
    <>
      {satir(true, 'evet', t('crm:filtre.evet'))}
      {satir(false, 'hayir', t('crm:filtre.hayir'))}
    </>
  );
}

interface Ozellikler {
  bosGizle?: boolean;
  sadeceBos?: boolean;
  bosMesaji?: string | undefined;
  alan: ListeAlani;
  /** Alanın filtredeki kuralı. Alan filtrede değilse `null` olur. */
  kural: AlanKurali | null;
  /** Alanın gerçek verisi. Daha gelmediyse sayılar yazılmaz, seçenekler yine çalışır. */
  ozet: AlanOzeti | undefined;
  hataKimligi?: string;
  onDegis: (yeni: AlanKurali | null) => void;
}

const TURLER: Record<ListeAlani['tur'], (ozellikler: Ozellikler) => ReactNode> = {
  metin: MetinSecenekleri,
  secim: SecimSecenekleri,
  sayi: SayiSecenekleri,
  tutar: SayiSecenekleri,
  tarih: TarihSecenekleri,
  'evet-hayir': EvetHayirSecenekleri,
};

/**
 * Alanın gerçek verisinden seçenekler. Kullanıcı formül kurmaz, gördüğü satıra basar.
 * Her satırın yanında o seçilince gelecek kayıt sayısı yazar.
 */
export function AlanSecenekleri(ozellikler: Ozellikler) {
  const { t } = useTranslation();
  const { alan, kural, ozet, onDegis } = ozellikler;
  const Turu = TURLER[alan.tur];
  const bosSecili = kural?.islem === 'bos';
  return (
    <div className={stiller.secenekler} data-parca="kural-degeri">
      {ozellikler.bosMesaji ? <p className={stiller.not}>{ozellikler.bosMesaji}</p> : null}
      {(!ozellikler.sadeceBos && !ozellikler.bosMesaji) || (kural && !bosSecili) ? (
        <Turu {...ozellikler} />
      ) : null}
      {!ozellikler.bosGizle && (bosSecili || (ozet?.bos ?? 0) > 0) ? (
        <div className={stiller.bosGrubu} role="group" aria-label={t('crm:filtre.bilgiGirilmemis')}>
          <Secenek
            ad={t('crm:filtre.bilgiGirilmemis')}
            secili={bosSecili}
            adet={ozet?.bos}
            hepsi={ozet?.kayit ?? 0}
            bas={() => onDegis(bosSecili ? null : { islem: 'bos' })}
          />
        </div>
      ) : null}
    </div>
  );
}
