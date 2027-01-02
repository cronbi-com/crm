import { Checkbox, Input } from 'antd';
import {
  useEffect,
  useId,
  useRef,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { SabitAnaEylem } from '../ortak/altCubuk/AltEylemCubugu';
import { useKisaEkran } from '../ortak/altCubuk/useKisaEkran';
import { KayitDurumu } from '../ortak/KayitDurumu';
import { GunKutusu } from '../ortak/liste/KuralDegeri';
import { Bolum } from '../ortak/parcalar';
import { satiriGoster } from '../ortak/Sayfali';
import type { Aday } from '../sorgular';
import { DurumSecici } from './DurumSecici';
import durumStilleri from './DurumSecici.module.css';
import stiller from './GorusmeSonucu.module.css';
import { HazirGunler } from './HazirGunler';
import {
  GORUSME_SECIMLERI,
  type GorusmeSecimi,
  type GorusmeSonucuModeli,
  type KayitSonucu,
} from './useGorusmeSonucu';

/** Not en çok bu kadar karakter olur. Sunucu da aynı sınırı denetler. */
const NOT_EN_UZUN = 1000;

/** Odak yazı alanında kalır. Telefonda klavye kapanmaz. */
export const odakKalsin = (olay: MouseEvent) => olay.preventDefault();

/** Kayıt sürerken alanlar değişmez. Alan kapatılmaz, yalnız girdi alınmaz. Böylece odak yerinde kalır. */
const girdiyiDurdur = (olay: SyntheticEvent) => {
  olay.preventDefault();
  olay.stopPropagation();
};
const tusuDurdur = (olay: KeyboardEvent) => {
  if (olay.key !== 'Tab') girdiyiDurdur(olay);
};
const KILIT = {
  onMouseDownCapture: girdiyiDurdur,
  onClickCapture: girdiyiDurdur,
  onKeyDownCapture: tusuDurdur,
  onBeforeInputCapture: girdiyiDurdur,
  onPasteCapture: girdiyiDurdur,
};

/**
 * Sonuç alanlarının ortak kabı. Kayıt sürerken girdi almaz. Hata ve geri alınamayan seçimin uyarısı
 * ekranın dışında ya da sabit çubuğun altında kalmaz. Aday sayfasının adımları ve durum penceresi kullanır.
 */
export function SonucKabi({
  model,
  children,
}: {
  model: GorusmeSonucuModeli;
  children: ReactNode;
}) {
  const kap = useRef<HTMLDivElement>(null);
  const kisa = useKisaEkran();
  const hata = model.sonucEksik ?? model.eksik ?? model.kayitDurumu.hata;

  useEffect(() => {
    if (!hata) return;
    const uyari = kap.current?.querySelector<HTMLElement>('[role="alert"]');
    if (uyari) satiriGoster(uyari);
    // Seçim kalkınca basılan düğme de kalkmış olabilir. Odak durumların başına gelir.
    if (document.activeElement === document.body) {
      kap.current?.querySelector<HTMLElement>('[data-durum]')?.focus({ preventScroll: true });
    }
  }, [hata]);

  const secilenKod = model.durum.secilen?.kod;
  useEffect(() => {
    if (!secilenKod) return;
    const bul = (parca: string) =>
      kap.current?.querySelector<HTMLElement>(`[data-parca="${parca}"]`);
    // Kişi seçtiği sonucun ne yapacağını ve takip gününü kaydırmadan okur.
    // Yatay telefonda kaydetme satırı da sayfanın içindedir ve görünür alana gelir.
    const gosterilen = [
      bul('secim-aciklamasi'),
      bul('geri-alinmaz'),
      kisa ? bul('sonuc-eylemleri') : null,
    ];
    for (const parca of gosterilen) if (parca) satiriGoster(parca);
  }, [secilenKod, kisa]);

  return (
    <div
      ref={kap}
      className={durumStilleri.secici}
      aria-busy={model.bekliyor}
      {...(model.bekliyor ? KILIT : {})}
    >
      {children}
    </div>
  );
}

/** Kaydetme düğmeleri. Ana düğme telefonda alt çubuğa taşınır, satırda yalnız ikincil kalır. */
export function SonucEylemleri({
  ana,
  children,
}: {
  ana: { ad: string; bas: () => void; bekliyor?: boolean };
  /** İkincil düğme. */
  children?: ReactNode;
}) {
  return (
    <div data-parca="sonuc-eylemleri">
      <EylemSatiri>
        <SabitAnaEylem>
          <AnaDugme loading={ana.bekliyor ?? false} onMouseDown={odakKalsin} onClick={ana.bas}>
            {ana.ad}
          </AnaDugme>
        </SabitAnaEylem>
        {children}
      </EylemSatiri>
    </div>
  );
}

/** Not, sonraki takip günü, görüşmenin türü ve biten görev. */
export function NotVeTakip({
  model,
  kaydet,
}: {
  model: GorusmeSonucuModeli;
  /** Ctrl ya da Cmd ile Enter bunu çalıştırır. Ana düğmeyle aynı iştir. */
  kaydet: () => void;
}) {
  const { t } = useTranslation();
  const notKimligi = useId();
  const ipucuKimligi = useId();
  const turAdlari: Record<GorusmeSecimi, string> = {
    yok: t('crm:gorusmeSonucu.tur.yok'),
    arama: t('crm:gorusmeSonucu.tur.arama'),
    eposta: t('crm:gorusmeSonucu.tur.eposta'),
    toplanti: t('crm:gorusmeSonucu.tur.toplanti'),
    ziyaret: t('crm:gorusmeSonucu.tur.ziyaret'),
  };

  /** Enter alt satıra geçer. Ctrl ya da Cmd ile Enter kaydeder. */
  function tusaBasildi(olay: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(olay.ctrlKey || olay.metaKey) || olay.nativeEvent.isComposing) return;
    olay.preventDefault();
    kaydet();
  }

  return (
    <>
      <div className={stiller.alan}>
        <label htmlFor={notKimligi} className={stiller.etiket}>
          {t('crm:gorusmeSonucu.not')}
        </label>
        <Input.TextArea
          id={notKimligi}
          value={model.not}
          onChange={(olay) => model.notYaz(olay.target.value)}
          placeholder={t('crm:gorusmeSonucu.notYerTutucu')}
          readOnly={model.bekliyor}
          autoSize={{ minRows: 2, maxRows: 8 }}
          maxLength={NOT_EN_UZUN}
          onPressEnter={tusaBasildi}
          aria-describedby={ipucuKimligi}
        />
        <p id={ipucuKimligi} className={durumStilleri.gizli}>
          {t('crm:gorusmeSonucu.notIpucu')}
        </p>
      </div>
      {model.takipAcik ? (
        <div className={stiller.alan}>
          <span aria-hidden="true" className={stiller.etiket}>
            {t('crm:gorusmeSonucu.takip')}
          </span>
          <div className={stiller.ikili}>
            <HazirGunler
              gunler={model.hazirGunler}
              secili={model.takip}
              sec={model.hazirGunSec}
              bekliyor={model.bekliyor}
            />
            <GunKutusu
              etiket={t('crm:gorusmeSonucu.takip')}
              deger={model.takip}
              onDegis={(gun) => model.takipYaz(gun ?? undefined)}
            />
          </div>
        </div>
      ) : null}
      {/* Kişi daha bir şey seçmediyse bu iki soru sorulmaz. */}
      {model.girisVar ? (
        <MarkaliSecim
          etiket={t('crm:gorusmeSonucu.turEtiketi')}
          value={model.tur}
          options={GORUSME_SECIMLERI.map((tur) => ({ value: tur, label: turAdlari[tur] }))}
          onChange={(deger) => {
            const tur = GORUSME_SECIMLERI.find((x) => x === deger);
            if (tur) model.turSec(tur);
          }}
        />
      ) : null}
      {model.girisVar && model.gorev ? (
        <Checkbox
          className={stiller.gorev}
          checked={model.gorevBitti}
          onChange={(olay) => model.gorevSec(olay.target.checked)}
        >
          {t('crm:gorusmeSonucu.gorev', { gorev: model.gorev.baslik })}
        </Checkbox>
      ) : null}
    </>
  );
}

/**
 * Karttan açılan durum penceresinin içi. Sonuç, not ve takip günü tek ekranda durur ve tek düğmeyle kaydedilir.
 * Aday sayfasında aynı parçalar adımlara ayrılır (`AkisAdimlari.tsx`).
 */
export function GorusmeSonucu({ aday, model }: { aday: Aday; model: GorusmeSonucuModeli }) {
  const { t } = useTranslation();
  const kap = useRef<HTMLDivElement>(null);
  // Durum kaydedilince odak sırası gelen gruba ya da kilit cümlesine geçer.
  const odakla = ({ durumDegisti }: KayitSonucu) => {
    requestAnimationFrame(() => {
      const bul = (secici: string) => kap.current?.querySelector<HTMLElement>(secici);
      if (durumDegisti) (bul('[data-kilitli]') ?? bul('[aria-current="true"]'))?.focus();
      // Basılan düğme kayıttan sonra kalktıysa odak sayfanın başına düşmez.
      else if (document.activeElement === document.body) bul('textarea')?.focus();
    });
  };
  const kaydet = () => model.kaydet(odakla);

  return (
    <Bolum baslik={t('crm:gorusmeSonucu.baslik')}>
      <div ref={kap}>
        <SonucKabi model={model}>
          {/* Durum listesi gelmese de not yazılır. */}
          {model.durum.hazir ? (
            <DurumSecici
              aday={aday}
              model={model.durum}
              bekliyor={model.bekliyor}
              hazirGunler={model.hazirGunler}
            />
          ) : null}
          <NotVeTakip model={model} kaydet={kaydet} />
          {model.girisVar ? (
            <SonucEylemleri
              ana={{ ad: t('crm:gorusmeSonucu.kaydet'), bas: kaydet, bekliyor: model.bekliyor }}
            />
          ) : (
            <EylemSatiri>
              <IkincilDugme onMouseDown={odakKalsin} onClick={kaydet}>
                {t('crm:gorusmeSonucu.kaydet')}
              </IkincilDugme>
            </EylemSatiri>
          )}
          <KayitDurumu
            sonuc={model.kayitDurumu.sonuc}
            hata={model.eksik ?? model.kayitDurumu.hata}
          />
        </SonucKabi>
      </div>
    </Bolum>
  );
}
