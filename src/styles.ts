export const styles = `
:host { all:initial; pointer-events:none; direction:ltr; position:fixed; inset:auto 0 0; z-index:2147483646; color:#f2f5f8; font:12px system-ui,sans-serif; --line:#303339; --mint:#70d8b8; }
section, .metrics, .cell, button { display:flex; align-items:center; height:100%; }
section { pointer-events:auto; height:36px; box-sizing:border-box; border-top:1px solid #393d43; background:#111317; }
.metrics { flex:1; min-width:0; overflow:auto hidden; scrollbar-width:thin; scrollbar-color:#525963 transparent; }
.cell, button { flex:none; justify-content:center; gap:8px; border:0; border-right:1px solid var(--line); padding:0 12px; white-space:nowrap; background:none; color:inherit; font:inherit; }
.cell { flex:1 0 auto; color:#abb1bc; --ink:var(--mint); }
.cell[data-tone=warm] { --ink:#f6c06b; }
.cell[data-tone=hot] { --ink:#ff8775; }
.cell[data-tone=hot] b, .cell[data-tone=warm] b { color:var(--ink); }
b, kbd { font:500 12px ui-monospace,Menlo,monospace; font-variant-numeric:tabular-nums; color:#f5f7fc; }
b { min-width:7ch; text-align:right; }
.cell:nth-child(3) b { min-width:5ch; }
.cell:nth-last-child(-n+2) b { min-width:3ch; }
canvas { width:96px; height:20px; background:linear-gradient(transparent 49%,#34373d 50% 54%,transparent 55%); }
em { width:32px; height:10px; background:linear-gradient(to right,var(--ink) var(--fill),#373b42 var(--fill)); mask:repeating-linear-gradient(to right,black 0 3px,transparent 3px 4px); }
button { cursor:pointer; font-size:18px; color:#c2c8d0; }
#toggle { font-size:12px; font-weight:600; color:white; }
kbd { font-size:11px; border:1px solid #474a51; border-radius:4px; padding:1px 4px; color:#c4c9d1; }
i { width:7px; height:7px; border-radius:50%; background:var(--mint); }
.paused i,.off i { background:#838992; }
button:hover,.cell:hover,:focus-visible { background:#282c32; color:white; }
:focus-visible { outline:1px solid var(--mint); outline-offset:-2px; }
#tip { position:absolute; bottom:calc(100% + 6px); width:max-content; max-width:min(285px, calc(100vw - 36px)); padding:7px 10px; border:1px solid #444951; border-radius:5px; background:#24282e; line-height:1.5; pointer-events:none; }
.mini,.off { height:24px; }
.off { width:max-content; margin-left:auto; border-left:1px solid var(--line); }
.off #toggle span { display:inline; }
.off #toggle { color:#c4c9d1; font-size:11px; }
.off :is(.metrics,#fold,#reset),.mini .cell:not(:nth-child(2)),.mini #reset { display:none; }
.mini .cell { flex:none; }
@media(max-width:1250px) { .cell,button { padding:0 8px; gap:5px; } canvas { width:68px; } }
@media(max-width:1060px) { #toggle span { display:none; } em { width:20px; } }
@media(max-width:940px) { .cell { scroll-snap-align:start; } .metrics { scroll-snap-type:x proximity; } .open #reset { margin-left:6px; border-left:1px solid #525963; } }
.fixed kbd,.fixed #reset { display:none; }
.fixed #toggle { cursor:default; }
`;
