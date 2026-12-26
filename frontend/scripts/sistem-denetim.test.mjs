import { expect, it } from 'vitest';
import { cssSorunlari, tsxSorunlari } from './sistem-denetim.mjs';

it('antd düğmesine ölçü yazan stil yakalanır', () => {
  const css = '.satir {\n  gap: 8px;\n}\n\n.satir :global(.ant-btn) {\n  min-height: 58px;\n}\n';
  expect(cssSorunlari(css)).toEqual([{ satir: 5, mesaj: 'düğme ölçüsü yazılmış: min-height' }]);
});

it('ölçü yazmayan antd düğmesi kuralı serbesttir', () => {
  expect(cssSorunlari('.satir :global(.ant-btn) { flex: 1; }')).toEqual([]);
  expect(cssSorunlari('.x :global(.ant-btn-icon) { font-size: 1rem; }')).toEqual([]);
});

it('ortak düğmenin sınıfı ölçü yazarsa yakalanır', () => {
  const tsx =
    '<IkincilDugme\n  className={`${stiller.genis} ${stiller.ara}`}\n  onClick={() => ac()}\n/>';
  const css =
    '.genis { flex: 1; }\n@media (max-width: 40em) {\n  .kap .ara { padding-inline: 4px; }\n}';
  expect(tsxSorunlari(tsx, css)).toEqual([
    { satir: 3, mesaj: 'ortak düğmenin .ara sınıfı ölçü yazıyor: padding-inline' },
  ]);
});

it('düğmenin çevresindeki kutu ölçü yazabilir', () => {
  const tsx = '<IkincilDugme onClick={ac}>Açın</IkincilDugme>\n<p className={stiller.metin}>x</p>';
  expect(tsxSorunlari(tsx, '.metin { font-size: 1rem; }')).toEqual([]);
});

it("ekranlar antd'nin çıplak düğmesini kullanamaz", () => {
  expect(tsxSorunlari("import { Avatar, Button } from 'antd';", '')).toHaveLength(1);
  expect(tsxSorunlari("import { FloatButton } from 'antd';", '')).toEqual([]);
});

it('sınıfı olmayan düğmeden sonra gelen düğme de okunur', () => {
  const tsx =
    '<IkincilDugme onClick={() => ac()}>Bir</IkincilDugme>\n<AnaDugme className={stiller.dar}>İki</AnaDugme>';
  expect(tsxSorunlari(tsx, '.dar { height: 2rem; }')).toHaveLength(1);
});
