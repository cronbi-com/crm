import { BolgePenceresi } from './BolgePenceresi';
import { FiltrePenceresi } from './FiltrePenceresi';
import { GorunumPenceresi } from './GorunumPenceresi';
import { SiralamaPenceresi } from './SiralamaPenceresi';
import { SutunPenceresi } from './SutunPenceresi';
import type { ListeDenetimi } from './useListeDenetimi';

/** Pencereler ayrı bir parçadadır (chunk). Kullanıcı ilk düğmeye basınca iner. */
export default function ListePencereleri({
  denetim,
  sayili,
}: {
  denetim: ListeDenetimi;
  sayili: boolean;
}) {
  return (
    <>
      <BolgePenceresi denetim={denetim} sayili={sayili} />
      <FiltrePenceresi denetim={denetim} sayili={sayili} />
      <SiralamaPenceresi denetim={denetim} />
      <SutunPenceresi denetim={denetim} />
      <GorunumPenceresi denetim={denetim} />
    </>
  );
}
