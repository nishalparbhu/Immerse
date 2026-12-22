import {draft} from './pull-request.mjs'
import {execFileSync} from 'node:child_process'
const git=(...args)=>execFileSync('git',args,{encoding:'utf8',windowsHide:true}).trim()
const base=process.argv[2]??'codex/immerse-development'
const branch=git('branch','--show-current')
const head=git('rev-parse','HEAD')
if(!/^task\/[a-z0-9][a-z0-9-]{1,55}$/.test(branch))throw Error('Publish only from a task/short-name branch')
if(!['main','codex/immerse-development'].includes(base))throw Error('Invalid target branch')
const repo='https://github.com/nishalparbhu/Immerse'
const check=()=>{
 if(git('remote','get-url','--push','--all','origin')!==repo+'.git')throw Error('Unexpected GitHub destination')
 if(git('status','--porcelain')||git('rev-parse','HEAD')!==head||git('branch','--show-current')!==branch)throw Error('Commit reviewed files first and keep the checkout unchanged')
}
check()
git('fetch','origin',base)
const comparison=git('rev-parse','FETCH_HEAD')
git('merge-base','--is-ancestor',comparison,head)
if(comparison===head||!git('diff','--name-only',comparison,head))throw Error('No changes to publish')
execFileSync(process.execPath,['verification/workflow/ci.mjs'],{stdio:'inherit',env:{...process.env,IMMERSE_BASE_SHA:comparison}})
check()
git('push','--set-upstream','origin',branch+':refs/heads/'+branch)
console.log('Published',branch,head,'for draft PR into',base)
try{
 console.log('Pull request:',await draft({branch,base,head,comparison}))
}catch(error){
 console.error('Branch pushed. PR needs attention.',error.message)
 console.error(repo+'/compare/'+base+'...'+branch+'?expand=1')
 process.exitCode=1
}
