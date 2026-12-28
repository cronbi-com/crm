import { Checkbox, Input } from 'antd';
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { MarkaliSecim } from '@/katalog/MarkaliSecim';
import { IslemDurumu } from '../ortak/GorevListesi';
import { GunKutusu } from '../ortak/liste/KuralDegeri';
import { Bolum } from '../ortak/parcalar';
import type { NotIslemi } from '../ortak/useGorevIslemi';
import type { Aday, Gorev, TakipOnerileri } from '../sorgular';
import { DurumSecici } from './DurumSecici';
import durumStilleri from './DurumSecici.module.css';
import stiller from './GorusmeSonucu.module.css';
import { GORUSME_SECIMLERI, useGorusmeSonucu, type GorusmeSecimi } from './useGorusmeSonucu';

/** Not en çok bu kadar karakter olur. Sunucu da aynı sınırı denetler. */
const NOT_EN_UZUN = 1000;

/**
 * Görüşmenin sonucu, notu ve sonraki takip günü. Üçü tek düğmeyle kaydedilir.
 * Sıra işin sırasıdır: önce sonuç, sonra not, sonra takip günü, en son sıradaki aday.
 * Hiçbiri tek başına zorunlu değildir. Temsilci görüşürken yalnız not da yazar.
 */
export function GorusmeSonucu({
  aday,
  personel,
  gorevler,
  notIslemi,
  takipOnerileri,
  siradakineGec,
  children,
}: {
  aday: Aday;
  personel: boolean;
  gorevler: readonly Gorev[];
  notIslemi: NotIslemi;
  /** Durum seçilince hazır gelen günler. */
  takipOnerileri: TakipOnerileri | null;
  /** Listede sıradaki aday varsa kayıttan sonra oraya gider. */
  siradakineGec: (() => void) | null;
  /** Yazılmış notlar. Yazı alanının hemen altında durur. Yeni not orada görünür. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const model = useGorusmeSonucu(aday, personel, gorevler, notIslemi, takipOnerileri);
  const kap = useRef<HTMLDivElement>(null);
  const notKimligi = useId();
  const ipucuKimligi = useId();
  const turAdlari: Record<GorusmeSecimi, string> = {
    yok: t('crm:gorusmeSonucu.tur.yok'),
    arama: t('crm:gorusmeSonucu.tur.arama'),
    eposta: t('crm:gorusmeSonucu.tur.eposta'),
    toplanti: t('crm:gorusmeSonucu.tur.toplanti'),
    ziyaret: t('crm:gorusmeSonucu.tur.ziyaret'),
  };
  // Durum kaydedilince odak sırası gelen gruba ya da kilit cümlesine geçer.
  const odakla = (durumDegisti: boolean) => {
    if (!durumDegisti) return;
    requestAnimationFrame(() => {
      const bul = (secici: string) => kap.current?.querySelector<HTMLElement>(secici);
      (bul('[data-kilitli]') ?? bul('[aria-current="step"]'))?.focus();
    });
  };

  /** Enter kaydeder. Shift ile Enter alt satıra geçer. Böylece art arda not yazmak kolaydır. */
  function tusaBasildi(olay: KeyboardEvent<HTMLTextAreaElement>) {
    if (olay.shiftKey || olay.nativeEvent.isComposing) return;
    olay.preventDefault();
    model.kaydet(odakla);
  }

  return (
    <Bolum baslik={t('crm:gorusmeSonucu.baslik')}>
      <div ref={kap} className={durumStilleri.secici}>
        {/* Durum listesi gelmese de not yazılır. */}
        {model.durum.hazir ? (
          <DurumSecici aday={aday} model={model.durum} bekliyor={model.bekliyor} />
        ) : null}
        <div className={stiller.alan}>
          <label htmlFor={notKimligi} className={stiller.etiket}>
            {t('crm:gorusmeSonucu.not')}
          </label>
          <Input.TextArea
            id={notKimligi}
            value={model.not}
            onChange={(olay) => model.notYaz(olay.target.value)}
            placeholder={t('crm:gorusmeSonucu.notYerTutucu')}
            autoSize={{ minRows: 2, maxRows: 8 }}
            maxLength={NOT_EN_UZUN}
            onPressEnter={tusaBasildi}
            enterKeyHint="send"
            aria-describedby={ipucuKimligi}
          />
          <p id={ipucuKimligi} className={durumStilleri.gizli}>
            {t('crm:notlar.ipucu')}
          </p>
        </div>
        {children}
        <div className={stiller.ikili}>
          {model.takipAcik ? (
            <div className={stiller.alan}>
              <span aria-hidden="true" className={stiller.etiket}>
                {t('crm:gorusmeSonucu.takip')}
              </span>
              <GunKutusu
                etiket={t('crm:gorusmeSonucu.takip')}
                deger={model.takip}
                onDegis={(gun) => model.takipYaz(gun ?? undefined)}
              />
            </div>
          ) : null}
          <MarkaliSecim
            etiket={t('crm:gorusmeSonucu.turEtiketi')}
            value={model.tur}
            options={GORUSME_SECIMLERI.map((tur) => ({ value: tur, label: turAdlari[tur] }))}
            onChange={(deger) => {
              const tur = GORUSME_SECIMLERI.find((x) => x === deger);
              if (tur) model.turSec(tur);
            }}
          />
        </div>
        {model.gorev ? (
          <Checkbox
            className={stiller.gorev}
            checked={model.gorevBitti}
            onChange={(olay) => model.gorevSec(olay.target.checked)}
          >
            {t('crm:gorusmeSonucu.gorev', { gorev: model.gorev.baslik })}
          </Checkbox>
        ) : null}
        <EylemSatiri>
          <IkincilDugme
            loading={model.bekliyor}
            // Odak yazı alanında kalır. Telefonda klavye kapanmaz ve sıradaki not hemen yazılır.
            onMouseDown={(olay) => olay.preventDefault()}
            onClick={() => model.kaydet(odakla)}
          >
            {t('crm:gorusmeSonucu.kaydet')}
          </IkincilDugme>
          {siradakineGec ? (
            <IkincilDugme
              disabled={model.bekliyor}
              onClick={() => model.kaydet(siradakineGec, true)}
            >
              {t('crm:gorusmeSonucu.kaydetVeGec')}
            </IkincilDugme>
          ) : null}
        </EylemSatiri>
        <IslemDurumu sonuc={model.sonuc} hata={model.hata} />
      </div>
    </Bolum>
  );
}
