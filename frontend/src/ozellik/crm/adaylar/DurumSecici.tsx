import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Acilir } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { TelefonGirisi } from '@/katalog/TelefonGirisi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import {
  CaretDownIcon,
  CheckCircleIcon,
  CreditCardIcon,
  EnvelopeIcon,
  HeartIcon,
  LockSimpleIcon,
  PhoneIcon,
  PresentationChartIcon,
  type Simge,
} from '@/tasarim/simge';
import { GunKutusu } from '../ortak/liste/KuralDegeri';
import type { TakipGunu } from '../saha/gunler';
import type { Aday } from '../sorgular';
import stiller from './DurumSecici.module.css';
import { HazirGunler } from './HazirGunler';
import type { DurumSeciciModeli, YolGrubu } from './useDurumSecici';

const SIMGELER: Record<YolGrubu, Simge> = {
  arama: PhoneIcon,
  ilgi: HeartIcon,
  tanisma: PresentationChartIcon,
  abonelik: CreditCardIcon,
};
/** Yeniden arama saatleri: 08.00 ile 20.00 arası, yarım saatte bir. */
const SAATLER = Array.from({ length: 25 }, (_, i) => {
  const saat = `${String(8 + Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
  return { value: saat, label: saat };
});

/** Seçilen durumun sorduğu bilgiler. Hangi bilginin sorulacağını sunucu söyler. */
export function Sorular({
  model,
  aday,
  hazirGunler = [],
}: {
  model: Pick<DurumSeciciModeli, 'secilen' | 'cevaplar' | 'cevapla' | 'konular' | 'nedenler'> &
    // Toplu seçimde randevu yazılmaz. Boş saat orada sorulmaz.
    Partial<Pick<DurumSeciciModeli, 'bosSaatler'>>;
  /** Toplu seçimde tek aday yoktur. O zaman konu boş başlar. */
  aday?: Aday;
  /** Yeniden arama gününün tek dokunuşluk seçenekleri. Randevuda verilmez. */
  hazirGunler?: readonly TakipGunu[];
}) {
  const { t } = useTranslation();
  const telefonKimligi = useId();
  const sorulur = new Set(model.secilen?.sorular.map((s) => s.alan));
  const konuKodu = model.cevaplar.konu ?? aday?.konu ?? undefined;
  const konu = model.konular.find((k) => k.kod === konuKodu);
  if (sorulur.size === 0) return null;
  return (
    <>
      <div className={stiller.sorular}>
        {sorulur.has('tarih') && hazirGunler.length > 0 ? (
          <div className={stiller.genis}>
            <HazirGunler
              gunler={hazirGunler}
              secili={model.cevaplar.tarih}
              sec={(gun) =>
                model.cevapla({ tarih: gun === model.cevaplar.tarih ? undefined : gun })
              }
            />
          </div>
        ) : null}
        {sorulur.has('tarih') ? (
          <GunKutusu
            etiket={t('crm:durumGrubu.soru.gun')}
            deger={model.cevaplar.tarih}
            onDegis={(gun) => model.cevapla({ tarih: gun ?? undefined })}
          />
        ) : null}
        {sorulur.has('saat') ? (
          <MarkaliSecim
            etiket={t('crm:durumGrubu.soru.saat')}
            gizliEtiket
            placeholder={t('crm:durumGrubu.soru.saat')}
            value={model.cevaplar.saat}
            // Randevuda yalnız sorumlunun boş saatleri seçilir. Saatleri sunucu verir.
            options={
              model.bosSaatler
                ? model.bosSaatler.saatler.map((saat) => ({ value: saat, label: saat }))
                : SAATLER
            }
            loading={model.bosSaatler?.yukleniyor ?? false}
            disabled={model.bosSaatler?.saatler.length === 0}
            onChange={(saat) => model.cevapla({ saat })}
          />
        ) : null}
        {sorulur.has('konu') ? (
          <div className={stiller.genis}>
            <MarkaliSecim
              etiket={t('crm:durumGrubu.soru.konu')}
              gizliEtiket
              placeholder={t('crm:durumGrubu.soru.konu')}
              value={konuKodu}
              options={model.konular.map((k) => ({ value: k.kod, label: k.ad }))}
              onChange={(yeni) => model.cevapla({ konu: yeni })}
            />
          </div>
        ) : null}
        {sorulur.has('neden') ? (
          <div className={stiller.genis}>
            <MarkaliSecim
              etiket={t('crm:durumGrubu.soru.neden')}
              gizliEtiket
              placeholder={t('crm:durumGrubu.soru.neden')}
              value={model.cevaplar.neden}
              options={model.nedenler.map((n) => ({ value: n.kod, label: n.ad }))}
              onChange={(neden) => model.cevapla({ neden })}
            />
          </div>
        ) : null}
        {sorulur.has('telefon') ? (
          <div className={stiller.genis}>
            <label htmlFor={telefonKimligi} className={stiller.aciklama}>
              {t('crm:durumGrubu.soru.telefon')}
            </label>
            <TelefonGirisi
              id={telefonKimligi}
              value={model.cevaplar.telefon}
              onChange={(telefon) => model.cevapla({ telefon })}
            />
          </div>
        ) : null}
      </div>
      {model.bosSaatler ? (
        <p className={stiller.aciklama} role="status">
          {model.bosSaatler.cumle}
        </p>
      ) : null}
      {sorulur.has('konu') && konu ? (
        <p className={stiller.aciklama}>{t('crm:durumGrubu.soyleyin', { cumle: konu.cumle })}</p>
      ) : null}
    </>
  );
}

/** Kişinin geri alamayacağı seçim. Uyarı, kaydetme düğmesinin olduğu her yerde yazar. */
export function GeriAlinmazUyarisi({
  model,
}: {
  model: Pick<DurumSeciciModeli, 'secilen' | 'yenidenAcar'>;
}) {
  const { t } = useTranslation();
  if (model.secilen?.kod !== 'aramayin' || model.yenidenAcar) return null;
  return (
    <div data-parca="geri-alinmaz">
      <UyariKutusu yuzey="yok">{t('crm:durumGrubu.geriAlinmaz')}</UyariKutusu>
    </div>
  );
}

/** Kilitli aşamaların nasıl açıldığı. Her aşama bir cümledir. */
export function KilitCumleleri({ cumleler }: { cumleler: readonly string[] }) {
  return cumleler.map((cumle) => (
    <p key={cumle} className={stiller.aciklama} data-parca="adim-acilma">
      {cumle}
    </p>
  ));
}

/**
 * Kilitli aşamaların açma yolu. Kapalı başlar, düğme açar. Telefonda durumları aşağı itmez.
 */
function KilitAciklamasi({ cumleler }: { cumleler: readonly string[] }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [acik, setAcik] = useState(false);
  if (cumleler.length === 0) return null;
  return (
    <div className={stiller.kilit}>
      <IkincilDugme
        aria-expanded={acik}
        aria-controls={kimlik}
        icon={<CaretDownIcon aria-hidden data-acik={acik || undefined} />}
        onClick={() => setAcik(!acik)}
      >
        {t('crm:durumGrubu.kilitSorusu')}
      </IkincilDugme>
      <div id={kimlik}>
        <Acilir acik={acik}>
          <KilitCumleleri cumleler={cumleler} />
        </Acilir>
      </div>
    </div>
  );
}

/**
 * Adayın durumunu seçme parçası. Üstte müşterinin yolu durur: Arama, İlgi, Demo ya da Kurulum, Abonelik.
 * Altında yalnız açık olan grubun durumları görünür. Durum seçilince ne olacağı yazar.
 * Seçimi bu parça kaydetmez. `GorusmeSonucu` durumu, notu ve takip gününü birlikte kaydeder.
 */
export function DurumSecici({
  aday,
  model,
  bekliyor,
  hazirGunler,
  yalin = false,
  sonuc,
}: {
  aday: Aday;
  model: DurumSeciciModeli;
  bekliyor: boolean;
  hazirGunler: readonly TakipGunu[];
  /** Kilit açıklaması ve e-posta durumu sayfanın başka yerindeyse burada yinelenmez. */
  yalin?: boolean;
  /** Seçimin açıklamasına eklenen cümle. Örneğin kendiliğinden yazılacak takip günü. */
  sonuc?: string | null;
}) {
  const { t } = useTranslation();
  const soruKimligi = useId();
  const yolKimligi = useId();

  return (
    <>
      {/* Yol, işin adımlarından ayrıdır. Adı yazar ve seçim kutusu gibi görünür. */}
      <div className={stiller.yolSatiri}>
        <p id={yolKimligi} className={stiller.yolAdi}>
          {t('crm:durumGrubu.yol')}
        </p>
        <ol className={stiller.yol} aria-labelledby={yolKimligi}>
          {model.gruplar.map((grup) => {
            const kapali = !grup.acilir || model.kilitli;
            const GrupSimgesi = kapali
              ? LockSimpleIcon
              : grup.bitti
                ? CheckCircleIcon
                : SIMGELER[grup.kod];
            return (
              <li key={grup.kod}>
                <button
                  type="button"
                  className={stiller.asama}
                  data-grup={grup.kod}
                  aria-pressed={grup.acik}
                  aria-current={grup.sirada ? 'true' : undefined}
                  disabled={kapali}
                  aria-disabled={bekliyor || undefined}
                  onClick={() => model.grupAc(grup.kod)}
                >
                  <GrupSimgesi aria-hidden size="1.5em" weight={grup.acik ? 'fill' : 'regular'} />
                  <span>{grup.ad}</span>
                  {kapali || grup.bitti ? (
                    <span className={stiller.gizli}>
                      {kapali ? t('crm:durumGrubu.kapali') : t('crm:durumGrubu.bitti')}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {model.kilit?.giris ? (
        <p
          className={stiller.aciklama}
          data-parca="adim-uyarisi"
          data-kilitli={model.kilitli || undefined}
          tabIndex={model.kilitli ? -1 : undefined}
        >
          {model.kilit.giris}
        </p>
      ) : null}
      {model.kilitli ? null : (
        <>
          <h3 id={soruKimligi} className={stiller.soru}>
            {model.soru}
          </h3>
          <div className={stiller.durumlar} role="group" aria-labelledby={soruKimligi}>
            {model.durumlar.map((durum) => {
              const kayitli = durum.kod === model.kayitli;
              return (
                <button
                  key={durum.kod}
                  type="button"
                  className={stiller.durum}
                  data-durum={durum.kod}
                  data-kayitli={kayitli || undefined}
                  aria-pressed={durum.kod === model.secilen?.kod}
                  // Kayıt sürerken düğme odağını korur. Basışı `useGorusmeSonucu` almaz.
                  aria-disabled={bekliyor || undefined}
                  onClick={() => model.durumSec(durum.kod)}
                >
                  <span>{durum.ad}</span>
                  {/* Kayıtlı durum seçim değildir. Kişi aynı sonucu yeniden seçebilir. */}
                  {kayitli ? (
                    <>
                      {' '}
                      <span className={stiller.altYazi}>
                        {model.kayitliSonuc
                          ? t('crm:durumGrubu.sonSonuc')
                          : t('crm:durumGrubu.simdiki')}
                      </span>
                    </>
                  ) : null}
                </button>
              );
            })}
          </div>
          {model.secilen ? (
            <div className={stiller.secim}>
              <p className={stiller.aciklama} role="status" data-parca="secim-aciklamasi">
                {model.secilen.aciklama}
                {sonuc ? ` ${sonuc}` : null}
              </p>
              <GeriAlinmazUyarisi model={model} />
              <Sorular
                model={model}
                aday={aday}
                hazirGunler={model.secilen.kod === 'tekrar-aranacak' ? hazirGunler : []}
              />
            </div>
          ) : null}
          {!model.secilen &&
          model.kayitliSonuc &&
          model.durumlar.some((d) => d.kod === model.kayitli) ? (
            <p className={stiller.aciklama}>{t('crm:durumGrubu.yenidenSecin')}</p>
          ) : null}
          {yalin ? null : <KilitAciklamasi cumleler={model.kilit?.adimlar ?? []} />}
        </>
      )}
      {model.eposta && !yalin ? (
        <p className={stiller.eposta} data-eposta={aday.eposta_durumu}>
          <EnvelopeIcon aria-hidden size="1.25em" />
          <span>{t('crm:durumGrubu.eposta', { durum: model.eposta })}</span>
        </p>
      ) : null}
    </>
  );
}
