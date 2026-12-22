import { XCard } from '@ant-design/x-card';
import { useMemo, type ComponentType } from 'react';
import { useTranslation } from 'react-i18next';
import { BilgiKutusu } from '@/katalog/BilgiKutusu';
import { TaslakDegisiklikKarti } from '@/katalog/TaslakInceleme/xKart';
import type { KartGorunumu } from '@/baglanti/asistan';
import { AsistanKararKarti } from './AsistanKararKarti';
import { HakedisAciklamaKarti } from './HakedisAciklamaKarti';
import {
  BILESEN_ADLARI,
  kartiDogrula,
  kartKomutlari,
  komutlariDenetle,
  type DogrulanmisKart,
} from './katalog';
import { KaynakKarti } from './KaynakKarti';
import { SenaryoKarsilastirmaKarti } from './SenaryoKarsilastirmaKarti';
import stiller from './kartlar.module.css';

/**
 * X Cards bileşen haritası. Yalnız onaylı beş kart buradadır.
 * Haritada olmayan bir bileşen adı X Cards tarafından çizilmez.
 */
const BILESENLER: Record<
  (typeof BILESEN_ADLARI)[keyof typeof BILESEN_ADLARI],
  ComponentType<{ kart: never }>
> = {
  HakedisAciklamaKarti,
  SenaryoKarsilastirmaKarti,
  KararKarti: AsistanKararKarti,
  KaynakKarti,
  TaslakDegisiklikKarti,
};

/**
 * Asistan cevabındaki kartları doğrular ve X Cards ile çizer.
 * Önce kart kimliği ve verisi katalogla doğrulanır. Sonra her X Cards komutu koruyucudan geçer.
 * Katalogda olmayan kart ya da komut atılır.
 */
export function AsistanKartlari({ kartlar, onek }: { kartlar: KartGorunumu[]; onek: string }) {
  const { t } = useTranslation();
  const { gecerli, atilan } = useMemo(() => {
    const dogru: DogrulanmisKart[] = [];
    let atilanSayisi = 0;
    for (const kart of kartlar) {
      const sonuc = kartiDogrula(kart.katalogKimligi, kart.veri);
      if (sonuc) dogru.push(sonuc);
      else atilanSayisi += 1;
    }
    return { gecerli: dogru, atilan: atilanSayisi };
  }, [kartlar]);
  const denetim = useMemo(() => komutlariDenetle(kartKomutlari(gecerli, onek)), [gecerli, onek]);
  // Komutu atılan yüzey çizilmez. Yüzey yalnız kurulum komutu geçtiyse çizilir.
  const kurulanlar = useMemo(
    () =>
      new Set(
        denetim.gecerli.flatMap((k) => ('createSurface' in k ? [k.createSurface.surfaceId] : [])),
      ),
    [denetim],
  );
  const yuzeyler = gecerli.map((_, i) => `${onek}-${i}`).filter((id) => kurulanlar.has(id));
  const atilanToplam = atilan + denetim.atilan;
  if (yuzeyler.length === 0 && atilanToplam === 0) return null;
  return (
    <div className={stiller.kartlar}>
      <XCard.Box components={BILESENLER} commands={denetim.gecerli}>
        {yuzeyler.map((id) => (
          <XCard.Card key={id} id={id} />
        ))}
      </XCard.Box>
      {atilanToplam > 0 ? <BilgiKutusu>{t('asistan:kart.gosterilemedi')}</BilgiKutusu> : null}
    </div>
  );
}
