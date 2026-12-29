import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { TelefonGirisi } from '@/katalog/TelefonGirisi';
import {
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
import type { Aday } from '../sorgular';
import stiller from './DurumSecici.module.css';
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
}: {
  model: Pick<DurumSeciciModeli, 'secilen' | 'cevaplar' | 'cevapla' | 'konular' | 'nedenler'> &
    // Toplu seçimde randevu yazılmaz. Boş saat orada sorulmaz.
    Partial<Pick<DurumSeciciModeli, 'bosSaatler'>>;
  /** Toplu seçimde tek aday yoktur. O zaman konu boş başlar. */
  aday?: Aday;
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

/**
 * Adayın durumunu seçme parçası. Üstte müşterinin yolu durur: Arama, İlgi, Demo ya da Kurulum, Abonelik.
 * Altında yalnız açık olan grubun durumları görünür. Durum seçilince ne olacağı yazar.
 * Seçimi bu parça kaydetmez. `GorusmeSonucu` durumu, notu ve takip gününü birlikte kaydeder.
 */
export function DurumSecici({
  aday,
  model,
  bekliyor,
}: {
  aday: Aday;
  model: DurumSeciciModeli;
  bekliyor: boolean;
}) {
  const { t } = useTranslation();
  const soruKimligi = useId();

  return (
    <>
      <ol className={stiller.yol} aria-label={t('crm:durumGrubu.yol')}>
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
                className={stiller.adim}
                data-grup={grup.kod}
                aria-pressed={grup.acik}
                aria-current={grup.sirada ? 'step' : undefined}
                disabled={kapali}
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
                  disabled={bekliyor}
                  onClick={() => model.durumSec(durum.kod)}
                >
                  {kayitli ? <CheckCircleIcon aria-hidden size="1.25em" weight="fill" /> : null}
                  <span>{durum.ad}</span>
                  {kayitli ? (
                    <span className={stiller.gizli}>{t('crm:durumGrubu.simdiki')}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          {model.secilen ? (
            <div className={stiller.secim}>
              <p className={stiller.aciklama} role="status">
                {model.secilen.aciklama}
              </p>
              <Sorular model={model} aday={aday} />
            </div>
          ) : null}
          {/* Kapalı adımın yolu seçeneklerin altındadır. Telefonda durumları aşağı itmez. */}
          {model.kilit?.adimlar.map((cumle) => (
            <p key={cumle} className={stiller.aciklama} data-parca="adim-acilma">
              {cumle}
            </p>
          ))}
        </>
      )}
      {model.eposta ? (
        <p className={stiller.eposta} data-eposta={aday.eposta_durumu}>
          <EnvelopeIcon aria-hidden size="1.25em" />
          <span>{t('crm:durumGrubu.eposta', { durum: model.eposta })}</span>
        </p>
      ) : null}
    </>
  );
}
