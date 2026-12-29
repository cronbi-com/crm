import { Input } from 'antd';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import {
  jsonSemaMi,
  OneriKutusu,
  onerilenAdlar,
  uymayanDegerler,
  KalkanBildirimi,
  type KalkanDegerler,
  secenekEtiketi,
  SemaForm,
  type JsonSema,
} from '@/katalog/semaForm';
import { useFormOnerileri } from '../ortak/useFormOnerileri';
import { useFormSemasiSorgusu } from '../sorgular';
import { yazi } from './kartlar';
import { Alan } from './KisiAlanlari';
import type { HizliKayitModeli } from './useHizliKayit';
import stiller from './saha.module.css';

/** Bu ekranın kendi çizdiği alanlar. Kalan alanlar şirketin kendi alanlarıdır. */
const TEMEL = new Set([
  'ad',
  'kurum_adi',
  'telefon',
  'eposta',
  'unvan',
  'sehir',
  'ilce',
  'is_merkezi',
  'kaynak',
  'sahip_kodu',
  'ihtiyac',
]);
const OZEL_FORM = 'saha-ozel';

/** Seçim alanının şemadaki seçenekleri. */
function secenekleri(alan: JsonSema | undefined) {
  return (alan?.enum ?? []).map((d) => ({
    value: String(d),
    label: alan ? secenekEtiketi(alan, d as string) : String(d),
  }));
}

/** Şirketin kendi alanlarının şeması. `zorunlu` doğruysa yalnız zorunlu alanlar kalır. */
function ozelSema(sema: JsonSema | null, zorunlu: boolean): JsonSema | null {
  const gerekli = new Set(sema?.required ?? []);
  const alanlar = Object.entries(sema?.properties ?? {}).filter(
    ([ad]) => !TEMEL.has(ad) && gerekli.has(ad) === zorunlu,
  );
  if (alanlar.length === 0) return null;
  return {
    type: 'object',
    properties: Object.fromEntries(alanlar),
    required: alanlar.map(([ad]) => ad).filter((ad) => gerekli.has(ad)),
  };
}

/** Şirketin kendi alanları. Form her açılışta taslaktaki son değerlerle başlar. */
function OzelForm({
  model,
  sema,
  onGonder,
}: {
  model: HizliKayitModeli;
  sema: JsonSema;
  onGonder: () => void;
}) {
  const { t } = useTranslation();
  const [baslangic] = useState(() => model.guncel().kart);
  return (
    <SemaForm
      sema={sema}
      baslangic={baslangic}
      onDegis={(veri) => model.degistir({ kart: { ...model.guncel().kart, ...veri } })}
      onGonder={onGonder}
      gonderEtiketi={t('saha:kart.kaydet')}
      formKimligi={OZEL_FORM}
      gonderYeri="disari"
    />
  );
}

/**
 * Sunucu yazılan bölgeyi geri çevirdiyse alanları açar. Kişi düzelteceği alanı görür.
 * Yanıt hatalı alanın adını söylemez. Bu yüzden bölgesi dolu her alan hatasında açılır.
 */
export function useBolgeHatasi(model: HizliKayitModeli, ac: () => void) {
  const { kartHatasi } = model;
  const { sehir, ilce, is_merkezi: merkez } = model.taslak.kart;
  const hata =
    kartHatasi?.kod === 'alan-gecersiz' && [sehir, ilce, merkez].some((deger) => yazi(deger))
      ? kartHatasi
      : null;
  const [gorulen, setGorulen] = useState<typeof hata>(null);
  if (hata !== gorulen) {
    setGorulen(hata);
    if (hata) ac();
  }
}

/**
 * Bütün kişilerin ortak alanları bir kez sorulur: bölge, kaynak, satış temsilcisi ve şirketin
 * kendi alanları. `acik` yanlışsa yalnız boş kalamayan alanlar görünür.
 */
export function useOrtakAlanlar({
  model,
  kimlik,
  acik,
  denetlendi,
  surdur,
}: {
  model: HizliKayitModeli;
  kimlik: string;
  acik: boolean;
  denetlendi: boolean;
  /** Şirketin kendi alanları doğruysa çağrılır. */
  surdur: () => void;
}) {
  const { t } = useTranslation();
  const sorgu = useFormSemasiSorgusu('aday');
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;
  const zorunluOzel = useMemo(() => ozelSema(sema, true), [sema]);
  const istegeBagliOzel = useMemo(() => ozelSema(sema, false), [sema]);
  const { secenek } = model;
  const { kart } = model.taslak;
  const temsilci = sema?.properties?.sahip_kodu;
  const eksik = Boolean(temsilci) && !yazi(kart.sahip_kodu) && !secenek?.sahip_kodu;
  // Satış temsilcisi hazır gelmediyse alan açık durur. Yoksa kişi eksik alanı göremez.
  const [temsilciSorulur, setTemsilciSorulur] = useState(eksik);
  if (eksik && !temsilciSorulur) setTemsilciSorulur(true);
  const yaz = (ad: string, deger: unknown) =>
    model.degistir({ kart: { ...model.guncel().kart, [ad]: deger } });

  // Öneriler aday formundakiyle aynıdır. İnternet yoksa öneri çıkmaz, kişi yine yazar.
  const oneriler = useFormOnerileri(sema);
  const [kalkan, setKalkan] = useState<KalkanDegerler | null>(null);
  const bolgeYaz = (ad: string, deger: string) => {
    const yeni = { ...model.guncel().kart, [ad]: deger };
    const uymayan = sema && uymayanDegerler(sema, oneriler, yeni, ad);
    for (const alan of uymayan?.alanlar ?? []) yeni[alan] = '';
    setKalkan(uymayan);
    model.degistir({ kart: yeni });
  };
  const bolgeAlani = (ad: 'sehir' | 'ilce' | 'is_merkezi', etiket: string, enUzun: number) => (
    // Yazılan metin kırpılmaz. Kırpılırsa sözler arasındaki boşluk yazılamaz. Göndermeden önce kırpılır.
    <Alan
      kimlik={kimlik}
      ad={ad}
      etiket={etiket}
      deger={typeof kart[ad] === 'string' ? kart[ad] : ''}
    >
      {({ id, className, value, status, ...alan }) => (
        <OneriKutusu
          id={id}
          className={className}
          value={value}
          status={status}
          baslik={etiket}
          adlar={onerilenAdlar(oneriler[ad], value, kart.sehir)}
          onChange={(deger) => bolgeYaz(ad, deger)}
        >
          <Input
            {...alan}
            autoComplete="off"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint={ad === 'is_merkezi' ? 'done' : 'next'}
            maxLength={enUzun}
          />
        </OneriKutusu>
      )}
    </Alan>
  );

  // Zorunlu ve isteğe bağlı özel alanlar tek formda durur. Sayfada tek özel form olur.
  const gorunenOzel: JsonSema | null =
    acik && istegeBagliOzel
      ? {
          type: 'object',
          properties: { ...zorunluOzel?.properties, ...istegeBagliOzel.properties },
          required: zorunluOzel?.required ?? [],
        }
      : zorunluOzel;

  const temsilciAlani = temsilci ? (
    <div className={stiller.alanGrubu}>
      <MarkaliSecim
        etiket={t('saha:kart.temsilci')}
        className={stiller.alan}
        showSearch={{ optionFilterProp: 'label' }}
        value={yazi(kart.sahip_kodu) || secenek?.sahip_kodu || undefined}
        options={secenekleri(temsilci)}
        onChange={(deger) => yaz('sahip_kodu', deger)}
        status={denetlendi && eksik ? 'error' : undefined}
      />
      {denetlendi && eksik ? (
        <p role="alert" className={stiller.hata}>
          {t('saha:kart.temsilciBos')}
        </p>
      ) : null}
    </div>
  ) : null;

  return {
    eksik,
    /** Şirketin kendi alanları varsa önce onlar denetlenir. */
    gonder() {
      const ozel = document.getElementById(OZEL_FORM);
      if (ozel instanceof HTMLFormElement) ozel.requestSubmit();
      else surdur();
    },
    temsilci: temsilciSorulur ? temsilciAlani : null,
    diger: acik ? (
      <>
        {bolgeAlani('sehir', t('saha:kart.sehir'), 60)}
        <KalkanBildirimi metin={kalkan?.metin} />
        {bolgeAlani('ilce', t('saha:kart.ilce'), 60)}
        {bolgeAlani('is_merkezi', t('saha:kart.isMerkezi'), 80)}
        <MarkaliSecim
          etiket={t('saha:kart.kaynak')}
          className={stiller.alan}
          value={yazi(kart.kaynak) || secenek?.kaynak}
          options={secenekleri(sema?.properties?.kaynak)}
          onChange={(deger) => yaz('kaynak', deger)}
        />
        {temsilciSorulur ? null : temsilciAlani}
      </>
    ) : null,
    ozel: gorunenOzel ? (
      <div key={String(acik)} className={stiller.ozelForm}>
        <OzelForm model={model} sema={gorunenOzel} onGonder={surdur} />
      </div>
    ) : null,
  };
}

/** Firma bir kez sorulur. Kişi yazmadıysa kartlardan okunan ilk firma görünür. */
export function FirmaAlani({
  model,
  kimlik,
  okunuyor,
  son,
}: {
  model: HizliKayitModeli;
  kimlik: string;
  okunuyor: boolean;
  /** Formun son alanıysa klavye "Bitti" yazar. */
  son: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Alan
      kimlik={kimlik}
      ad="kurum_adi"
      etiket={t('saha:kart.firma')}
      istegeBagli
      deger={model.firma}
      isaret={model.firmaIsareti}
      okunuyor={okunuyor}
    >
      {(alan) => (
        <Input
          {...alan}
          autoComplete="off"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint={son ? 'done' : 'next'}
          maxLength={100}
          onChange={(olay) =>
            model.degistir({ kart: { ...model.guncel().kart, kurum_adi: olay.target.value } })
          }
        />
      )}
    </Alan>
  );
}
