import { dirname, isAbsolute, relative } from 'node:path';
import { pathToFileURL } from 'node:url';

export const escapeHtml = value=>String(value ?? '').replace(/[&<>"']/g,char=>({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);

export function fileLink(output,file) {
  const path = relative(dirname(output),file);
  return isAbsolute(path) ? pathToFileURL(file).href : path.split(/[\\/]/).map(encodeURIComponent).join('/');
}

export function anchor(label,href) {
  return `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
}

export function page(title,body,script = '',styles = '') {
  return `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · WorkflowLab</title>
<style>
:root{color-scheme:dark;font-family:system-ui,sans-serif;background:#131a16;color:#f2f5ec;--muted:#b6c4b8;--line:#38463e;--accent:#def3a6;--panel:#1c2720;--warm:#ffd3a5;--red:#ffb7aa}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0}main{max-width:1160px;margin:auto;padding:36px clamp(16px,4vw,48px) 55px}h1,h2,h3,p{margin:0}h1{font:400 clamp(38px,7vw,76px)/.98 Georgia,serif;letter-spacing:-.06em;margin:8px 0 12px}h2{font:400 31px/1.1 Georgia,serif;letter-spacing:-.035em}h3{font-size:16px}p,li,dd{line-height:1.5}a{color:var(--accent);text-underline-offset:4px}button{cursor:pointer}button,select,input{font:inherit;color:inherit;background:var(--panel);border:1px solid var(--line);padding:7px 11px;border-radius:6px}button[aria-pressed=true]{border-color:var(--accent);background:#34422b}a:focus-visible,button:focus-visible,summary:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:3px}summary{cursor:pointer;color:var(--accent);font-weight:650}.eyebrow{color:var(--accent);font-size:13px;font-weight:650}.quiet{color:var(--muted)}.intro{max-width:74ch}.controls,.links{display:flex;flex-wrap:wrap;gap:9px 15px;align-items:center;margin:14px 0}.controls label{display:grid;gap:3px;font-size:13px;color:var(--muted)}.section{border-block-start:1px solid var(--line);padding-top:18px;margin-top:23px}.card{margin:12px 0;padding:15px;background:var(--panel);border:1px solid var(--line);border-radius:9px}.card p{margin:5px 0}.card img{max-width:100%;border-radius:7px;display:block;margin-top:8px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(245px,100%),1fr));gap:12px}.tag{font-size:12px;font-weight:650}.Added,.Passed,.applied{color:var(--accent)}.Modified,.guidance-only,.Unverified{color:var(--warm)}.Removed,.Failed{color:var(--red)}code{overflow-wrap:anywhere}dt{font-weight:650}dd{margin:0 0 8px;color:var(--muted)}dl{margin:8px 0}.skill{padding:8px 0;border-top:1px solid var(--line)}
${styles}</style><main>${body}</main>${script ? `<script>${script}</script>` : ''}</html>\n`;
}
