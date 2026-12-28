/**
 * "Yapay zekâ" ekranının küçük görünüm parçaları. Parçalar yalnız çizer.
 */
import { DownOutlined, UpOutlined } from '@ant-design/icons';
import { Switch } from 'antd';
import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EylemSatiri } from '@/katalog/EylemSatiri';
import type { AiBaglami } from '@/katalog/ai';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import ortak from '../ortak/crm.module.css';
import type { EkranSonucu, Hedef, YapayZekaModeli } from './useYapayZeka';
import stiller from './YapayZeka.module.css';

/**
 * Ekranın AI bağlamı. Parçalar hangi kayda ait olduklarını söyler.
 * Bu ekranda AI düğmesi yoktur: açıklama ve rapor uçları bu kayıtları tanımaz.
 * Bu yüzden eylem listesi boştur. Örnek veri "örnek" diye işaretlenir.
 */
export function ekranAi(tur: string, kimlik: string, konu: string, ornekVeri: boolean): AiBaglami {
  return { nesne: { tur, kimlik }, konu, uretim: ornekVeri ? 'ornek' : 'kural', eylemler: [] };
}

/**
 * Yazma işleminin sonucu. Sonuç, işlemin yapıldığı yerin hemen altında yazar.
 * Satır her zaman DOM'dadır. Böylece ekran okuyucu sonucu kendiliğinden okur.
 */
export function IslemSatiri({ sonuc, hedef }: { sonuc: EkranSonucu | null; hedef: Hedef }) {
  const bu = sonuc?.hedef === hedef ? sonuc : null;
  return (
    // Odak kaybolursa sayfa odağı bu satıra verir. Bu yüzden satır programla odak alabilir.
    <div className={stiller.islemSatiri} data-islem-sonucu={hedef} data-tur={bu?.tur} tabIndex={-1}>
      <p className={stiller.basariSatiri} role="status">
        {bu?.tur === 'tamam' ? bu.metin : ''}
      </p>
      {bu?.tur === 'hata' ? (
        <p className={ortak.hataSatiri} role="alert">
          {bu.metin}
        </p>
      ) : null}
    </div>
  );
}

export interface OnayKutusuOzellikleri {
  baslik: string;
  /** Onaydan sonra ne olacağını söyleyen cümle. */
  aciklama: string;
  onaylaEtiketi: string;
  model: Pick<YapayZekaModeli, 'onayla' | 'vazgec' | 'bekleyen'>;
  ai?: AiBaglami;
}

/**
 * Onay kutusu. Silme ve kapatma işlemi onaysız yapılmaz. Kutu ne olacağını söyler.
 * Kutu açılınca odak "Vazgeçin" düğmesine gider. Böylece yanlış basış işlemi başlatmaz.
 * Escape tuşu vazgeçer. Kutu kapanınca odak onu açan öğeye döner.
 */
export function OnayKutusu({ baslik, aciklama, onaylaEtiketi, model, ai }: OnayKutusuOzellikleri) {
  const { t } = useTranslation();
  const kutu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const kutuOgesi = kutu.current;
    const acan = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    kutuOgesi?.querySelector<HTMLElement>('[data-onay-vazgec]')?.focus();
    return () => {
      // Odak yalnız kutunun içindeyken ya da kaybolmuşken geri verilir.
      // Kullanıcı başka bir öğeye geçtiyse odak oradan alınmaz.
      const simdiki = document.activeElement;
      const kutuda = simdiki === null || simdiki === document.body || kutuOgesi?.contains(simdiki);
      if (kutuda && acan?.isConnected) acan.focus();
    };
  }, []);

  function tusBasildi(olay: KeyboardEvent<HTMLDivElement>) {
    if (olay.key !== 'Escape') return;
    olay.stopPropagation();
    model.vazgec();
  }

  return (
    // Kutunun kendisi etkileşimli değildir. Tuş olayı içindeki düğmelerden yükselir.
    <div ref={kutu} className={stiller.onay} data-onay="acik" onKeyDown={tusBasildi}>
      <UyariKutusu
        baslik={baslik}
        yuzey="yok"
        ai={ai}
        aiDugmesi={false}
        eylem={
          <EylemSatiri>
            {/* Başka bir işlem sürerken onay verilemez. İstek sessizce düşmez. */}
            <IkincilDugme disabled={model.bekleyen !== null} onClick={model.onayla}>
              {onaylaEtiketi}
            </IkincilDugme>
            <IkincilDugme data-onay-vazgec="" onClick={model.vazgec}>
              {t('yapay-zeka:onay.vazgec')}
            </IkincilDugme>
          </EylemSatiri>
        }
      >
        <p className={ortak.cumle}>{aciklama}</p>
      </UyariKutusu>
    </div>
  );
}

export interface AcKapaOzellikleri {
  /** Görünür etiket. Anahtarın erişilebilir adıdır. */
  etiket: string;
  acik: boolean;
  /** Bu anahtarın isteği sürüyorsa doğrudur. Ekran okuyucu "meşgul" duyar. */
  bekliyor: boolean;
  devreDisi: boolean;
  degistir: (acik: boolean) => void;
  kimlik: string;
}

/**
 * Açma kapama anahtarı. Görünen değer her zaman sunucudaki değerdir.
 * Basınca değer hemen değişmez: önce istek gider, cevap gelince anahtar yer değiştirir.
 * Görünür boyu küçüktür. Dokunma alanı en az dokunma tokenı kadardır.
 */
export function AcKapa({ etiket, acik, bekliyor, devreDisi, degistir, kimlik }: AcKapaOzellikleri) {
  return (
    <div className={stiller.acKapa}>
      <Switch
        id={kimlik}
        checked={acik}
        // Basılan anahtar devre dışı kalmaz. Yoksa klavye odağı kaybolur. Süren işi model korur.
        disabled={devreDisi && !bekliyor}
        aria-busy={bekliyor || undefined}
        aria-labelledby={`${kimlik}-etiket`}
        className={stiller.anahtarDugmesi}
        onChange={(yeni) => degistir(yeni)}
      />
      <label id={`${kimlik}-etiket`} htmlFor={kimlik} className={stiller.acKapaEtiketi}>
        {etiket}
      </label>
    </div>
  );
}

export interface AcilirOzellikleri {
  /** Açılan bölümün kimliği. Düğme bu bölümü yönettiğini söyler. */
  kimlik: string;
  acik: boolean;
  degistir: (acik: boolean) => void;
  gosterEtiketi: string;
  gizleEtiketi: string;
  /** Düğmenin erişilebilir adı. Hangi kaydın bölümü olduğunu söyler. */
  gosterErisim?: string;
  gizleErisim?: string;
  children: ReactNode;
}

/**
 * Açılır bölüm. Uzun ayrıntı telefonda kapalı başlar. Böylece sayfa kısa kalır.
 * Düğme durumunu `aria-expanded` ile söyler. Kapalı bölüm odak almaz ve okunmaz.
 * Hareket ortak "açılır" kalıbıdır: yer hemen açılır, içerik belirir. Yükseklik hareket etmez.
 */
export function Acilir({
  kimlik,
  acik,
  degistir,
  gosterEtiketi,
  gizleEtiketi,
  gosterErisim,
  gizleErisim,
  children,
}: AcilirOzellikleri) {
  return (
    <>
      <EylemSatiri>
        <IkincilDugme
          icon={acik ? <UpOutlined aria-hidden="true" /> : <DownOutlined aria-hidden="true" />}
          aria-expanded={acik}
          aria-controls={kimlik}
          aria-label={acik ? gizleErisim : gosterErisim}
          onClick={() => degistir(!acik)}
        >
          {acik ? gizleEtiketi : gosterEtiketi}
        </IkincilDugme>
      </EylemSatiri>
      <div
        id={kimlik}
        className={stiller.acilir}
        data-gecis="acilir"
        data-acik={acik || undefined}
        inert={!acik}
      >
        <div className={stiller.acilirIcerik}>{children}</div>
      </div>
    </>
  );
}
