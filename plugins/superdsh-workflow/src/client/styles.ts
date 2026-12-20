const ROOT = '.sdshWfRoot'
const CSS = `
${ROOT} {height:100%; overflow:auto; padding:24px; box-sizing:border-box; color:var(--dsw-alias-label-primary);}
${ROOT} * {box-sizing:border-box;}
${ROOT} .sdshWfShell {max-width:1380px; margin:auto; display:grid; gap:16px;}
${ROOT} h1, ${ROOT} h2, ${ROOT} h3, ${ROOT} p {margin:0;}
${ROOT} h1 {font-size:23px;}
${ROOT} h2 {font-size:16px;}
${ROOT} h3 {font-size:14px;}
${ROOT} label, ${ROOT} .sdshWfForm {display:grid; gap:6px; min-width:0;}
${ROOT} button, ${ROOT} select, ${ROOT} input:not([type=checkbox]), ${ROOT} textarea {font:inherit; font-size:13px; color:inherit; background:var(--dsw-alias-settings-card-fill, transparent); border:1px solid var(--dsw-alias-border-l2, #777); border-radius:var(--dsw-radius-md, 8px); padding:7px 10px; min-width:0;}
${ROOT} button, ${ROOT} select {cursor:pointer;}
${ROOT} button:disabled {opacity:.5; cursor:default;}
${ROOT} button:hover:not(:disabled) {background:var(--dsw-alias-interactive-bg-hover, #80808020);}
${ROOT} button:focus-visible {outline:2px solid currentColor; outline-offset:2px;}
${ROOT} textarea {width:100%; resize:vertical;}
${ROOT} small, ${ROOT} .sdshWfMuted {color:var(--dsw-alias-label-secondary, inherit);}
${ROOT} .sdshWfBar {display:flex; align-items:end; flex-wrap:wrap; gap:8px;}
${ROOT} .sdshWfCard, ${ROOT} .sdshWfBanner {border:1px solid var(--dsw-alias-border-l2, #777); border-radius:var(--dsw-radius-md, 10px); background:var(--dsw-alias-settings-card-fill, transparent); padding:14px; display:grid; gap:10px; align-content:start; min-width:0;}
${ROOT} .sdshWfBanner {border-inline-start:4px solid #5685ef;}
${ROOT} .sdshWfBanner[data-mode=provider] {border-inline-start-color:#c46c24;}
${ROOT} .sdshWfGrid {display:grid; grid-template-columns:minmax(0, 1fr) minmax(270px, 360px); gap:12px; align-items:start;}
${ROOT} .sdshWfViewport {overflow:auto; max-height:72vh;}
${ROOT} .sdshWfCanvas {position:relative; margin-inline:auto;}
${ROOT} .sdshWfCanvas svg {position:absolute; inset:0; pointer-events:none;}
${ROOT} .sdshWfNode {position:absolute; text-align:start; display:grid; gap:3px; align-content:center; overflow:hidden;}
${ROOT} .sdshWfNode span, ${ROOT} .sdshWfNode strong {overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
${ROOT} .sdshWfNode[aria-pressed=true] {border:2px solid #5685ef;}
${ROOT} .sdshWfNode[aria-current=step] {background:var(--dsw-alias-interactive-bg-hover, #80808020);}
${ROOT} .sdshWfCheck {display:flex; align-items:center; gap:6px;}
${ROOT} .sdshWfPre {white-space:pre-wrap; overflow-wrap:anywhere; max-height:210px; overflow:auto; margin:4px 0;}
${ROOT} .sdshWfAlert {color:var(--dsw-alias-label-primary); border-inline-start:3px solid #d65355; padding-inline-start:10px;}
${ROOT} dialog {width:min(580px, 90vw); color:inherit; background:var(--dsw-alias-bg-module-platform, Canvas); border:1px solid var(--dsw-alias-border-l2,#777); border-radius:10px;}
${ROOT} dialog::backdrop {background:#0007;}
@media (max-width:880px) { ${ROOT} .sdshWfGrid {grid-template-columns:1fr;} ${ROOT} {padding:14px;} }
`
export function installWorkflowStyles(): () => void {
  const style = document.createElement('style')
  style.id = 'superdsh-workflow-styles'
  style.textContent = CSS
  document.head.append(style)
  return () => style.remove()
}
