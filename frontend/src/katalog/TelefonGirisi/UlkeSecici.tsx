import { Input, Modal } from 'antd';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from '@/tasarim/simge';
import { ulkeAra } from './ulkeArama';
import type { Ulke } from './ulkeler';
import stiller from './TelefonGirisi.module.css';

function Bayrak({ children }: { children: string }) {
  return (
    <span className={stiller.bayrak} aria-hidden="true">
      {children}
    </span>
  );
}

/** Fareyle ya da kalemle çalışan kişi hemen yazar. Dokunmatik ekranda klavye listeyi örtmesin. */
function hemenYazilirMi(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
}

/** Arama kutusu ve ülke listesi. Pencere her açılışta boş aramayla başlar. */
function UlkeListesi({ secili, sec }: { secili: Ulke; sec: (ulke: Ulke) => void }) {
  const { t } = useTranslation();
  const kimlik = useId();
  const [yazilan, setYazilan] = useState('');
  const [etkin, setEtkin] = useState(0);
  const { ulkeler, bulundu } = ulkeAra(yazilan);
  const secenekKimligi = (iso: string) => `${kimlik}-${iso}`;
  const etkinUlke = ulkeler[etkin];

  function tusBasildi(olay: KeyboardEvent) {
    if (olay.key === 'Enter') {
      olay.preventDefault();
      if (etkinUlke) sec(etkinUlke);
      return;
    }
    if (olay.key !== 'ArrowDown' && olay.key !== 'ArrowUp') return;
    olay.preventDefault();
    const yeni = (etkin + (olay.key === 'ArrowDown' ? 1 : -1) + ulkeler.length) % ulkeler.length;
    setEtkin(yeni);
    const iso = ulkeler[yeni]?.iso;
    if (iso) document.getElementById(secenekKimligi(iso))?.scrollIntoView?.({ block: 'nearest' });
  }

  return (
    <div className={stiller.pencere}>
      <Input
        size="large"
        role="combobox"
        aria-label={t('form:telefon.ulkeArayin')}
        aria-expanded
        aria-autocomplete="list"
        aria-controls={`${kimlik}-liste`}
        aria-activedescendant={etkinUlke ? secenekKimligi(etkinUlke.iso) : undefined}
        prefix={<MagnifyingGlassIcon aria-hidden size={20} />}
        placeholder={t('form:telefon.ulkeOrnegi')}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="done"
        value={yazilan}
        onChange={(olay) => {
          setYazilan(olay.target.value);
          setEtkin(0);
        }}
        onKeyDown={tusBasildi}
      />
      <p role="status" className={stiller.uyari} hidden={bulundu}>
        {bulundu ? null : t('form:telefon.ulkeBulunamadi')}
      </p>
      <ul
        id={`${kimlik}-liste`}
        role="listbox"
        aria-label={t('form:telefon.ulkeListesi')}
        className={stiller.liste}
      >
        {ulkeler.map((ulke, sira) => (
          <li
            key={ulke.iso}
            id={secenekKimligi(ulke.iso)}
            role="option"
            aria-selected={ulke.iso === secili.iso}
            data-etkin={sira === etkin || undefined}
            className={stiller.satir}
            // Fare ve ok tuşu aynı satırı boyar. İki satır aynı anda seçili görünmez.
            onPointerMove={() => setEtkin(sira)}
            onClick={() => sec(ulke)}
          >
            <Bayrak>{ulke.bayrak}</Bayrak>
            <span className={stiller.ad}>{ulke.ad}</span>
            <span className={stiller.kod}>{`+${ulke.kod}`}</span>
            <span className={stiller.isaret}>
              {ulke.iso === secili.iso ? <CheckIcon aria-hidden size={20} /> : null}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Bayrak, kod ve ok gösteren düğme. Dokununca aranabilir ülke penceresi açılır. */
export function UlkeSecici({
  ulke,
  sec,
  disabled,
}: {
  ulke: Ulke;
  sec: (iso: string) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [acik, setAcik] = useState(false);
  const icerik = useRef<HTMLDivElement>(null);

  return (
    <>
      <button
        type="button"
        className={stiller.ulkeDugmesi}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-label={t('form:telefon.ulkeDegistirin', { ulke: ulke.ad, kod: ulke.kod })}
        onClick={() => setAcik(true)}
      >
        <Bayrak>{ulke.bayrak}</Bayrak>
        <span>{`+${ulke.kod}`}</span>
        <CaretDownIcon aria-hidden size={16} />
      </button>
      <Modal
        open={acik}
        onCancel={() => setAcik(false)}
        title={t('form:telefon.ulkeSecin')}
        width="min(100vw - 2rem, 26rem)"
        footer={null}
        closable={{ 'aria-label': t('form:telefon.kapatin') }}
        destroyOnHidden
        afterOpenChange={(acildi) => {
          if (acildi && hemenYazilirMi()) icerik.current?.querySelector('input')?.focus();
        }}
      >
        <div ref={icerik}>
          <UlkeListesi
            secili={ulke}
            sec={(yeni) => {
              sec(yeni.iso);
              setAcik(false);
            }}
          />
        </div>
      </Modal>
    </>
  );
}
