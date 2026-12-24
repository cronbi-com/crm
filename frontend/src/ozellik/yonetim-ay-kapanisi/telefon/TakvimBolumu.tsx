import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Empty, Skeleton } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { useCallback, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { ay as ayMetni } from '@/uygulama/bicim';
import { suzgecAdi, takvimOzeti } from '../parcalar/takvimSozleri';
import { KUMELER, useTakvim, type TakvimSuzgeci } from '../useTakvim';
import { AjandaOgesi } from './Ajanda';
import { AySeridi } from './AySeridi';
import stiller from './telefon.module.css';

const SUZGECLER: readonly TakvimSuzgeci[] = ['hepsi', ...KUMELER];

function azHareket(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Takvim bölümü: ay gezintisi, süzgeç, ay şeridi ve güne göre gruplu ajanda.
 * Olaylar sunucudan gelir. Bölüm yalnız çizer.
 */
export function TakvimBolumu({ ay }: { ay: string }) {
  const { t } = useTranslation();
  const vm = useTakvim(ay);
  const baslikKimligi = useId();
  const ayKimligi = useId();
  const gunBasliklari = useRef(new Map<string, HTMLHeadingElement>());
  const ayAdi = vm.gecerli ? ayMetni(vm.ay) : '';

  /** Şeritten gün seçilince odak ve ekran o günün başlığına iner. */
  const { seciliGun } = vm;
  useEffect(() => {
    if (!seciliGun) return;
    const baslik = gunBasliklari.current.get(seciliGun);
    if (!baslik) return;
    baslik.focus({ preventScroll: true });
    baslik.scrollIntoView({ block: 'start', behavior: azHareket() ? 'auto' : 'smooth' });
  }, [seciliGun]);

  const baslikBagla = useCallback(
    (tarih: string) => (oge: HTMLHeadingElement | null) => {
      if (oge) gunBasliklari.current.set(tarih, oge);
      else gunBasliklari.current.delete(tarih);
    },
    [],
  );

  let govde: React.ReactNode;
  if (!vm.gecerli) {
    govde = null;
  } else if (vm.hata) {
    govde = <HataDurumu tekrarDene={vm.tekrarDene} />;
  } else if (vm.yukleniyor) {
    govde = (
      <div className={stiller.yuzey} aria-busy="true">
        <p className={stiller.ikincil}>{t('yonetim-ay-kapanisi:takvim.yukleniyor')}</p>
        <Skeleton active title={false} paragraph={{ rows: 3 }} />
      </div>
    );
  } else {
    govde = (
      <>
        <p className={stiller.cumle} role="status">
          {takvimOzeti(t, vm.ay, vm.olaySayisi, vm.olayGunuSayisi, vm.suzgec)}
        </p>
        <div className={stiller.yuzey}>
          <AySeridi ayAdi={ayAdi} gunler={vm.gunler} seciliGun={vm.seciliGun} gunSec={vm.gunSec} />
          {vm.olaySayisi > 0 ? (
            <p className={stiller.ikincil}>{t('yonetim-ay-kapanisi:takvim.serit.ipucu')}</p>
          ) : null}
        </div>
        {vm.ajanda.length === 0 ? (
          <div className={stiller.yuzey}>
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={takvimOzeti(t, vm.ay, 0, 0, vm.suzgec)}
            />
          </div>
        ) : (
          <ol
            className={stiller.ajanda}
            aria-label={t('yonetim-ay-kapanisi:takvim.ajanda', { ay: ayAdi })}
          >
            {vm.ajanda.map((gun) => (
              <AjandaOgesi key={gun.tarih} ref={baslikBagla(gun.tarih)} gun={gun} />
            ))}
          </ol>
        )}
      </>
    );
  }

  return (
    <section className={stiller.bolum} aria-labelledby={baslikKimligi}>
      <div className={stiller.takvimUst}>
        <h2 id={baslikKimligi} className={stiller.baslik}>
          {t('yonetim-ay-kapanisi:takvim.baslik.bolum')}
        </h2>
        <p className={stiller.cumle}>{t('yonetim-ay-kapanisi:takvim.aciklama')}</p>
      </div>

      <div className={stiller.gezinti}>
        <IkincilDugme
          className={stiller.gezintiDugmesi}
          icon={<LeftOutlined />}
          aria-label={t('yonetim-ay-kapanisi:takvim.gezinti.onceki')}
          aria-describedby={ayKimligi}
          onClick={vm.oncekiAy}
        />
        <p id={ayKimligi} className={stiller.ayAdi} aria-live="polite">
          {ayAdi}
        </p>
        <IkincilDugme
          className={stiller.gezintiDugmesi}
          icon={<RightOutlined />}
          aria-label={t('yonetim-ay-kapanisi:takvim.gezinti.sonraki')}
          aria-describedby={ayKimligi}
          onClick={vm.sonrakiAy}
        />
      </div>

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

      {govde}
    </section>
  );
}
