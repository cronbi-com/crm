import { Input } from 'antd';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { CaretDownIcon } from '@/tasarim/simge';
import { tarih } from '@/uygulama/bicim';
import type { Not } from '../sorgular';
import { IslemDurumu } from './GorevListesi';
import crm from './crm.module.css';
import { KisiResmi } from './KisiResmi';
import stiller from './NotGunlugu.module.css';
import { kisalt } from './model';
import { silmeIste } from './silme/depo';
import { NotDuzenle } from './silme/NotDuzenle';
import { YaziDugmeleri } from './silme/YaziDugmeleri';
import type { NotIslemi } from './useGorevIslemi';

/** Not en çok bu kadar karakter olur. Sunucu da aynı sınırı denetler. */
const NOT_EN_UZUN = 1000;

/** Önce bu kadar not görünür. Bu kadar kısa not, yazı alanıyla birlikte telefon ekranına sığar. */
const ILK_NOT_SAYISI = 5;

/** Kaydı bitmeyen notun hâli. Cevabı gelmeyen not kaydedilmiş olabilir. */
function bekleyenHali({ hata, cevapsiz }: NotIslemi['bekleyenler'][number]) {
  if (hata === null) return 'crm:notlar.suruyor';
  return cevapsiz ? 'crm:notlar.cevapsiz' : 'crm:notlar.kaydedilemedi';
}

const duzeltKimligi = (kod: string) => `not-duzelt-${kod}`;

export interface NotGunluguOzellikleri {
  /** Backend notları eskiden yeniye verir. */
  notlar: readonly Not[];
  islem: NotIslemi;
  /** Not başka bir alanda yazılıyorsa yanlıştır. Örneğin aday sayfasında görüşme sonucuyla yazılır. */
  yazmaAlani?: boolean;
  /** Kayıtlı notlar başka yerdeyse doğrudur. O zaman yalnız yazı alanı ve sıradaki notlar çizilir. */
  yalnizYazma?: boolean;
}

/** Notun yazıldığı gün. Panel yeni, backend eskiyse `zaman` gelmez. O zaman `tarih` okunur. */
function notunGunu(not: Not): string {
  return ((not.zaman as string | undefined) ?? not.tarih).slice(0, 10);
}

/** Bu cihazın takvimine göre gün, `YYYY-AA-GG`. `geri` kadar gün geriye gider. */
function takvimGunu(geri: number): string {
  const an = new Date();
  an.setDate(an.getDate() - geri);
  const iki = (sayi: number) => String(sayi).padStart(2, '0');
  return `${an.getFullYear()}-${iki(an.getMonth() + 1)}-${iki(an.getDate())}`;
}

/** Yeni not satırı. Solda yazan kişinin resmi, ortada yazı alanı, sağda düğme durur. */
function YeniNot({ islem, sonucGorunur }: { islem: NotIslemi; sonucGorunur: boolean }) {
  const { t } = useTranslation();
  const alanKimligi = useId();
  const ipucuKimligi = useId();

  /** Enter notu kaydeder. Shift ile Enter alt satıra geçer. Böylece art arda not yazmak kolaydır. */
  function tusaBasildi(olay: KeyboardEvent<HTMLTextAreaElement>) {
    if (olay.shiftKey || olay.nativeEvent.isComposing) return;
    olay.preventDefault();
    islem.kaydet();
  }

  return (
    <div className={`${stiller.satir} ${stiller.yeniSatir}`}>
      <span className={stiller.kisi}>
        <KisiResmi ad={islem.ben.ad} resim={islem.ben.resim} />
      </span>
      <div className={stiller.yeni}>
        <label htmlFor={alanKimligi} className={stiller.gizli}>
          {t('crm:notlar.yazEtiketi')}
        </label>
        <Input.TextArea
          id={alanKimligi}
          className={stiller.alan}
          value={islem.taslak}
          onChange={(olay) => islem.taslakDegistir(olay.target.value)}
          onPressEnter={tusaBasildi}
          placeholder={t('crm:notlar.yerTutucu')}
          autoSize={{ minRows: 1, maxRows: 6 }}
          maxLength={NOT_EN_UZUN}
          enterKeyHint="send"
          aria-describedby={ipucuKimligi}
        />
        <p id={ipucuKimligi} className={stiller.gizli}>
          {t('crm:notlar.ipucu')}
        </p>
        <IkincilDugme
          className={stiller.kaydet}
          aria-label={t('crm:notlar.ekle')}
          // Odak yazı alanında kalır. Telefonda klavye kapanmaz ve sıradaki not hemen yazılır.
          onMouseDown={(olay) => olay.preventDefault()}
          onClick={islem.kaydet}
        >
          {t('crm:notlar.kaydet')}
        </IkincilDugme>
        {/* Kaydedilen not hemen altta görünür. Sonuç cümlesini o zaman yalnız ekran okuyucu okur. */}
        <p role="status" className={sonucGorunur ? crm.durumSatiri : stiller.gizli}>
          {islem.sonuc ?? ''}
        </p>
        {islem.hata ? (
          <div className={stiller.hata}>
            <IslemDurumu sonuc={null} hata={islem.hata} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

interface NotSatiriOzellikleri {
  ad: string;
  resim: string | null;
  metin: string;
  /** Adın yanındaki kısa yazı: notun saati ya da "Kaydediliyor". */
  yan: string | null;
  an?: string;
  /** Günün ilk notunda günün adı. Öteki notlarda boştur. */
  gun: string | null;
  /** Notu düzeltme ve silme düğmeleri. Adın satırının sonundadır. */
  yonetim?: ReactNode;
  /** Not düzeltilirken yazısının yerine geçen form. */
  form?: ReactNode;
  /** Kaydedilemeyen notun nedeni ve düğmeleri. */
  children?: ReactNode;
}

/** Tek not. Solda resim, sağda ad ile saat aynı satırda, altında metin durur. */
function NotSatiri({
  ad,
  resim,
  metin,
  yan,
  an,
  gun,
  yonetim,
  form,
  children,
}: NotSatiriOzellikleri) {
  return (
    <li className={stiller.not}>
      {gun ? <p className={stiller.gun}>{gun}</p> : null}
      <div className={stiller.satir}>
        <span className={stiller.kisi}>
          <KisiResmi ad={ad} resim={resim} />
        </span>
        <div className={stiller.govde}>
          <div className={stiller.yazan}>
            <span className={stiller.ad}>{ad}</span>
            {yan && an ? (
              <time dateTime={an} className={stiller.saat}>
                {yan}
              </time>
            ) : null}
            {yan && !an ? <span className={stiller.saat}>{yan}</span> : null}
            {yonetim}
          </div>
          {form ?? <p className={stiller.metin}>{metin}</p>}
          {children}
        </div>
      </div>
    </li>
  );
}

/**
 * Kaydın notları. Bir kayda istenen kadar kısa not eklenir, yorum ekler gibi.
 * Akış yukarıdan aşağıya iner. Yazı alanı en üsttedir, en yeni not hemen altındadır.
 * Resimleri birleştiren çizgi ve gün adları, aşağıya indikçe eskiye gidildiğini gösterir.
 * Satırlar sıkıdır: gün bir kez yazar, saat adın yanındadır. Böylece ekrana çok not sığar.
 * Burası bir sohbet değildir ve yapay zekâ kullanmaz. Notu insan yazar, sunucu saklar.
 * Not düz yazı olarak basılır.
 */
export function NotGunlugu({
  notlar: kayitli,
  islem,
  yazmaAlani = true,
  yalnizYazma = false,
}: NotGunluguOzellikleri) {
  const notlar = yalnizYazma ? [] : kayitli;
  const { t } = useTranslation();
  const listeKimligi = useId();
  const [hepsi, setHepsi] = useState(false);
  const [duzeltilen, setDuzeltilen] = useState<string | null>(null);
  const [duzeltmeSonucu, setDuzeltmeSonucu] = useState<string | null>(null);
  /** Düzeltme bitince odağın döneceği not. Form kapanınca düğmesi yeniden çizilir. */
  const odakDonusu = useRef<string | null>(null);
  useEffect(() => {
    if (duzeltilen !== null || odakDonusu.current === null) return;
    document.getElementById(duzeltKimligi(odakDonusu.current))?.focus();
    odakDonusu.current = null;
  }, [duzeltilen]);
  const yeniden = [...notlar].reverse();
  const gorunen = hepsi ? yeniden : yeniden.slice(0, ILK_NOT_SAYISI);
  // Gönderilen notlar beklemeden listeye iner. Sunucu saklayınca saatleri yazar.
  const bekleyenler = [...islem.bekleyenler].reverse();
  const kalan = notlar.length - ILK_NOT_SAYISI;
  const bugun = takvimGunu(0);
  const dun = takvimGunu(1);

  function gunAdi(gun: string): string {
    if (gun === bugun) return t('crm:notlar.bugun');
    if (gun === dun) return t('crm:notlar.dun');
    return tarih(gun);
  }

  // Yazabilen kullanıcı, düğmesi olmayan notun nedenini okur. Görüşmeyle yazılan notun sürümü yoktur.
  const kapali = islem.yazabilir ? notlar.filter((not) => not.duzenlenebilir === false) : [];
  const baskasininVar = kapali.some((not) => not.surum !== undefined);
  const gorusmeninVar = kapali.some((not) => not.surum === undefined);

  return (
    <div
      className={stiller.kok}
      data-yalniz={(yalnizYazma && bekleyenler.length === 0) || undefined}
    >
      {/* Yazamayan kullanıcı notları yalnız okur. Yazma alanı çizilmez. */}
      {yazmaAlani && islem.yazabilir ? <YeniNot islem={islem} sonucGorunur={yalnizYazma} /> : null}
      {/* Düzeltilen not satırda görünür. Cümle ekran okuyucu içindir. */}
      <p role="status" className={crm.gizli}>
        {duzeltmeSonucu ?? ''}
      </p>
      {baskasininVar || gorusmeninVar ? (
        <p className={crm.ikincilCumle} data-parca="not-nedeni">
          {baskasininVar && gorusmeninVar
            ? t('crm:notlar.neden.ikisi')
            : baskasininVar
              ? t('crm:notlar.neden.baskasi')
              : t('crm:notlar.neden.gorusme')}
        </p>
      ) : null}
      {notlar.length === 0 && bekleyenler.length === 0 ? (
        yalnizYazma ? null : (
          <p className={stiller.bos}>{t('crm:notlar.bos')}</p>
        )
      ) : (
        <ol
          id={listeKimligi}
          className={stiller.liste}
          aria-label={t('crm:notlar.baslik')}
          data-devami={(kalan > 0 && !hepsi) || undefined}
        >
          {bekleyenler.map((not, sira) => (
            <NotSatiri
              key={not.kimlik}
              ad={islem.ben.ad}
              resim={islem.ben.resim}
              metin={not.metin}
              yan={t(bekleyenHali(not))}
              gun={sira === 0 ? t('crm:notlar.bugun') : null}
            >
              {not.hata ? (
                <>
                  <p role="alert" className={stiller.neden}>
                    {not.hata}
                  </p>
                  <EylemSatiri>
                    <IkincilDugme onClick={() => islem.yenidenGonder(not.kimlik)}>
                      {t('crm:notlar.yenidenGonder')}
                    </IkincilDugme>
                    <IkincilDugme onClick={() => islem.sil(not.kimlik)}>
                      {t('crm:notlar.sil')}
                    </IkincilDugme>
                  </EylemSatiri>
                </>
              ) : null}
            </NotSatiri>
          ))}
          {gorunen.map((not, sira) => {
            const gun = notunGunu(not);
            const onceki = gorunen[sira - 1];
            // Bekleyen notlar bugünün adını yazar. Aynı ad ikinci kez yazılmaz.
            const ustGun = onceki ? notunGunu(onceki) : bekleyenler.length > 0 ? bugun : null;
            return (
              <NotSatiri
                key={not.kod}
                ad={not.yazan_adi}
                resim={not.yazan_resmi}
                metin={not.metin}
                yan={(not.zaman as string | undefined)?.slice(11, 16) ?? null}
                an={not.zaman}
                gun={ustGun === gun ? null : gunAdi(gun)}
                form={
                  duzeltilen === not.kod ? (
                    <NotDuzenle
                      not={not}
                      bitti={(kaydedildi) => {
                        odakDonusu.current = not.kod;
                        setDuzeltmeSonucu(kaydedildi ? t('crm:notlar.duzeltildi') : null);
                        setDuzeltilen(null);
                      }}
                    />
                  ) : null
                }
                yonetim={
                  duzeltilen === not.kod ? null : (
                    <YaziDugmeleri
                      duzelt={
                        not.duzenlenebilir
                          ? {
                              ad: t('crm:notlar.duzeltAdi', { metin: kisalt(not.metin) }),
                              kimlik: duzeltKimligi(not.kod),
                              tikla: () => {
                                setDuzeltmeSonucu(null);
                                setDuzeltilen(not.kod);
                              },
                            }
                          : null
                      }
                      sil={
                        islem.silmeAcik && not.silinebilir
                          ? {
                              ad: t('crm:notlar.silAdi', { metin: kisalt(not.metin) }),
                              tikla: () =>
                                silmeIste({
                                  tur: 'notlar',
                                  kod: not.kod,
                                  ad: kisalt(not.metin),
                                  surum: not.surum ?? null,
                                }),
                            }
                          : null
                      }
                    />
                  )
                }
              />
            );
          })}
        </ol>
      )}
      {kalan > 0 ? (
        <IkincilDugme
          className={stiller.devami}
          aria-expanded={hepsi}
          aria-controls={listeKimligi}
          icon={<CaretDownIcon aria-hidden="true" data-acik={hepsi || undefined} />}
          onClick={() => setHepsi(!hepsi)}
        >
          {hepsi ? t('crm:notlar.azalt') : t('crm:notlar.hepsi', { sayi: kalan })}
        </IkincilDugme>
      ) : null}
    </div>
  );
}
