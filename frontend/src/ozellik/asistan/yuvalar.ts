import { yuvaKaydet } from '@/uygulama/yuvalar';
import { CalismaSeridiYuvasi } from './CalismaSeridiYuvasi';
import { NiyetCubugu } from './NiyetCubugu';

/**
 * Asistan özelliğinin kabuk yuvaları.
 * Niyet yüzeyi ve süren işler şeridi bütün masaüstü sayfalarında görünür.
 */
yuvaKaydet('niyet-yuzeyi', NiyetCubugu);
yuvaKaydet('calisma-seridi', CalismaSeridiYuvasi);
