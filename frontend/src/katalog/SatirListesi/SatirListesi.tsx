import { RightOutlined } from '@ant-design/icons';
import { Checkbox, Flex } from 'antd';
import { HucreBaglantisi } from '@/katalog/VeriGorunumu/HucreBaglantisi';
import { birincilSutun } from '@/katalog/VeriGorunumu/model';
import { SATIR_AI_EYLEMLERI } from '@/katalog/VeriGorunumu/model';
import type { SatirAi, VeriModeli } from '@/katalog/VeriGorunumu/model';
import { aiDugmesiBaglami, aiOznitelikleri, type AiBaglami } from '@/katalog/ai';
import { AiDugmesi } from '@/katalog/AiDugmesi';
import { tanim } from './tanim';
import stiller from './SatirListesi.module.css';

export interface SatirListesiOzellikleri<T> {
  model: VeriModeli<T>;
  /** Listenin erişilebilir adı. */
  baslik?: string;
  /**
   * "kart": Her satır kendi beyaz yüzeyinde durur. Varsayılan budur.
   * "yok": Satırlar çerçevesiz durur. Liste zaten bir kartın içindeyse bunu seçin.
   * Kutu içinde kutu olmaz.
   */
  yuzey?: 'kart' | 'yok';
  /** Listenin AI bağlamı. Liste bütün olarak özetlenebilir. */
  ai?: AiBaglami;
  /** Her satırın AI bağlamı. Böylece her satır kendi kaydıdır. */
  satirAi?: SatirAi<T>;
  /**
   * Yanlışsa satırlar AI düğmesini çizmez. Varsayılan doğru.
   * Özellik satırlara kendi AI düğmesini koyduysa bunu kullanır. Böylece satırda tek düğme olur.
   */
  aiDugmesi?: boolean;
}

/**
 * Telefon görünümü. Her satır bir liste öğesidir. Tablo kullanılmaz.
 * Her satır beyaz bir yüzeydir. Üstte satırın adı, altta etiket ve değer çiftleri durur.
 * Tutar büyük yazılır. Durum küçük bir rozet olur. Bağlantılı satırın sağında ok vardır.
 * Satırın kaydı varsa AI düğmesi satırın sonunda, sağ üstte durur. Düğme yalnız simgedir.
 * Düğme bağlantının dışındadır. Böylece düğmeye basmak satırın sayfasını açmaz.
 * Listenin bütün bağlamı (`ai`) düğme çizmez. Bütün liste için düğme, listeyi taşıyan bölümdedir.
 */
export function SatirListesi<T>({
  model,
  baslik,
  yuzey = 'kart',
  ai,
  satirAi,
  aiDugmesi = true,
}: SatirListesiOzellikleri<T>) {
  const birincil = birincilSutun(model.sutunlar);
  const digerleri = model.sutunlar.filter((s) => s !== birincil);

  return (
    <ul
      className={stiller.liste}
      aria-label={baslik}
      data-yuzey={yuzey}
      {...aiOznitelikleri('satir-listesi', ai, tanim.ai.eylemler)}
    >
      {model.satirlar.map((satir) => {
        const adres = model.satirBaglantisi?.(satir);
        // Satırın kendisi bağlantıdır. Bağlantının içinde ikinci bağlantı olmaz, bu yüzden ayrı durur.
        const disBaglantilar = digerleri.flatMap((sutun) => {
          const hedef = sutun.baglanti?.(satir);
          return hedef ? [{ sutun, hedef }] : [];
        });
        const ciftler = digerleri.filter((s) => !disBaglantilar.some((b) => b.sutun === s));
        const icerik = (
          <Flex align="flex-start" className={stiller.duzen}>
            <Flex vertical className={stiller.metin}>
              {birincil ? <span className={stiller.birincil}>{birincil.deger(satir)}</span> : null}
              <dl className={stiller.ciftler}>
                {ciftler.map((sutun) => {
                  const tur = sutun.tur ?? 'metin';
                  return (
                    <div key={sutun.anahtar} className={stiller.cift} data-tur={tur}>
                      <dt className={stiller.etiket}>{sutun.baslik}</dt>
                      <dd className={stiller.deger} data-tur={tur}>
                        {tur === 'durum' ? (
                          <span className={stiller.rozet}>{sutun.deger(satir)}</span>
                        ) : (
                          sutun.deger(satir)
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </Flex>
            {adres ? <RightOutlined aria-hidden className={stiller.ok} /> : null}
          </Flex>
        );
        const baglam = satirAi?.(satir);
        const dugme = aiDugmesiBaglami(baglam, SATIR_AI_EYLEMLERI, aiDugmesi);
        return (
          <li
            key={model.satirAnahtari(satir)}
            className={stiller.satir}
            // Tablo satırındaki `data-row-key` gibi: satır kendi anahtarıyla bulunur.
            data-satir={model.satirAnahtari(satir)}
            data-ai-dugmeli={dugme ? '' : undefined}
            data-eylemli={model.satirEylemleri ? '' : undefined}
            data-secimli={model.secim ? '' : undefined}
            // Düğme varsa klavye düğmeye gelir. Satırın kendisi ayrıca odak almaz.
            {...aiOznitelikleri('satir-listesi-satiri', baglam, SATIR_AI_EYLEMLERI, !dugme)}
          >
            {model.secim ? (
              <Checkbox
                className={stiller.kutu}
                data-coklu-secim=""
                aria-label={model.secim.etiket(satir)}
                checked={model.secim.seciliMi(satir)}
                onChange={(olay) => model.secim?.degistir(satir, olay.target.checked)}
              />
            ) : null}
            {adres ? (
              <a href={adres} className={stiller.baglanti}>
                {icerik}
              </a>
            ) : (
              <div className={stiller.govde}>{icerik}</div>
            )}
            {model.satirEylemleri ? (
              <div className={stiller.satirEylemi}>{model.satirEylemleri.ciz(satir)}</div>
            ) : null}
            {disBaglantilar.length > 0 ? (
              <div className={stiller.disBaglantilar}>
                {disBaglantilar.map(({ sutun, hedef }) => (
                  <HucreBaglantisi
                    key={sutun.anahtar}
                    adres={hedef}
                    className={stiller.disBaglanti}
                  >
                    <span className={stiller.etiket}>{sutun.baslik}</span>
                    <span className={stiller.disDeger}>{sutun.deger(satir)}</span>
                  </HucreBaglantisi>
                ))}
              </div>
            ) : null}
            {dugme ? (
              <div className={stiller.satirSonu}>
                <AiDugmesi ai={dugme} yer="satir" />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
