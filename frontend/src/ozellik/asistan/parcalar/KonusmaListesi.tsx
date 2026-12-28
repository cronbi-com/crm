import { DeleteOutlined, EllipsisOutlined, PlusOutlined } from '@ant-design/icons';
import { Conversations } from '@ant-design/x';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IkincilDugme } from '@/katalog/IkincilDugme';
import type { NiyetYuzeyiModeli } from '../model/useNiyetYuzeyi';
import { AcDugmesi } from './AcDugmesi';
import stiller from './parcalar.module.css';

/**
 * Konuşmalar. Geniş panelde solda durur ve hep açıktır.
 * Dar panelde tek satırdır: solda listeyi açan düğme, sağda yazısız "Yeni konuşma" düğmesi.
 * Hangi görünümün çizileceğini stil dosyası panelin genişliğine göre seçer.
 */
export function KonusmaListesi({
  vm,
  soruyaGit,
}: {
  vm: NiyetYuzeyiModeli;
  soruyaGit: () => void;
}) {
  const { t } = useTranslation();
  const kimlik = useId();
  const dugme = useRef<HTMLButtonElement>(null);
  const [acik, acikAyarla] = useState(false);
  const yeni = () => {
    acikAyarla(false);
    vm.yeniKonusma();
    soruyaGit();
  };
  const sec = (anahtar: string) => {
    vm.konusmaSec(anahtar);
    if (!acik) return;
    // Liste kapanınca odak listeyi açan düğmeye döner.
    acikAyarla(false);
    dugme.current?.focus();
  };
  return (
    <section
      aria-labelledby={`${kimlik}-baslik`}
      className={stiller.konusmaBolumu}
      data-tek={(vm.konusmalar.length < 2 && vm.mesajlar.length === 0) || undefined}
    >
      <h2 id={`${kimlik}-baslik`} className={stiller.gizli}>
        {t('asistan:panel.konusmalarBasligi')}
      </h2>
      <div className={stiller.konusmaSatiri}>
        <AcDugmesi acik={acik} degistir={acikAyarla} parca={`${kimlik}-liste`} dugmeRef={dugme}>
          {t('asistan:panel.konusmalarBasligi')}
        </AcDugmesi>
        <IkincilDugme
          yalnizSimge
          icon={<PlusOutlined aria-hidden />}
          aria-label={t('asistan:panel.yeniKonusma')}
          title={t('asistan:panel.yeniKonusma')}
          onClick={yeni}
        />
      </div>
      <div className={stiller.yeniKonusma}>
        <IkincilDugme block icon={<PlusOutlined aria-hidden />} onClick={yeni}>
          {t('asistan:panel.yeniKonusma')}
        </IkincilDugme>
      </div>
      <div
        id={`${kimlik}-liste`}
        className={stiller.konusmaListesi}
        data-gecis="acilir"
        data-acik={acik || undefined}
      >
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
          onActiveChange={(anahtar) => sec(String(anahtar))}
          rootClassName={stiller.konusmalar}
          classNames={{ item: stiller.konusma }}
        />
      </div>
    </section>
  );
}
