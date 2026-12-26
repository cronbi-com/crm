import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { ArrowRightIcon, ImagesIcon, UserPlusIcon } from '@/tasarim/simge';
import { FotografSecici } from '../ortak/kartvizit/FotografSecici';
import { AltAlan, Govde } from './Cerceve';
import { EN_COK_KISI, kartliMi, kisiAdi, okunuyorMu, yuzleri } from './kartlar';
import { CekimIletileri, KartYuzleri } from './KartYuzleri';
import type { HizliKayitModeli } from './useHizliKayit';
import stiller from './kartlar.module.css';
import saha from './saha.module.css';

/** Kartların okunma durumu tek cümledir. Kişi beklemez. */
export function OkumaCumlesi({ model, form = false }: { model: HizliKayitModeli; form?: boolean }) {
  const { t } = useTranslation();
  const { kisiler } = model.taslak;
  const tumu = kisiler.flatMap(yuzleri);
  const biri = (okuma: string) => tumu.some((y) => y.okuma === okuma);
  function cumle(): string | null {
    if (biri('cevrimdisi')) return t('saha:kartlar.cevrimdisi');
    if (kisiler.some(okunuyorMu))
      return t(form ? 'saha:kartlar.okunuyorForm' : 'saha:kartlar.okunuyor');
    return biri('kapali') ? t('saha:kartlar.kapali') : null;
  }
  return (
    <p role="status" className={saha.yardim} data-alan="okuma">
      {cumle()}
    </p>
  );
}

/** Çekilen kartlar. En yeni kart üsttedir. Her kartta ön ve arka yüzün yeri vardır. */
export function CekilenKartlar({ model }: { model: HizliKayitModeli }) {
  const { t } = useTranslation();
  const { cekim } = model;
  const kartlar = model.taslak.kisiler
    .map((kisi, sira) => ({ kisi, no: sira + 1 }))
    .filter(({ kisi }) => kartliMi(kisi));
  const [ilk] = kartlar;
  const tek = kartlar.length === 1;
  const dolu = model.taslak.kisiler.length >= EN_COK_KISI;
  const baslik =
    tek && !ilk?.kisi.yuzler.arka
      ? t('saha:kartlar.arkaDoluMu')
      : t('saha:kartlar.cektiniz', { sayi: kartlar.length });

  return (
    <div className={saha.adim}>
      <Govde baslik={baslik}>
        <CekimIletileri model={model} />
        <OkumaCumlesi model={model} />
        {kartlar.toReversed().map(({ kisi, no }) => (
          <section key={kisi.kimlik} className={stiller.bolum} data-kisi={kisi.kimlik}>
            {tek ? null : (
              <h3 className={stiller.bolumAdi}>
                {kisiAdi(kisi)
                  ? t('saha:kartlar.kartAdi', { no, ad: kisiAdi(kisi) })
                  : t('saha:kartlar.kart', { no })}
              </h3>
            )}
            <KartYuzleri model={model} kisi={kisi} no={no} />
          </section>
        ))}
        {dolu ? (
          <p className={saha.yardim}>{t('saha:kartlar.enCok')}</p>
        ) : (
          <FotografSecici
            coklu
            className={saha.dugme}
            icon={<ImagesIcon aria-hidden size={20} />}
            bekliyor={cekim.bekliyor}
            secildi={(dosyalar) => void cekim.kartEkle(dosyalar)}
          >
            {t('saha:kartlar.telefondanSecin')}
          </FotografSecici>
        )}
      </Govde>
      <AltAlan>
        {dolu ? null : (
          <FotografSecici
            kamera
            className={saha.dugme}
            icon={<UserPlusIcon aria-hidden size={20} />}
            bekliyor={cekim.bekliyor}
            secildi={(dosyalar) => void cekim.kartEkle(dosyalar)}
          >
            {t('saha:kartlar.ekleyin')}
          </FotografSecici>
        )}
        <AnaDugme
          block
          className={saha.dugme}
          icon={<ArrowRightIcon aria-hidden size={20} />}
          onClick={() => model.gec('kartvizit')}
        >
          {t('saha:kartlar.kontrolEdin')}
        </AnaDugme>
      </AltAlan>
    </div>
  );
}
