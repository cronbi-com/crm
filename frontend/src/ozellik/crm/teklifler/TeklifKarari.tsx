import { Input, Radio } from 'antd';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { tarih } from '@/uygulama/bicim';
import stiller from '../ortak/crm.module.css';
import { ListePenceresi } from '../ortak/liste/ListePenceresi';
import { paraMetni } from '../ortak/model';
import type { Teklif } from '../sorgular';
import { PaketSecimi, teklifPaketleri, tutarCumlesi } from './Paketler';
import karar from './TeklifKarari.module.css';
import { soruyaOdaklan } from './firsatSorusu';
import type { TeklifModeli } from './useTeklif';

const EN_UZUN_GEREKCE = 500;

/** Kararın hangi teklif için verildiği: müşteri, teklif numarası ve KDV dahil toplam. */
function TeklifOzeti({ teklif }: { teklif: Teklif }) {
  const { t } = useTranslation();
  return (
    <>
      <p className={stiller.cumle}>
        {t('crm:teklif.karar.teklif', { kod: teklif.kod, kurum: teklif.kurum_adi })}
      </p>
      <p className={stiller.cumle}>
        {teklif.genel_toplam === null
          ? tutarCumlesi(t, teklif)
          : t('crm:teklif.karar.toplam', {
              tutar: paraMetni(teklif.genel_toplam, teklif.para_birimi),
            })}
      </p>
    </>
  );
}

/** Kabul ve ret onayı. Kullanıcı neye karar verdiğini ve kararın sonucunu okur. */
export function KararOnayi({ teklif, model }: { teklif: Teklif; model: TeklifModeli }) {
  const { t } = useTranslation();
  const { karar: bekleyen, kararVazgec, kararOnayla, bekliyor, hata } = model;
  const kabul = bekleyen !== 'red';
  const paketler = kabul ? teklifPaketleri(teklif) : [];
  return (
    <ListePenceresi
      acik={bekleyen !== null}
      kapat={bekliyor ? () => undefined : kararVazgec}
      // Pencere kapanınca odağı açan düğmeye verir. Kabulden sonra odak tutar sorusunda kalır.
      kapaninca={model.simdiKabulEdildi ? soruyaOdaklan : undefined}
      baslik={kabul ? t('crm:teklif.karar.kabulSorusu') : t('crm:teklif.karar.redSorusu')}
      genislik="32rem"
      alt={
        <>
          <IkincilDugme disabled={bekliyor} onClick={kararVazgec}>
            {t('crm:teklif.karar.vazgec')}
          </IkincilDugme>
          <AnaDugme loading={bekliyor} onClick={kararOnayla}>
            {kabul ? t('crm:teklif.durumEylemi.kabul') : t('crm:teklif.durumEylemi.red')}
          </AnaDugme>
        </>
      }
    >
      <div className={stiller.cumleler}>
        <TeklifOzeti teklif={teklif} />
        {paketler.length > 0 ? (
          <PaketSecimi
            soru={t('crm:teklif.paket.soru')}
            paketler={paketler}
            secilen={model.paket}
            sec={model.paketSec}
            hata={model.paketHatasi}
            mesgul={bekliyor}
          />
        ) : null}
        <p className={stiller.cumle}>
          {kabul ? t('crm:teklif.karar.kabulSonucu') : t('crm:teklif.karar.redSonucu')}
        </p>
        <p className={stiller.cumle}>{t('crm:teklif.karar.firsat')}</p>
        <p className={stiller.cumle}>{t('crm:teklif.karar.geriDonus')}</p>
        {hata ? (
          <p className={stiller.hataSatiri} role="alert">
            {hata}
          </p>
        ) : null}
      </div>
    </ListePenceresi>
  );
}

function DuzeltmePenceresi({
  teklif,
  model,
  kapat,
}: {
  teklif: Teklif;
  model: TeklifModeli;
  kapat: () => void;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const secenekler = teklif.karar_duzeltme?.secenekler ?? [];
  const [durum, setDurum] = useState(secenekler[0]?.durum);
  const [gerekce, setGerekce] = useState('');
  const [paket, setPaket] = useState<number | null>(null);
  const [paketHatasi, setPaketHatasi] = useState<string | null>(null);
  // Karar kabule dönerse müşterinin seçtiği paket yeniden yazılır.
  const paketler = durum === 'kabul' ? teklifPaketleri(teklif) : [];
  const { duzeltmeBekliyor: bekliyor, duzeltmeHatasi: hata } = model;
  return (
    <ListePenceresi
      acik
      kapat={bekliyor ? () => undefined : kapat}
      baslik={t('crm:teklif.karar.duzelt')}
      genislik="32rem"
      alt={
        <>
          <IkincilDugme disabled={bekliyor} onClick={kapat}>
            {t('crm:teklif.karar.vazgec')}
          </IkincilDugme>
          <AnaDugme
            loading={bekliyor}
            onClick={() => {
              if (paketler.length > 0 && paket === null) {
                setPaketHatasi(t('crm:teklif.paket.secin'));
              } else if (durum) {
                model.karariDuzelt(durum, gerekce, paketler.length > 0 ? paket : null, kapat);
              }
            }}
          >
            {t('crm:teklif.karar.duzelt')}
          </AnaDugme>
        </>
      }
    >
      <div className={karar.govde}>
        <div className={stiller.cumleler}>
          <TeklifOzeti teklif={teklif} />
          <p className={stiller.cumle}>
            {t('crm:teklif.karar.simdiki', { durum: teklif.durum_adi })}
          </p>
        </div>
        <fieldset className={karar.alan}>
          <legend className={karar.etiket}>{t('crm:teklif.karar.dogrusu')}</legend>
          <Radio.Group
            className={karar.secenekler}
            value={durum}
            disabled={bekliyor}
            onChange={(olay) => {
              const secilen = secenekler.find((s) => s.durum === olay.target.value);
              if (secilen) setDurum(secilen.durum);
            }}
          >
            {secenekler.map((s) => (
              <Radio key={s.durum} value={s.durum} className={karar.secenek}>
                {s.ad}
              </Radio>
            ))}
          </Radio.Group>
        </fieldset>
        {paketler.length > 0 ? (
          <PaketSecimi
            soru={t('crm:teklif.paket.soru')}
            paketler={paketler}
            secilen={paket}
            sec={(sira) => {
              setPaket(sira);
              setPaketHatasi(null);
            }}
            hata={paketHatasi}
            mesgul={bekliyor}
          />
        ) : null}
        <div className={karar.alan}>
          <label htmlFor={kimlik} className={karar.etiket}>
            {t('crm:teklif.karar.gerekce')}
          </label>
          <Input.TextArea
            id={kimlik}
            required
            value={gerekce}
            maxLength={EN_UZUN_GEREKCE}
            autoSize={{ minRows: 3, maxRows: 8 }}
            readOnly={bekliyor}
            aria-invalid={hata ? true : undefined}
            aria-describedby={hata ? `${kimlik}-hata` : `${kimlik}-ipucu`}
            onChange={(olay) => setGerekce(olay.target.value)}
          />
          <p id={`${kimlik}-ipucu`} className={stiller.ikincilCumle}>
            {t('crm:teklif.karar.gerekceIpucu')}
          </p>
          {hata ? (
            <p id={`${kimlik}-hata`} className={stiller.hataSatiri} role="alert">
              {hata}
            </p>
          ) : null}
        </div>
      </div>
    </ListePenceresi>
  );
}

/** Verilen kararın düzeltmesi ve geçmişi. Kimin ne zaman düzeltebileceğini sunucu söyler. */
export function KararDuzeltme({ teklif, model }: { teklif: Teklif; model: TeklifModeli }) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState(false);
  const duzeltme = teklif.karar_duzeltme;
  return (
    <>
      {duzeltme ? (
        <div className={stiller.cumleler}>
          <p className={stiller.cumle}>{duzeltme.cumle}</p>
          {duzeltme.acik ? (
            <EylemSatiri>
              <IkincilDugme
                onClick={() => {
                  model.duzeltmeyiBaslat();
                  setAcik(true);
                }}
              >
                {t('crm:teklif.karar.duzelt')}
              </IkincilDugme>
            </EylemSatiri>
          ) : null}
        </div>
      ) : null}
      {acik && duzeltme?.acik ? (
        <DuzeltmePenceresi teklif={teklif} model={model} kapat={() => setAcik(false)} />
      ) : null}
      {teklif.karar_gecmisi.length > 0 ? (
        <>
          <h3 className={stiller.kartAdi}>{t('crm:teklif.karar.gecmis')}</h3>
          <ul className={karar.gecmis} aria-label={t('crm:teklif.karar.gecmis')}>
            {teklif.karar_gecmisi.map((satir) => (
              <li key={satir.kod} className={stiller.cumleler}>
                <span className={stiller.cumle}>{satir.cumle}</span>
                {satir.gerekce ? (
                  <span className={stiller.cumle}>
                    {t('crm:teklif.karar.gerekcesi', { gerekce: satir.gerekce })}
                  </span>
                ) : null}
                <span className={stiller.gecmisTarihi}>{tarih(satir.tarih)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
