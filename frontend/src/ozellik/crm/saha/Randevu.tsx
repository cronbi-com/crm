import { useTranslation } from 'react-i18next';
import type { Sema } from '@/baglanti/api';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { BaglantiDurumu } from './Cerceve';
import {
  EK_GUN_SAYISI,
  gunKutulari,
  randevuCumlesi,
  saatYaz,
  yakinSaatler,
  type GunKutusu,
} from './gunler';
import type { RandevuSecimiModeli, RandevuSorusu } from './useRandevuSecimi';
import {
  ArrowsClockwiseIcon,
  CalendarBlankIcon,
  CalendarPlusIcon,
  ClockIcon,
  PencilSimpleIcon,
} from '@/tasarim/simge';
import { TekSecim } from './SecimSatiri';
import { randevuSimgesi } from './simgeler';
import stiller from './saha.module.css';

interface Ozellikler {
  model: RandevuSecimiModeli;
  bugun: string;
  turler: readonly Sema<'CrmRandevuTuru'>[];
}

/** Ekranın tek sorusu. Seçim ilerledikçe değişir. */
export function useRandevuSorusu(soru: RandevuSorusu): string {
  const { t } = useTranslation();
  switch (soru) {
    case 'tur':
      return t('saha:randevu.neBaslik');
    case 'gun':
      return t('saha:randevu.gunBaslik');
    case 'saat':
      return t('saha:randevu.saatBaslik');
    case 'onay':
      return t('saha:randevu.onayBaslik');
  }
}

function Saatler({
  baslik,
  liste,
  sec,
}: {
  baslik: string;
  liste: string[];
  sec: (s: string) => void;
}) {
  if (liste.length === 0) return null;
  return (
    <section>
      <h3 className={stiller.simgeli}>
        <ClockIcon aria-hidden size={20} /> {baslik}
      </h3>
      <ul className={stiller.saatler}>
        {liste.map((s) => (
          <li key={s}>
            <IkincilDugme block className={stiller.dugme} onClick={() => sec(s)}>
              {saatYaz(s)}
            </IkincilDugme>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Randevu soruları: iş, gün, boş saat ve onay. Açılan liste, takvim penceresi ve elle saat yoktur. */
export function RandevuSorulari({ model, bugun, turler }: Ozellikler) {
  const { t } = useTranslation();
  const { secim, soru } = model;
  const tur = turler.find((x) => x.kod === secim.tur);
  const gunler = gunKutulari(bugun, model.gunSayisi);

  const gunYaz = (k: GunKutusu): string =>
    k.sira === 0 ? t('saha:randevu.bugun') : k.sira === 1 ? t('saha:randevu.yarin') : k.gun;
  const secilenGun = secim.tarih
    ? gunKutulari(secim.tarih, 1).map((k) => `${k.gun} ${k.gunAdi}`)[0]
    : undefined;

  /** Önceki seçim düğme olarak durur. Dokununca o soruya dönülür. */
  const secilenler = [
    tur && { ad: tur.ad, don: () => model.sec({}) },
    secilenGun && { ad: secilenGun, don: () => model.sec({ tur: secim.tur }) },
    secim.saat && {
      ad: saatYaz(secim.saat),
      don: () => model.sec({ tur: secim.tur, tarih: secim.tarih }),
    },
  ].filter((x) => Boolean(x)) as { ad: string; don: () => void }[];

  function saatSec(saat: string) {
    model.sec({ ...secim, saat });
  }

  function saatSorusu() {
    if (!model.kayitVar) return <p className={stiller.vurgu}>{t('saha:randevu.kayitBekliyor')}</p>;
    if (model.cevrimdisi) return <p className={stiller.vurgu}>{t('saha:randevu.cevrimdisi')}</p>;
    if (model.saatHatasi)
      return (
        <div role="alert" className={stiller.dikey}>
          <p className={stiller.hata}>{t('saha:randevu.saatHatasi')}</p>
          <IkincilDugme
            block
            className={stiller.dugme}
            icon={<ArrowsClockwiseIcon aria-hidden size={20} />}
            onClick={model.saatHatasi}
          >
            {t('saha:randevu.tekrar')}
          </IkincilDugme>
        </div>
      );
    if (!model.saatler)
      return <p className={stiller.yardim}>{t('saha:randevu.saatlerYukleniyor')}</p>;
    if (model.saatler.length === 0)
      return (
        <div className={stiller.dikey}>
          <p className={stiller.vurgu}>{t('saha:randevu.yok')}</p>
          <IkincilDugme
            block
            className={stiller.dugme}
            icon={<CalendarPlusIcon aria-hidden size={20} />}
            onClick={() => model.sec({ tur: secim.tur })}
          >
            {t('saha:randevu.baskaGun')}
          </IkincilDugme>
        </div>
      );
    const yakin = model.dolanSaat ? yakinSaatler(model.saatler, model.dolanSaat) : [];
    const kalan = model.saatler.filter((s) => !yakin.includes(s));
    return (
      <>
        <Saatler baslik={t('saha:randevu.enYakin')} liste={yakin} sec={saatSec} />
        <Saatler
          baslik={t('saha:randevu.once')}
          liste={kalan.filter((s) => s < '12:00')}
          sec={saatSec}
        />
        <Saatler
          baslik={t('saha:randevu.sonra')}
          liste={kalan.filter((s) => s >= '12:00')}
          sec={saatSec}
        />
      </>
    );
  }

  return (
    <div className={stiller.alanlar} data-soru={soru}>
      {secilenler.length > 0 ? (
        <ul className={stiller.secilenler} aria-label={t('saha:randevu.secilenler')}>
          {secilenler.map((s) => (
            <li key={s.ad}>
              <IkincilDugme
                className={stiller.dugme}
                icon={<PencilSimpleIcon aria-hidden size={20} />}
                aria-label={t('saha:randevu.degistir', { secim: s.ad })}
                onClick={s.don}
              >
                {s.ad}
              </IkincilDugme>
            </li>
          ))}
        </ul>
      ) : null}

      <div role="alert" className={stiller.dikey}>
        {model.dolanSaat ? (
          <p className={stiller.hata}>
            {t('saha:randevu.doldu', { saat: saatYaz(model.dolanSaat) })}
          </p>
        ) : null}
        {model.hata ? <p className={stiller.hata}>{model.hata}</p> : null}
      </div>

      {soru === 'tur' ? (
        <TekSecim
          etiket={t('saha:randevu.neBaslik')}
          secenekler={turler.map((x) => ({ ...x, simge: randevuSimgesi(x) }))}
          secili={secim.tur}
          sec={(kod) => model.sec({ tur: kod })}
        />
      ) : null}

      {soru === 'gun' ? (
        <>
          <TekSecim
            etiket={t('saha:randevu.gunBaslik')}
            secenekler={gunler.map((k) => ({
              kod: k.tarih,
              simge: CalendarBlankIcon,
              ad: (
                <>
                  <strong>{gunYaz(k)}</strong> {k.sira < 2 ? k.gun : k.gunAdi}
                </>
              ),
            }))}
            secili={secim.tarih}
            sec={(tarih) => model.sec({ ...secim, tarih })}
          />
          <IkincilDugme
            block
            className={stiller.dugme}
            icon={<CalendarPlusIcon aria-hidden size={20} />}
            onClick={() => model.gunEkle(EK_GUN_SAYISI)}
          >
            {t('saha:randevu.baskaGun')}
          </IkincilDugme>
        </>
      ) : null}

      {soru === 'saat' ? <div className={stiller.alanlar}>{saatSorusu()}</div> : null}

      {soru === 'onay' && secim.tarih && secim.saat && tur ? (
        <>
          <p className={stiller.onayCumlesi} data-alan="randevu-cumlesi">
            {randevuCumlesi(secim.tarih, secim.saat, tur.is)}
          </p>
          <BaglantiDurumu bekleyen={model.kaydediliyor} />
        </>
      ) : null}
    </div>
  );
}
