/** Adımların ortak parçaları. Kaydın türünü bilmezler. Metni ve veriyi sayfa verir. */
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { ClockIcon } from '@/tasarim/simge';
import { tarih } from '@/uygulama/bicim';
import type { Gorev, Not } from '../../sorgular';
import { SabitAnaEylem } from '../altCubuk/AltEylemCubugu';
import crm from '../crm.module.css';
import { isZamaniCumlesi, kisalt } from '../model';
import { Bilgiler, Bolum, IsBilgisi, type IsBilgisiOzellikleri } from '../parcalar';
import stiller from './AdimParcalari.module.css';

/** Yan bilgideki notun en uzun hâli ve not sayısı. Hepsi "Notlar" satırındadır. */
const NOT_ONIZLEME = 120;
const YAN_NOT_SAYISI = 3;

const sade = (ad: string) => ad.trim().replace(/\.$/, '').toLocaleLowerCase('tr');

/** İki yazı aynı şeyi mi söylüyor? Büyük harf ve sondaki nokta fark sayılmaz. */
export const ayniSoz = (bir: string | null, iki: string | null) =>
  bir !== null && iki !== null && sade(bir) === sade(iki);

/** Bu kayıtla iş bitince gidilen yer: sıradaki kayıt ya da liste. */
export interface Bitis {
  ad: string;
  git: () => void;
}

export function BitisDugmesi({ bitis }: { bitis: Bitis }) {
  return (
    <SabitAnaEylem>
      <AnaDugme onClick={bitis.git}>{bitis.ad}</AnaDugme>
    </SabitAnaEylem>
  );
}

/** Sıradaki iş ve günü. İşin adı başlıkta yazıyorsa yalnız günü yazar. */
export function SiradakiIs({
  is,
  zaman,
  gun,
  baslikta,
}: IsBilgisiOzellikleri & { baslikta?: boolean }) {
  const { t } = useTranslation();
  const gecikti = zaman === 'gecikti';
  return (
    <div className={stiller.neden} data-gecikti={gecikti || undefined}>
      <ClockIcon aria-hidden size="1.5em" />
      {baslikta ? (
        <p className={gecikti ? crm.gorevGecikti : undefined}>{isZamaniCumlesi(t, zaman, gun)}</p>
      ) : (
        <IsBilgisi is={is} zaman={zaman} gun={gun} />
      )}
    </div>
  );
}

/** Kısa bilgiler: etiket ve değer. Değeri olmayan satır çizilmez. */
export function KisaBilgiler({
  bilgiler,
  parca,
}: {
  bilgiler: readonly { etiket: string; deger: ReactNode }[];
  parca?: string;
}) {
  const dolu = bilgiler.filter((b) => b.deger);
  if (dolu.length === 0) return null;
  return (
    <dl className={`${stiller.son} ${stiller.ayrinti}`} data-parca={parca}>
      {dolu.map((b) => (
        <div key={b.etiket}>
          <dt>{b.etiket}</dt>
          <dd>{b.deger}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Yan bilgide kaydın kısa bilgileri. Hiç bilgi yoksa tek cümle yazar, sütun boş kalmaz. */
export function KisaBilgilerYani({
  baslik,
  bilgiler,
  bos,
}: {
  baslik: string;
  bilgiler: readonly { etiket: string; deger: ReactNode }[];
  bos: string;
}) {
  const dolu = bilgiler.filter((b) => b.deger);
  return (
    <Bolum baslik={baslik}>
      {dolu.length > 0 ? <Bilgiler bilgiler={dolu} /> : <p className={crm.cumle}>{bos}</p>}
    </Bolum>
  );
}

/** Yan bilgide son notlar. Yalnız okunur, yeni not üsttedir. */
export function SonNotlarYani({ notlar }: { notlar: readonly Not[] }) {
  const { t } = useTranslation();
  if (notlar.length === 0) return null;
  return (
    <Bolum baslik={t('crm:akis.sonNotlar')}>
      <ul className={stiller.olaylar}>
        {notlar
          .slice(-YAN_NOT_SAYISI)
          .reverse()
          .map((not) => (
            <li key={not.kod}>
              <span className={crm.cumle}>{kisalt(not.metin, NOT_ONIZLEME)}</span>
              <span className={crm.ikincilCumle}>
                {t('crm:akis.notuYazan', { ad: not.yazan_adi, tarih: tarih(not.tarih) })}
              </span>
            </li>
          ))}
      </ul>
    </Bolum>
  );
}

/** Yan bilgide açık görevlerin adı ve günü. Görev işlemleri "Görevler" satırındadır. */
export function AcikGorevlerYani({ gorevler }: { gorevler: readonly Gorev[] }) {
  const { t } = useTranslation();
  const acik = gorevler.filter((g) => g.durum === 'acik');
  if (acik.length === 0) return null;
  return (
    <Bolum baslik={t('crm:akis.acikGorevler')}>
      <ul className={stiller.olaylar}>
        {acik.map((g) => (
          <li key={g.kod}>
            <span className={crm.cumle}>{g.baslik}</span>
            <span className={g.zaman === 'gecikti' ? crm.gorevGecikti : crm.ikincilCumle}>
              {isZamaniCumlesi(t, g.zaman, g.bitis_tarihi)}
            </span>
          </li>
        ))}
      </ul>
    </Bolum>
  );
}

/** Kişinin yazdığı ama kaydetmediği iş. Cümle ne yapılacağını da söyler. */
export function KaydedilmediUyarisi({
  children,
  eylem,
}: {
  children: string;
  /** Kaydetme düğmesi. Adımın ana düğmesi kaydetmiyorsa verilir. */
  eylem?: ReactNode;
}) {
  return (
    <div data-parca="kaydedilmedi">
      <UyariKutusu yuzey="yok" eylem={eylem}>
        {children}
      </UyariKutusu>
    </div>
  );
}
