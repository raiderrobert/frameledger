export const styles = `
:host { all:initial; pointer-events:none; direction:ltr; position:fixed; inset:auto 0 0; z-index:2147483646; color:var(--fl-text,#f2f5f8); font:12px var(--fl-font,system-ui,sans-serif); --line:var(--fl-border,#303339); --mint:var(--fl-accent,#70d8b8); --height:var(--fl-height,36px); }
:host([data-position=top]) { inset:0 0 auto; }
section, .metrics, .cell, button { display:flex; align-items:center; height:100%; }
section { pointer-events:auto; height:var(--height); box-sizing:border-box; border-top:1px solid var(--fl-border,#393d43); background:var(--fl-background,#111317); }
:host([data-position=top]) section { border-top:0; border-bottom:1px solid var(--fl-border,#393d43); }
.metrics { flex:1; min-width:0; overflow:auto hidden; scrollbar-width:thin; scrollbar-color:var(--fl-border,#525963) transparent; }
.cell, button { flex:none; justify-content:center; gap:8px; border:0; border-right:1px solid var(--line); padding:0 12px; white-space:nowrap; background:none; color:inherit; font:inherit; }
.cell { flex:1 0 auto; color:var(--fl-muted,#abb1bc); --ink:var(--mint); }
.cell[data-tone=warm] { --ink:var(--fl-warn,#f6c06b); }
.cell[data-tone=hot] { --ink:var(--fl-bad,#ff8775); }
.cell[data-tone=hot] b, .cell[data-tone=warm] b { color:var(--ink); }
b, kbd { font:500 12px var(--fl-font,ui-monospace,Menlo,monospace); font-variant-numeric:tabular-nums; color:var(--fl-text,#f5f7fc); }
b { min-width:7ch; text-align:right; }
[part~=jank] b { min-width:5ch; }
:is([part~=tasks],[part~=nav]) b { min-width:3ch; }
canvas { width:96px; height:20px; background:linear-gradient(transparent 49%,var(--fl-border,#34373d) 50% 54%,transparent 55%); }
em { width:32px; height:10px; background:linear-gradient(to right,var(--ink) var(--fill),var(--fl-border,#373b42) var(--fill)); mask:repeating-linear-gradient(to right,black 0 3px,transparent 3px 4px); }
button { cursor:pointer; font-size:18px; color:var(--fl-muted,#c2c8d0); }
#toggle { font-size:12px; font-weight:600; color:var(--fl-text,white); }
.item { flex:none; display:flex; align-items:center; height:100%; box-sizing:border-box; padding:0 12px; border-right:1px solid var(--line); color:var(--fl-text,#f2f5f8); font-size:12px; white-space:nowrap; }
.item[aria-expanded=true] { background:var(--fl-surface,#282c32); }
kbd { font-size:11px; border:1px solid var(--fl-border,#474a51); border-radius:4px; padding:1px 4px; color:var(--fl-muted,#c4c9d1); }
i { width:7px; height:7px; border-radius:50%; background:var(--mint); }
.paused i,.off i { background:var(--fl-muted,#838992); }
button:hover,.cell:hover,:focus-visible { background:var(--fl-surface,#282c32); color:var(--fl-text,white); }
:focus-visible { outline:1px solid var(--mint); outline-offset:-2px; }
#tip,#panel { position:absolute; bottom:calc(100% + 6px); box-sizing:border-box; border:1px solid var(--fl-border,#444951); border-radius:5px; background:var(--fl-surface,#24282e); color:var(--fl-text,#f2f5f8); line-height:1.5; }
:host([data-position=top]) :is(#tip,#panel) { top:calc(100% + 6px); bottom:auto; }
#panel { width:max-content; max-width:calc(100vw - 12px); max-height:calc(100dvh - var(--height) - 12px); padding:12px; overflow:auto; pointer-events:auto; }
.item,#panel { color-scheme:var(--fl-scheme,dark); }
#tip { box-sizing:content-box; width:max-content; max-width:min(285px, calc(100vw - 36px)); padding:7px 10px; pointer-events:none; }
.mini,.off { height:24px; }
.off { width:max-content; margin-left:auto; border-left:1px solid var(--line); }
.off #toggle span { display:inline; }
.off #toggle { color:var(--fl-muted,#c4c9d1); font-size:11px; }
.off :is(.metrics,#fold,#reset),.mini .metrics > :not(.lead),.mini #reset { display:none; }
.mini .cell { flex:none; }
@media(max-width:1250px) { .cell,button { padding:0 8px; gap:5px; } canvas { width:68px; } }
@media(max-width:1060px) { #toggle span { display:none; } em { width:20px; } }
@media(max-width:940px) { .cell { scroll-snap-align:start; } .metrics { scroll-snap-type:x proximity; } .open #reset { margin-left:6px; border-left:1px solid var(--fl-border,#525963); } }
.fixed kbd,.fixed #reset { display:none; }
.fixed #toggle { cursor:default; }
`;
