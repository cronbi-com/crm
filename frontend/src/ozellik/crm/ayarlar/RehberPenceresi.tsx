import { Checkbox, Input } from 'antd';
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AnaDugme } from '@/katalog/AnaDugme';
import { HataDurumu } from '@/katalog/HataDurumu';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import stiller from '../ortak/crm.module.css';
import { IslemDurumu } from '../ortak/GorevListesi';
import { ListePenceresi } from '../ortak/liste/ListePenceresi';
import type { BaglantiTuru } from '../sorgular';
import baglantiStilleri from './Baglantilar.module.css';
import { useRehberPenceresi } from './useRehberPenceresi';

type Model = ReturnType<typeof useRehberPenceresi>;

function Kisiler({ model }: { model: Model }) {
  const { t } = useTranslation();
  if (model.bos) return null;
  return (
    <>
      <Input
        type="search"
        className={baglantiStilleri.arama}
        value={model.aranan}
        aria-label={t('crm:baglanti.rehber.ara')}
        placeholder={t('crm:baglanti.rehber.ara')}
        onChange={(olay) => model.ara(olay.target.value)}
      />
      {model.satirlar.length === 0 ? (
        <p className={stiller.cumle}>{t('crm:baglanti.rehber.sonucYok')}</p>
      ) : (
        <Checkbox
          className={baglantiStilleri.kisi}
          checked={model.hepsiSecili}
          indeterminate={model.kismenSecili}
          onChange={(olay) => model.hepsiniSec(olay.target.checked)}
        >
          {model.hepsiEtiketi}
        </Checkbox>
      )}
      <ul className={baglantiStilleri.kisiler} aria-label={t('crm:baglanti.rehber.liste')}>
        {model.satirlar.map((k) => (
          <li key={k.kimlik}>
            <Checkbox
              className={baglantiStilleri.kisi}
              checked={k.secili}
              onChange={(olay) => model.sec(k.kimlik, olay.target.checked)}
            >
              <span className={baglantiStilleri.kisiBilgisi}>
                <span>{k.ad}</span>
                {k.bilgi.map((x) => (
                  <span key={x} className={stiller.ikincilCumle}>
                    {x}
                  </span>
                ))}
              </span>
            </Checkbox>
          </li>
        ))}
      </ul>
      {model.dahaVar ? (
        <IkincilDugme onClick={model.dahaFazla}>{t('crm:baglanti.rehber.dahaFazla')}</IkincilDugme>
      ) : null}
    </>
  );
}

function Icerik({ model }: { model: Model }) {
  const { t } = useTranslation();
  if (model.durum === 'yukleniyor')
    return <YukleniyorDurumu bicim="satirlar" metin={t('crm:durum.yukleniyor')} />;
  if (model.durum !== 'hazir')
    return (
      <HataDurumu
        baslik={t('crm:durum.hataBaslik')}
        aciklama={model.hataMesaji}
        tekrarDene={model.tekrarDene}
      />
    );
  return (
    <>
      <p className={stiller.cumle}>{model.cumle}</p>
      <Kisiler model={model} />
      {model.atlanan.length > 0 ? (
        <section aria-label={t('crm:baglanti.rehber.atlanan')}>
          <h3 className={stiller.kartAdi}>{t('crm:baglanti.rehber.atlanan')}</h3>
          <ul className={baglantiStilleri.kisiler}>
            {model.atlanan.map((a, i) => (
              <li key={`${i}-${a.ad}`}>
                <p className={stiller.cumle}>{a.ad}</p>
                <p className={stiller.ikincilCumle}>{a.neden}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

/**
 * Rehberdeki yeni kişileri seçme penceresi. Kullanıcının özel kişileri CRM'e kendiliğinden girmez.
 * Kullanıcı yalnız iş kişilerini seçer. Eklenen kişi sonra iki yerde birlikte güncellenir.
 */
export function RehberPenceresi({
  tur,
  acik,
  kapat,
}: {
  tur: BaglantiTuru;
  acik: boolean;
  kapat: () => void;
}) {
  const { t } = useTranslation();
  const model = useRehberPenceresi(tur, acik);
  // Kişiler eklenince düğme kapanır. Odak kaybolmasın diye sonuç cümlesine geçer.
  const sonucAlani = useRef<HTMLDivElement>(null);
  return (
    <ListePenceresi
      acik={acik}
      kapat={kapat}
      baslik={t('crm:baglanti.rehber.baslik')}
      genislik="32rem"
      alt={
        <>
          <div ref={sonucAlani} tabIndex={-1} data-rehber-sonucu>
            <IslemDurumu sonuc={model.sonuc} hata={model.sinirCumlesi ?? model.hata} />
          </div>
          {model.durum === 'hazir' && !model.bos ? (
            <AnaDugme
              disabled={model.secilen === 0 || model.sinirCumlesi !== null}
              loading={model.bekliyor}
              onClick={() => model.ekle(() => sonucAlani.current?.focus())}
            >
              {model.secilen === 0
                ? t('crm:baglanti.rehber.ekle')
                : t('crm:baglanti.rehber.ekleSayili', { sayi: model.secilen })}
            </AnaDugme>
          ) : (
            <IkincilDugme onClick={kapat}>{t('crm:baglanti.rehber.kapat')}</IkincilDugme>
          )}
        </>
      }
    >
      <Icerik model={model} />
    </ListePenceresi>
  );
}
