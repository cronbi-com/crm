import { Popover } from 'antd';
import { type FormEvent, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EN_COK_KURAL,
  kosulUzunMu,
  type ListeAlani,
  type ListeKurali,
} from '@/baglanti/api/crmListeIslemleri';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { FunnelIcon, SlidersHorizontalIcon } from '@/tasarim/simge';
import { AlanSecenekleri } from './AlanSecenekleri';
import { kosullardaMi, type AlanKurali } from './alanSecimi';
import { bolgeyiDaralt } from './bolgeSecimi';
import { kuralHatasi } from './cumleler';
import { OzetHatasi } from './FiltreDurumlari';
import { FILTRE_DUGMESI } from './EtkinFiltreler';
import { GosterDugmesi } from './FiltrePenceresi';
import { alanFiltrede, kuralSayisi, sutunDurumu, sutunKuraliniYaz } from './kosul';
import stiller from './liste.module.css';
import { alanKosulunuYaz, kuralaCevir } from './taslak';
import type { ListeDenetimi } from './useListeDenetimi';
import { useListeOzeti } from './useListeOzeti';

/**
 * Sütun başlığındaki filtre düğmesi. Basınca o sütunun gerçek verisi açılır.
 * Sütunda filtre varsa simge doludur ve düğmenin adı bunu söyler.
 * Sütunun koşulu hazır seçimlerle gösterilemiyorsa düğme ayrıntılı filtreyi açar.
 */
export function SutunSuzgeci({ denetim, alan }: { denetim: ListeDenetimi; alan: ListeAlani }) {
  const { t } = useTranslation();
  const durum = sutunDurumu(denetim.kosul, alan.alan);
  const kayitli = durum.tur === 'tek' ? durum.kural : null;
  const tur =
    alan.alan === 'telefon' ? denetim.alanlar.find((a) => a.alan === 'telefon_turu') : undefined;
  const turDurumu = tur && sutunDurumu(denetim.kosul, tur.alan);
  const turKaydi = turDurumu?.tur === 'tek' ? turDurumu.kural : null;
  const [turTaslagi, setTurTaslagi] = useState<AlanKurali | null>(null);
  const [acik, setAcik] = useState(false);
  const [taslak, setTaslak] = useState<AlanKurali | null>(null);
  const [denendi, setDenendi] = useState(false);
  const [uzun, setUzun] = useState(false);
  const hataKimligi = useId();
  const dugme = useRef<HTMLButtonElement>(null);
  // Filtreye uyan kayıt yoksa tablo kalkar. Odak bu düğmedeyse filtre düğmesine geçer.
  useLayoutEffect(() => {
    const bu = dugme.current;
    return () => {
      if (bu && document.activeElement === bu) document.getElementById(FILTRE_DUGMESI)?.focus();
    };
  }, []);
  const form = useRef<HTMLFormElement>(null);
  const baslikKimligi = useId();
  const etkin =
    alanFiltrede(denetim.kosul, alan.alan) || Boolean(tur && alanFiltrede(denetim.kosul, tur.alan));
  const ad = etkin
    ? t('crm:filtre.sutun.etkin', { ad: alan.ad })
    : t('crm:filtre.sutun.dugme', { ad: alan.ad });

  function ac() {
    // Kural sınırı dolduysa ya da koşul burada gösterilemiyorsa sütun ayrıntılı filtreden düzenlenir.
    if (
      kosullardaMi(durum) ||
      (turDurumu && kosullardaMi(turDurumu)) ||
      (!kayitli && !turKaydi && denetim.kuralSayisi >= EN_COK_KURAL)
    ) {
      denetim.pencereAc('filtre');
      return;
    }
    setTaslak(kayitli);
    setTurTaslagi(turKaydi);
    setDenendi(false);
    setUzun(false);
    setAcik(true);
  }
  function kapat() {
    setAcik(false);
    dugme.current?.focus();
  }
  function degerineOdaklan() {
    // Hatalı kutu çizilince odak oraya gider.
    requestAnimationFrame(() =>
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
    );
  }
  const degeriYanlis = taslak ? kuralHatasi(t, alan.tur, taslak.islem, taslak.deger) : null;
  const kural: ListeKurali | null = taslak
    ? kuralaCevir({ anahtar: '', alan: alan.alan, islem: taslak.islem, deger: taslak.deger })
    : null;
  const kalkanlar: string[] = [];
  let yeni =
    acik && !degeriYanlis
      ? alanKosulunuYaz(denetim.kosul, denetim.alanlar, alan.alan, kural, kalkanlar)
      : denetim.kosul;
  if (acik && tur)
    yeni = sutunKuraliniYaz(
      yeni,
      tur.alan,
      turTaslagi
        ? kuralaCevir({
            anahtar: '',
            alan: tur.alan,
            islem: turTaslagi.islem,
            deger: turTaslagi.deger,
          })
        : null,
    );
  const sinirAsildi = kuralSayisi(yeni) > EN_COK_KURAL;
  const canli = useListeOzeti(denetim, sinirAsildi ? denetim.kosul : yeni, acik, alan.alan);
  function uygula(olay: FormEvent) {
    olay.preventDefault();
    if (degeriYanlis) {
      setDenendi(true);
      degerineOdaklan();
      return;
    }
    if (sinirAsildi) return;
    if (yeni && kosulUzunMu(yeni)) {
      setUzun(true);
      return;
    }
    kapat();
    denetim.kosulYaz(yeni);
  }
  const hata = sinirAsildi
    ? t('crm:filtre.sinir', { sayi: EN_COK_KURAL })
    : ((denendi ? degeriYanlis : null) ?? (uzun ? t('crm:filtre.hata.uzun') : null));

  return (
    <Popover
      open={acik}
      onOpenChange={(yeni) => {
        // Açmayı düğmenin kendisi yapar. Dışarı basınca yalnız kapanır.
        if (!yeni) setAcik(false);
      }}
      afterOpenChange={(acildi) => {
        if (acildi) form.current?.querySelector<HTMLElement>('input, button')?.focus();
      }}
      trigger="click"
      placement="bottomLeft"
      arrow={false}
      destroyOnHidden
      content={
        <form
          ref={form}
          className={stiller.sutunFormu}
          role="dialog"
          aria-labelledby={baslikKimligi}
          onSubmit={uygula}
          onKeyDown={(olay) => {
            // Açık bir seçim listesi ya da takvim varsa Escape önce onu kapatır.
            const listeAcik =
              form.current?.querySelector('[aria-expanded="true"]') ??
              document.querySelector('.ant-picker-dropdown:not(.ant-picker-dropdown-hidden)');
            if (olay.key === 'Escape' && !listeAcik) kapat();
          }}
        >
          <h3 id={baslikKimligi} className={stiller.kuralAdi}>
            {alan.ad}
          </h3>
          <div className={stiller.sutunSecenekleri}>
            {tur && (tur.secenekler.length > 0 || turTaslagi) ? (
              <div role="group" aria-label={tur.ad}>
                <h4 className={stiller.not}>{tur.ad}</h4>
                <AlanSecenekleri
                  alan={tur}
                  kural={turTaslagi}
                  bosGizle={turTaslagi?.islem !== 'bos'}
                  bekliyor={canli.bekliyor}
                  ozet={canli.alan(tur.alan)}
                  onDegis={(k) => {
                    setTurTaslagi(k);
                    setUzun(false);
                  }}
                />
                <h4 className={stiller.not}>{t('crm:filtre.numaraAramasi')}</h4>
              </div>
            ) : null}
            <AlanSecenekleri
              alan={bolgeyiDaralt(alan, sutunDurumu(denetim.kosul, 'sehir'))}
              baslangic={canli.baslangic}
              bekliyor={canli.bekliyor}
              kural={taslak}
              ozet={canli.alan(alan.alan)}
              genislet={canli.genislet}
              hataKimligi={hata ? hataKimligi : undefined}
              onDegis={(yeni) => {
                setUzun(false);
                setDenendi(false);
                setTaslak(yeni);
              }}
            />
          </div>
          {kalkanlar.length && Array.isArray(kural?.deger) ? (
            <p role="status" className={stiller.kalkanlar}>
              {t('crm:bolge.kalkti', { il: kural.deger.join(', '), adlar: kalkanlar.join(', ') })}
            </p>
          ) : null}
          <OzetHatasi birinci={canli.yenidenDene} internetYok={canli.durakladi} />
          {hata ? (
            <p id={hataKimligi} className={stiller.hata} role="alert">
              {hata}
            </p>
          ) : null}
          <div className={stiller.pencereAlti}>
            <IkincilDugme
              icon={<SlidersHorizontalIcon aria-hidden />}
              title={t('crm:filtre.ayrintiliAciklama')}
              onClick={() => {
                kapat();
                denetim.pencereAc('filtre');
              }}
            >
              {t('crm:filtre.ayrintili')}
            </IkincilDugme>
            <GosterDugmesi
              canli={canli}
              eksik={degeriYanlis !== null || sinirAsildi}
              htmlType="submit"
            />
          </div>
        </form>
      }
    >
      <button
        ref={dugme}
        type="button"
        className={stiller.sutunDugmesi}
        data-etkin={etkin ? '' : undefined}
        aria-label={ad}
        title={ad}
        aria-haspopup="dialog"
        aria-expanded={acik}
        onClick={() => (acik ? kapat() : ac())}
      >
        <FunnelIcon aria-hidden size="1.125em" weight={etkin ? 'fill' : 'regular'} />
      </button>
    </Popover>
  );
}
