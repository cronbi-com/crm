import { Input } from 'antd';
import { useId, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { tarih } from '@/uygulama/bicim';
import type { Not } from '../sorgular';
import { IslemDurumu } from './GorevListesi';
import stiller from './NotGunlugu.module.css';
import type { NotIslemi } from './useGorevIslemi';

/** Not en çok bu kadar karakter olur. Sunucu da aynı sınırı denetler. */
const NOT_EN_UZUN = 1000;

/** Adın baş harfleri: ilk ve son kelimenin ilk harfi. Örnek: "Seda Özdemir" için "SÖ". */
export function basHarfler(ad: string): string {
  const kelimeler = ad.trim().split(/\s+/).filter(Boolean);
  if (kelimeler.length === 0) return '';
  const ilk = kelimeler[0];
  const son = kelimeler.length > 1 ? kelimeler[kelimeler.length - 1] : '';
  return [ilk, son]
    .map((kelime) => Array.from(kelime)[0] ?? '')
    .join('')
    .toLocaleUpperCase('tr');
}

export interface NotGunluguOzellikleri {
  notlar: readonly Not[];
  islem: NotIslemi;
}

/**
 * Kaydın not günlüğü. Bir kayda istenen kadar kısa not eklenir, yorum ekler gibi.
 * Her not ayrı bir liste öğesidir ve notu yazan kişinin adı her notta açıkça yazar.
 * Burası bir sohbet değildir ve yapay zekâ kullanmaz. Notu insan yazar, sunucu saklar.
 * Not düz yazı olarak basılır.
 */
export function NotGunlugu({ notlar, islem }: NotGunluguOzellikleri) {
  const { t } = useTranslation();
  const alanKimligi = useId();
  const ipucuKimligi = useId();

  /** Enter notu ekler. Shift ile Enter alt satıra geçer. Böylece art arda not yazmak kolaydır. */
  function tusaBasildi(olay: KeyboardEvent<HTMLTextAreaElement>) {
    if (olay.shiftKey || olay.nativeEvent.isComposing) return;
    olay.preventDefault();
    islem.kaydet();
  }

  return (
    <div className={stiller.kok}>
      {notlar.length === 0 ? (
        <p className={stiller.sayi}>{t('crm:notlar.bos')}</p>
      ) : (
        <>
          <p className={stiller.sayi}>{t('crm:notlar.sayi', { sayi: notlar.length })}</p>
          {/* Günlük canlı bölgedir: yeni not eklenince ekran okuyucu notu duyar. */}
          <div role="log" aria-label={t('crm:notlar.gunluk')}>
            <ol className={stiller.liste} aria-label={t('crm:notlar.baslik')}>
              {notlar.map((not) => (
                <li key={not.kod} className={stiller.not}>
                  <span className={stiller.harfler} aria-hidden="true">
                    {basHarfler(not.yazan_adi)}
                  </span>
                  <div className={stiller.govde}>
                    <p className={stiller.yazan}>
                      <span className={stiller.ad}>{not.yazan_adi}</span>
                      {not.siz ? (
                        <span className={stiller.sizin}>{t('crm:notlar.sizin')}</span>
                      ) : null}
                    </p>
                    <p className={stiller.metin}>{not.metin}</p>
                    <p className={stiller.tarih}>
                      {t('crm:notlar.tarih', { tarih: tarih(not.tarih) })}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </>
      )}
      {/* Yazamayan kullanıcı notları yalnız okur. Yazma alanı çizilmez. */}
      {islem.yazabilir ? (
        <div className={stiller.yeni}>
          <label htmlFor={alanKimligi} className={stiller.etiket}>
            {t('crm:notlar.yazEtiketi')}
          </label>
          <Input.TextArea
            id={alanKimligi}
            className={stiller.alan}
            value={islem.taslak}
            onChange={(olay) => islem.taslakDegistir(olay.target.value)}
            onPressEnter={tusaBasildi}
            readOnly={islem.kaydediyor}
            placeholder={t('crm:notlar.yerTutucu')}
            autoSize={{ minRows: 2, maxRows: 6 }}
            maxLength={NOT_EN_UZUN}
            enterKeyHint="send"
            aria-describedby={ipucuKimligi}
          />
          <p id={ipucuKimligi} className={stiller.ipucu}>
            {t('crm:notlar.ipucu')}
          </p>
          <div className={stiller.eylem}>
            <IkincilDugme loading={islem.kaydediyor} onClick={islem.kaydet}>
              {t('crm:notlar.ekle')}
            </IkincilDugme>
          </div>
          <IslemDurumu sonuc={islem.sonuc} hata={islem.hata} />
        </div>
      ) : null}
    </div>
  );
}
