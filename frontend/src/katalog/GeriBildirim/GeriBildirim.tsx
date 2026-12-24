import { DislikeOutlined, LikeOutlined } from '@ant-design/icons';
import { Input } from 'antd';
import { useId, useState, type FormEvent } from 'react';
import { aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { Acilir } from '@/katalog/Gecis';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import cubuk from '../AiEylemCubugu/AiEylemCubugu.module.css';
import { tanim } from './tanim';
import stiller from './GeriBildirim.module.css';

export type GeriBildirimDegeri = 'iyi' | 'kotu';

/** Parçanın metinleri. Ekran kendi çeviri dosyasından verir. */
export interface GeriBildirimMetinleri {
  /** Grubun erişilebilir adı. Örneğin "Bu cevap faydalı mı?". */
  soru: string;
  iyi: string;
  kotu: string;
  /** Neden alanının görünür etiketi. */
  nedenEtiketi: string;
  /** Neden alanının gönderme düğmesi. Fiille biter. */
  nedenGonder: string;
  /** Değer gönderilince görünen sessiz cümle. */
  alindi: string;
  /** Neden gönderilince görünen sessiz cümle. */
  nedenAlindi: string;
  /** Gönderilemezse görünen sessiz cümle. Ekran yine çalışır. */
  hata: string;
}

export interface GeriBildirimOzellikleri {
  metinler: GeriBildirimMetinleri;
  /**
   * Geri bildirimi gönderir. Parça sonucu beklemez. Ekran bu sırada kullanılabilir.
   * Neden verildiyse aynı değer nedenle yeniden gönderilir. Sunucu öncekinin yerine yazar.
   */
  gonder: (deger: GeriBildirimDegeri, neden?: string) => Promise<void>;
  /** Kısa nedenin en çok harf sayısı. Varsayılan 280. */
  enCokHarf?: number;
  /** Parçanın AI bağlamı. */
  ai?: AiBaglami;
}

type Durum = 'bos' | 'alindi' | 'neden-alindi' | 'hata';

/**
 * Bir cevap için "Faydalı" ve "Faydalı değil" düğmeleri.
 * Düğmeler ana AI eylem çubuğunun "satir" görünümünü kalıtır. Seçili düğme `aria-pressed` taşır.
 * "Faydalı değil" seçilince isteğe bağlı kısa bir neden alanı açılır.
 * Gönderme hiçbir zaman ekranı beklemeye almaz. Sonuç sessiz bir durum satırında yazar.
 */
export function GeriBildirim({ metinler, gonder, enCokHarf = 280, ai }: GeriBildirimOzellikleri) {
  const kimlik = useId();
  const [deger, degerAyarla] = useState<GeriBildirimDegeri | null>(null);
  const [neden, nedenAyarla] = useState('');
  const [durum, durumAyarla] = useState<Durum>('bos');

  function yolla(yeni: GeriBildirimDegeri, metin?: string) {
    const sonrakiDurum: Durum = metin ? 'neden-alindi' : 'alindi';
    durumAyarla(sonrakiDurum);
    gonder(yeni, metin).catch(() => durumAyarla('hata'));
  }

  function sec(yeni: GeriBildirimDegeri) {
    if (deger === yeni) return;
    degerAyarla(yeni);
    nedenAyarla('');
    yolla(yeni);
  }

  function nedenGonder(olay: FormEvent) {
    olay.preventDefault();
    const metin = neden.trim();
    if (!metin || deger !== 'kotu') return;
    yolla('kotu', metin);
  }

  const durumMetni =
    durum === 'alindi'
      ? metinler.alindi
      : durum === 'neden-alindi'
        ? metinler.nedenAlindi
        : durum === 'hata'
          ? metinler.hata
          : '';

  return (
    <div className={stiller.kok} {...aiOznitelikleri('geri-bildirim', ai, tanim.ai.eylemler)}>
      <div role="group" aria-label={metinler.soru} className={cubuk.kok} data-bicim="satir">
        <button
          type="button"
          className={cubuk.dugme}
          aria-pressed={deger === 'iyi'}
          onClick={() => sec('iyi')}
        >
          <LikeOutlined aria-hidden />
          <span>{metinler.iyi}</span>
        </button>
        <button
          type="button"
          className={cubuk.dugme}
          aria-pressed={deger === 'kotu'}
          onClick={() => sec('kotu')}
        >
          <DislikeOutlined aria-hidden />
          <span>{metinler.kotu}</span>
        </button>
      </div>
      {/* Neden formu akışta belirir ve kaybolur. İki yönde de hareketle gelir ve gider. */}
      <Acilir acik={deger === 'kotu' && durum !== 'neden-alindi'}>
        {deger === 'kotu' && durum !== 'neden-alindi' ? (
          <form className={stiller.neden} onSubmit={nedenGonder}>
            <label htmlFor={`${kimlik}-neden`} className={stiller.etiket}>
              {metinler.nedenEtiketi}
            </label>
            <div className={stiller.satir}>
              <Input
                id={`${kimlik}-neden`}
                value={neden}
                maxLength={enCokHarf}
                onChange={(olay) => nedenAyarla(olay.target.value)}
                className={stiller.girdi}
              />
              <IkincilDugme htmlType="submit" disabled={!neden.trim()}>
                {metinler.nedenGonder}
              </IkincilDugme>
            </div>
          </form>
        ) : null}
      </Acilir>
      <p role="status" className={stiller.durum}>
        {durumMetni}
      </p>
    </div>
  );
}
