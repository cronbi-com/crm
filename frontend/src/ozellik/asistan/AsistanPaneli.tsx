import { Bubble, type BubbleItemType } from '@ant-design/x';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { KipliOneri } from '@/baglanti/asistan';
import { AiKarakteri } from '@/katalog/AiKarakteri';
import { OneriListesi, type OneriOgesi } from '@/katalog/OneriListesi';
import type { Mesaj } from './model/konusmaDeposu';
import { useNiyetYuzeyi } from './model/useNiyetYuzeyi';
import { useSohbetOlculeri } from './model/useSohbetOlculeri';
import { NiyetYuzeyi } from './NiyetYuzeyi';
import { adresiAyir } from './parcalar/adres';
import { AramaAlani, SonBakilanlar, YazilanKayitlar } from './parcalar/AramaAlani';
import { AsistanMesaji } from './parcalar/AsistanMesaji';
import { CalismaDurumu } from './parcalar/CalismaDurumu';
import { KonusmaListesi } from './parcalar/KonusmaListesi';
import { OrnekAsistanEtiketi } from './parcalar/OrnekAsistanEtiketi';
import type { SenderRef } from './parcalar/senderRef';
import { XSaglayici } from './parcalar/XSaglayici';
import stiller from './parcalar/parcalar.module.css';

/**
 * Öneriyi ana öneri listesinin öğesine çevirir. Adresi olan öneri bir ekrana gider.
 * Önerinin nedeni yalnız boş konuşmada yazar. Konuşma sürerken öneriler kısa kalır.
 */
function oneriOgesi(o: KipliOneri, nedenli: boolean): OneriOgesi {
  return {
    kimlik: o.kimlik,
    metin: o.metin,
    tur: o.adres ? 'git' : (o.kip ?? 'sor'),
    ...(nedenli && o.neden ? { neden: o.neden } : {}),
  };
}

/**
 * Asistan paneli bir sohbet düzenidir. Geniş panelde solda konuşmalar, sağda mesajlar vardır.
 * Dar panelde ve çekmecede tek sütundur. Soru kutusu her düzende altta sabittir.
 * Cevaplar akış hâlinde gelir. Durum satırı çalışmanın aşamasını söyler ve durdurma düğmesi verir.
 * Panel hem "Asistan" sayfasında hem masaüstü çekmecesinde aynı görünüm modelini kullanır.
 */
export function AsistanPaneli({
  girdiRef,
  aramaSecildi,
  otomatikOdak = false,
  bekleyenSoru,
  yer = 'cekmece',
  surenIsler,
}: {
  girdiRef?: RefObject<SenderRef | null>;
  aramaSecildi?: () => void;
  /**
   * Bir ekrandan "Asistana sorun" ile gelen soru. Kimlik değişince soru bir kez gönderilir.
   * Soruda tutar yoktur. Yalnız nesnenin adı vardır. Sunucu yetkiyi yeniden denetler.
   */
  bekleyenSoru?: { kimlik: number; metin: string; nesne?: { tur: string; kimlik: string } } | null;
  /** Doğruysa panel açılınca soru kutusu odak alır. Çekmece bunu kullanır. */
  otomatikOdak?: boolean;
  /** Panelin durduğu yer. Sayfada kutu kabuğun alt çubuğunun üstüne yapışır. */
  yer?: 'sayfa' | 'cekmece';
  /** Süren işler. Yalnız konuşma boşken ve öneriler yerleşince görünür. Böylece sonradan kaymaz. */
  surenIsler?: ReactNode;
}) {
  const { t } = useTranslation();
  const yerelRef = useRef<SenderRef>(null);
  const ref = girdiRef ?? yerelRef;
  useEffect(() => {
    if (otomatikOdak) ref.current?.focus();
  }, [otomatikOdak, ref]);
  const vm = useNiyetYuzeyi();
  const { kok, kutu } = useSohbetOlculeri(yer === 'sayfa');
  const gonderilenSoru = useRef<number | null>(null);
  const { gonder, yukleniyor } = vm;
  useEffect(() => {
    if (!bekleyenSoru || gonderilenSoru.current === bekleyenSoru.kimlik) return;
    gonderilenSoru.current = bekleyenSoru.kimlik;
    void gonder(bekleyenSoru.metin, bekleyenSoru.nesne ? { nesne: bekleyenSoru.nesne } : undefined);
  }, [bekleyenSoru, gonder]);
  // Soru gidince konuşmanın sonu görünür: kullanıcı sorusunu ve durum satırını görür.
  useEffect(() => {
    if (yukleniyor) kok.current?.scrollIntoView?.({ block: 'end', behavior: 'auto' });
  }, [yukleniyor, kok]);
  const soruyaGit = () => ref.current?.focus();
  const router = useRouter();
  const oneriBasligi = useId();
  const sonAsistan = vm.mesajlar.findLast((m) => m.rol === 'asistan')?.kimlik;
  const konusmaBos = vm.mesajlar.length === 0;

  const ogeler: BubbleItemType[] = vm.mesajlar.map((m: Mesaj) =>
    m.rol === 'kullanici'
      ? {
          key: m.kimlik,
          role: 'user',
          placement: 'end',
          content: m.metin,
          contentRender: () => (
            <>
              <span className={stiller.gizli}>{t('asistan:panel.siz')}: </span>
              <span>{m.metin}</span>
            </>
          ),
          variant: 'filled',
          classNames: { content: stiller.kullaniciIcerik },
        }
      : {
          key: m.kimlik,
          role: 'ai',
          placement: 'start',
          content: m.kimlik,
          contentRender: () => (
            <AsistanMesaji mesaj={m} son={m.kimlik === sonAsistan} geriBildirim={vm.geriBildirim} />
          ),
          variant: 'borderless',
          rootClassName: stiller.aiKok,
          classNames: { body: stiller.aiGovde, content: stiller.aiIcerik },
        },
  );

  /** Adresi olan öneri ekrana gider. Diğer öneri asistana sorulur. */
  const oneriSec = (oge: OneriOgesi) => {
    const oneri = vm.oneriler.find((o) => o.kimlik === oge.kimlik);
    if (!oneri) return;
    if (oneri.adres) {
      const { yol, arama } = adresiAyir(oneri.adres);
      aramaSecildi?.();
      void router.navigate({ to: yol, search: arama });
      return;
    }
    if (!vm.yukleniyor) void vm.oneriSec(oneri);
  };
  const oneriBolumu =
    vm.oneriler.length > 0 ? (
      <section aria-labelledby={oneriBasligi} className={stiller.bolum}>
        <h2 id={oneriBasligi} className={konusmaBos ? stiller.gizli : stiller.altBaslik}>
          {t('asistan:panel.onerilerBasligi')}
        </h2>
        <OneriListesi
          etiket={t('asistan:panel.onerilerEtiketi')}
          oneriler={vm.oneriler.map((o) => oneriOgesi(o, konusmaBos))}
          sec={oneriSec}
          bekliyor={vm.yukleniyor}
        />
      </section>
    ) : null;

  const bosKonusma = (
    <>
      <div className={stiller.karsilama}>
        <AiKarakteri bakis="asagi" />
        <h2 className={stiller.karsilamaBasligi}>{t('asistan:rotalar.asistan.soru')}</h2>
        <p className={stiller.aciklama}>{vm.kipAciklamasi}</p>
      </div>
      {oneriBolumu}
      {vm.onerilerYerlesti ? <SonBakilanlar vm={vm} secildi={aramaSecildi} /> : null}
      {vm.icerikYerlesti ? surenIsler : null}
    </>
  );
  const mesajlar = (
    <>
      {/* Akan cevap bu bölgeye yazılır. Cevap bitene kadar ekran okuyucu bekler. */}
      <div
        role="log"
        aria-label={t('asistan:panel.mesajlarEtiketi')}
        aria-busy={vm.yukleniyor}
        className={stiller.mesajlar}
      >
        <Bubble.List items={ogeler} autoScroll={false} rootClassName={stiller.mesajListesi} />
      </div>
      <CalismaDurumu asama={vm.calismaAsamasi} durdur={vm.durdur} />
      {vm.yukleniyor ? null : oneriBolumu}
    </>
  );

  return (
    <XSaglayici>
      <div ref={kok} className={stiller.panel} data-yer={yer}>
        <div className={stiller.duzen}>
          <KonusmaListesi vm={vm} soruyaGit={soruyaGit} />
          <div className={stiller.sohbet}>
            <div className={stiller.akis}>
              {/* Kullanıcı sormadan önce bilir: örnek asistan yapay zekâ kullanmaz. */}
              {vm.ornekVeri ? <OrnekAsistanEtiketi /> : null}
              {vm.kip === 'ara' ? (
                <AramaAlani vm={vm} secildi={aramaSecildi} />
              ) : konusmaBos ? (
                bosKonusma
              ) : (
                mesajlar
              )}
              <YazilanKayitlar vm={vm} secildi={aramaSecildi} />
            </div>
            <NiyetYuzeyi
              vm={vm}
              kutuRef={kutu}
              girdiRef={ref}
              aramaSecildi={aramaSecildi}
              kabukCubugu={yer === 'sayfa'}
            />
          </div>
        </div>
      </div>
    </XSaglayici>
  );
}
