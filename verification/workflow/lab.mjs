import {createServer} from 'node:http'
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync} from 'node:fs'
import {join,basename} from 'node:path'
import {page,escapeHtml as e} from './library-html.mjs'
import {taskHistory} from './task-history.mjs'
const port=Number(process.env.PORT||43266)
const trees=()=>execFileSync('git',['worktree','list','--porcelain','-z'],{encoding:'utf8'}).split('\0\0').flatMap(row=>{
 const [dir,sha,branch]=row.split('\0')
 if(!dir.startsWith('worktree '))return []
 const path=dir.slice(9)
 if(!existsSync(join(path,'.git')))return []
 return [{path,ref:branch?.replace('branch refs/heads/','')||basename(path),sha:sha.slice(5,13)}]
})
createServer((req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1')
  const list=trees()
  const idx=Number(url.searchParams.get('tree')||0)
  const tree=list[idx]
  if(tree&&url.pathname==='/review'&&existsSync(join(tree.path,'evidence/review.html'))){
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"sandbox; default-src 'none'; style-src 'unsafe-inline'"})
    res.end(readFileSync(join(tree.path,'evidence/review.html')))
    return
  }
  if(!tree||!['/','/tasks'].includes(url.pathname)){res.writeHead(404).end();return}
  const links=list.map(({ref,sha},i)=>'<a href="/tasks?tree='+i+'">'+e(ref)+' · '+e(sha)+'</a>').join(' &nbsp; ')
  const [body,script]=taskHistory(tree.path)
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Frame-Options':'DENY'})
  res.end(page('Immerse', '<p>Immerse · Workflow Lab</p><h1>Task history</h1><nav>'+links+'</nav><p>Viewing <strong>'+e(tree.ref)+'</strong></p>'+(existsSync(join(tree.path,'evidence/review.html'))?'<p><a href="/review?tree='+idx+'">Last local CI report · check the revision</a></p>':'')+body,script))
 }catch{res.writeHead(500).end('Could not read task history. Refresh to retry.')}
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port+'/tasks'))
