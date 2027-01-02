import { Link } from '@tanstack/react-router';
import { Drawer } from 'antd';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { ArrowCounterClockwiseIcon, PencilSimpleIcon, TrashIcon, XIcon } from '@/tasarim/simge';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import crm from '../crm.module.css';
import { useIzinler } from '../useIzinler';
import { useUstCubukPayi } from '../useUstCubukPayi';
import { satiriAcanaOdaklan, satiriKapat, silmeIste, useSilmeDurumu } from './depo';
import stiller from './silme.module.css';
import { sayfaBasliginaOdaklan } from './odak';
import { silmeAdi } from './turler';
import { useSilmeBildirimi } from './useSilmeBildirimi';
import { useSilmePenceresi } from './useSilmePenceresi';

const BILDIRIM_KIMLIGI = 'crm-silme-bildirimi';

/** Silinen satırın düğmesi artık yoktur. Odak bu yüzden sonucun yazdığı yere gider. */
function bildirimeOdaklan() {
  // Pencere geç kapanabilir. Kullanıcı o sırada başka bir yere geçtiyse odağı geri çekilmez.
  const odak = document.activeElement;
  if (odak && odak !== document.body && !odak.closest('[role="dialog"]')) return;
  document.getElementById(BILDIRIM_KIMLIGI)?.focus({ preventScroll: true });
}

/** Ortak çekmece: telefonda alttan, geniş ekranda sağdan açılır. */
export function Pencere({
  acik,
  kapat,
  baslik,
  altAlan,
  kilitli = false,
  kapandi,
  children,
}: {
  acik: boolean;
  kapat: () => void;
  baslik: string;
  altAlan?: ReactNode;
  /** İstek sürerken pencere kapanmaz. */
  kilitli?: boolean;
  kapandi?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const yasam = useKapanincaKaldir(acik, (acildi) => {
    if (!acildi) kapandi?.();
  });
  return (
    <Drawer
      open={acik}
      onClose={kilitli ? undefined : kapat}
      placement={genis ? 'right' : 'bottom'}
      size={genis ? 'min(100vw, 30rem)' : 'auto'}
      title={baslik}
      closable={{ 'aria-label': t('crm:islem.kapat') }}
      keyboard={!kilitli}
      mask={{ closable: !kilitli }}
      {...yasam}
      classNames={{ close: crm.cekmeceKapat }}
      styles={genis ? undefined : altSayfaStilleri('icerik')}
      footer={altAlan ?? null}
    >
      <div className={crm.bolum}>{children}</div>
    </Drawer>
  );
}

/** Silme onayı. Önce ne olacağını yazar. Kayıt silinemiyorsa düğme yerine nedenini yazar. */
function SilmePenceresi() {
  const { t } = useTranslation();
  const model = useSilmePenceresi();
  const { silinenleriGorebilir } = useIzinler();
  const { silinecek, asama } = model;

  const listeli = model.birlikte.length > 0;
  let govde: ReactNode = null;
  if (asama === 'yukleniyor') {
    govde = <YukleniyorDurumu metin={t('crm:silme.bakiliyor')} />;
  } else if (asama === 'okunamadi') {
    govde = (
      <HataDurumu
        baslik={t('crm:silme.okunamadi')}
        aciklama={model.okumaHatasi}
        tekrarDene={model.yenidenOku}
        yuzey="yok"
      />
    );
  } else if (asama === 'engelli' && silinecek) {
    govde = (
      <>
        <p className={stiller.soru}>
          {model.silinebilirDendi || model.cumle === null
            ? t('crm:silme.silinmedi', { ad: silinecek.ad })
            : model.cumle}
        </p>
        <p className={crm.cumle} role={model.silinebilirDendi ? 'alert' : undefined}>
          {model.engel}
        </p>
      </>
    );
  } else if (asama === 'eskidi' && silinecek) {
    govde = <p className={stiller.soru}>{t('crm:silme.silinmedi', { ad: silinecek.ad })}</p>;
  } else if (silinecek) {
    govde = (
      <>
        <p className={stiller.soru}>
          {/* Sunucunun cümlesi yanında gidecekleri de sayar. Liste varsa aynı bilgi iki kez yazılmaz. */}
          {listeli || model.cumle === null
            ? t('crm:silme.silinecek', { ad: silinecek.ad })
            : model.cumle}
        </p>
        {listeli ? (
          <div className={crm.cumleler}>
            <p className={crm.cumle}>{t('crm:silme.birlikte')}</p>
            <ul className={stiller.parcalar} aria-label={t('crm:silme.birlikteEtiketi')}>
              {model.birlikte.map((parca) => (
                <li key={parca}>{parca}</li>
              ))}
            </ul>
          </div>
        ) : null}
        {model.uyari ? <p className={crm.cumle}>{model.uyari}</p> : null}
        <p className={crm.ikincilCumle}>
          {silinenleriGorebilir ? t('crm:silme.geriAlinir') : t('crm:silme.hemenGeriAlinir')}
        </p>
      </>
    );
  }

  return (
    <Pencere
      acik={model.acik}
      kapat={model.kapat}
      kilitli={model.bekliyor}
      kapandi={() => {
        model.kapandi();
        satiriAcanaOdaklan();
        bildirimeOdaklan();
      }}
      baslik={silinecek ? silmeAdi(t, silinecek.tur) : ''}
      altAlan={
        <div className={crm.cekmeceAlti}>
          {model.hata ? (
            <p className={crm.hataSatiri} role="alert">
              {model.hata}
            </p>
          ) : null}
          {asama === 'hazir' ? (
            <div className={stiller.kararlar}>
              <IkincilDugme onClick={model.kapat} disabled={model.bekliyor}>
                {t('crm:silme.vazgec')}
              </IkincilDugme>
              <AnaDugme danger loading={model.bekliyor} onClick={model.sil}>
                {t('crm:silme.sil')}
              </AnaDugme>
            </div>
          ) : (
            <IkincilDugme onClick={model.kapat}>
              {asama === 'engelli' || asama === 'eskidi'
                ? t('crm:silme.kapat')
                : t('crm:silme.vazgec')}
            </IkincilDugme>
          )}
        </div>
      }
    >
      {govde}
    </Pencere>
  );
}

/** Telefonda listedeki satırın işleri: düzenleme ve silme. */
function SatirPenceresi() {
  const { t } = useTranslation();
  const { satir, satirAcik } = useSilmeDurumu();
  return (
    <Pencere acik={satirAcik} kapat={satiriKapat} baslik={satir?.ad ?? ''}>
      <div className={stiller.satirIsleri}>
        {satir?.duzenle ? (
          <IkincilDugme
            block
            icon={<PencilSimpleIcon aria-hidden size="1.25em" />}
            onClick={() => {
              satiriKapat();
              satir.duzenle?.();
            }}
          >
            {t('crm:silme.duzenleyin')}
          </IkincilDugme>
        ) : null}
        {satir?.engel ? (
          <>
            <p className={crm.cumle}>{satir.engel.neden}</p>
            {satir.engel.sayfa ? (
              <Link to={satir.engel.sayfa} className={crm.kayitBaglantisi} onClick={satiriKapat}>
                {t('crm:silme.kaydiAc')}
              </Link>
            ) : null}
          </>
        ) : null}
        {satir?.sil ? (
          <IkincilDugme
            block
            data-ton="tehlike"
            icon={<TrashIcon aria-hidden size="1.25em" />}
            onClick={() => satir.sil && silmeIste(satir.sil)}
          >
            {t('crm:silme.sil')}
          </IkincilDugme>
        ) : null}
      </div>
    </Pencere>
  );
}

/** "Silindi" cümlesi ve "Geri alın" düğmesi. Sayfa kaysa da ekranın üstünde durur. */
function SilmeBildirimi() {
  const { t } = useTranslation();
  const model = useSilmeBildirimi();
  const kutu = useRef<HTMLDivElement>(null);
  const kaydaGiden = useRef<HTMLAnchorElement>(null);
  const gorunur = model.bildirim !== null;
  useUstCubukPayi(kutu, gorunur);
  useEffect(() => {
    if (gorunur) kutu.current?.focus({ preventScroll: true });
  }, [gorunur]);
  // "Geri alın" düğmesi kaybolunca odak sonucun yanındaki bağlantıya geçer. Bağlantı yoksa cümlede kalır.
  useLayoutEffect(() => {
    if (model.geldi) (kaydaGiden.current ?? kutu.current)?.focus({ preventScroll: true });
  }, [model.geldi]);
  if (!model.bildirim) return null;
  return (
    <div
      ref={kutu}
      id={BILDIRIM_KIMLIGI}
      className={stiller.bildirim}
      data-parca="silinen-bildirimi"
      tabIndex={-1}
    >
      <div className={stiller.bildirimIci}>
        <div className={stiller.bildirimMetni}>
          <p role="status" className={crm.cumle}>
            {model.cumle}
          </p>
          {model.hata ? (
            <p role="alert" className={crm.hataSatiri}>
              {model.hata}
            </p>
          ) : null}
        </div>
        <EylemSatiri>
          {model.geriAlinabilir ? (
            <IkincilDugme
              icon={<ArrowCounterClockwiseIcon aria-hidden size="1.25em" />}
              loading={model.bekliyor}
              onClick={model.geriAl}
            >
              {t('crm:silme.geriAl')}
            </IkincilDugme>
          ) : null}
          {model.kayitAdresi ? (
            <Link ref={kaydaGiden} to={model.kayitAdresi} className={crm.kayitBaglantisi}>
              {t('crm:silme.kaydiAc')}
            </Link>
          ) : null}
        </EylemSatiri>
        <IkincilDugme
          yalnizSimge
          className={stiller.kapat}
          aria-label={t('crm:silme.bildirimiKapat')}
          icon={<XIcon aria-hidden size="1.25em" />}
          onClick={() => {
            sayfaBasliginaOdaklan(kutu.current);
            model.kapat();
          }}
        />
      </div>
    </div>
  );
}

/** CRM'in her sayfasında bir kez çizilir. Silme nereden başlarsa başlasın buradan geçer. */
export function SilmeYuzeyi() {
  return (
    <>
      <SilmeBildirimi />
      <SatirPenceresi />
      <SilmePenceresi />
    </>
  );
}
