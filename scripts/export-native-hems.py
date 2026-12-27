"""Export seven synthetic native physical-slot sequences for client E2E.
No live/home data, no actual measurements, no control path.
Usage: python EXPORTED_SCRIPT BACKEND_ROOT EXEC rattle|blood OUTPUT
"""
import copy,json,sys,importlib.util
from pathlib import Path
if len(sys.argv)!=5 or sys.argv[3] not in ('rattle','blood'):
    raise SystemExit("usage: BACKEND_ROOT EXEC rattle|blood OUTPUT")
backend,exe,language,output=sys.argv[1:]
spec=importlib.util.spec_from_file_location('physical_check',Path(backend)/'scripts/check_physical_cli.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
m.BIN=[exe]+(['physical'] if language=='blood' else [])
base=dict(mode=1,duration_s=900,fresh=True,owner_hold=False,grid_connected=True,
    single_writer=True,energy_wh=[101,200,300],peak_w=[404,800,1200],
    voltage_mv=[230000,230000,230000],pf_permille=[1000,1000,1000],
    phase_limit_ma=[20000,20000,20000],background_upper_ma=[0,0,0],
    initial_soc_lower_wh=2000,initial_soc_upper_wh=2100,reserve_wh=500,
    capacity_wh=10000,eta_min_permille=900,eta_max_permille=950)
seqs=[
 ("valid_charge_discharge",{},[{},{"mode":2}],[3,3],(1872,2039)),
 ("reserve_breach_cannot_be_rescued",{"initial_soc_lower_wh":1000,"initial_soc_upper_wh":1050},[{"mode":2},{"mode":1}],[2],None),
 ("mid_horizon_grid_loss",{},[{},{"grid_connected":False}],[3,1],None),
 ("later_phase_envelope",{},[{},{"phase_limit_ma":[1000,20000,20000]}],[3,2],None),
 ("manual_hold",{},[{},{"owner_hold":True}],[3,1],None),
 ("stale_observation",{},[{},{"fresh":False}],[3,1],None),
 ("writer_loss",{},[{},{"single_writer":False}],[3,1],None)]
cases=[];calls=0
for name,start,slots,expected_status,expected_final in seqs:
    state=(start.get('initial_soc_lower_wh',base['initial_soc_lower_wh']),start.get('initial_soc_upper_wh',base['initial_soc_upper_wh']))
    steps=[]
    for i,slot in enumerate(slots):
        x=copy.deepcopy(base);x.update(start);x.update(slot)
        x.update(initial_soc_lower_wh=state[0],initial_soc_upper_wh=state[1])
        actual=m.check(dict(name=f'{name}_{i}',input=x,expected=m.oracle(x)))
        if actual is None:raise SystemExit('missing native output')
        calls+=1
        status=actual['status']
        step={'status':status}
        if status==3:
            state=(actual['soc_lower_wh'],actual['soc_upper_wh'])
            step.update(modeled_soc_lower_wh=state[0],modeled_soc_upper_wh=state[1],modeled_phase_current_upper_ma=actual['phase_current_upper_ma'])
        else:
            if actual!=m.zero(status):raise SystemExit('denial must clear all bounds')
            state=None
        steps.append(step)
        if state is None:break
    if [x['status'] for x in steps]!=expected_status or state!=expected_final:raise SystemExit(name+' mismatch')
    cases.append({'scenario':name,'mode':'synthetic_hems_shadow','read_only':True,'write_policy':'deny_all','commands':[],'steps':steps})
if calls!=13:raise SystemExit('expected 13 native calls')
Path(output).write_text(json.dumps({'contract':'native-hems-client-v1','cases':cases},sort_keys=True,indent=2,ensure_ascii=True)+'\n')
print(f"Verified fresh native HEMS output: {len(cases)} sequences, {calls} actual slots")
