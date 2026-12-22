import { FileTextOutlined, MessageOutlined } from '@ant-design/icons';
import { Sources } from '@ant-design/x';
import { Drawer } from 'antd';
import { useEffect, useId, useRef, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Gecis } from '@/katalog/Gecis';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { IzAdimlari, type IzAdimi } from '@/katalog/IzAdimlari';
import { UretimEtiketi } from '@/katalog/UretimEtiketi';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import stiller from './AciklamaPaneli.module.css';
import { aiOznitelikleri, type AiBaglami, type AiUretim } from '@/katalog/ai';
import { tanim } from './tanim';

export interface AciklamaKaynagi {
  /** Kaydın kimliği. Ekranda gösterilmez. */
  kimlik: string;
  /** Kaydın yalın adı. Bağlantı yazısı olur. */
  baslik: string;
  /** Kaydın uygulamadaki adresi. Kullanıcı açamıyorsa `null` olur. */
  adres: string | null;
}

export interface AciklamaPaneliOzellikleri {
  acik: boolean;
  kapat: () => void;
  /** Açıklanan şeyin yalın adı. Örneğin "Kasım 2026 hakedişi". */
  konu: string;
  durum: 'yukleniyor' | 'hata' | 'hazir';
  /** Sunucunun yazdığı tek cümle. */
  ozetCumlesi?: string;
  /** Sunucunun hesap izi. Cümleler olduğu gibi yazılır. */
  adimlar?: IzAdimi[];
  kaynaklar?: AciklamaKaynagi[];
  /** Verinin zamanı, `2026-11-18` ya da `2026-11-18T02:10:00` biçiminde. */
  veriZamani?: string;
  /** Açıklamayı kim üretti. Sunucu açıklamaları kurallarla üretir. Varsayılan `kural`. */
  uretim?: AiUretim;
  /** Yanıt örnek veriden geldiyse doğrudur. Ekranda "Örnek veri" yazar. */
  ornekVeri?: boolean;
  tekrarDene?: () => void;
  /** Verilirse kaynak bağlantısı sayfayı yenilemeden bu işlevle açılır. */
  kaynakSecildi?: (adres: string) => void;
  /** Verilirse altta "Asistana sorun" düğmesi çizilir. */
  asistanaSorun?: () => void;
  /** Parçanın AI bağlamı: kayıt, konu, üretim ve izin verilen eylemler. */
  ai?: AiBaglami;
}

/** Sol tık ve değiştirici tuş yoksa bağlantı uygulama içinde açılır. */
function uygulamaIciTiklamaMi(olay: MouseEvent<HTMLAnchorElement>): boolean {
  return olay.button === 0 && !olay.metaKey && !olay.ctrlKey && !olay.shiftKey && !olay.altKey;
}

/**
 * "Bu neden böyle?" paneli. Telefonda alttan açılan çekmecedir. Masaüstünde sağdan açılır.
 * Telefonda üst köşeler yuvarlaktır. Uzun açıklama sayfanın içinde kayar. Alt düğme görünür kalır.
 * Önce iskelet parıltısı görünür. Sonra özet cümlesi, numaralı hesap adımları ve kaynaklar gelir.
 * Bu parça hesap yapmaz. Cümleler ve tutarlar sunucunun hesap izinden gelir.
 */
export function AciklamaPaneli({
  acik,
  kapat,
  konu,
  durum,
  ozetCumlesi,
  adimlar = [],
  kaynaklar = [],
  veriZamani,
  uretim = 'kural',
  ornekVeri = false,
  tekrarDene,
  kaynakSecildi,
  asistanaSorun,
  ai,
}: AciklamaPaneliOzellikleri) {
  const { t } = useTranslation();
  const yerlesim = useYerlesim();
  const telefon = yerlesim === 'telefon';
  const baslikKimligi = useId();
  // Panel kapanınca odak paneli açan düğmeye döner.
  const acan = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (acik && document.activeElement instanceof HTMLElement) {
      acan.current = document.activeElement;
    }
  }, [acik]);

  const kaynakTiklandi = (olay: MouseEvent<HTMLAnchorElement>, adres: string) => {
    if (!kaynakSecildi || !uygulamaIciTiklamaMi(olay)) return;
    olay.preventDefault();
    kapat();
    kaynakSecildi(adres);
  };

  return (
    <Drawer
      open={acik}
      onClose={kapat}
      placement={telefon ? 'bottom' : 'right'}
      size={telefon ? 'auto' : 480}
      destroyOnHidden={false}
      rootClassName={stiller.cekmece}
      classNames={{ body: stiller.govde, footer: stiller.alt }}
      styles={telefon ? altSayfaStilleri('icerik') : undefined}
      title={
        <span className={stiller.baslik} id={baslikKimligi}>
          <span>{t('aciklama:panel.baslik')}</span>
          <span className={stiller.konu}>{konu}</span>
        </span>
      }
      afterOpenChange={(gorunur) => {
        if (!gorunur && acan.current?.isConnected) acan.current.focus();
      }}
      footer={
        asistanaSorun ? (
          <IkincilDugme icon={<MessageOutlined aria-hidden />} onClick={asistanaSorun}>
            {t('aciklama:eylem.asistanaSorun')}
          </IkincilDugme>
        ) : null
      }
      {...aiOznitelikleri('aciklama-paneli', ai, tanim.ai.eylemler)}
    >
      <div aria-busy={durum === 'yukleniyor'} aria-live="polite" className={stiller.icerik}>
        <Gecis anahtar={`${konu}|${durum}`} tur="icerik">
          {durum === 'yukleniyor' ? (
            <YukleniyorDurumu metin={t('aciklama:panel.yukleniyor')} />
          ) : durum === 'hata' ? (
            <HataDurumu
              yuzey="yok"
              baslik={t('aciklama:panel.hataBaslik')}
              aciklama={t('aciklama:panel.hataAciklama')}
              tekrarDene={tekrarDene}
            />
          ) : (
            <div className={stiller.hazir}>
              {ozetCumlesi ? <p className={stiller.ozet}>{ozetCumlesi}</p> : null}
              {adimlar.length > 0 ? (
                <IzAdimlari
                  adimlar={adimlar}
                  baslik={t('aciklama:panel.adimlarBasligi')}
                  seviye={3}
                  yuzey="yok"
                />
              ) : null}
              {kaynaklar.length > 0 ? (
                <Sources
                  className={stiller.kaynaklar}
                  title={<h3 className={stiller.altBaslik}>{t('aciklama:panel.kaynaklar')}</h3>}
                  expanded
                >
                  <ul className={stiller.kaynakListesi}>
                    {kaynaklar.map((kaynak) => (
                      <li key={kaynak.kimlik} className={stiller.kaynak}>
                        <FileTextOutlined aria-hidden className={stiller.kaynakIkonu} />
                        {kaynak.adres ? (
                          <a
                            href={kaynak.adres}
                            className={stiller.kaynakBaglantisi}
                            onClick={(olay) => kaynakTiklandi(olay, kaynak.adres ?? '')}
                          >
                            {kaynak.baslik}
                          </a>
                        ) : (
                          <span>{kaynak.baslik}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </Sources>
              ) : null}
              <div className={stiller.bilgi}>
                <UretimEtiketi uretim={uretim} veriZamani={veriZamani} />
                {ornekVeri && uretim !== 'ornek' ? <UretimEtiketi uretim="ornek" /> : null}
              </div>
            </div>
          )}
        </Gecis>
      </div>
    </Drawer>
  );
}
