import { CameraOutlined } from '@ant-design/icons';
import { Input } from 'antd';
import {
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { jsonSemaMi, secenekEtiketi, SemaForm, type JsonSema } from '@/katalog/semaForm';
import { CEP_BICIMI, TelefonGirisi } from '@/katalog/TelefonGirisi';
import { useFormSemasiSorgusu } from '../sorgular';
import { AltAlan, BaglantiDurumu, Govde } from './Cerceve';
import { fotografiKucult } from './fotograf';
import { KayitliMusteri } from './TelefonAdimi';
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
  'kaynak',
  'sahip_kodu',
  'ihtiyac',
]);
const OZEL_FORM = 'saha-ozel';

const metin = (d: unknown): string => (typeof d === 'string' ? d : '');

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

function Fotograf({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  const girdi = useRef<HTMLInputElement>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState(false);
  const { foto, fotoEklendi } = model.taslak;

  async function secildi(olay: ChangeEvent<HTMLInputElement>) {
    const dosya = olay.target.files?.[0];
    olay.target.value = '';
    if (!dosya) return;
    setBekliyor(true);
    setHata(false);
    try {
      model.degistir({ foto: { ad: 'kartvizit.jpg', veri: await fotografiKucult(dosya) } });
    } catch {
      setHata(true);
    } finally {
      setBekliyor(false);
    }
  }

  return (
    <div className={stiller.fotograf}>
      {/* Telefonda arka kamera açılır. Bilgisayarda dosya seçilir. */}
      <input
        ref={girdi}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        data-alan="fotograf"
        onChange={(olay) => void secildi(olay)}
      />
      {foto ? (
        <img src={foto.veri} alt={t('saha:kart.fotografAdi')} className={stiller.onizleme} />
      ) : null}
      <IkincilDugme
        block
        className={stiller.dugme}
        icon={<CameraOutlined aria-hidden />}
        loading={bekliyor}
        onClick={() => girdi.current?.click()}
      >
        {t(foto ? 'saha:kart.fotografYenile' : 'saha:kart.fotografCekin')}
      </IkincilDugme>
      {foto ? (
        <IkincilDugme
          block
          className={stiller.dugme}
          onClick={() => model.degistir({ foto: null })}
        >
          {t('saha:kart.fotografSil')}
        </IkincilDugme>
      ) : null}
      <p role="status" className={hata ? stiller.hata : stiller.yardim}>
        {hata ? t('saha:kart.fotografHatasi') : null}
        {!hata && !foto && fotoEklendi ? t('saha:kart.fotografEklendi') : null}
      </p>
    </div>
  );
}

/** İkinci adım: kartvizitteki bilgiler. Zorunlu olan yalnız addır. Adımın sonunda müşteri kaydedilir. */
export function KartvizitAdimi({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const form = useRef<HTMLFormElement>(null);
  const sorgu = useFormSemasiSorgusu('aday');
  const sema = jsonSemaMi(sorgu.data) ? sorgu.data : null;
  const [acik, setAcik] = useState(false);
  const [denetlendi, setDenetlendi] = useState(false);
  const [ilkKart] = useState(model.taslak.kart);
  const { taslak, kartHatasi, secenek } = model;
  const { kart } = taslak;
  const telefonla = taslak.iletisim === 'telefon';
  const zorunluOzel = useMemo(() => ozelSema(sema, true), [sema]);
  const istegeBagliOzel = useMemo(() => ozelSema(sema, false), [sema]);
  const temsilci = sema?.properties?.sahip_kodu;
  const temsilciBos = Boolean(temsilci) && !metin(kart.sahip_kodu) && !secenek?.sahip_kodu;
  // Satış temsilcisi hazır gelmediyse alan açık durur. Yoksa kişi eksik alanı göremez.
  const [temsilciSorulur] = useState(temsilciBos);
  const adBos = metin(kart.ad).trim() === '';

  const yaz = (ad: string, deger: unknown) => {
    const son = { ...model.taslak.kart, [ad]: deger };
    model.degistir({ kart: son });
  };

  function kaydet() {
    void model.kartiKaydet();
  }

  function gonder(olay?: FormEvent) {
    olay?.preventDefault();
    if (adBos || temsilciBos) {
      setDenetlendi(true);
      if (adBos) document.getElementById(`${kimlik}-ad`)?.focus();
      return;
    }
    const ozel = document.getElementById(OZEL_FORM);
    if (ozel instanceof HTMLFormElement) ozel.requestSubmit();
    else kaydet();
  }

  /** Enter sıradaki alana geçer. Son alanda kaydeder. */
  function tus(olay: KeyboardEvent<HTMLFormElement>) {
    if (olay.key !== 'Enter' || olay.nativeEvent.isComposing) return;
    if (!(olay.target instanceof HTMLInputElement) || !form.current) return;
    const alanlar = [...form.current.querySelectorAll<HTMLInputElement>('input[data-sirali]')];
    const sira = alanlar.indexOf(olay.target);
    const sonraki = alanlar[sira + 1];
    if (sira < 0 || !sonraki) return;
    olay.preventDefault();
    sonraki.focus();
  }

  const alan = (ad: string) => ({
    id: `${kimlik}-${ad}`,
    size: 'large' as const,
    className: stiller.alan,
    value: metin(kart[ad]),
    'data-sirali': true,
    autoComplete: 'off',
    onChange: (olay: ChangeEvent<HTMLInputElement>) => yaz(ad, olay.target.value),
  });
  const kelime = { autoCapitalize: 'words', autoCorrect: 'off', spellCheck: false } as const;
  const sonAlan = (ad: string) => ({
    enterKeyHint: (acik ? ad === 'sehir' : ad === 'kurum_adi')
      ? ('done' as const)
      : ('next' as const),
  });

  const ozelForm = (s: JsonSema) => (
    <SemaForm
      sema={s}
      baslangic={ilkKart}
      onDegis={(veri) => model.degistir({ kart: { ...model.taslak.kart, ...veri } })}
      onGonder={kaydet}
      gonderEtiketi={t('saha:kart.kaydet')}
      formKimligi={OZEL_FORM}
      gonderYeri="disari"
    />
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
        size="large"
        className={stiller.alan}
        showSearch={{ optionFilterProp: 'label' }}
        value={metin(kart.sahip_kodu) || secenek?.sahip_kodu || undefined}
        options={secenekleri(temsilci)}
        onChange={(deger) => yaz('sahip_kodu', deger)}
        status={denetlendi && temsilciBos ? 'error' : undefined}
      />
      {denetlendi && temsilciBos ? (
        <p role="alert" className={stiller.hata}>
          {t('saha:kart.temsilciBos')}
        </p>
      ) : null}
    </div>
  ) : null;

  return (
    <div className={stiller.adim}>
      <Govde baslik={t('saha:kart.baslik')}>
        <form ref={form} className={stiller.alanlar} onSubmit={gonder} onKeyDown={tus} noValidate>
          <div className={stiller.alanGrubu}>
            <label htmlFor={`${kimlik}-ad`} className={stiller.etiket}>
              {t('saha:kart.ad')}
            </label>
            <Input
              {...alan('ad')}
              {...kelime}
              data-ilk-odak
              enterKeyHint="next"
              maxLength={100}
              aria-required
              aria-invalid={(denetlendi && adBos) || undefined}
              aria-describedby={denetlendi && adBos ? `${kimlik}-ad-hata` : undefined}
              status={denetlendi && adBos ? 'error' : undefined}
            />
            {denetlendi && adBos ? (
              <p id={`${kimlik}-ad-hata`} role="alert" className={stiller.hata}>
                {t('saha:kart.adBos')}
              </p>
            ) : null}
          </div>
          <div className={stiller.alanGrubu}>
            <label htmlFor={`${kimlik}-kurum_adi`} className={stiller.etiket}>
              {t('saha:kart.firma')}{' '}
              <span className={stiller.istege}>{t('saha:kart.istegeBagli')}</span>
            </label>
            <Input {...alan('kurum_adi')} {...kelime} {...sonAlan('kurum_adi')} maxLength={100} />
          </div>
          {temsilciSorulur ? temsilciAlani : null}
          {acik ? (
            <div id={`${kimlik}-diger`} className={stiller.alanlar}>
              <div className={stiller.alanGrubu}>
                <label htmlFor={`${kimlik}-unvan`} className={stiller.etiket}>
                  {t('saha:kart.unvan')}
                </label>
                <Input {...alan('unvan')} {...kelime} enterKeyHint="next" maxLength={100} />
              </div>
              {telefonla ? (
                <div className={stiller.alanGrubu}>
                  <label htmlFor={`${kimlik}-eposta`} className={stiller.etiket}>
                    {t('saha:kart.eposta')}
                  </label>
                  <Input
                    {...alan('eposta')}
                    type="email"
                    inputMode="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    maxLength={120}
                  />
                </div>
              ) : (
                <div className={stiller.alanGrubu}>
                  <label htmlFor={`${kimlik}-telefon`} className={stiller.etiket}>
                    {t('saha:kart.telefon')}
                  </label>
                  <TelefonGirisi
                    id={`${kimlik}-telefon`}
                    size="large"
                    className={stiller.alan}
                    data-sirali
                    enterKeyHint="next"
                    placeholder={CEP_BICIMI}
                    value={metin(kart.telefon)}
                    onChange={(deger) => yaz('telefon', deger)}
                  />
                </div>
              )}
              <div className={stiller.alanGrubu}>
                <label htmlFor={`${kimlik}-sehir`} className={stiller.etiket}>
                  {t('saha:kart.sehir')}
                </label>
                <Input {...alan('sehir')} {...kelime} enterKeyHint="done" maxLength={60} />
              </div>
              <MarkaliSecim
                etiket={t('saha:kart.kaynak')}
                size="large"
                className={stiller.alan}
                value={metin(kart.kaynak) || secenek?.kaynak}
                options={secenekleri(sema?.properties?.kaynak)}
                onChange={(deger) => yaz('kaynak', deger)}
              />
              {temsilciSorulur ? null : temsilciAlani}
            </div>
          ) : null}
          {/* Enter son alanda formu gönderir. Görünen düğme formun dışındadır. */}
          <button type="submit" hidden tabIndex={-1} aria-hidden />
        </form>
        {gorunenOzel ? (
          <div key={String(acik)} className={stiller.ozelForm}>
            {ozelForm(gorunenOzel)}
          </div>
        ) : null}
        <IkincilDugme
          block
          className={stiller.dugme}
          aria-expanded={acik}
          onClick={() => setAcik((a) => !a)}
        >
          {t(acik ? 'saha:kart.digerKapat' : 'saha:kart.diger')}
        </IkincilDugme>
        <Fotograf model={model} />
        <KayitliMusteri
          liste={model.benzerler}
          cumle={(ad) => t('saha:kayitli.bilgi', { ad })}
          sec={model.kayitlaSurdur}
        />
        {kartHatasi?.kod === 'mukerrer' ? (
          <IkincilDugme
            block
            className={stiller.dugme}
            onClick={() => void model.kartiKaydet(true)}
          >
            {t('saha:kayitli.yeniAc')}
          </IkincilDugme>
        ) : null}
      </Govde>
      <AltAlan>
        {kartHatasi ? (
          <p role="alert" className={stiller.hata}>
            {kartHatasi.mesaj}
          </p>
        ) : null}
        <BaglantiDurumu bekleyen={model.kaydediliyor} />
        <AnaDugme
          block
          className={stiller.dugme}
          loading={model.kaydediliyor}
          onClick={() => gonder()}
        >
          {t('saha:kart.kaydet')}
        </AnaDugme>
      </AltAlan>
    </div>
  );
}
