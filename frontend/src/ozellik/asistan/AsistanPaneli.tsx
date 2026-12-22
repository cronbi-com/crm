import { DeleteOutlined, EllipsisOutlined, RobotOutlined, UserOutlined } from '@ant-design/icons';
import { Bubble, Conversations, Welcome, type BubbleItemType } from '@ant-design/x';
import { useRouter } from '@tanstack/react-router';
import type { SenderRef } from './parcalar/senderRef';
import { useEffect, useId, useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { KipliOneri } from '@/baglanti/asistan';
import { AiKarakteri } from '@/katalog/AiKarakteri';
import { OneriListesi, type OneriOgesi } from '@/katalog/OneriListesi';
import type { Mesaj } from './model/konusmaDeposu';
import { useNiyetYuzeyi } from './model/useNiyetYuzeyi';
import { NiyetYuzeyi } from './NiyetYuzeyi';
import { AsistanMesaji } from './parcalar/AsistanMesaji';
import { CalismaDurumu } from './parcalar/CalismaDurumu';
import { OrnekAsistanEtiketi } from './parcalar/OrnekAsistanEtiketi';
import { adresiAyir } from './parcalar/adres';
import { XSaglayici } from './parcalar/XSaglayici';
import stiller from './parcalar/parcalar.module.css';

/** Öneriyi ana öneri listesinin öğesine çevirir. Adresi olan öneri bir ekrana gider. */
function oneriOgesi(o: KipliOneri): OneriOgesi {
  return {
    kimlik: o.kimlik,
    metin: o.metin,
    tur: o.adres ? 'git' : (o.kip ?? 'sor'),
    ...(o.neden ? { neden: o.neden } : {}),
  };
}

/**
 * Asistan paneli: örnek etiketi, karşılama, niyet yüzeyi, hazır sorular, konuşmalar ve mesajlar.
 * Cevaplar akış hâlinde gelir. Durum satırı çalışmanın aşamasını söyler ve durdurma düğmesi verir.
 * Panel hem "Asistan" sayfasında hem masaüstü çekmecesinde aynı görünüm modelini kullanır.
 */
export function AsistanPaneli({
  girdiRef,
  aramaSecildi,
  otomatikOdak = false,
  bekleyenSoru,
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
}) {
  const { t } = useTranslation();
  const yerelRef = useRef<SenderRef>(null);
  const ref = girdiRef ?? yerelRef;
  useEffect(() => {
    if (otomatikOdak) ref.current?.focus();
  }, [otomatikOdak, ref]);
  const vm = useNiyetYuzeyi();
  const gonderilenSoru = useRef<number | null>(null);
  const { gonder } = vm;
  useEffect(() => {
    if (!bekleyenSoru || gonderilenSoru.current === bekleyenSoru.kimlik) return;
    gonderilenSoru.current = bekleyenSoru.kimlik;
    void gonder(bekleyenSoru.metin, bekleyenSoru.nesne ? { nesne: bekleyenSoru.nesne } : undefined);
  }, [bekleyenSoru, gonder]);
  const router = useRouter();
  const oneriBasligi = useId();
  const konusmaBasligi = useId();
  const sonAsistan = [...vm.mesajlar].reverse().find((m) => m.rol === 'asistan')?.kimlik;

  const ogeler: BubbleItemType[] = vm.mesajlar.map((m: Mesaj) =>
    m.rol === 'kullanici'
      ? {
          key: m.kimlik,
          role: 'user',
          placement: 'end',
          content: m.metin,
          variant: 'filled',
          shape: 'corner',
          header: (
            <span className={stiller.konusan}>
              <UserOutlined aria-hidden />
              <span>{t('asistan:panel.siz')}</span>
            </span>
          ),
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
          header: (
            <span className={stiller.konusan}>
              <RobotOutlined aria-hidden />
              <span>{t('asistan:panel.asistan')}</span>
            </span>
          ),
          rootClassName: stiller.aiKok,
          classNames: { body: stiller.aiGovde, content: stiller.aiIcerik },
        },
  );

  /**
   * Konuşma boşken önerilen adımlar karşılamanın altında durur. Konuşma başlayınca cevaplar öne geçer.
   * Adresi olan öneri ekrana gider. Diğer öneri asistana sorulur.
   */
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
    vm.kip !== 'ara' && vm.oneriler.length > 0 ? (
      <section aria-labelledby={oneriBasligi} className={stiller.bolum}>
        <h2 id={oneriBasligi} className={stiller.bolumBasligi}>
          {t('asistan:panel.onerilerBasligi')}
        </h2>
        <OneriListesi
          etiket={t('asistan:panel.onerilerEtiketi')}
          oneriler={vm.oneriler.map(oneriOgesi)}
          sec={oneriSec}
          bekliyor={vm.yukleniyor}
        />
      </section>
    ) : null;

  return (
    <XSaglayici>
      <div className={stiller.panel}>
        <OrnekAsistanEtiketi ornekVeri={vm.ornekVeri} />
        {vm.mesajlar.length === 0 ? (
          <Welcome
            variant="borderless"
            icon={<AiKarakteri boyut="orta" bakis="asagi" bakiyor={vm.yukleniyor} />}
            // Başlık alanı h4 çizer. Sayfada h1'den sonra h2 gelir. Bu yüzden selam düz metindir.
            description={
              <>
                <span className={stiller.selam}>{t('asistan:panel.selam')}</span>
                <span className={stiller.selamAciklama}>{t('asistan:panel.selamAciklama')}</span>
              </>
            }
            rootClassName={stiller.karsilama}
            classNames={{ icon: stiller.karsilamaIkonu, description: stiller.karsilamaMetni }}
          />
        ) : null}
        <NiyetYuzeyi vm={vm} girdiRef={ref} aramaSecildi={aramaSecildi} />

        {vm.mesajlar.length === 0 ? oneriBolumu : null}

        {vm.konusmalar.length > 1 || vm.mesajlar.length > 0 ? (
          <section aria-labelledby={konusmaBasligi} className={stiller.bolum}>
            <h2 id={konusmaBasligi} className={stiller.bolumBasligi}>
              {t('asistan:panel.konusmalarBasligi')}
            </h2>
            <Conversations
              items={vm.konusmalar.map((k) => ({
                key: k.kimlik,
                // X öğeyi tıklanan bir li olarak çizer. Klavye için içine gerçek düğme konur.
                // Düğmenin tıklaması li öğesine ulaşır ve konuşmayı seçer.
                label: (
                  <button
                    type="button"
                    className={stiller.konusmaDugmesi}
                    aria-current={k.kimlik === vm.aktifKonusma ? 'true' : undefined}
                  >
                    {k.baslik}
                  </button>
                ),
              }))}
              // Silme menüsü her konuşmada görünür bir düğmeyle açılır. Fareyle üstüne gelmek gerekmez.
              menu={(k) => ({
                items: [
                  {
                    key: 'sil',
                    label: t('asistan:panel.konusmaSil'),
                    icon: <DeleteOutlined aria-hidden />,
                    danger: true,
                  },
                ],
                onClick: ({ key, domEvent }) => {
                  domEvent.stopPropagation();
                  if (key === 'sil') vm.konusmaSil(String(k.key));
                },
                trigger: (
                  <button
                    type="button"
                    className={stiller.konusmaMenusu}
                    aria-label={t('asistan:panel.konusmaIslemleri')}
                    aria-haspopup="menu"
                  >
                    <EllipsisOutlined aria-hidden />
                  </button>
                ),
              })}
              activeKey={vm.aktifKonusma}
              onActiveChange={(anahtar) => vm.konusmaSec(String(anahtar))}
              creation={{ onClick: vm.yeniKonusma }}
              rootClassName={stiller.konusmalar}
              classNames={{ item: stiller.konusma, creation: stiller.yeniKonusma }}
            />
            {vm.mesajlar.length === 0 ? (
              <p className={stiller.aciklama}>{t('asistan:panel.bosAciklama')}</p>
            ) : (
              <>
                {/* Akan cevap bu bölgeye yazılır. Cevap bitene kadar ekran okuyucu bekler. */}
                <div
                  role="log"
                  aria-label={t('asistan:panel.mesajlarEtiketi')}
                  aria-busy={vm.yukleniyor}
                  className={stiller.mesajlar}
                >
                  {/* Ant Design X 2: listenin kaydırılması için açık bir yükseklik gerekir. */}
                  <Bubble.List
                    items={ogeler}
                    autoScroll={false}
                    rootClassName={stiller.mesajListesi}
                  />
                </div>
                <CalismaDurumu asama={vm.calismaAsamasi} durdur={vm.durdur} />
              </>
            )}
          </section>
        ) : null}

        {vm.mesajlar.length > 0 ? oneriBolumu : null}
      </div>
    </XSaglayici>
  );
}
