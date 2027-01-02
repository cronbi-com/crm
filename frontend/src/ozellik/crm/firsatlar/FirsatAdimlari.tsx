/**
 * Fırsat sayfasının dört adımı. Sıra işin sırasıdır: görüşün, notu yazın, teklifi hazırlayın, aşamayı seçin.
 * Ekranın akışına "adım", satışın ilerleyişine "aşama" denir.
 */
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { FileTextIcon, PhoneIcon } from '@/tasarim/simge';
import { BitisDugmesi, KisaBilgiler, SiradakiIs, type Bitis } from '../ortak/adimli/AdimParcalari';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import crm from '../ortak/crm.module.css';
import { GorevListesi, IslemDurumu } from '../ortak/GorevListesi';
import { KayitIslemleri } from '../ortak/KayitIslemleri';
import { NotGunlugu } from '../ortak/NotGunlugu';
import { AraDugmesi, BaslikYazildi, Bolum } from '../ortak/parcalar';
import type { Firsat } from '../sorgular';
import { FirsatinTeklifi } from '../teklifler/FirsatinTeklifi';
import { Teklifler } from '../teklifler/Teklifler';
import { AsamaCubugu, AsamaSecimi, SonrakiAsama, useSonucEylemleri } from './FirsatKarari';
import { FirsatYaziAlani } from './FirsatYaziAlani';
import type { FirsatEksigi, FirsatModeli, TeklifHali } from './useFirsat';
import type { FirsatYazisi } from './useFirsatYazisi';

interface AdimGirdisi {
  firsat: Firsat;
  model: FirsatModeli;
}

/** Müşterinin kabul ettiği teklif. Sıradaki iş o zaman fırsatın tutarını seçmektir. */
function KabulCumlesi({ model }: { model: FirsatModeli }) {
  const { t } = useTranslation();
  if (!model.kabulTeklifi) return null;
  return <p className={crm.cumle}>{t('crm:firsat.kabul.cumle', { kod: model.kabulTeklifi })}</p>;
}

/** 1. adım: kiminle, neden görüşülecek? */
export function GorusmeAdimi({
  firsat,
  model,
  aramaBasladi,
  notaGec,
  asamayaGec,
  bitis,
  children,
}: AdimGirdisi & {
  aramaBasladi: (() => void) | undefined;
  /** Not yazamayan kişide boştur. */
  notaGec: (() => void) | null;
  /** Aşamayı değiştiremeyen kişide boştur. */
  asamayaGec: (() => void) | null;
  bitis: Bitis | null;
  /** İzin bilgisi. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const arama = model.ilgiliKisi?.arama ?? null;
  let ana: ReactNode = null;
  if (!firsat.acik) ana = bitis ? <BitisDugmesi bitis={bitis} /> : null;
  else if (arama) {
    ana = <AraDugmesi adres={arama} etiket={t('crm:firsat.kisi.arayin')} tiklandi={aramaBasladi} />;
  } else if (notaGec) {
    ana = (
      <SabitAnaEylem>
        <AnaDugme onClick={notaGec}>{t('crm:firsatAkisi.notaGecin')}</AnaDugme>
      </SabitAnaEylem>
    );
  }
  return (
    <>
      {children}
      {model.kabulTeklifi ? (
        <>
          <KabulCumlesi model={model} />
          {asamayaGec ? (
            <EylemSatiri>
              <IkincilDugme onClick={asamayaGec}>{t('crm:firsatAkisi.asamaAdimina')}</IkincilDugme>
            </EylemSatiri>
          ) : null}
        </>
      ) : firsat.acik ? (
        <SiradakiIs
          is={firsat.siradaki_is}
          zaman={firsat.siradaki_is_zamani}
          gun={firsat.siradaki_is_tarihi}
        />
      ) : null}
      <KisaBilgiler
        bilgiler={[
          {
            etiket: t('crm:firsatAkisi.ilgiliKisi'),
            deger:
              firsat.kisi_kodu && firsat.kisi_adi ? (
                <Link to={`/crm/kisiler/${firsat.kisi_kodu}`} className={crm.kayitBaglantisi}>
                  {firsat.kisi_adi}
                </Link>
              ) : (
                model.ilgiliKisi?.ad
              ),
          },
          { etiket: t('crm:alan.ihtiyac'), deger: firsat.ihtiyac },
          { etiket: t('crm:firsatAkisi.kayipNedeni'), deger: firsat.kayip_nedeni_adi },
        ]}
      />
      {/* Aşama adımı olmayan kişi aşamaları burada okur. */}
      {firsat.acik && !asamayaGec ? <AsamaCubugu model={model} /> : null}
      <EylemSatiri>
        {ana}
        {firsat.acik && arama && notaGec ? (
          <IkincilDugme onClick={notaGec}>{t('crm:firsatAkisi.notaGecin')}</IkincilDugme>
        ) : null}
        {!firsat.acik && arama ? (
          <IkincilDugme
            href={arama}
            icon={<PhoneIcon aria-hidden size="1.25em" />}
            {...(aramaBasladi ? { onClick: aramaBasladi } : {})}
          >
            {t('crm:firsat.kisi.arayin')}
          </IkincilDugme>
        ) : null}
      </EylemSatiri>
    </>
  );
}

/** 2. adım: ne konuşuldu, sırada ne var? Not, görev ve görüşme kendi uçlarıyla kaydedilir. */
export function NotAdimi({
  firsat,
  model,
  yazi,
  aramaBasladi,
  siradakineGec,
  devam,
  bitis,
}: AdimGirdisi & {
  yazi: FirsatYazisi;
  aramaBasladi: (() => void) | undefined;
  /** Sıradaki fırsat yoksa boştur. */
  siradakineGec: (() => void) | null;
  /** Sonraki adım. Yoksa kişi bu kayıtla işini burada bitirir. */
  devam: (() => void) | null;
  bitis: Bitis | null;
}) {
  const { t } = useTranslation();
  const { gorevIslemi } = model;
  const kap = useRef<HTMLDivElement>(null);
  const ilkAcik = model.gorevler.find((g) => g.durum === 'acik');
  // Bu ekranda biten görev yerinde kalır. Kişi işaretini geri alabilir.
  const gorevler = model.gorevler.filter((g) => g === ilkAcik || gorevIslemi.izliMi(g.kod));
  const { taslakVar, gecisBekler } = yazi;
  const kaydet = () => {
    if (yazi.kaydet()) devam?.();
  };
  const kaydetAdi = {
    gorusme: devam
      ? t('crm:firsatAkisi.gorusmeyiKaydetVeDevam')
      : t('crm:firsatAkisi.gorusmeyiKaydet'),
    not: devam ? t('crm:firsatAkisi.notuKaydetVeDevam') : t('crm:notlar.ekle'),
  }[yazi.tur];
  let ana: ReactNode = null;
  if (taslakVar || devam) {
    ana = (
      <SabitAnaEylem>
        <AnaDugme onClick={taslakVar ? kaydet : () => devam?.()}>
          {taslakVar ? kaydetAdi : t('crm:akis.devam')}
        </AnaDugme>
      </SabitAnaEylem>
    );
  } else if (bitis) ana = <BitisDugmesi bitis={bitis} />;

  // Kayıt olmadıysa basılan düğme kalkar. Odak kaydedilemeyen yazının düğmesine geçer.
  useEffect(() => {
    if (!gecisBekler && yazi.hatali && document.activeElement === document.body) {
      kap.current?.querySelector<HTMLElement>('button')?.focus();
    }
  }, [gecisBekler, yazi.hatali]);

  return (
    <>
      <FirsatYaziAlani yazi={yazi} kaydet={kaydet} />
      <IslemDurumu sonuc={null} hata={yazi.hata} />
      {yazi.kuyruk.bekleyenler.length > 0 ? (
        <div ref={kap}>
          <NotGunlugu notlar={model.notlar} islem={yazi.kuyruk} yazmaAlani={false} yalnizYazma />
        </div>
      ) : null}
      {/* Kaydetme satırı yazının hemen altındadır. Görev ve öteki işlemler onu aşağı itmez. */}
      <EylemSatiri>
        {ana}
        {siradakineGec && (taslakVar || gecisBekler) ? (
          <IkincilDugme loading={gecisBekler} onClick={() => yazi.kaydetVeGec(siradakineGec)}>
            {t('crm:firsatAkisi.kaydetVeGec')}
          </IkincilDugme>
        ) : null}
      </EylemSatiri>
      {gorevler.length > 0 ? (
        <Bolum baslik={t('crm:firsatAkisi.acikGorev')}>
          <BaslikYazildi value>
            <GorevListesi
              gorevler={gorevler}
              islem={gorevIslemi}
              etiket={t('crm:firsatAkisi.acikGorev')}
              aramaBasladi={aramaBasladi}
            />
          </BaslikYazildi>
          <IslemDurumu sonuc={gorevIslemi.sonuc} hata={gorevIslemi.hata} />
        </Bolum>
      ) : null}
      <BaslikYazildi value>
        <KayitIslemleri
          kayitTuru="firsat"
          kayitKodu={firsat.kod}
          kapali={!firsat.acik}
          // Yazı alanı görüşmeyi kaydediyorsa ikinci bir görüşme düğmesi çizilmez.
          gorusmeDugmesi={yazi.tur === 'not'}
        />
      </BaslikYazildi>
    </>
  );
}

/** Teklif adımının ana işi: yeni teklif, taslağı bitirmek ya da aşamayı seçmek. */
const TEKLIF_ISI: Record<TeklifHali, 'hazirla' | 'taslak' | 'asama' | null> = {
  // Teklif okunmadan ana iş bilinmez. Düğme sonradan değişmez.
  okunuyor: null,
  okunamadi: 'asama',
  yok: 'hazirla',
  red: 'hazirla',
  taslak: 'taslak',
  gonderildi: 'asama',
  kabul: 'asama',
};

/** 3. adım: teklif hazırlama, son teklif ve eski teklifler. */
export function TeklifAdimi({
  firsat,
  model,
  hazirla,
  taslagiAc,
  asamayaGec,
}: AdimGirdisi & { hazirla: () => void; taslagiAc: () => void; asamayaGec: () => void }) {
  const { t } = useTranslation();
  const { teklifHali } = model;
  const is = TEKLIF_ISI[teklifHali];
  const simge = <FileTextIcon aria-hidden size="1.25em" />;
  const hazirlaAdi =
    teklifHali === 'yok' ? t('crm:teklif.hazirla') : t('crm:firsatAkisi.yeniTeklif');
  return (
    <>
      <KabulCumlesi model={model} />
      <FirsatinTeklifi firsatKodu={firsat.kod} acik={firsat.acik} />
      {is ? (
        <EylemSatiri>
          <SabitAnaEylem>
            {is === 'asama' ? (
              <AnaDugme onClick={asamayaGec}>{t('crm:firsatAkisi.asamaAdimina')}</AnaDugme>
            ) : (
              <AnaDugme icon={simge} onClick={is === 'taslak' ? taslagiAc : hazirla}>
                {is === 'taslak' ? t('crm:firsatAkisi.taslagiAc') : hazirlaAdi}
              </AnaDugme>
            )}
          </SabitAnaEylem>
          {is === 'asama' ? (
            <IkincilDugme icon={simge} onClick={hazirla}>
              {hazirlaAdi}
            </IkincilDugme>
          ) : (
            <IkincilDugme onClick={asamayaGec}>{t('crm:firsatAkisi.asamaAdimina')}</IkincilDugme>
          )}
        </EylemSatiri>
      ) : null}
      <Teklifler firsatKodu={firsat.kod} acik={firsat.acik} sonTeklifUstte />
    </>
  );
}

/** 4. adım: satışın aşaması ve sonucu. */
export function AsamaAdimi({
  firsat,
  model,
  kayipSor,
  eksigeGit,
  bitis,
}: AdimGirdisi & {
  kayipSor: () => void;
  /** Eksik bilginin yazıldığı yere götüren iş. Kişi o bilgiyi yazamıyorsa boştur. */
  eksigeGit: (kod: FirsatEksigi) => (() => void) | null;
  bitis: Bitis | null;
}) {
  const { t } = useTranslation();
  const sonucEylemleri = useSonucEylemleri(model, kayipSor);
  return (
    <>
      {firsat.acik ? (
        <>
          <KabulCumlesi model={model} />
          <AsamaCubugu model={model} />
          {model.eksikler.length > 0 ? (
            <UyariKutusu baslik={t('crm:firsat.eksik.baslik')} yuzey="yok">
              <ul className={crm.eksikler}>
                {model.eksikler.map(({ kod, cumle }) => {
                  const git = eksigeGit(kod);
                  return (
                    <li key={kod} className={crm.cumle}>
                      {git ? (
                        <button type="button" className={crm.eksikDugmesi} onClick={git}>
                          {cumle}
                        </button>
                      ) : (
                        cumle
                      )}
                    </li>
                  );
                })}
              </ul>
            </UyariKutusu>
          ) : null}
          <EylemSatiri eylemler={sonucEylemleri}>
            <SonrakiAsama model={model} />
          </EylemSatiri>
        </>
      ) : (
        <KisaBilgiler
          bilgiler={[{ etiket: t('crm:firsatAkisi.kayipNedeni'), deger: firsat.kayip_nedeni_adi }]}
        />
      )}
      <AsamaSecimi model={model} asama={firsat.asama} kayipSor={kayipSor} />
      {bitis ? (
        <EylemSatiri>
          {firsat.acik ? (
            <IkincilDugme onClick={bitis.git}>{bitis.ad}</IkincilDugme>
          ) : (
            <BitisDugmesi bitis={bitis} />
          )}
        </EylemSatiri>
      ) : null}
    </>
  );
}
