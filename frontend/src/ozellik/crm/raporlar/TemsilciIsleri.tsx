import { Link } from '@tanstack/react-router';
import { Drawer } from 'antd';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { altSayfaStilleri } from '@/katalog/altSayfa';
import { HataDurumu } from '@/katalog/HataDurumu';
import { useKapanincaKaldir } from '@/katalog/useKapanincaKaldir';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import { VeriGorunumu } from '@/katalog/VeriGorunumu';
import type { VeriModeli } from '@/katalog/VeriGorunumu/model';
import { YukleniyorDurumu } from '@/katalog/YukleniyorDurumu';
import { sayi } from '@/uygulama/bicim';
import { useYerlesim } from '@/uygulama/hooks/useYerlesim';
import ortak from '../ortak/crm.module.css';
import { Bolum } from '../ortak/parcalar';
import type { TemsilciOlcutu, TemsilciSatiri } from '../sorgular';
import { donemliBaslik, olcutAdi } from './adlar';
import stiller from './rapor.module.css';
import { SayiDugmesi } from './SayiDugmesi';
import type { RaporSuzgeciModeli } from './useRaporSuzgeci';
import { OLCUTLER, useTemsilciIsleri, type TemsilciPenceresiModeli } from './useTemsilciIsleri';

/** Dönem bu iki sayıyı değiştirmez. İkisi de bugünkü durumdur. */
const BUGUNKU: ReadonlySet<TemsilciOlcutu> = new Set(['geciken-gorev', 'aranmamis-aday']);

/** Sayının arkasındaki kayıtlar. Telefonda alttan, masaüstünde sağdan açılır. */
function KayitPenceresi({ model }: { model: TemsilciPenceresiModeli }) {
  const { t } = useTranslation();
  const genis = useYerlesim() === 'masaustu';
  const yasam = useKapanincaKaldir(model.acik);
  return (
    <Drawer
      open={model.acik}
      onClose={model.kapat}
      placement={genis ? 'right' : 'bottom'}
      size={genis ? 'min(100vw, 30rem)' : 'auto'}
      title={model.baslik}
      closable={{ 'aria-label': t('crm:islem.kapat') }}
      {...yasam}
      classNames={{ close: ortak.cekmeceKapat }}
      styles={genis ? undefined : altSayfaStilleri('icerik')}
    >
      {model.yukleniyor ? <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} /> : null}
      {model.hata !== null ? (
        <HataDurumu
          baslik={t('crm:durum.hataBaslik')}
          aciklama={model.hata}
          tekrarDene={model.tekrarDene}
          yuzey="yok"
        />
      ) : null}
      {!model.yukleniyor && model.hata === null ? (
        <>
          <p className={stiller.not}>
            {model.kayitlar.length === 0 ? t('crm:rapor.temsilci.kayitYok') : model.toplamCumlesi}
          </p>
          {model.sinirCumlesi ? <p className={stiller.not}>{model.sinirCumlesi}</p> : null}
          <ul className={stiller.kayitlar}>
            {model.kayitlar.map((k) => (
              <li key={k.anahtar} className={stiller.kayit}>
                <Link to={k.adres} className={stiller.kayitBaglantisi}>
                  {k.ad}
                </Link>
                {k.metin ? <span className={stiller.kayitMetni}>{k.metin}</span> : null}
                {k.gun ? <span className={stiller.kayitGunu}>{k.gun}</span> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Drawer>
  );
}

/** Temsilci başına iş sayıları. Sıfırdan büyük her sayı kendi kayıtlarını açan bir düğmedir. */
export function TemsilciIsleri({ suzgec }: { suzgec: RaporSuzgeciModeli }) {
  const { t } = useTranslation();
  const model = useTemsilciIsleri(suzgec);
  const { satirlar, donem, kayitlariAc } = model;
  const veri = useMemo<VeriModeli<TemsilciSatiri>>(
    () => ({
      sutunlar: [
        {
          anahtar: 'ad',
          baslik: t('crm:rapor.temsilci.ad'),
          deger: (s) => s.ad,
          birincil: true,
        },
        ...OLCUTLER.map(([olcut, alan]) => ({
          anahtar: olcut,
          baslik: donemliBaslik(t, olcutAdi(t, olcut), BUGUNKU.has(olcut) ? 'bugun' : donem),
          tur: 'tutar' as const,
          deger: (s: TemsilciSatiri) => (
            <SayiDugmesi
              deger={s[alan]}
              ad={s.ad}
              olcut={olcutAdi(t, olcut)}
              ac={() => kayitlariAc(olcut, s.kod)}
            />
          ),
        })),
      ],
      satirlar,
      satirAnahtari: (s) => s.kod,
    }),
    [satirlar, donem, kayitlariAc, t],
  );

  return (
    <Bolum baslik={t('crm:rapor.temsilci.baslik')}>
      {model.yukleniyor ? <YukleniyorDurumu metin={t('crm:durum.yukleniyor')} /> : null}
      {model.hata !== null ? (
        <HataDurumu
          baslik={t('crm:durum.hataBaslik')}
          aciklama={model.hata}
          tekrarDene={model.tekrarDene}
        />
      ) : null}
      {!model.yukleniyor && model.hata === null ? (
        <>
          {satirlar.length === 0 ? (
            <p className={ortak.cumle}>{t('crm:rapor.temsilci.bos')}</p>
          ) : (
            <>
              <p className={stiller.not}>
                {t('crm:rapor.temsilci.aciklama')} {t('crm:rapor.temsilci.bugunAciklama')}
              </p>
              <VeriGorunumu
                model={veri}
                baslik={t('crm:rapor.temsilci.baslik')}
                aiDugmesi={false}
              />
            </>
          )}
          {model.issizSayisi > 0 ? (
            <div className={stiller.issizler}>
              <p className={stiller.not}>
                {t('crm:rapor.temsilci.issizler', { sayi: sayi(model.issizSayisi) })}
              </p>
              <IkincilDugme onClick={model.hepsiniGoster}>
                {t('crm:rapor.temsilci.issizleriAcin')}
              </IkincilDugme>
            </div>
          ) : null}
        </>
      ) : null}
      <KayitPenceresi model={model.pencere} />
    </Bolum>
  );
}
