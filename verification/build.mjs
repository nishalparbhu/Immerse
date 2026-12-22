import {build} from 'esbuild'
import {cpSync,mkdirSync,readdirSync,existsSync,readFileSync} from 'node:fs'
import {join} from 'node:path'
const app='search-workflow-experiment/interaction-refinement'
const out=join('dist',app)
mkdirSync(out,{recursive:true})
for(const root of ['brand-first-trial','search-workflow-experiment/revised',app]){
 for(const file of readdirSync(root,{recursive:true})){
  if(!/\.(css|html|woff2|svg|txt)$/.test(file))continue
  cpSync(join(root,file),join('dist',root,file))
 }
}
await build({entryPoints:{premiere:app+'/entry.tsx','search-results.worker':app+'/search-results.worker.ts'},bundle:true,format:'iife',jsx:'automatic',target:'es2022',outdir:out,define:{'process.env.NODE_ENV':'"production"'},logOverride:{'ignored-bare-import':'silent'}})
for(const [,src] of readFileSync(join(out,'index.html'),'utf8').matchAll(/(?:href|src)="([^"]+)"/g)){
 if(!existsSync(join(out,src)))throw Error('Missing app asset '+src)
}
console.log('Built '+out+'/index.html')
