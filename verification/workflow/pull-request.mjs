import {spawnSync} from 'node:child_process'

export async function draft({branch,base,head,comparison},request=github) {
  const owner='nishalparbhu'
  const query=new URLSearchParams({head:owner+':'+branch,state:'open'})
  const open=await request('/pulls?'+query)
  if(open.length>1)throw Error('Review the existing pull requests for this branch')
  const matches=pr=>pr.head.sha===head&&pr.base.ref===base&&pr.base.sha===comparison
  if(open.length){
    if(!matches(open[0]))throw Error('Existing PR has a different base or revision. Refresh and review it.')
    return open[0].html_url
  }
  const remote=async ref=>(await request('/git/ref/heads/'+ref)).object.sha
  if(await remote(branch)!==head||await remote(base)!==comparison)throw Error('Remote changed. Refresh and verify again.')
  const result=await request('/pulls',{
    title:branch.slice(5).replaceAll('-',' '),base,head:branch,draft:true,
    body:'Local verification completed for `'+head+'` against `'+comparison+'`. Review the changes and the GitHub Actions summary and artifact before approval. Live services and devices require separate evidence.'
  })
  if(!matches(result)||!result.draft)throw Error('Review newly created PR before continuing')
  return result.html_url
}

async function github(path,data){
  const auth=spawnSync('git',['credential','fill'],{
    input:'url=https://github.com/nishalparbhu/Immerse.git\n\n',encoding:'utf8',windowsHide:true,
    env:{...process.env,GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'never'}
  })
  const token=auth.stdout?.match(/^password=([^\r\n]+)$/m)?.[1]
  if(auth.status!==0||!token)throw Error('GitHub authentication unavailable')
  const result=await fetch('https://api.github.com/repos/nishalparbhu/Immerse'+path,{
    method:data?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','Content-Type':'application/json'},
    body:data?JSON.stringify(data):undefined
  })
  if(!result.ok)throw Error('GitHub returned '+result.status)
  return result.json()
}
