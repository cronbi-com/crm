import { Link } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import stiller from '../ortak/crm.module.css';
import { kayitAdresi } from '../ortak/GorevListesi';
import { BelirsizSonuc, BenzerPenceresi, BirlestirmeOzeti } from '../mukerrerler/BenzerPenceresi';
import mukerrerStilleri from '../mukerrerler/mukerrer.module.css';
import {
  useBenzerBirlestirme,
  type BenzerBirlestirmeGirdisi,
} from '../mukerrerler/useBenzerBirlestirme';
import type { MukerrerKaydi } from '../sorgular';
import type { BenzerOnayi } from './useBenzerOnayi';

/** Satırın birleştirme seçeneği. Birleşmeyen kayıtta düğme yerine nedeni yazar. */
function Birlestirme({
  kayit,
  girdi,
  mesgul,
}: {
  kayit: MukerrerKaydi;
  girdi: BenzerBirlestirmeGirdisi;
  mesgul: boolean;
}) {
  const { t } = useTranslation();
  const vm = useBenzerBirlestirme(girdi);
  const { model } = vm;
  const etiket = t('crm:benzer.birlestir');
  const degisti = useRef<HTMLParagraphElement>(null);
  const hata = useRef<HTMLParagraphElement>(null);
  // Basılan düğme kalkınca odak boşta kalır. Odak nedeni yazan cümleye geçer.
  useEffect(() => {
    if (vm.adayEski && document.activeElement === document.body) degisti.current?.focus();
  }, [vm.adayEski]);
  // Hata cümlesi ekranın altında kalabilir. Odak cümleye gelir, cümle görünür.
  useEffect(() => {
    if (vm.hata) hata.current?.focus();
  }, [vm.hata]);
  return (
    <div className={mukerrerStilleri.satirSecenegi} data-parca="birlestirme">
      {vm.adayEski && !vm.pencereAcik ? (
        <p ref={degisti} tabIndex={-1} className={stiller.cumle} role="alert">
          {t('crm:benzer.adayDegisti')}
        </p>
      ) : null}
      {model?.engel ? <p className={stiller.cumle}>{model.engel}</p> : null}
      {vm.sunulur ? (
        <>
          {model && model.cakisanlar.length > 0 ? (
            <p className={stiller.cumle}>
              {t('crm:benzer.cakisir', { bilgiler: model.cakisanlar.map((a) => a.ad).join(', ') })}
            </p>
          ) : null}
          {model ? <BirlestirmeOzeti ozet={model.ozet} /> : null}
          <IkincilDugme
            onClick={vm.basla}
            loading={vm.birlesiyor || vm.tazeleniyor}
            disabled={mesgul && !vm.birlesiyor}
            aria-label={`${etiket}: ${kayit.ad}, ${kayit.kayit_kodu}`}
          >
            {etiket}
          </IkincilDugme>
        </>
      ) : null}
      {vm.hata && !vm.pencereAcik ? (
        <p ref={hata} tabIndex={-1} className={stiller.hataSatiri} role="alert">
          {vm.hata}
        </p>
      ) : null}
      {vm.belirsiz && !vm.pencereAcik ? <BelirsizSonuc belirsiz={vm.belirsiz} /> : null}
      {/* Birleştirme düğmesi kalktıysa odak onun yerine nedenini yazan cümleye döner. */}
      <BenzerPenceresi vm={vm} kapaninca={() => degisti.current?.focus()} />
    </div>
  );
}

/** Forma benzeyen kayıtlar, birleştirme seçeneği ve "yine de kaydedin" düğmesi. Benzer kayıt yoksa hiçbir şey çizmez. */
export function BenzerKayitlar({
  onay,
  aciklama,
  eylem,
}: {
  onay: BenzerOnayi;
  /** Kayıtların neden listelendiğini söyleyen cümle. */
  aciklama: string;
  /** Yine de kaydeden düğmenin metni. */
  eylem: string;
}) {
  const { t } = useTranslation();
  const cumle = useRef<HTMLParagraphElement>(null);
  const gorunur = onay.benzerler.length > 0;
  // Uyarı uzun formun altında çıkar. Odak uyarıya gelir, telefonda sayfa da oraya kayar.
  useEffect(() => {
    if (gorunur) cumle.current?.focus();
  }, [gorunur]);
  if (!gorunur) return null;
  return (
    <>
      <UyariKutusu
        baslik={t('crm:yeniKayit.benzerBaslik')}
        duyurulur={false}
        eylem={
          <IkincilDugme
            onClick={onay.yineDeKaydet}
            loading={onay.kaydediyor}
            disabled={onay.bekliyor && !onay.kaydediyor}
          >
            {eylem}
          </IkincilDugme>
        }
      >
        <p ref={cumle} tabIndex={-1} className={stiller.cumle}>
          {aciklama}
        </p>
        <ul className={mukerrerStilleri.uyariListesi} aria-label={t('crm:yeniKayit.benzerBaslik')}>
          {onay.benzerler.map(({ kayit, birlestirme }) => (
            <li key={`${kayit.kayit_turu}:${kayit.kayit_kodu}`} className={stiller.gorev}>
              <span className={stiller.gorevBasligi}>{kayit.ad}</span>
              <span className={stiller.cumle}>{kayit.aciklama}</span>
              <Link
                to={kayitAdresi(kayit.kayit_turu, kayit.kayit_kodu)}
                className={stiller.kayitBaglantisi}
              >
                {t('crm:yeniKayit.kaydiAcin', { ad: kayit.ad })}
              </Link>
              {birlestirme ? (
                <Birlestirme kayit={kayit} girdi={birlestirme} mesgul={onay.bekliyor} />
              ) : null}
            </li>
          ))}
        </ul>
      </UyariKutusu>
      {onay.hata ? (
        <p className={stiller.hataSatiri} role="alert">
          {onay.hata}
        </p>
      ) : null}
    </>
  );
}
