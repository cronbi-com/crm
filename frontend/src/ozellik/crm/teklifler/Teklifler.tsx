import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { DurumEtiketi } from '@/katalog/DurumEtiketi';
import { SorguDurumu } from '../firsatlar/gorunumler/SorguDurumu';
import stiller from '../ortak/crm.module.css';
import { KartEylemleri } from '../ortak/kart/KartEylemleri';
import { TEKLIF_ETIKETI } from '../ortak/model';
import { Bolum, KayitKarti } from '../ortak/parcalar';
import { useFirsatIzinleri } from '../ortak/useIzinler';
import { useTekliflerSorgusu, type Teklif } from '../sorgular';
import { teklifEngeli } from './duzenlemeEngeli';
import { TeklifTutari } from './Paketler';

/** Satır düğmesinin beklediği biçim. Engel yoksa kaydın kendi sayfası formla açılır. */
const engelliDuzenleme = (engel: string | null) => (engel ? { engel } : undefined);

/** Teklifin düzenleme ve silme düğmeleri. */
export function TeklifEylemleri({ teklif, acik }: { teklif: Teklif; acik: boolean }) {
  const { t } = useTranslation();
  const ad = t('crm:teklif.kod', { kod: teklif.kod });
  return (
    <KartEylemleri
      ad={ad}
      telefon={null}
      yonetim={{
        kayit: { tur: 'teklifler', kod: teklif.kod, ad, surum: teklif.surum },
        // Yalnız açık fırsatın taslağı düzenlenir. Gönderilen teklif kopyalanır.
        duzenle: engelliDuzenleme(teklifEngeli(t, teklif.durum, acik)),
      }}
    />
  );
}

/**
 * Fırsatın teklifleri ve "Teklif hazırlayın" bağlantısı.
 * Kapalı fırsatta yeni teklif hazırlanmaz. Eski teklifler görünür.
 * Yazamayan kullanıcı teklifleri görür ama yeni teklif hazırlayamaz.
 * En yeni teklif adımın başındaysa burada yalnız eski teklifler durur. Eski teklif yoksa bölüm çizilmez.
 */
export function Teklifler({
  firsatKodu,
  acik,
  sonTeklifUstte = false,
}: {
  firsatKodu: string;
  acik: boolean;
  sonTeklifUstte?: boolean;
}) {
  const { t } = useTranslation();
  // Son teklif üstteyse hatayı o bölüm gösterir. Bu bölüm teklifi yeniden isterse sayfa oynar.
  const sorgu = useTekliflerSorgusu(firsatKodu, { hatadaYenidenIste: !sonTeklifUstte });
  const izin = useFirsatIzinleri();
  // Üstteki bölüm yüklenmeyi ve hatayı zaten gösterir.
  if (sonTeklifUstte && (sorgu.data?.length ?? 0) < 2) return null;
  const baslik = sonTeklifUstte ? t('crm:teklif.eskiTeklifler') : t('crm:teklif.listeBasligi');
  return (
    <Bolum baslik={baslik}>
      <SorguDurumu sorgu={sorgu}>
        {(teklifler) =>
          teklifler.length === 0 ? (
            <p className={stiller.ikincilCumle}>{t('crm:teklif.bos')}</p>
          ) : (
            <ul className={stiller.liste} aria-label={baslik}>
              {teklifler.slice(sonTeklifUstte ? 1 : 0).map((teklif) => (
                <KayitKarti
                  key={teklif.kod}
                  kod={teklif.kod}
                  adres={`/crm/teklifler/${teklif.kod}`}
                  baslik={t('crm:teklif.kod', { kod: teklif.kod })}
                  eylemler={<TeklifEylemleri teklif={teklif} acik={acik} />}
                >
                  <div className={stiller.etiketler}>
                    <DurumEtiketi durum={TEKLIF_ETIKETI[teklif.durum]} metin={teklif.durum_adi} />
                  </div>
                  <TeklifTutari teklif={teklif} />
                </KayitKarti>
              ))}
            </ul>
          )
        }
      </SorguDurumu>
      {acik && izin.yazabilir && !sonTeklifUstte ? (
        <Link to={`/crm/firsatlar/${firsatKodu}/teklif`} className={stiller.kayitBaglantisi}>
          {t('crm:teklif.hazirla')}
        </Link>
      ) : null}
    </Bolum>
  );
}
