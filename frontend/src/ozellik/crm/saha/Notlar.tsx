import { CheckOutlined } from '@ant-design/icons';
import { Input, type InputRef } from 'antd';
import { useId, useRef, type FormEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  isleriGonder,
  isSil,
  notuGeriAl,
  useSaha,
  yenidenGonder,
  type SahaIsi,
} from '@/baglanti/saha';
import type { Sema } from '@/baglanti/api';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import stiller from './saha.module.css';

const notYazisi = ({ govde }: SahaIsi): string => (govde.tur === 'not' ? govde.metin : '');

/** Düğmeye basınca odak yazı alanında kalır. Telefonun klavyesi kapanmaz. */
const odagiKoru = (olay: PointerEvent) => olay.preventDefault();

/**
 * Kısa notlar: hazır cümleler tek dokunuşla eklenir, yazılan not Enter ile listeye düşer.
 * Yanlış not "Geri alın" ile silinir. Hızlı kayıt ve aday sayfası aynı parçayı kullanır.
 */
export function Notlar({
  musteri,
  hazir,
  metin,
  metinYaz,
  ekle,
}: {
  musteri: string;
  hazir: readonly Sema<'CrmHazirNot'>[];
  metin: string;
  metinYaz: (metin: string) => void;
  ekle: (metin: string) => void;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const alan = useRef<InputRef>(null);
  const isler = useSaha().isler.filter(
    (i) => i.musteri === musteri && i.govde.tur === 'not' && !i.silinecek,
  );
  const yeniler = [...isler].reverse();

  function yazilaniEkle(olay: FormEvent) {
    olay.preventDefault();
    alan.current?.focus();
    if (!metin.trim()) return;
    ekle(metin);
    metinYaz('');
  }

  function geriAl(kimligi: string) {
    notuGeriAl(kimligi);
    void isleriGonder();
    // Dokunulan düğme listeyle birlikte gider. Odak kaybolmasın diye listeye taşınır.
    document.getElementById(`${kimlik}-son`)?.focus();
  }

  function satir(i: SahaIsi) {
    const yazi = notYazisi(i);
    return (
      <div className={stiller.notKaydi} data-durum={i.durum}>
        <span className={stiller.notMetni}>
          {yazi}
          {i.durum === 'hata' ? (
            <span role="alert" className={stiller.hata}>
              {i.hata?.mesaj}
            </span>
          ) : null}
        </span>
        {i.durum === 'hata' ? (
          <>
            <button
              type="button"
              className={stiller.yaziDugme}
              onClick={() => yenidenGonder(i.kimlik)}
            >
              {t('saha:not.yenidenGonder')}
            </button>
            <button type="button" className={stiller.yaziDugme} onClick={() => isSil(i.kimlik)}>
              {t('saha:not.sil')}
            </button>
          </>
        ) : (
          <button
            type="button"
            className={stiller.yaziDugme}
            aria-label={t('saha:not.geriAlAd', { metin: yazi })}
            onPointerDown={odagiKoru}
            onClick={() => geriAl(i.kimlik)}
          >
            {t('saha:not.geriAl')}
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <form className={stiller.notFormu} onSubmit={yazilaniEkle}>
        <label htmlFor={`${kimlik}-not`} className={stiller.etiket}>
          {t('saha:not.etiket')}
        </label>
        <div className={stiller.notSatiri}>
          <Input
            ref={alan}
            id={`${kimlik}-not`}
            size="large"
            className={stiller.alan}
            value={metin}
            maxLength={500}
            autoComplete="off"
            autoCapitalize="sentences"
            enterKeyHint="send"
            placeholder={t('saha:not.yerTutucu')}
            onChange={(olay) => metinYaz(olay.target.value)}
          />
          <IkincilDugme htmlType="submit" className={stiller.dugme} onPointerDown={odagiKoru}>
            {t('saha:not.ekle')}
          </IkincilDugme>
        </div>
      </form>
      {/* Son not alanın hemen altındadır. Yeri hep durur, bu yüzden hazır notlar kaymaz. */}
      <div id={`${kimlik}-son`} tabIndex={-1} className={stiller.sonNot} data-alan="son-not">
        <p role="status" className={stiller.ekranDisi}>
          {yeniler[0] ? t('saha:not.eklendi', { metin: notYazisi(yeniler[0]) }) : null}
        </p>
        {yeniler[0] ? satir(yeniler[0]) : null}
      </div>
      {hazir.length > 0 ? (
        <section aria-labelledby={`${kimlik}-hazir`}>
          <h3 id={`${kimlik}-hazir`} className={stiller.etiket}>
            {t('saha:not.hazir')}
          </h3>
          <ul className={stiller.hazirNotlar}>
            {hazir.map((h) => {
              const eklendi = isler.some((i) => notYazisi(i) === h.metin);
              return (
                <li key={h.kod}>
                  <button
                    type="button"
                    className={stiller.hazirNot}
                    aria-pressed={eklendi}
                    onPointerDown={odagiKoru}
                    // Çift dokunuş aynı notu ikinci kez eklemez. Yanlış not "Geri alın" ile silinir.
                    onClick={() => (eklendi ? undefined : ekle(h.metin))}
                  >
                    {eklendi ? <CheckOutlined aria-hidden /> : null} {h.metin}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
      {yeniler.length > 1 ? (
        <section aria-labelledby={`${kimlik}-onceki`}>
          <h3 id={`${kimlik}-onceki`} className={stiller.etiket}>
            {t('saha:not.liste')}
          </h3>
          <ul className={stiller.notListesi}>
            {yeniler.slice(1).map((i) => (
              <li key={i.kimlik}>{satir(i)}</li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
