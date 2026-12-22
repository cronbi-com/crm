import { useNavigate, useSearch } from '@tanstack/react-router';
import { Badge } from 'antd';
import { SekmeGrubu } from '@/katalog/SekmeGrubu';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BosDurum } from '@/katalog/BosDurum';
import { HataDurumu } from '@/katalog/HataDurumu';
import { SayfaBasligi } from '@/katalog/SayfaBasligi';
import { UyariKutusu } from '@/katalog/UyariKutusu';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import type { KararSecimi } from '../model';
import {
  KARAR_SEKMELERI,
  sekmeleriKur,
  sekmeOku,
  useKararlar,
  type KararKartVerisi,
  type KararSekmesi,
} from '../useKararlar';
import { KararCekmecesi } from './KararCekmecesi';
import { KararKartiTelefon } from './KararKartiTelefon';
import { KararTaslakCekmecesi } from '../parcalar/KararTaslakCekmecesi';
import { useKararTaslagi } from '../useKararTaslagi';
import { bosCumlesi, sekmeAdi, sekmeCumlesi } from '../parcalar/metinler';
import stiller from './KararlarTelefon.module.css';

const EKRAN_YOLU = '/yonetim/kararlar';

/**
 * Telefonda karar kutusu.
 * Üstte süzgeç sekmeleri ve sayıları durur. Altta kararlar son güne göre sıralanır.
 * Seçili sekme adreste `durum` olarak durur. Böylece adres paylaşılabilir.
 */
export function KararlarTelefon({ adresKimligi }: { adresKimligi: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const arama = useSearch({ strict: false }) as Record<string, unknown>;
  const sekme = sekmeOku(arama.durum);
  const model = useKararlar();
  const taslak = useKararTaslagi();
  const taslakAcanRef = useRef<HTMLElement | null>(null);
  const [acikKarar, setAcikKarar] = useState<KararKartVerisi | null>(null);
  const [gonderilen, setGonderilen] = useState<KararSecimi | null>(null);
  const acanRef = useRef<HTMLElement | null>(null);
  const sonucRef = useRef<HTMLParagraphElement>(null);
  const sonucaOdaklan = useRef(false);

  useEffect(() => {
    if (model.durum === 'yetkiYok') {
      void navigate({ to: '/yetki-yok', replace: true });
    }
  }, [model.durum, navigate]);

  const baslik = (
    <SayfaBasligi
      baslik={t(`yonetim-kararlar:rotalar.${adresKimligi}.baslik`)}
      aciklama={t(`yonetim-kararlar:rotalar.${adresKimligi}.soru`)}
    />
  );

  if (model.durum === 'yukleniyor' || model.durum === 'yetkiYok') {
    return (
      <div className={stiller.kok}>
        {baslik}
        <YukleniyorDurumu />
      </div>
    );
  }
  if (model.durum === 'hata') {
    return (
      <div className={stiller.kok}>
        {baslik}
        <HataDurumu tekrarDene={model.tekrarDene} />
      </div>
    );
  }

  const { sayilar, gorunen } = sekmeleriKur(model.kartlar, sekme);

  function sekmeSec(yeni: KararSekmesi) {
    void navigate({
      to: EKRAN_YOLU,
      search: yeni === 'bekleyen' ? {} : { durum: yeni },
      replace: true,
    });
  }

  function kararVer(karar: KararKartVerisi, acan: HTMLElement) {
    acanRef.current = acan;
    setAcikKarar(karar);
  }

  async function sec(secim: KararSecimi) {
    if (!acikKarar) return;
    setGonderilen(secim);
    const basarili = await model.sec(acikKarar.no, secim);
    setGonderilen(null);
    if (basarili) {
      // Başarılı seçimde kart düğmesi kaybolur. Odak sonuç cümlesine gider.
      sonucaOdaklan.current = true;
      setAcikKarar(null);
    }
  }

  function kapandi() {
    if (sonucaOdaklan.current) {
      sonucaOdaklan.current = false;
      sonucRef.current?.focus();
      return;
    }
    if (acanRef.current?.isConnected) acanRef.current.focus();
  }

  let sonucMetni = '';
  if (model.sonSecim === 'onayla') sonucMetni = t('yonetim-kararlar:sonuc.onaylandi');
  if (model.sonSecim === 'reddet') sonucMetni = t('yonetim-kararlar:sonuc.reddedildi');

  const secenekler = KARAR_SEKMELERI.map((s) => ({
    value: s,
    label: (
      <span className={stiller.secenek}>
        <span>{sekmeAdi(t, s)}</span>
        <Badge
          count={sayilar[s]}
          showZero
          overflowCount={99}
          className={stiller.sayac}
          data-ton={s === 'geciken' && sayilar[s] > 0 ? 'uyari' : 'notr'}
        />
      </span>
    ),
  }));

  return (
    <div className={stiller.kok}>
      {baslik}

      <div className={stiller.suzgec}>
        <SekmeGrubu<KararSekmesi>
          blok
          options={secenekler}
          value={sekme}
          onChange={sekmeSec}
          aria-label={t('yonetim-kararlar:telefon.sekmeEtiketi')}
          className={stiller.sekmeler}
        />
        <p className={stiller.sekmeCumlesi}>{sekmeCumlesi(t, sekme, sayilar[sekme])}</p>
      </div>

      <div role="status" className={stiller.sonuc}>
        {sonucMetni ? (
          <p ref={sonucRef} tabIndex={-1} className={stiller.sonucCumlesi}>
            {sonucMetni}
          </p>
        ) : null}
      </div>
      {model.secimHatasi !== null && acikKarar === null ? (
        <UyariKutusu>{model.secimHatasi || t('yonetim-kararlar:sonuc.hata')}</UyariKutusu>
      ) : null}

      {gorunen.length > 0 ? (
        <ul className={stiller.liste} aria-label={sekmeAdi(t, sekme)}>
          {gorunen.map((karar) => (
            <li key={karar.no} className={stiller.oge}>
              <KararKartiTelefon
                karar={karar}
                kararVer={kararVer}
                taslakAc={(k, acan) => {
                  taslakAcanRef.current = acan;
                  taslak.ac(k);
                }}
              />
            </li>
          ))}
        </ul>
      ) : (
        <BosDurum
          baslik={bosCumlesi(t, sekme)}
          aciklama={t('yonetim-kararlar:telefon.bos.aciklama')}
        />
      )}

      <KararTaslakCekmecesi
        model={taslak}
        yerlesim="telefon"
        kapandi={() => {
          if (taslakAcanRef.current?.isConnected) taslakAcanRef.current.focus();
        }}
      />

      <KararCekmecesi
        karar={acikKarar}
        gonderilen={gonderilen}
        hata={model.secimHatasi}
        sec={(secim) => void sec(secim)}
        kapat={() => setAcikKarar(null)}
        kapandi={kapandi}
      />
    </div>
  );
}
