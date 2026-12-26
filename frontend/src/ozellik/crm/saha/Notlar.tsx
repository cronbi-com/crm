import { Input, type InputRef } from 'antd';
import { useId, useRef, useState, type FormEvent, type PointerEvent } from 'react';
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
import {
  ArrowCounterClockwiseIcon,
  ArrowsClockwiseIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  WarningIcon,
} from '@/tasarim/simge';
import { OnayliSatir } from './SecimSatiri';
import { notSimgesi } from './simgeler';
import stiller from './saha.module.css';

const notYazisi = ({ govde }: SahaIsi): string => (govde.tur === 'not' ? govde.metin : '');

/** Düğmeye basınca odak yazı alanında kalır. Telefonun klavyesi kapanmaz. */
const odagiKoru = (olay: PointerEvent) => olay.preventDefault();

/**
 * Kısa notlar. Hazır cümle işaretlenince not kaydedilir, işaret kalkınca not silinir.
 * "Başka not yazın" yazı alanını açar. Yazılan not Enter ile listeye düşer, "Geri alın" ile silinir. Hızlı kayıt ve aday sayfası aynı parçayı kullanır.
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
  const hazirlar = new Set(hazir.map((h) => h.metin));
  const hazirIsi = (yazi: string) => isler.find((i) => notYazisi(i) === yazi);
  // İşaretli hazır not listede tekrar yazılmaz. Gidemeyen not, nedeni görünsün diye yazılır.
  const yazilanlar = isler
    .filter((i) => i.durum === 'hata' || !hazirlar.has(notYazisi(i)))
    .reverse();
  const [alanIstendi, setAlanIstendi] = useState(false);
  const alanAcik = alanIstendi || hazir.length === 0 || metin !== '' || yazilanlar.length > 0;
  const son = isler.at(-1);

  function yazilaniEkle(olay: FormEvent) {
    olay.preventDefault();
    alan.current?.focus();
    if (!metin.trim()) return;
    ekle(metin);
    metinYaz('');
  }

  function notuSil(kimligi: string) {
    notuGeriAl(kimligi);
    void isleriGonder();
  }

  function geriAl(kimligi: string) {
    notuSil(kimligi);
    // Dokunulan düğme listeyle birlikte gider. Odak kaybolmasın diye listeye taşınır.
    document.getElementById(`${kimlik}-liste`)?.focus();
  }

  function satir(i: SahaIsi) {
    const yazi = notYazisi(i);
    return (
      <div className={stiller.notKaydi} data-durum={i.durum}>
        <span className={stiller.notMetni}>
          {yazi}
          {i.durum === 'hata' ? (
            <span role="alert" className={stiller.hata}>
              <WarningIcon aria-hidden /> <strong>{t('saha:not.gonderilemedi')}</strong>{' '}
              {i.hata?.mesaj}
            </span>
          ) : null}
        </span>
        {i.durum === 'hata' ? (
          <>
            <IkincilDugme
              className={stiller.dugme}
              icon={<ArrowsClockwiseIcon aria-hidden size={20} />}
              onClick={() => yenidenGonder(i.kimlik)}
            >
              {t('saha:not.yenidenGonder')}
            </IkincilDugme>
            <IkincilDugme
              className={stiller.dugme}
              icon={<TrashIcon aria-hidden size={20} />}
              onClick={() => isSil(i.kimlik)}
            >
              {t('saha:not.sil')}
            </IkincilDugme>
          </>
        ) : (
          <IkincilDugme
            className={stiller.dugme}
            aria-label={t('saha:not.geriAlAd', { metin: yazi })}
            icon={<ArrowCounterClockwiseIcon aria-hidden size={20} />}
            onPointerDown={odagiKoru}
            onClick={() => geriAl(i.kimlik)}
          >
            {t('saha:not.geriAl')}
          </IkincilDugme>
        )}
      </div>
    );
  }

  return (
    <>
      {hazir.length > 0 ? (
        <div role="group" aria-labelledby={`${kimlik}-hazir`} className={stiller.dikey}>
          <p id={`${kimlik}-hazir`} className={stiller.yardim}>
            {t('saha:not.hazir')}
          </p>
          {hazir.map((h) => {
            const is = hazirIsi(h.metin);
            return (
              <OnayliSatir
                key={h.kod}
                simge={notSimgesi(h.kod)}
                secili={is !== undefined}
                degisti={(secili) => {
                  if (secili) ekle(h.metin);
                  else if (is) notuSil(is.kimlik);
                }}
              >
                {h.metin}
              </OnayliSatir>
            );
          })}
        </div>
      ) : null}
      <p role="status" className={stiller.ekranDisi}>
        {son ? t('saha:not.eklendi', { metin: notYazisi(son) }) : null}
      </p>
      {alanAcik ? (
        <form className={stiller.notFormu} onSubmit={yazilaniEkle}>
          <label htmlFor={`${kimlik}-not`} className={stiller.etiket}>
            {t('saha:not.etiket')}
          </label>
          <div className={stiller.notSatiri}>
            <Input
              ref={alan}
              id={`${kimlik}-not`}
              autoFocus={alanIstendi}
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
            <IkincilDugme
              htmlType="submit"
              className={stiller.dugme}
              icon={<PlusIcon aria-hidden size={20} />}
              onPointerDown={odagiKoru}
            >
              {t('saha:not.ekle')}
            </IkincilDugme>
          </div>
        </form>
      ) : (
        <IkincilDugme
          block
          className={stiller.dugme}
          icon={<PencilSimpleIcon aria-hidden size={20} />}
          onClick={() => setAlanIstendi(true)}
        >
          {t('saha:not.baska')}
        </IkincilDugme>
      )}
      <ul
        id={`${kimlik}-liste`}
        tabIndex={-1}
        className={stiller.notListesi}
        aria-label={t('saha:not.liste')}
      >
        {yazilanlar.map((i) => (
          <li key={i.kimlik}>{satir(i)}</li>
        ))}
      </ul>
    </>
  );
}
