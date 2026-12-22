export const ACCOUNT_PREVIEW_CSS = `
.ab-shell[data-astrabot]{position:relative;container:astrabot / inline-size}
.ab-shell[data-reading=split]>:is(.ab-stream,.ab-domain-body){margin-right:clamp(344px,var(--ap-width),100% - 370px)}
.ab-account-preview{--ap-line:var(--ui-alias-border-l2);--ap-sub:var(--ui-alias-label-secondary);--ap-bg:var(--ui-alias-bg-base);--ap-soft:var(--ui-alias-bg-layer-1);position:absolute;inset:45px 0 0 auto;z-index:6;width:clamp(344px,var(--ap-width),100% - 370px);min-width:0;background:var(--ap-bg);color:var(--ui-alias-label-primary);box-shadow:-1px 0 var(--ap-line);font-size:13px}
.ab-shell[data-reading=wide] .ab-account-preview{width:100%}
.ab-account-preview>aside{display:flex;height:100%;min-width:0;flex-direction:column}
.ab-account-preview iframe{display:block;border:0;flex:1;min-height:0;width:100%;background:#fff}
.ab-account-preview iframe[sandbox]{color-scheme:light dark;background:Canvas}
.ab-account-preview pre{white-space:pre-wrap;overflow-wrap:anywhere;flex:1;min-height:0;margin:0;overflow:auto;font:inherit;line-height:1.8;font-size:15px;padding:24px}
.ap-handle{position:absolute;inset:0 auto 0 -5px;cursor:col-resize;touch-action:none;width:10px;z-index:2}
.ap-handle::after{content:"";position:absolute;top:calc(50% - 20px);left:3px;width:4px;height:40px;border-radius:8px;background:var(--ap-line)}
.ap-handle:is(:focus-visible,:hover,:active)::after{background:var(--ui-alias-state-business-primary);height:64px;top:calc(50% - 32px)}
.ap-bar,.ap-tools,.ap-sheets{display:flex;align-items:center;flex:none;min-width:0;gap:2px;padding:0 10px;height:44px;border-bottom:1px solid var(--ap-line)}
.ap-bar{border-top:1px solid var(--ap-line)}
.ap-bar strong{padding:0 6px;min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:550}
.ap-type{border-radius:5px;padding:2px 5px;background:color-mix(in srgb,#5487cb 13%,transparent);color:color-mix(in srgb,#5487cb 75%,currentColor);letter-spacing:.02em;font-size:10px;font-weight:650}
.ap-type:is([data-kind="XLSX"],[data-kind="XLS"],[data-kind="CSV"]){background:#509e7921;color:color-mix(in srgb,#359768 78%,currentColor)}
.ap-type[data-kind="PDF"]{background:#cb684a21;color:color-mix(in srgb,#df654f 80%,currentColor)}
.ab-account-preview :is(button,a){display:inline-flex;flex:none;align-items:center;justify-content:center;gap:5px;min-width:29px;height:30px;padding:0 5px;background:transparent;color:var(--ap-sub);font:inherit;text-decoration:none;border:0;border-radius:7px;box-sizing:border-box;cursor:pointer}
.ab-account-preview :is(button,a):hover:not(:disabled){background:var(--ui-alias-interactive-bg-hover);color:var(--ui-alias-label-primary)}
.ap-tools,.ap-notice{font-size:12px;color:var(--ap-sub);font-variant-numeric:tabular-nums}
.ap-notice{padding:7px 14px;overflow-wrap:anywhere;border-bottom:1px solid var(--ap-line)}
.ap-tools{gap:5px;height:38px}
.ap-tools input{width:44px;color:inherit;background:var(--ap-soft);border:1px solid var(--ap-line);border-radius:5px;padding:2px;text-align:center;appearance:textfield}
.ap-tools input::-webkit-inner-spin-button{appearance:none}
.ap-space{flex:1}
.ap-grid,.ap-paper{overflow:auto;flex:1;min-height:0;overscroll-behavior:contain}
.ap-paper{background:color-mix(in srgb,var(--ap-bg) 91%,#888);text-align:center}
.ap-paper canvas{margin:16px auto;background:white;box-shadow:0 2px 10px #0002}
.ap-paper img{display:block;max-width:100%;height:auto;margin:auto}
.ap-grid table{border-spacing:0;min-width:100%;font-size:13px;font-variant-numeric:tabular-nums}
.ap-grid :is(td,th){padding:7px 12px;border-right:1px solid var(--ap-line);border-bottom:1px solid var(--ap-line);min-width:76px;max-width:340px;white-space:pre-wrap;overflow-wrap:anywhere;text-align:left}
.ap-grid th{position:sticky;z-index:1;text-align:center;font-weight:500;color:var(--ap-sub);background:var(--ap-soft);font-size:11px}
.ap-grid thead th{top:0}
.ap-grid tr>th:first-child{left:0;min-width:24px;padding-inline:6px}
.ap-grid thead th:first-child{z-index:2}
.ap-grid tbody tr:hover{background:var(--ui-alias-interactive-bg-hover)}
.ap-sheets{border:0;border-top:1px solid var(--ap-line);overflow:auto;white-space:nowrap}
.ap-sheets button{padding:0 12px}
.ap-sheets button[aria-pressed=true]{background:var(--ui-specific-selector);color:var(--ui-alias-label-primary);font-weight:550}
.ap-status{display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px;flex:1;padding:20px 18px 15vh;color:var(--ap-sub)}
.ap-status strong{color:var(--ui-alias-label-primary);font-size:15px}
.ap-status div{display:flex;gap:8px}
.ap-status :is(button,a){border:1px solid var(--ap-line);padding:0 12px}
.ab-preview-snippet{margin:12px 0;padding:12px 14px;border:1px solid var(--ui-alias-border-l2);border-radius:12px;background:var(--ui-alias-bg-layer-1)}
.ab-preview-snippet button{border:0;background:transparent;padding:0;color:var(--ui-alias-label-primary);font-weight:550}
.ab-preview-snippet button span{margin-left:5px}
.ab-preview-snippet summary{font-size:12px;color:var(--ui-alias-label-secondary);cursor:pointer}
.ab-account-chips a{min-width:0;display:flex;align-items:center;gap:5px;color:inherit;text-decoration:none}
.ab-account-chips a:hover,.ab-preview-snippet button:hover{text-decoration:underline}
.ab-account-history .ab-account-message a,.ar-entry a{overflow-wrap:anywhere;text-underline-offset:3px;color:var(--ui-alias-brand-text,var(--ui-alias-state-business-primary));text-decoration-color:color-mix(in srgb,currentColor 42%,transparent);border-radius:4px}
.ab-account-history .ab-account-message a:hover,.ar-entry a:hover,[data-preview-active]{background:var(--ui-alias-interactive-bg-hover);text-decoration-color:currentColor}
.ab-shell[data-reading=wide]>:is(.ab-stream,.ab-domain-body){visibility:hidden}
.ab-shell[data-reading] .ab-account-history{padding-inline:14px}
.ab-shell[data-reading] .ab-account-drive-group li{flex-wrap:wrap}
@container astrabot (max-width:759px){
  .ab-shell[data-reading=split]>.ab-stream,.ab-shell[data-reading=split]>.ab-domain-body{margin-right:0}
  .ab-account-preview{width:100%;inset:0;z-index:12}
  .ab-shell[data-reading]>:is(.ab-stream,.ab-domain-body){visibility:hidden}
  .ap-bar{padding-left:max(52px,var(--app-frame-leading-clearance,0px));padding-right:6px;gap:0}
  .ap-bar :is(a,button){min-width:32px;height:36px}
  .ap-handle,.ab-account-preview .ap-expand{display:none}
}
`
