import {execFileSync} from 'node:child_process'
import {resolve,basename} from 'node:path'
const slug=process.argv[2]
if(!slug||!/^[a-z0-9][a-z0-9-]{1,55}$/.test(slug))throw Error('Use npm run task -- short-task-name')
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim()
if(git('status','--porcelain'))throw Error('Start from a clean checkout so pending edits are never dropped.')
const root=git('rev-parse','--show-toplevel')
const dir=resolve(root,'..',basename(root)+'-'+slug)
git('worktree','add','-b','task/'+slug,dir,'HEAD')
console.log('Task checkout:',dir)
for(const args of [['ci','--ignore-scripts','--no-audit','--no-fund','--prefer-offline'],['run','build']]){
 execFileSync(process.execPath,[process.env.npm_execpath,...args],{cwd:dir,stdio:'inherit'})
}
