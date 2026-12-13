<script>
import {onMount} from 'svelte'
import {goto} from '$app/navigation'
import {install} from './fixture.js'
let {side}=$props()
onMount(()=>install(side,goto))
</script>
<main>
<button id="action">Toggle entries</button>
<span id="state">Ready</span>
<div id="dot"></div>
<div id="list"><div id="space"><div id="rows"></div></div></div>
<canvas width="1000" height="600" hidden></canvas>
</main>
<style>
main{font:15px system-ui;color:#172422;padding:16px}
button{font:inherit;width:180px;height:44px;background:#174e41;color:white;border:0}
span{margin-left:16px}
#dot{width:16px;height:16px;background:#21745e;margin:8px 0}
#list{height:576px;width:980px;overflow:auto}
#space{height:320000px}
#rows{white-space:pre;line-height:32px}
</style>