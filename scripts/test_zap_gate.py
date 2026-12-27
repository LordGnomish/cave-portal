import copy, unittest
import zap_gate as g

def report(alert=True):
 return {'@programName':'ZAP','@version':'2.17.1','site':[{'@name':g.ORIGIN,'@host':'127.0.0.1','@port':'4173','@ssl':'false','alerts':[{'pluginid':'10109','alertRef':'10109','name':g.NAME,'alert':g.NAME,'riskcode':'0','riskdesc':'Informational (Medium)','confidence':'2','cweid':'-1','wascid':'-1','count':'1','instances':[{'uri':g.ORIGIN+'/','method':'GET','attack':'','param':'','evidence':'<script>__sveltekit_x = {}; document.currentScript.parentElement; import("./_app/immutable/entry/start.js"); kit.start(app);</script>'}]}] if alert else []}],'insights':[]}
def console(alert=True):
 ids=g.EXPECTED_RULES-{g.ID} if alert else g.EXPECTED_RULES
 lines=''.join(f'PASS: Fixture rule [{rule}]\n' for rule in sorted(ids))
 return 'Total of 21 URLs\n'+lines+('WARN-NEW: Modern Web Application [10109] x 1\n' if alert else '')+f'FAIL-NEW: 0\tFAIL-INPROG: 0\tWARN-NEW: {int(alert)}\tWARN-INPROG: 0\tINFO: 0\tIGNORE: 0\tPASS: {len(ids)}\n'

HEADERS={'status':'pass','paths':16,'method_checks':32}
class Alerts(unittest.TestCase):
 def test_exact_info_is_not_vulnerability(self):self.assertEqual(g.inspect_alerts(report(),console(),2,HEADERS)['alert_verdict'],'reviewed_informational_only')
 def test_zero_alert_clean_exit(self):self.assertEqual(g.inspect_alerts(report(False),console(False),0,HEADERS)['alert_verdict'],'no_vulnerability_alert')
 def test_unknown_warn_fails_even_if_informational(self):
  d=report();d['site'][0]['alerts'][0]['pluginid']='99999'
  with self.assertRaises(ValueError):g.inspect_alerts(d,console().replace('[10109]','[99999]'),2,HEADERS)
 def test_arbitrary_warn_fail_ignore_and_info_in_console_rejected(self):
  for kind in ['WARN-NEW','WARN-INPROG','FAIL-NEW','FAIL-INPROG','IGNORE','INFO']:
   with self.subTest(kind=kind),self.assertRaises(ValueError):g.inspect_alerts(report(),console()+f'{kind}: Anything [99999] x 1\n',2,HEADERS)
 def test_rule_10109_nonzero_risk_rejected(self):
  for risk in ('1','2','3'):
   d=report();d['site'][0]['alerts'][0]['riskcode']=risk
   with self.subTest(risk=risk),self.assertRaises(ValueError):g.inspect_alerts(d,console(),2,HEADERS)
 def test_other_risk_confidence_or_rule_reference_rejected(self):
  for k,v in [('riskdesc','Low (Medium)'),('confidence','1'),('alertRef','10109-2'),('name','Other'),('count','2')]:
   d=report();d['site'][0]['alerts'][0][k]=v
   with self.subTest(k=k),self.assertRaises(ValueError):g.inspect_alerts(d,console(),2,HEADERS)
 def test_external_or_unexpected_evidence_rejected(self):
  for k,v in [('uri','http://example.invalid/'),('uri',g.ORIGIN+'/different'),('method','POST'),('evidence','<script>different</script>'),('attack','x')]:
   d=report();d['site'][0]['alerts'][0]['instances'][0][k]=v
   with self.subTest(k=k),self.assertRaises(ValueError):g.inspect_alerts(d,console(),2,HEADERS)
 def test_extra_alert_or_site_rejected(self):
  d=report();d['site'][0]['alerts'].append(copy.deepcopy(d['site'][0]['alerts'][0]));
  with self.assertRaises(ValueError):g.inspect_alerts(d,console(),2,HEADERS)
  d=report();d['site'].append(copy.deepcopy(d['site'][0]));
  with self.assertRaises(ValueError):g.inspect_alerts(d,console(),2,HEADERS)
 def test_bad_exit_or_summary_rejected(self):
  for exitcode in [0,1,3]:
   with self.subTest(exit=exitcode),self.assertRaises(ValueError):g.inspect_alerts(report(),console(),exitcode,HEADERS)
  for c in [console().replace('WARN-NEW: 1','WARN-NEW: 0'),console().replace('PASS: 61','PASS: 62'),console().replace('Total of 21 URLs','Total of 0 URLs'),console()+console(),console().replace('Modern Web Application','Different rule')]:
   with self.assertRaises(ValueError):g.inspect_alerts(report(),c,2,HEADERS)
 def test_unknown_or_missing_pass_rule_rejected(self):
  for c in [console().replace('Fixture rule [10055]','Fixture rule [99999]'),console().replace('PASS: Fixture rule [10055]\n','').replace('PASS: 61','PASS: 60')]:
   with self.assertRaises(ValueError):g.inspect_alerts(report(),c,2,HEADERS)
 def test_wrong_version_or_incomplete_header_coverage(self):
  d=report();d['@version']='2.17.2'
  with self.assertRaises(ValueError):g.inspect_alerts(d,console(),2,HEADERS)
  with self.assertRaises(ValueError):g.inspect_alerts(report(),console(),2,{'status':'pass','paths':16,'method_checks':31})
class Health(unittest.TestCase):
 def test_clean_health(self):self.assertEqual(g.inspect_health(report()),[])
 def test_actual_unexplained_health_stays_hold(self):
  d=report();d['insights']=[{'key':k,'site':'','reason':r,'statistic':v} for k,r,v in [('insight.log.error','Warning','16'),('insight.log.warn','Warning','1'),('insight.network.failure','Informational','53')]]
  self.assertEqual([x['statistic'] for x in g.inspect_health(d)],[16,1,53])
 def test_unknown_warning_and_invalid_health_rejected(self):
  d=report();d['insights']=[{'key':'new-warning','site':'','reason':'Warning','statistic':'1'}];self.assertEqual(len(g.inspect_health(d)),1)
  d['insights']=[{'key':'insight.network.failure','site':'','reason':'Informational','statistic':'101'}]
  with self.assertRaises(ValueError):g.inspect_health(d)
  del d['insights'];
  with self.assertRaises(ValueError):g.inspect_health(d)
if __name__=='__main__':unittest.main()
