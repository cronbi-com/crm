import { Radio } from 'antd';
import { useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import { KodluMetin } from '../ortak/KodluMetin';
import { ListePenceresi } from '../ortak/liste/ListePenceresi';
import stiller from './mukerrer.module.css';
import type { KayitCifti } from './sorgular';
import type { KarsilastirmaVerisi } from './karsilastirmaModeli';
import { useKarsilastirma, type KarsilastirmaModeli } from './useKarsilastirma';

type Model = KarsilastirmaVerisi;
type Kayit = Model['kalan'];

/** Kalacak kaydın seçimi. Aynı adlı iki kaydı kodu ayırır. */
export function KalacakKayit({
  model,
  sec,
  sonucYaz = false,
}: {
  model: Model;
  sec: (kod: string) => void;
  /** Doğruysa her kaydın altında kalacağı ya da silineceği yazar. */
  sonucYaz?: boolean;
}) {
  const { t } = useTranslation();
  const baslik = useId();
  return (
    <section className={stiller.alan}>
      <h3 id={baslik} className={stiller.alanAdi}>
        {t('crm:mukerrer.kalacak')}
      </h3>
      <Radio.Group
        name="kalacak-kayit"
        aria-labelledby={baslik}
        className={stiller.secenekler}
        value={model.kalan.kod}
        disabled={model.kalanKilitli || model.engel !== null}
        onChange={(olay) => sec(String(olay.target.value))}
      >
        {model.kayitlar.map((kayit) => (
          <Radio key={kayit.kod} value={kayit.kod} className={stiller.secenek}>
            <span className={stiller.deger}>
              <KodluMetin metin={`${kayit.ad}, ${kayit.kod}`} />
            </span>
            {sonucYaz ? (
              <span className={stiller.ikincil}>
                {kayit.kod === model.kalan.kod
                  ? t('crm:benzer.buKalir')
                  : t('crm:benzer.buSilinir')}
              </span>
            ) : null}
            {kayit.gun ? (
              <span className={stiller.ikincil}>
                {t('crm:mukerrer.eklendi', { gun: kayit.gun })}
              </span>
            ) : null}
          </Radio>
        ))}
      </Radio.Group>
      {model.kalanKilitli ? (
        <p className={stiller.ikincil}>{t('crm:mukerrer.donusenKalir')}</p>
      ) : null}
    </section>
  );
}

/** İki farklı değer yan yana. Kullanıcı kalacak değeri seçer. */
export function FarkliAlan({
  alan,
  sec,
}: {
  alan: Model['farklar'][number];
  sec: (alan: string, kod: string) => void;
}) {
  const { t } = useTranslation();
  const baslik = useId();
  const not = useId();
  return (
    <section className={stiller.alan} data-alan={alan.kod}>
      <h4 id={baslik} className={stiller.alanAdi}>
        {alan.ad} <span className={stiller.fark}>{t('crm:mukerrer.farkli')}</span>
      </h4>
      <Radio.Group
        name={`kalacak-${alan.kod}`}
        aria-labelledby={baslik}
        aria-describedby={alan.aciklama ? not : undefined}
        className={stiller.secenekler}
        value={alan.secili}
        disabled={alan.kilitli}
        onChange={(olay) => sec(alan.kod, String(olay.target.value))}
      >
        {alan.degerler.map(({ kod, deger, kaynak }) => (
          <Radio key={kod} value={kod} className={stiller.secenek}>
            <span className={stiller.deger}>{deger ?? t('crm:mukerrer.bosDeger')}</span>
            <span className={stiller.ikincil}>{kaynak}</span>
          </Radio>
        ))}
      </Radio.Group>
      {alan.aciklama ? (
        <p id={not} className={stiller.ikincil}>
          {alan.aciklama}
        </p>
      ) : null}
    </section>
  );
}

function Bilgiler({ bilgiler }: { bilgiler: readonly { ad: string; deger: string }[] }) {
  return (
    <dl className={stiller.bilgiler}>
      {bilgiler.map((b) => (
        <div key={b.ad}>
          <dt>{b.ad}</dt>
          <dd>{b.deger}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Kullanıcıya sorulmayan bilgilerin kalan kayıttaki son hâli. İki adımda da yazar. */
function Birlesenler({ model }: { model: Model }) {
  const { t } = useTranslation();
  if (model.birlesenler.length === 0) return null;
  return (
    <section className={stiller.bolum} data-parca="birlesenler">
      <h3 className={stiller.bolumBasligi}>{t('crm:mukerrer.birlesenler')}</h3>
      <p className={stiller.metin}>{t('crm:mukerrer.birlesenAciklama')}</p>
      <Bilgiler bilgiler={model.birlesenler} />
    </section>
  );
}

/** Birinci adım: iki kayıt yan yana. Kullanıcı kalacak kaydı ve bilgileri seçer. */
function Secim({ model, vm }: { model: Model; vm: KarsilastirmaModeli }) {
  const { t } = useTranslation();
  return (
    <>
      {model.engel ? (
        <UyariKutusu baslik={t('crm:mukerrer.birlesmez')} yuzey="yok">
          <p className={stiller.metin}>{model.engel}</p>
        </UyariKutusu>
      ) : null}
      <KalacakKayit model={model} sec={vm.kalaniSec} />
      {model.farklar.length > 0 ? (
        <section className={stiller.bolum}>
          <h3 className={stiller.bolumBasligi}>{t('crm:mukerrer.farklar')}</h3>
          <p className={stiller.metin}>{t('crm:mukerrer.farkAciklama')}</p>
          {model.farklar.map((alan) => (
            <FarkliAlan key={alan.kod} alan={alan} sec={vm.degerSec} />
          ))}
        </section>
      ) : null}
      <Birlesenler model={model} />
      {model.aynilar.length > 0 ? (
        <section className={stiller.bolum}>
          <h3 className={stiller.bolumBasligi}>{t('crm:mukerrer.aynilar')}</h3>
          <Bilgiler
            bilgiler={model.aynilar.map((a) => ({ ad: a.ad, deger: a.degerler[0]?.deger ?? '' }))}
          />
        </section>
      ) : null}
    </>
  );
}

function SilinecekKayit({ kayit }: { kayit: Kayit }) {
  const { t } = useTranslation();
  return (
    <section className={stiller.bolum} data-parca="silinecek">
      <h3 className={stiller.bolumBasligi}>{t('crm:mukerrer.silinecek')}</h3>
      <p className={stiller.kayitAdi}>{`${kayit.ad}, ${kayit.kod}`}</p>
      <Bilgiler bilgiler={kayit.bilgiler} />
    </section>
  );
}

/** İkinci adım: silinecek kayıt, kaybolacak bilgiler ve taşınacak kayıtlar son kez yazar. */
function SonOnay({ model }: { model: Model }) {
  const { t } = useTranslation();
  const baslik = useRef<HTMLParagraphElement>(null);
  // Adım değişince odak yeni içeriğe gelir. Ekran okuyucu onay cümlesini okur.
  useEffect(() => baslik.current?.focus(), []);
  const { silinen, kalan } = model;
  return (
    <>
      <p ref={baslik} tabIndex={-1} className={stiller.metin} data-parca="onay-cumlesi">
        {t('crm:mukerrer.onayAciklama', {
          kaynak: `${silinen.ad}, ${silinen.kod}`,
          hedef: `${kalan.ad}, ${kalan.kod}`,
        })}
      </p>
      <SilinecekKayit kayit={silinen} />
      <section className={stiller.bolum}>
        <h3 className={stiller.bolumBasligi}>{t('crm:mukerrer.kaybolacak')}</h3>
        {model.kaybolacaklar.length + model.iptalIsler.length === 0 ? (
          <p className={stiller.metin}>{t('crm:mukerrer.kaybolanYok')}</p>
        ) : (
          <ul className={stiller.maddeler}>
            {model.kaybolacaklar.map((b) => (
              <li key={b.ad}>{t('crm:mukerrer.kaybolan', b)}</li>
            ))}
            {model.iptalIsler.map((baslikMetni) => (
              <li key={baslikMetni}>{t('crm:mukerrer.iptalIs', { baslik: baslikMetni })}</li>
            ))}
          </ul>
        )}
      </section>
      <Birlesenler model={model} />
      {silinen.baglilar.length > 0 ? (
        <section className={stiller.bolum}>
          <h3 className={stiller.bolumBasligi}>{t('crm:mukerrer.tasinacak')}</h3>
          <ul className={stiller.maddeler}>
            {silinen.baglilar.map((metin) => (
              <li key={metin}>{metin}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className={stiller.uyari}>{t('crm:mukerrer.geriAlinmaz')}</p>
    </>
  );
}

/**
 * İki kaydı karşılaştırma penceresi. İki adımı vardır: seçim ve son onay.
 * Aynı adlı iki kayıt her yerde koduyla birlikte yazar.
 */
export function KarsilastirmaPenceresi({
  cift,
  acik,
  kapat,
  bitti,
}: {
  cift: KayitCifti;
  acik: boolean;
  kapat: () => void;
  bitti: () => void;
}) {
  const { t } = useTranslation();
  const vm = useKarsilastirma(cift, bitti);
  const { model, onayda } = vm;
  return (
    <ListePenceresi
      acik={acik}
      kapat={kapat}
      baslik={onayda ? t('crm:mukerrer.onayBaslik') : t('crm:mukerrer.karsilastirBaslik')}
      genislik="44rem"
      alt={
        <div className={stiller.pencereAlti}>
          <IkincilDugme onClick={onayda ? vm.geriDon : kapat} disabled={vm.birlesiyor}>
            {onayda ? t('crm:mukerrer.geri') : t('crm:mukerrer.vazgec')}
          </IkincilDugme>
          {onayda ? (
            <AnaDugme onClick={vm.birlestir} loading={vm.birlesiyor}>
              {t('crm:mukerrer.onayla')}
            </AnaDugme>
          ) : (
            <AnaDugme onClick={vm.onayaGec} disabled={!model || model.engel !== null}>
              {t('crm:mukerrer.devam')}
            </AnaDugme>
          )}
        </div>
      }
    >
      <div className={stiller.pencere}>
        <SorguDurumu sorgu={vm.sorgu}>
          {() => {
            if (!model) return null;
            return onayda ? <SonOnay model={model} /> : <Secim model={model} vm={vm} />;
          }}
        </SorguDurumu>
        {vm.hata ? (
          <p className={stiller.hata} role="alert">
            {vm.hata}
          </p>
        ) : null}
      </div>
    </ListePenceresi>
  );
}
