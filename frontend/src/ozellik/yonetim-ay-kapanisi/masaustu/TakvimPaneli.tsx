import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Calendar, Empty, Skeleton } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import dayjs, { type Dayjs } from 'dayjs';
import 'dayjs/locale/tr';
import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ay as ayMetni, sayi, tarih } from '@/uygulama/bicim';
import type { TakvimOlayi } from '../model';
import { kumeAdi, suzgecAdi, takvimOzeti } from '../parcalar/takvimSozleri';
import { KUMELER, olayKumesi, useTakvim, type OlayKumesi, type TakvimSuzgeci } from '../useTakvim';
import { GunGrubu } from './OlayListesi';
import stiller from './masaustu.module.css';

const SUZGECLER: readonly TakvimSuzgeci[] = ['hepsi', ...KUMELER];
const GUN_BICIMI = 'YYYY-MM-DD';
const AY_BICIMI = 'YYYY-MM';

function azHareket(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Gün hücresindeki küme özeti: her küme için nokta, ad ve olay sayısı. */
function GunHucresi({ olaylar }: { olaylar: TakvimOlayi[] }) {
  const { t } = useTranslation();
  if (olaylar.length === 0) return null;
  const sayilar = new Map<OlayKumesi, number>();
  for (const olay of olaylar) {
    const kume = olayKumesi(olay);
    sayilar.set(kume, (sayilar.get(kume) ?? 0) + 1);
  }
  return (
    <ul className={stiller.hucreOlaylari}>
      {KUMELER.filter((k) => sayilar.has(k)).map((kume) => (
        <li key={kume} className={stiller.hucreOlayi} data-kume={kume}>
          <span className={stiller.nokta} aria-hidden="true" />
          <span className={stiller.hucreAdi}>{kumeAdi(t, kume)}</span>
          <span>{sayi(sayilar.get(kume) ?? 0)}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Masaüstü takvim paneli: ay gezintisi, süzgeç, tam ay ızgarası ve gün ayrıntısı.
 * Izgara antd Calendar parçasıdır. Olaylar gün hücrelerinde küme adıyla görünür.
 * Olaylar sunucudan gelir. Panel yalnız çizer.
 */
export function TakvimPaneli({ ay }: { ay: string }) {
  const { t } = useTranslation();
  const vm = useTakvim(ay);
  const baslikKimligi = useId();
  const ayKimligi = useId();
  const ayrintiKimligi = useId();
  const gunBasliklari = useRef(new Map<string, HTMLHeadingElement>());
  const ayAdi = vm.gecerli ? ayMetni(vm.ay) : '';

  const gunOlaylari = useMemo(
    () => new Map(vm.ajanda.map((gun) => [gun.tarih, gun.olaylar])),
    [vm.ajanda],
  );
  const seciliGrup = vm.seciliGun ? vm.ajanda.find((g) => g.tarih === vm.seciliGun) : undefined;
  const gorunenGunler = vm.seciliGun ? (seciliGrup ? [seciliGrup] : []) : vm.ajanda;

  /** Takvimden gün seçilince odak o günün başlığına iner. */
  const { seciliGun } = vm;
  useEffect(() => {
    if (!seciliGun) return;
    const baslik = gunBasliklari.current.get(seciliGun);
    if (!baslik) return;
    baslik.focus({ preventScroll: true });
    baslik.scrollIntoView({ block: 'nearest', behavior: azHareket() ? 'auto' : 'smooth' });
  }, [seciliGun]);

  const baslikBagla = useCallback(
    (tarihDegeri: string) => (oge: HTMLHeadingElement | null) => {
      if (oge) gunBasliklari.current.set(tarihDegeri, oge);
      else gunBasliklari.current.delete(tarihDegeri);
    },
    [],
  );

  const deger = dayjs(vm.seciliGun ?? `${vm.ay}-01`).locale('tr');
  const gunSec = (gun: Dayjs) => {
    if (gun.format(AY_BICIMI) === vm.ay) vm.gunSec(gun.format(GUN_BICIMI));
  };

  let govde: React.ReactNode;
  if (!vm.gecerli) {
    govde = null;
  } else if (vm.hata) {
    govde = <HataDurumu tekrarDene={vm.tekrarDene} />;
  } else if (vm.yukleniyor) {
    govde = (
      <div className={stiller.yuzey} aria-busy="true">
        <p className={stiller.ikincil}>{t('yonetim-ay-kapanisi:takvim.yukleniyor')}</p>
        <Skeleton active title={false} paragraph={{ rows: 8 }} />
      </div>
    );
  } else {
    govde = (
      <>
        <div className={stiller.izgaraYuzeyi} data-secim={vm.seciliGun ? 'var' : undefined}>
          <Calendar
            className={stiller.takvim}
            fullscreen
            value={deger}
            headerRender={() => null}
            disabledDate={(gun) => gun.format(AY_BICIMI) !== vm.ay}
            onSelect={(gun, { source }) => {
              if (source === 'date') gunSec(gun);
            }}
            cellRender={(gun, bilgi) => {
              if (bilgi.type !== 'date' || gun.format(AY_BICIMI) !== vm.ay) return null;
              return <GunHucresi olaylar={gunOlaylari.get(gun.format(GUN_BICIMI)) ?? []} />;
            }}
          />
          <p className={stiller.ikincil}>{t('yonetim-ay-kapanisi:takvim.masaustu.ipucu')}</p>
        </div>

        <section className={stiller.yuzey} aria-labelledby={ayrintiKimligi}>
          <div className={stiller.ayrintiUst}>
            <h3 id={ayrintiKimligi} className={stiller.altBaslik}>
              {vm.seciliGun
                ? t('yonetim-ay-kapanisi:takvim.masaustu.secilenGun', {
                    tarih: tarih(vm.seciliGun),
                  })
                : t('yonetim-ay-kapanisi:takvim.ajanda', { ay: ayAdi })}
            </h3>
            {vm.seciliGun ? (
              <IkincilDugme onClick={() => vm.gunSec(null)}>
                {t('yonetim-ay-kapanisi:takvim.masaustu.butunAy')}
              </IkincilDugme>
            ) : null}
          </div>
          {gorunenGunler.length === 0 ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={
                vm.seciliGun
                  ? t('yonetim-ay-kapanisi:takvim.masaustu.gunBos', { tarih: tarih(vm.seciliGun) })
                  : takvimOzeti(t, vm.ay, 0, 0, vm.suzgec)
              }
            />
          ) : (
            <ol className={stiller.gunGruplari}>
              {gorunenGunler.map((gun) => (
                <GunGrubu key={gun.tarih} ref={baslikBagla(gun.tarih)} gun={gun} />
              ))}
            </ol>
          )}
        </section>
      </>
    );
  }

  return (
    <section className={stiller.takvimPaneli} aria-labelledby={baslikKimligi}>
      <div className={stiller.yuzey}>
        <div className={stiller.takvimUst}>
          <div className={stiller.takvimBasligi}>
            <h2 id={baslikKimligi} className={stiller.baslik}>
              {t('yonetim-ay-kapanisi:takvim.baslik.bolum')}
            </h2>
            <p className={stiller.cumle}>{t('yonetim-ay-kapanisi:takvim.aciklama')}</p>
          </div>
          <div className={stiller.gezinti}>
            <IkincilDugme
              icon={<LeftOutlined />}
              aria-label={t('yonetim-ay-kapanisi:takvim.gezinti.onceki')}
              aria-describedby={ayKimligi}
              onClick={vm.oncekiAy}
            />
            <p id={ayKimligi} className={stiller.ayAdi} aria-live="polite">
              {ayAdi}
            </p>
            <IkincilDugme
              icon={<RightOutlined />}
              aria-label={t('yonetim-ay-kapanisi:takvim.gezinti.sonraki')}
              aria-describedby={ayKimligi}
              onClick={vm.sonrakiAy}
            />
          </div>
        </div>
        <div className={stiller.suzgecSatiri}>
          <div className={stiller.suzgecKabi}>
            <SekmeGrubu<TakvimSuzgeci>
              className={stiller.suzgec}
              aria-label={t('yonetim-ay-kapanisi:takvim.suzgecAdi')}
              value={vm.suzgec}
              onChange={vm.suzgecSec}
              options={SUZGECLER.map((s) => ({
                value: s,
                label: (
                  <span className={stiller.kume} data-kume={s === 'hepsi' ? undefined : s}>
                    {s === 'hepsi' ? null : <span className={stiller.nokta} aria-hidden="true" />}{' '}
                    {suzgecAdi(t, s)}
                  </span>
                ),
              }))}
            />
          </div>
          {vm.gecerli && !vm.yukleniyor && !vm.hata ? (
            <p className={stiller.cumle} role="status">
              {takvimOzeti(t, vm.ay, vm.olaySayisi, vm.olayGunuSayisi, vm.suzgec)}
            </p>
          ) : null}
        </div>
      </div>
      {govde}
    </section>
  );
}
