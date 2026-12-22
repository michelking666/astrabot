export const ACCOUNT_WORKSPACE_CSS = `
.ab-sidebar-footer[data-account-workspace] .ab-account-seat button:is([data-phase=connecting],[data-phase=disconnected]){display:none}
.ab-account-workspace-nav{padding:4px 0 16px}
.ab-account-workspace-nav .ab-nav-button{width:100%;min-width:0}
.ab-account-workspace-nav .ab-nav-button span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ab-account-conversation{display:flex;flex-direction:column;flex:1;min-height:0;min-width:0}
.ab-account-conversation[data-empty=true]{justify-content:center}
.ab-account-empty{display:grid;justify-items:center;gap:10px;color:var(--ui-alias-label-secondary);padding:28px 12px 20px;text-align:center}
.ab-account-empty strong{font-size:20px;color:var(--ui-alias-label-primary)}
.ab-account-empty small{color:var(--ui-alias-label-secondary)}
.ab-account-history .ab-peer-chat-stream{padding:24px 0 20px}
.ab-account-turn{align-items:flex-start}
.ab-account-message-row{display:flex;flex-direction:column;gap:6px;width:100%;min-width:0}
.ab-account-turn[data-own=true]{align-self:flex-end;align-items:flex-end;max-width:85%}
.ab-account-turn[data-own=true] .ab-account-message{background:var(--ui-specific-bubble);border-color:transparent;border-radius:16px 16px 6px 16px}
.ab-account-message{white-space:pre-wrap;overflow-wrap:anywhere;max-width:100%}
.ab-account-message[data-error=true]{color:var(--ui-alias-state-error-primary)}
.ab-account-report{white-space:normal;width:100%;box-sizing:border-box;overflow:hidden}
.ab-account-report :is(h1,h2,h3):first-child{margin-top:0}
.ab-account-report .ab-md-table-wrap{overflow:auto;margin:12px 0}
.ab-account-report table{border-collapse:collapse;min-width:100%;font-size:.88em}
.ab-account-report :is(th,td){border:1px solid var(--ui-alias-border-l2);padding:5px 8px;text-align:left}
.ab-account-message-actions{display:flex;align-items:center;gap:4px;color:var(--ui-alias-label-secondary);font-size:12px}
.ab-account-message-actions button,.ab-account-chips button{display:inline-flex;align-items:center;gap:4px;padding:4px 6px;border:0;border-radius:var(--ui-radius-sm,6px);color:inherit;background:transparent;font:inherit;cursor:pointer}
.ab-account-message-actions button:hover,.ab-account-chips button:hover,.ab-account-activity summary:hover{color:var(--ui-alias-label-primary);background:var(--ui-alias-interactive-bg-hover)}
.ab-account-activity{margin:2px 0 8px;min-width:0;color:var(--ui-alias-label-secondary);font-size:13px}
.ab-account-activity summary{display:flex;align-items:center;gap:7px;width:fit-content;max-width:100%;min-height:28px;padding:3px 6px;box-sizing:border-box;border-radius:var(--ui-radius-sm,6px);font-weight:500;cursor:pointer;list-style:none}
.ab-account-activity summary::-webkit-details-marker{display:none}
.ab-account-activity summary svg,.ab-account-activity ol svg{flex:none}
.ab-account-activity[open] summary svg:last-child{transform:rotate(180deg)}
.ab-account-activity :is(ol,.ab-account-activity-reports){list-style:none;margin:3px 0 0 13px;padding:0 4px 0 13px;border-inline-start:1px solid var(--ui-alias-border-l2)}
.ab-account-activity ol li{display:flex;align-items:baseline;gap:7px;min-height:25px;padding:3px 0;line-height:1.5}
.ab-account-activity ol svg{align-self:flex-start;margin-top:2px}
.ab-account-activity [data-status=running]>svg{color:var(--ui-alias-state-business-primary)}
.ab-account-activity [data-status=failed]>svg{color:var(--ui-alias-state-error-primary)}
.ab-account-activity-label,.ab-account-activity-step{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ab-account-activity-step{flex:1;display:flex;align-items:baseline;gap:8px}
.ab-account-activity-step :is(span,small){min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ab-account-activity-step small{font-size:12px;color:var(--ui-alias-label-caption)}
.ab-account-activity-state{flex:none;font-size:12px;font-weight:normal;white-space:nowrap;color:var(--ui-alias-label-caption)}
.ab-account-activity-reports a{display:inline-flex;align-items:center;gap:6px;min-height:26px;color:inherit;text-decoration:underline;text-underline-offset:3px}
.ab-account-quoted,.ab-account-chips li{display:flex;align-items:center;gap:6px;min-width:0;max-width:100%;box-sizing:border-box;padding:4px 7px;border-radius:var(--ui-radius-sm,6px);border:1px solid var(--ui-alias-border-l2);background:var(--ui-specific-selector);color:var(--ui-alias-label-secondary);font-size:12px}
.ab-account-quoted{margin:0}
.ab-account-chips{display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0;max-width:100%;list-style:none;margin:0;padding:0}
.ab-account-draft-chips{padding:0 8px;max-height:90px;overflow-y:auto}
.ab-account-quoted span,.ab-account-chips li span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ab-account-chips li svg,.ab-account-quoted svg{flex:none}
.ab-account-chips li button{padding:2px;margin-inline-start:auto}
.ab-account-composer{display:flex;flex-direction:column;gap:12px;flex:none;width:calc(100% - 2 * var(--app-composer-side-clearance,16px));max-width:var(--app-composer-card-max-width,752px);margin:0 auto 12px;box-sizing:border-box;padding-top:8px;border:0;border-radius:var(--ui-radius-panel,16px);background:var(--ui-specific-input-major);--ui-elevation-stroke-color:var(--ui-alias-border-l2);box-shadow:var(--ui-elevation-soft,0 0 0 1px var(--ui-alias-border-l2));font-size:var(--app-content-font-size,14px);line-height:calc(24px + var(--app-content-font-delta,0px))}
.ab-account-composer[data-dragging=true]{outline:1px dashed var(--ui-alias-state-business-primary);outline-offset:2px}
.ab-account-composer textarea{display:block;width:100%;box-sizing:border-box;resize:none;min-height:36px;max-height:var(--app-composer-text-max-height,220px);padding:4px 12px 0 14px;border:0;outline:none;font:inherit;color:var(--ui-alias-label-primary);background:transparent;caret-color:var(--ui-alias-state-business-primary)}
.ab-account-conversation[data-empty=true] textarea{min-height:52px}
.ab-account-composer textarea::placeholder{color:var(--ui-alias-label-caption)}
.ab-account-composer-row{display:flex;align-items:center;gap:8px;padding:2px 8px 6px}
.ab-account-composer-row>span{flex:1;min-width:0;color:var(--ui-alias-label-secondary);font-size:12px;line-height:1.35}
.ab-account-attach,.ab-account-composer-row .ab-account-send{display:grid;place-items:center;flex:none;width:28px;height:28px;border:0;border-radius:50%;padding:0;cursor:pointer}
.ab-account-attach{background:var(--ui-specific-selector);color:var(--ui-alias-label-primary)}
.ab-account-attach:hover:not(:disabled){background:var(--ui-alias-interactive-bg-hover-solid)}
.ab-account-composer-row .ab-account-send{background:var(--ui-alias-button-primary-fill);color:var(--ui-alias-label-primary-inverted)}
.ab-account-send svg{transform:rotate(-90deg)}
.ab-account-composer-row button:disabled{opacity:.45;cursor:default}
.ab-account-stop-mark{width:9px;height:9px;border-radius:2px;background:currentColor}
@media(pointer:coarse){.ab-account-composer{font-size:max(16px,var(--app-content-font-size,14px))}}
.ab-account-dialog{box-sizing:border-box;width:min(calc(100% - 32px),420px);max-height:calc(100% - 40px);overflow:auto;padding:16px 18px;background:var(--ui-alias-bg-layer-1);color:var(--ui-alias-label-primary);border:1px solid var(--ui-alias-border-l2);border-radius:var(--ui-radius-lg,16px);box-shadow:var(--ui-shadow-lv2,0 12px 44px #0003)}
.ab-account-dialog::backdrop{background:rgb(0 0 0 / 24%)}
.ab-account-dialog-heading,.ab-account-admin-row,.ab-account-actions{display:flex;align-items:center;justify-content:space-between;gap:8px}
.ab-account-dialog-heading{margin-bottom:12px}
.ab-account-admin-row{border-bottom:1px solid var(--ui-alias-border-l1);padding:7px 0;flex-wrap:wrap}
.ab-account-admin-row small{display:block;color:var(--ui-alias-label-secondary);overflow-wrap:anywhere}
.ab-account-actions{justify-content:flex-end;flex-wrap:wrap}
.ab-account-form,.ab-account-form fieldset,.ab-account-form label:not(.ab-account-check){display:grid;gap:8px;min-width:0}
.ab-account-form fieldset{margin:0;padding:8px;border:1px solid var(--ui-alias-border-l1);border-radius:var(--ui-radius-md,8px)}
.ab-account-form :is(input:not([type=checkbox]),textarea,select,button),.ab-account-composer select{font:inherit;min-width:0;padding:5px 8px;border:1px solid var(--ui-alias-border-l2);border-radius:var(--ui-radius-sm,6px);background:var(--ui-alias-bg-layer-1);color:var(--ui-alias-label-primary)}
.ab-account-form h3,.ab-account-form p{margin:0}
.ab-account-form button[type=submit]{background:var(--ui-alias-button-primary-fill);border-color:transparent;color:var(--ui-alias-label-primary-inverted)}
.ab-account-form button:disabled{opacity:.5}
.ab-account-check{display:flex;align-items:center;gap:6px}
.ab-account-form [role=alert]{color:var(--ui-alias-state-error-primary)}
.ab-account-drive{box-sizing:border-box;width:min(100%,960px);margin-inline:auto;padding:clamp(12px,3vw,28px);display:grid;gap:16px;color:var(--ui-alias-label-primary);font-size:14px}
.ab-account-drive-toolbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
.ab-account-drive-toolbar nav{display:flex;gap:4px;padding:3px;background:var(--ui-specific-selector);border-radius:var(--ui-radius-md,8px)}
.ab-account-drive button,.ab-account-drive select{display:inline-flex;align-items:center;gap:5px;min-height:32px;padding:5px 9px;border:1px solid var(--ui-alias-border-l2);border-radius:var(--ui-radius-sm,6px);background:var(--ui-alias-bg-layer-1);color:inherit;font:inherit}
.ab-account-drive button{cursor:pointer}
.ab-account-drive button:disabled{opacity:.5;cursor:default}
.ab-account-drive-toolbar nav button{background:transparent;border-color:transparent;color:var(--ui-alias-label-secondary);white-space:nowrap}
.ab-account-drive-toolbar nav button[aria-pressed=true]{background:var(--ui-alias-bg-layer-1);border-color:var(--ui-alias-border-l2);color:var(--ui-alias-label-primary)}
.ab-account-drive-toolbar .ab-account-drive-primary{background:var(--ui-alias-button-primary-fill);color:var(--ui-alias-label-primary-inverted);border-color:transparent;white-space:nowrap}
.ab-account-drive a{color:inherit;text-decoration:none}
.ab-account-drive :is(p,h2,ul){margin:0}
.ab-account-drive-group{display:grid;gap:8px}
.ab-account-drive-group h2{font-size:15px;font-weight:600}
.ab-account-drive-group ul{list-style:none;padding:0;border:1px solid var(--ui-alias-border-l2);border-radius:var(--ui-radius-md,8px);background:var(--ui-alias-bg-layer-1)}
.ab-account-drive-group li{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 10px;min-width:0}
.ab-account-drive-group li+li{border-top:1px solid var(--ui-alias-border-l2)}
.ab-account-drive-file-name{display:flex;align-items:center;gap:7px;min-width:0;overflow-wrap:anywhere}
.ab-account-drive-file-name svg,.ab-account-drive-actions{flex:none}
.ab-account-drive-file-name small{display:block;margin-top:2px}
.ab-account-drive-actions{display:flex;align-items:center;gap:8px}
.ab-account-drive :is(small,.ab-account-drive-toolbar>span,.ab-account-drive-secondary,p,.ab-account-drive-actions){color:var(--ui-alias-label-secondary);font-size:12px}
.ab-account-drive .ab-account-drive-error{color:var(--ui-alias-state-error-primary)}
.ab-account-drive-group>button{justify-self:start}
.ab-account-page{box-sizing:border-box;width:min(100%,900px);padding:clamp(12px,4vw,32px);margin:0 auto;display:grid;align-content:start;gap:16px;color:var(--ui-alias-label-primary);font-size:14px}
.ab-account-page label :is(input:not([type=checkbox]),textarea,select){width:100%;box-sizing:border-box}
.ab-account-page .ab-account-inline-label{display:inline-flex;align-items:center;gap:6px}
.ab-account-page :is(button,select){font:inherit;border:1px solid var(--ui-alias-border-l2);border-radius:var(--ui-radius-sm,6px);background:var(--ui-alias-bg-layer-1);color:inherit;padding:5px 9px;min-height:31px}
.ab-account-page button{cursor:pointer}
.ab-account-page button:disabled{opacity:.55;cursor:default}
.ab-account-tabs{display:flex;flex-wrap:wrap;align-items:center;gap:6px}
.ab-account-tabs button[aria-pressed=true]{background:var(--ui-specific-selector);border-color:var(--ui-alias-border-l3)}
.ab-account-library-row{padding:10px 12px;border:1px solid var(--ui-alias-border-l2);border-radius:var(--ui-radius-md,8px);background:var(--ui-alias-bg-layer-1)}
.ab-account-library-row summary{cursor:pointer;font-weight:600;overflow-wrap:anywhere}
.ab-account-library-row small{margin-inline-start:6px;color:var(--ui-alias-label-secondary);font-weight:400;overflow-wrap:anywhere}
.ab-account-library-row pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:40vh;overflow:auto;font:inherit;margin:10px 0;line-height:1.6}
@media(max-width:520px){.ab-account-drive-group li{align-items:flex-start;flex-wrap:wrap}.ab-account-drive-actions{margin-left:auto}}
/* One scroll surface keeps the directory reachable even in short drawers. */
.ab-sidebar-content{display:contents}
.ab-sidebar[data-astrabot] .ab-sidebar-content{display:block;flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;margin:0 -4px;padding:0 4px}
.ab-sidebar[data-astrabot] .ab-workspace-browser{display:block;margin:8px 0 0;overflow:visible}
.ab-sidebar[data-astrabot] :is(.ab-domain-nav,.ab-nav-row){gap:2px}
.ab-sidebar[data-astrabot] .ab-nav-button{min-height:34px;padding-block:5px;box-sizing:border-box;gap:9px}
.ab-sidebar[data-astrabot] .ab-domain-nav svg{width:18px;height:18px}
.ab-sidebar[data-astrabot] .ab-sidebar-footer{flex:none;gap:2px;padding-top:6px}
.ab-account-workspace-nav .ab-nav-section-label{margin:8px 0 3px;padding-top:10px;font-size:12px;letter-spacing:0;color:var(--ui-alias-label-secondary)}
.ab-account-workspace-nav .ab-nav-section-label:first-child{margin-top:0}
.ab-thread-heading{display:flex;align-items:center;gap:2px;min-width:0}
.ab-thread-heading .ab-nav-button{flex:1;font-weight:500;color:var(--ui-alias-label-primary)}
.ab-thread-heading [aria-expanded=false] svg{transform:rotate(-90deg)}
.ab-thread-list{margin-left:16px;padding-left:6px;border-left:1px solid var(--ui-alias-border-l2)}
.ab-account-workspace-nav .ab-thread,.ab-account-workspace-nav .ab-thread-more{font-size:13px}
.ab-account-workspace-nav .ab-thread-more{color:var(--ui-alias-label-tertiary);font-size:12px}
.ab-thread time,.ab-thread small,.ab-thread-heading small{margin-left:auto;flex:none;font-size:11px;color:var(--ui-alias-label-tertiary);font-variant-numeric:tabular-nums}
.ab-thread small{color:var(--ui-alias-brand-text)}
.ab-thread[aria-current=page]{font-weight:500}
.ab-shell .ab-thread-title{min-width:0;gap:2px;font-weight:500;color:var(--ui-alias-label-primary)}
.ab-thread-title>span,.ab-account-presence>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ab-thread-title>span{padding-right:4px}
.ab-account-presence{display:flex;align-items:center;gap:8px;min-width:0;max-width:35%;font-size:12px;color:var(--ui-alias-label-secondary);margin-left:auto}
.ab-account-presence small{display:flex;align-items:center;gap:5px;white-space:nowrap;font-size:12px}
.ab-account-presence small:before{content:"";width:6px;height:6px;border-radius:50%;background:var(--ui-alias-state-success-primary)}
.ab-account-presence small[data-running]:before{background:var(--ui-alias-brand-text)}
.ab-shell[data-astrabot] .ab-header-actions{margin-left:0}
.ab-sidebar-wide[data-astrabot] .ab-account-seat button{display:flex;gap:10px;padding-inline:9px;align-items:center;justify-content:flex-start}
.ab-account-history .ab-load-older{align-self:center;border:0;padding:6px 12px;color:var(--ui-alias-label-secondary);border-radius:8px;background:var(--ui-specific-selector)}
@media(max-width:767px){.ab-account-presence{flex:none}.ab-account-presence small,.ab-shell[data-astrabot] .ab-header-actions{display:none}}

.ab-shell[data-astrabot] .ab-header-actions{flex:none}
.ab-account-empty strong,.ab-account-empty small,.ab-account-admin-row>span{min-width:0;overflow-wrap:anywhere}
.ab-account-conversation[data-empty=true]{overflow:auto;justify-content:safe center}
.ab-account-composer-row select{max-width:52%}
.ab-account-page,.ab-account-drive,.ab-account-form,.ab-account-form fieldset,.ab-account-drive-group{grid-template-columns:minmax(0,1fr)}
.ab-account-page,.ab-account-drive{width:min(100%,920px);padding:clamp(16px,3vw,32px);gap:18px}
.ab-account-page .ab-account-form,.ab-account-page.ab-account-form{gap:14px}
.ab-account-form fieldset{min-inline-size:0;padding:14px;gap:12px}
.ab-account-form .ab-account-check{gap:8px;width:fit-content;cursor:pointer}
.ab-account-check input[type=checkbox]{flex:none;width:16px;height:16px;margin:0;accent-color:var(--ui-alias-brand-primary)}
.ab-account-form :is(button,select,input:not([type=checkbox]),textarea),.ab-account-page :is(button,select),.ab-account-drive :is(button,select){box-sizing:border-box;min-height:34px;max-width:100%;line-height:1.5}
.ab-account-form textarea{resize:vertical;padding:10px;line-height:1.65}
.ab-account-page .ab-account-inline-label{white-space:nowrap;max-width:100%;min-width:0;gap:10px}
.ab-account-page .ab-account-inline-label select{width:auto;max-width:100%;min-width:0}
.ab-account-page .ab-account-form>button,.ab-account-page fieldset>button{justify-self:start;padding-inline:14px}
.ab-account-page :is(button:not([type=submit]),select):hover:not(:disabled),.ab-account-drive button:not(.ab-account-drive-primary):hover:not(:disabled){background:var(--ui-alias-interactive-bg-hover)}
.ab-account-page .ab-account-tabs,.ab-account-drive-toolbar nav{display:flex;gap:3px;border-radius:10px;background:var(--ui-specific-selector);padding:3px;max-width:100%;width:fit-content;box-sizing:border-box}
.ab-account-page .ab-account-tabs button,.ab-account-drive-toolbar nav button{background:transparent;border-color:transparent;color:var(--ui-alias-label-secondary);white-space:nowrap;min-height:32px;padding:4px 10px}
.ab-account-page .ab-account-tabs button[aria-pressed=true],.ab-account-drive-toolbar nav button[aria-pressed=true]{background:var(--ui-alias-bg-layer-1);color:var(--ui-alias-label-primary);border-color:var(--ui-alias-border-l2);font-weight:500}
.ab-account-library-row{padding:14px 16px}
.ab-account-drive-actions,.ab-account-actions{max-width:100%;flex-wrap:wrap}
.ab-account-drive-group li{padding:12px}
.ab-account-drive-toolbar select{min-width:0;max-width:100%}
.ab-account-activity-step{flex-wrap:wrap;gap:0 8px;white-space:normal;overflow-wrap:anywhere}
.ab-account-activity-step :is(span,small){white-space:normal}
@media(max-width:600px){
  .ab-account-page .ab-account-tabs[aria-label="Bot 配置分类"]{display:grid;grid-template-columns:1fr 1fr;width:100%}
  .ab-account-admin-row .ab-account-actions{margin-left:auto}
  .ab-account-form :is(input:not([type=checkbox]),textarea,select){font-size:16px}
  .ab-account-page .ab-account-actions{justify-content:flex-start}
  .ab-account-library-row{padding:12px}
  .ab-sidebar[data-astrabot] .ab-nav-button,.ab-thread-heading .ab-icon-button{min-height:40px}
  .ab-thread-heading .ab-icon-button{width:40px}
  .ab-account-dialog{white-space:normal}
  .ab-account-drive-group li{display:grid;grid-template-columns:minmax(0,1fr)}
  .ab-account-drive-group li>:last-child{justify-self:end}
  .ab-account-history.ab-peer-chat-scroll{padding:0 14px}
  .ab-account-history .ab-peer-chat-stream{max-width:100%}
}

.ar-scroll{flex:1;overflow:auto;min-height:0;min-width:0;color:var(--ui-alias-label-primary)}
.ar-scroll .ar-detail{box-sizing:border-box;width:min(100%,760px);margin:auto;padding:24px 20px 50px;gap:18px;font-size:14px;line-height:1.65}
.ar-detail h2{font-size:20px;margin:0;line-height:1.45;overflow-wrap:anywhere}
.ar-detail small,.ar-policy small,.ar-delivery,.ar-detail summary{font-size:12px;line-height:1.55;color:var(--ui-alias-label-secondary)}
.ar-detail summary{padding:5px 0;cursor:pointer}
.ar-detail button,.ar-links button,.ar-delivery button{cursor:pointer}
.ar-row,.ar-delivery{display:flex;gap:8px;align-items:center;flex-wrap:wrap;min-width:0}
.ar-row>button:last-child,.ar-links .ar-row button{margin-left:auto}
.ar-panel{padding:16px 18px;background:var(--ui-alias-bg-layer-1);border:1px solid var(--ui-alias-border-l2);border-radius:16px;min-width:0;overflow-wrap:anywhere}
.ar-panel ol{margin:10px 0 4px;padding-left:22px}
.ar-panel li+li{margin-top:6px}
.ar-entry{overflow-wrap:anywhere;padding:10px 0;min-width:0}
.ar-entry+.ar-entry{border-top:1px solid var(--ui-alias-border-l1)}
.ar-entry>p{white-space:pre-wrap}
.ar-entry details p{max-height:280px;overflow:auto}
.ar-detail .ar-panel textarea{display:block;width:100%;box-sizing:border-box;resize:vertical;min-height:115px;border:0;background:transparent;padding:0 2px 8px;line-height:1.7}
.ar-detail .ar-panel textarea+.ar-row{border-top:1px solid var(--ui-alias-border-l1);padding-top:12px}
.ar-detail button,.ar-policy button{display:inline-flex;align-items:center;justify-content:center;gap:6px;border-radius:9px;min-height:34px;font-size:13px}
.ab-account-form .ar-row button.ar-primary,.ab-account-form .ar-row button.ar-primary:hover:not(:disabled){color:var(--ui-alias-label-primary-inverted);background:var(--ui-alias-state-business-primary);padding:7px 14px;border-color:transparent}
.ab-account-form .ar-row button.ar-primary:disabled{opacity:.54}
.ar-scroll :is(input,textarea):focus-visible{outline:1px solid var(--ui-alias-state-business-primary);outline-offset:3px}
.ar-state,.ar-count{font-size:12px;background:var(--ui-specific-selector);padding:3px 9px;border-radius:12px;flex:none}
.ar-count{padding:1px 6px}
.ar-links{margin:3px 0 5px 16px;border-left:1px solid var(--ui-alias-border-l2);padding:0 0 0 6px;display:grid;grid-template-columns:minmax(0,1fr);gap:3px;min-width:0;color:var(--ui-alias-label-primary)}
.ar-links .ar-row{padding:0 5px 0 7px;font-size:12px;gap:4px;min-height:30px}
.ar-links button,.ar-delivery button{background:transparent;color:var(--ui-alias-label-secondary);border:none;border-radius:8px;font-size:12px;min-height:28px;padding:4px}
.ar-links>small{color:var(--ui-alias-label-secondary);padding:2px 8px;font-size:12px}
.ar-links .ar-room{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;text-align:left;gap:3px 6px;padding:7px 8px;border:1px solid transparent}
.ar-links .ar-room[aria-current=page]{background:var(--ui-alias-bg-layer-1);border-color:var(--ui-alias-border-l2)}
.ar-links .ar-room:hover,.ar-links button:hover,.ar-policy button.ar-choice:hover{background:var(--ui-specific-selector)}
.ar-room span,.ar-room small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.ar-room small{font-size:11px}
.ar-room span{font-weight:500;color:var(--ui-alias-label-primary)}
.ar-room small:last-child{grid-column:1/-1;font-size:12px}
.ar-dot{display:inline-block;flex:none;width:7px;height:7px;border-radius:100%;background:var(--ui-alias-state-business-primary);margin-right:5px;vertical-align:middle}
.ar-state[data-state=pending],.ar-room small[data-state=pending]{color:var(--ui-alias-state-business-primary)}
.ar-delivery{padding:4px 14px 0;gap:6px}
.ar-delivery span{flex:1 1 175px;overflow-wrap:anywhere}
.ar-delivery strong{font-weight:500;color:var(--ui-alias-label-primary)}
.ar-policy{display:grid;grid-template-columns:minmax(0,1fr);gap:10px}
.ar-policy button.ar-choice{width:100%;text-align:left;justify-content:flex-start;gap:14px;padding:14px 16px;border-radius:12px;white-space:normal}
.ar-choice>span{flex:1;min-width:0}
.ar-choice small{display:block;margin-top:3px}
.ar-policy button.ar-choice[aria-pressed=true]{background:var(--ui-specific-selector);border-color:var(--ui-alias-state-business-primary)}
@media(max-width:600px){.ar-scroll .ar-detail{padding:14px 12px 32px;gap:13px}.ar-panel{padding:12px}.ar-detail h2{font-size:18px}.ar-detail button,.ar-links button{min-height:38px}.ar-detail .ar-panel textarea{font-size:16px}.ar-delivery{gap:4px}.ar-delivery span{flex-basis:140px}}

.av-projects{padding:6px 8px;color:var(--ui-alias-label-secondary);font-size:13px;line-height:1.6}
.av-section,.av-sub,.av-tabs,.av-tabs>div{display:flex;gap:4px;align-items:center}
.av-section{justify-content:space-between;font-size:12px}
.av-projects summary,.av-profile summary{cursor:pointer;padding:6px 0;overflow-wrap:anywhere}
.av-projects details>details{margin-left:12px}
.av-projects summary small{font-variant-numeric:tabular-nums;margin-left:5px}
.av-projects a,.av-projects button:not(.ab-nav-button,dialog *),.av-control{font:inherit;color:inherit;cursor:pointer;border:0;background:none;text-decoration:none;display:block;min-width:0;padding:5px 7px;border-radius:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.av-projects a:hover,.av-projects button:hover,.av-control:hover{background:var(--ui-alias-interactive-bg-hover)}
.av-sub{font-size:12px}
.av-control{flex:none;font-size:13px}
.av-tabs{padding:4px 8px;overflow:auto;scrollbar-width:thin;flex:none;border-bottom:1px solid var(--ap-line)}
.av-tabs>div{background:var(--ap-soft);border-radius:8px;gap:0}
.av-tabs button span{max-width:162px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
.av-tabs>div:has([aria-pressed=true]){background:var(--ui-specific-selector)}
.av-tabs button[aria-pressed=true]{color:var(--ui-alias-label-primary)}
.av-search{padding:12px clamp(14px,3cqw,42px) 40px;overflow:auto;flex:1;min-height:0}
`
