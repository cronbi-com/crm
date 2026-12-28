import { InfoCircleFilled } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { Outlet } from '@tanstack/react-router';
import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useCihazEsitleme } from '@/baglanti/anlikBildirim';
import { OTURUM_SORGU_ANAHTARI, useOturum } from '@/baglanti/oturum';
import { useSahaEsitleme } from '@/baglanti/saha';
import { HataDurumu } from '@/katalog/HataDurumu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { hakedisEkraniKapaliMi } from '@/ozellik/giris/rolGezinmesi';
import { adresBul, surenIslerGorunurMu } from '@/uygulama/adresler';
import { useAdresBasligi } from '@/uygulama/hooks/useAdresBasligi';
import { useAktifAdres } from '@/uygulama/hooks/useAktifAdres';
import { KapsamSaglayici } from '@/uygulama/hooks/useKapsam';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { SahaSeridi } from '@/uygulama/kabuk/SahaSeridi';
import { CekinceYenile } from '@/uygulama/kabuk/CekinceYenile';
import { useModulBaglami } from './baglam';
import stiller from './ModulKoku.module.css';

/*
 * Uygulamanın iki genel şeridi. İkisi de yalnız yönetim ekibine görünür ve veriyi sunucudan okur.
 * İstekler modülün getiricisinden, bağlantılar modülün yönlendiricisinden geçer.
 * Şeritler ayrı parçadır (chunk). Satış takibi ekranlarında indirilmez.
 */
const KararKuyrugu = lazy(() =>
  import('@/ozellik/yonetim-kararlar/parcalar/KararKuyrugu').then((m) => ({
    default: m.KararKuyrugu,
  })),
);
const SurenIsler = lazy(() =>
  import('@/ozellik/asistan/CalismaSeridiYuvasi').then((m) => ({
    default: m.CalismaSeridiYuvasi,
  })),
);
/*
 * AI düğmesinin menüsü ve asistan çekmecesi. Uygulamada bunları kabuk çizer. Modülün kabuğu yoktur.
 * Bu iki parça olmazsa ekranlardaki AI düğmeleri basılınca hiçbir şey açmaz.
 */
const AiKatmani = lazy(() =>
  import('@/uygulama/kabuk/AiKatmani').then((m) => ({ default: m.AiKatmani })),
);
const NiyetCubugu = lazy(() =>
  import('@/ozellik/asistan/NiyetCubugu').then((m) => ({ default: m.NiyetCubugu })),
);

/** Açık ekran satış ortaklığı (hakediş) yarısında mı? Satış takibi ekranı bu yarıda değildir. */
function ortaklikEkraniMi(kimlik: string | null): boolean {
  const ozellik = kimlik ? adresBul(kimlik)?.ozellik : undefined;
  return ozellik !== undefined && ozellik !== 'crm';
}

/** Örnek veri şeridi. Örnek veri açıkken her ekranın üstünde görünür. Bu bir bilgidir. */
function OrnekVeriSeridi() {
  const { t } = useTranslation();
  return (
    <aside className={stiller.ornekVeri} aria-label={t('ortak:ornekVeri.etiket')}>
      <p className={stiller.ornekVeriMetni}>
        <InfoCircleFilled aria-hidden className={stiller.ornekVeriIkonu} />
        <strong>{t('ortak:ornekVeri.etiket')}:</strong> {t('ortak:ornekVeri.metin')}
      </p>
    </aside>
  );
}

/**
 * Oturum kapısı. Giriş ve çıkış ev sahibinin işidir.
 * Oturum kapalıysa modül bunu söyler ve ev sahibine haber verir.
 * Oturum okunamazsa kullanıcı yeniden dener.
 */
function OturumKapisi({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const istemci = useQueryClient();
  const { oturum, yukleniyor, hata } = useOturum();
  const { oturumKapaninca } = useModulBaglami();
  const kapali = !yukleniyor && !hata && !oturum;
  // Hızlı kayıtta yazılanlar bu cihazda bekleyebilir. Bağlantı gelince buradan gider.
  const sahaHazir = useSahaEsitleme();

  useEffect(() => {
    if (kapali) oturumKapaninca?.();
  }, [kapali, oturumKapaninca]);

  if (yukleniyor || (oturum && !sahaHazir)) return <YukleniyorDurumu />;
  if (hata) {
    return (
      <HataDurumu
        tekrarDene={() => void istemci.invalidateQueries({ queryKey: OTURUM_SORGU_ANAHTARI })}
      />
    );
  }
  if (!oturum) {
    return (
      <HataDurumu
        baslik={t('giris:oturumKapandi.baslik')}
        aciklama={t('giris:oturumKapandi.metin')}
      />
    );
  }
  return <>{children}</>;
}

/** Rolün göremediği hakediş ekranında sayfa yerine izin cümlesi çizilir. */
function RolKapisi({ kimlik, children }: { kimlik: string | null; children: ReactNode }) {
  const { t } = useTranslation();
  const { oturum } = useOturum();
  if (oturum && kimlik !== null && hakedisEkraniKapaliMi(oturum.aktifRol, kimlik)) {
    return (
      <HataDurumu
        baslik={t('hata:aciklama.yetkiYok')}
        aciklama={t('hata:aciklama.yetkiYokNeYapmali')}
      />
    );
  }
  return <>{children}</>;
}

/** Bu tarayıcının bildirimini oturumdaki kullanıcıya bağlar. Ekranda bir şey çizmez. */
function CihazEsitleyici() {
  useCihazEsitleme();
  return null;
}

/**
 * Modülün kök düzeni. Uygulamanın kabuğu burada yoktur: yan menü, telefonun alt sekmeleri,
 * üst çubuk, asistan çubuğu ve çıkış düğmesi çizilmez. Kabuğu ev sahibi verir.
 * AI düğmesinin menüsü ve asistan çekmecesi modülün içindedir.
 * Düzen örnek veri şeridini, oturum kapısını ve açık sayfayı çizer.
 * Karar kuyruğu satış ortaklığı ekranlarında, süren işler yönetim ekranlarında çizilir.
 * Karar kuyruğu uygulamadaki gibi yalnız masaüstü yerleşiminde görünür.
 * Açık ekranın adını ev sahibine bildirir. Ev sahibi sekme başlığını yazar.
 */
export function ModulKoku() {
  const { kimlik } = useAktifAdres();
  const { baslik } = useAdresBasligi(kimlik);
  const { ornekVeri, baslikDegisince } = useModulBaglami();
  const masaustu = useYerlesim() === 'masaustu';
  const kararVar = ortaklikEkraniMi(kimlik);

  useEffect(() => {
    if (kimlik) baslikDegisince?.(baslik);
  }, [kimlik, baslik, baslikDegisince]);

  return (
    <KapsamSaglayici>
      {ornekVeri ? <OrnekVeriSeridi /> : null}
      <div className={stiller.icerik}>
        <OturumKapisi>
          <CihazEsitleyici />
          <SahaSeridi />
          <CekinceYenile />
          <RolKapisi kimlik={kimlik}>
            <Outlet />
          </RolKapisi>
          {/* Modülün üst çubuğu yoktur. Bağlantı sayfanın altında durur, kayıtları aşağı itmez. */}
          {kararVar && masaustu ? (
            <Suspense fallback={null}>
              <div data-yuva="karar-kuyrugu">
                <KararKuyrugu />
              </div>
            </Suspense>
          ) : null}
          {surenIslerGorunurMu(kimlik) ? (
            <Suspense fallback={null}>
              {/* Şerit boş dönerse kutu `temel.css` kuralıyla gizlenir. */}
              <div data-yuva="calisma-seridi" className={stiller.surenIsler}>
                <SurenIsler />
              </div>
            </Suspense>
          ) : null}
          <Suspense fallback={null}>
            <AiKatmani />
            <NiyetCubugu yalnizCekmece />
          </Suspense>
        </OturumKapisi>
      </div>
    </KapsamSaglayici>
  );
}

/** Adres modülde yoksa görünen ekran. */
export function BulunamadiDurumu() {
  const { t } = useTranslation();
  return (
    <HataDurumu
      baslik={t('hata:rotalar.hata-404.baslik')}
      aciklama={t('hata:aciklama.bulunamadi')}
    />
  );
}
