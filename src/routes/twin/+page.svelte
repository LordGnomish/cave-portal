<script lang="ts">
  import demonstration from '../../../contracts/twin-v1.synthetic.json';
  import {area,parseTwin,planarProject,isometricProject,MAX_TWIN_BYTES,type Point,type TwinLevel,type TwinRoom,type TwinModel} from '#lib/twin.ts';
  const example=parseTwin(JSON.stringify(demonstration))!;
  let model=$state<TwinModel>(example);
  let privateModel=$state(false);
  let floor=$state(example.levels[0].id);
  let mode=$state<'plan'|'whole'>('plan');
  let chosen=$state<TwinRoom|null>(null);
  let error=$state('');
  let generation=0;
  let visible=$derived(mode==='whole'?model.levels:model.levels.filter(l=>l.id===floor));
  let rendered=$derived(visible.map(l=>{const project=projection(l);return {l,project,rooms:l.rooms.map(r=>({r,c:centre(r.polygon,project)}))}}));
  function projection(l:TwinLevel){return mode==='whole'?isometricProject(l):planarProject(l)}
  function poly(p:Point[],project:(p:Point)=>Point){return p.map(q=>project(q).join(',')).join(' ')}
  function centre(p:Point[],project:(p:Point)=>Point){return project([p.reduce((s,q)=>s+q[0],0)/p.length,p.reduce((s,q)=>s+q[1],0)/p.length])}
  function selectRoom(r:TwinRoom){chosen=r}
  function switchFloor(id:string){floor=id;mode='plan';chosen=null}
  function reset(){generation++;model=example;privateModel=false;floor=example.levels[0].id;mode='plan';chosen=null;error=''}
  async function importFile(e:Event){
    const input=e.currentTarget as HTMLInputElement;const file=input.files?.[0];input.value='';if(!file)return;
    const token=++generation;
    if(file.size>MAX_TWIN_BYTES){error='Model rejected: file too large.';return}
    try{const parsed=parseTwin(await file.text());if(token!==generation)return;if(!parsed){error='Model rejected: unsupported or invalid geometry.';return}model=parsed;privateModel=true;floor=parsed.levels[0].id;mode='plan';chosen=null;error=''}
    catch{if(token===generation)error='Model could not be read.'}
  }
</script>
<svelte:head><title>Cave · Digital twin</title><meta name="description" content="Local, read-only floor plan preview"/></svelte:head>
<div class="shell">
  <header><a href="/">← Cave</a><h1>Digital twin</h1><p>{privateModel?'Local model · held in memory only':'Synthetic demonstration · no real residence'}</p><p class="sub">Read-only geometry preview. No device controls, no upload, no live states.</p></header>
  <div class="actions"><label class="filelabel">Open local model <input type="file" accept=".json,application/json" onchange={importFile}/></label><button onclick={reset}>Reset to demo</button></div>
  {#if error}<p role="alert">{error}</p>{/if}
  <nav aria-label="Floor and view">
    {#each model.levels as l (l.id)}<button aria-pressed={mode==='plan'&&floor===l.id} onclick={()=>switchFloor(l.id)}>{l.label}</button>{/each}
    <button aria-pressed={mode==='whole'} onclick={()=>{mode='whole';chosen=null}}>Whole home · 3D schematic</button>
  </nav>
  <main>
    <div class="plans">
      {#each rendered as {l,project,rooms} (l.id)}
        <section class="card">
          <h2>{l.label}</h2>
          <svg viewBox={mode==='whole'?'0 0 820 300':'0 0 820 530'} aria-label={'Floor plan '+l.label} role="group">
            <polygon class="footprint" points={poly(l.footprint,project)}/>
            {#each rooms as {r,c} (r.id)}
              <g role="button" tabindex="0" aria-label={r.label} class={chosen?.id===r.id?"chosen":""}
                 onclick={()=>selectRoom(r)}
                 onkeydown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectRoom(r)}}}>
                <polygon class={r.kind==='outdoor'?"room outdoor":"room"} points={poly(r.polygon,project)}/>
                {#if mode==='plan'}<text x={c[0]} y={c[1]}>{r.label}</text>{/if}
              </g>
            {/each}
            {#each l.walls as w}<polyline class="wall" points={poly(w,project)}/>{/each}
            {#each l.unconfirmedEdits as line}<polyline class="edit" points={poly(line,project)}/>{/each}
          </svg>
          <p class="sub">Dimensions approximate · dashed red marks are unconfirmed edits.</p>
        </section>
      {/each}
    </div>
    <aside class="card" aria-live="polite">
      <span class="pill">Not connected</span><h2>{chosen?.label??'Choose a room'}</h2>
      {#if chosen}<p>Approximate area: {area(chosen.polygon).toFixed(1)} m²</p><p>Room ID: <code>{chosen.id}</code></p>{/if}
      <dl><dt>Device bindings in file</dt><dd>{chosen?.deviceBindings.length??0}</dd><dt>Lighting</dt><dd>Unknown</dd><dt>Temperature</dt><dd>Unknown</dd><dt>Energy</dt><dd>Unknown</dd></dl>
      <p class="sub">Bindings are reference identifiers only. No control actions are present.</p>
    </aside>
  </main>
</div>
<style>
  :global(body){margin:0;background:#F6F6F3;color:#202720;font:16px/1.5 system-ui,sans-serif}
  .shell{max-width:76rem;margin:auto;padding:clamp(1rem,3vw,2.5rem)}h1{color:#3f6e58;margin:.3rem 0}h2{font-size:1.13rem}p{margin:.5rem 0}a{color:#3f6e58}
  .sub{font-size:.86rem;color:#59625b}.actions,nav{display:flex;flex-wrap:wrap;gap:.55rem;margin:1rem 0;align-items:center}
  button{font:inherit;border:1px solid #3f6e58;color:#3f6e58;background:white;border-radius:.65rem;padding:.65rem 1rem}
  button[aria-pressed=true]{background:#3f6e58;color:white}button:focus-visible,g:focus-visible,input:focus-visible{outline:3px solid #C97A2B;outline-offset:3px}
  .filelabel{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center}.card{background:white;border:1px solid #dfe5de;border-radius:1rem;padding:1rem}
  main{display:grid;grid-template-columns:minmax(0,1fr) minmax(13rem,18rem);gap:1rem;align-items:start}.plans{display:grid;gap:1rem}.pill{display:inline-block;background:#fff2df;color:#8e541d;border-radius:.6rem;padding:.2rem .5rem}
  svg{display:block;width:100%;height:auto}.footprint{fill:#dce4d5;stroke:#879589;stroke-width:2}.room{fill:#e5eee2;stroke:white;stroke-width:2;cursor:pointer}.outdoor{fill:#dce4d5}g:hover .room,g:focus .room,g.chosen .room{fill:#aac9ac;stroke:#3f6e58;stroke-width:2.5}
  text{fill:#243c2f;font-size:12px;dominant-baseline:middle;text-anchor:middle;pointer-events:none}.wall{stroke:#617768;stroke-width:3;fill:none;pointer-events:none}.edit{stroke:#d76355;stroke-width:2;stroke-dasharray:6 4;fill:none;pointer-events:none}
  dl{display:grid;grid-template-columns:1fr auto;gap:.5rem}dd{margin:0;color:#627267}code{overflow-wrap:anywhere}
  @media(max-width:700px){main{grid-template-columns:1fr}}
</style>
