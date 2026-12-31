import { readdirSync } from "node:fs";
import { join } from "node:path";
const root = "/assets/screenshots/bibliotheca";
export function cityPhotos(city: {region:string;slug:string}): string[] {
 const folder = root + "/" + city.region.toLowerCase() + "/" + city.slug;
 let names:string[]=[];
 try { names = readdirSync(join(process.cwd(),"public",folder.slice(1)),{withFileTypes:true}).filter(e=>e.isFile() && /\.(webp|png|jpe?g|avif)$/i.test(e.name)).map(e=>e.name); } catch (error) { if ((error as NodeJS.ErrnoException).code!=="ENOENT") throw error; }
 return names.sort((a,b)=>Number(!/^panorama/i.test(a))-Number(!/^panorama/i.test(b)) || a.localeCompare(b,undefined,{numeric:true})).map(name=>folder+"/"+encodeURIComponent(name));
}
