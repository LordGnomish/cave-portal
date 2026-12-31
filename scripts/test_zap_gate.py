import copy, unittest
import zap_gate as g

def report(alert=True):
 return {'@programName':'ZAP','@version':'2.17.1','site':[{'@name':g.ORIGIN,'@host':'127.0.0.1','@port':'4173','@ssl':'false','alerts':[{'pluginid':'10109','alertRef':'10109','name':g.NAME,'alert':g.NAME,'riskcode':'0','riskdesc':'Informational (Medium)','confidence':'2','cweid':'-1','wascid':'-1','count':'1','instances':[{'uri':g.ORIGIN+'/','method':'GET','attack':'','param':'','evidence':'<script src="/_app/immutable/first/80c3c433fb86657e.js"></script>'}]}] if alert else []}],'insights':[]}
def console(alert=True):
 ids=g.EXPECTED_RULES-{g.ID} if alert else g.EXPECTED_RULES
 lines=''.join(f'PASS: Fixture rule [{rule}]\n' for rule in sorted(ids))
 return 'Total of 21 URLs\n'+lines+('WARN-NEW: Modern Web Application [10109] x 1\n' if alert else '')+f'FAIL-NEW: 0\tFAIL-INPROG: 0\tWARN-NEW: {int(alert)}\tWARN-INPROG: 0\tINFO: 0\tIGNORE: 0\tPASS: {len(ids)}\n'

OTHER='/_app/immutable/first/0123456789abcdef.js'
HEADERS={'status':'pass','paths':16,'method_checks':32,'first_script':{'index.html':{'path':'/_app/immutable/first/80c3c433fb86657e.js','sha256':'80c3'},'home.html':{'path':OTHER,'sha256':'0123'}}}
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
  for k,v in [('uri','http://example.invalid/'),('uri',g.ORIGIN+'/different'),('method','POST'),('evidence','<script>different</script>'),('evidence','<script src="/_app/immutable/entry/start.js"></script>'),
             ('evidence','<script src="/_app/immutable/first/80c3c433fb86657e.js">x</script>'),('attack','x')]:
   d=report();d['site'][0]['alerts'][0]['instances'][0][k]=v
   with self.subTest(k=k),self.assertRaises(ValueError):g.inspect_alerts(d,console(),2,HEADERS)
 def test_right_script_of_another_page_rejected(self):
  self.assertEqual(g.inspect_alerts(report(),console(),2,HEADERS)['first_script'],HEADERS['first_script']['index.html'])
  d=report();d['site'][0]['alerts'][0]['instances'][0]['evidence']=f'<script src="{OTHER}"></script>'
  with self.assertRaisesRegex(ValueError,'script of index.html'):g.inspect_alerts(d,console(),2,HEADERS)
  for d,c,code in [(report(),console(),2),(report(False),console(False),0)]:
   with self.assertRaises(KeyError):g.inspect_alerts(d,c,code,{**HEADERS,'first_script':{'home.html':HEADERS['first_script']['home.html']}})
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
class OfflineCoverage(unittest.TestCase):
 def scan_log(self):
  stamp='127.0.0.1 - - [27/Dec/2026 19:15:54] '
  paths=['/','/_app/immutable/first/80c3c433fb86657e.js']+[f'/_app/immutable/chunks/{i}.js' for i in range(9)]+['/_app/immutable/assets/main.css','/robots.txt','/sitemap.xml']
  return ''.join(f'{stamp}"GET {p} HTTP/1.1" {404 if p.endswith((".txt",".xml")) else 200} -\n' for p in paths)
 def report(self):
  d=report();d['insights']=[{'key':'insight.endpoint.total','site':g.ORIGIN,'reason':'Informational','statistic':'14'}];return d
 def test_local_scope_and_coverage(self):
  d=g.inspect_scan_access(self.scan_log(),self.report(),21)
  self.assertEqual(d['unique_local_paths'],14);self.assertEqual(d['unique_success_paths'],12)
 def test_scope_and_local_failures_hold(self):
  for s in [self.scan_log().replace('127.0.0.1 -','10.1.1.1 -',1),self.scan_log().replace('GET / HTTP','POST / HTTP',1),self.scan_log().replace('GET / HTTP','GET //other/ HTTP',1),self.scan_log().replace('GET / HTTP','GET /?other HTTP',1),self.scan_log().replace('200 -','500 -',1),self.scan_log().replace('GET / HTTP/1.1" 200','GET / HTTP/1.1" 404',1)]:
   with self.subTest(s=s[:100]),self.assertRaises(ValueError):g.inspect_scan_access(s,self.report(),21)
 def test_missing_or_changed_local_coverage_holds(self):
  log=self.scan_log();d=self.report()
  with self.assertRaises(ValueError):g.inspect_scan_access('\n'.join(log.splitlines()[:-1]),d,21)
  d['insights'][0]['statistic']='13'
  with self.assertRaises(ValueError):g.inspect_scan_access(log,d,21)
 def test_evidence_is_a_script_of_this_build(self):
  own,other='80c3c433fb86657e','0123456789abcdef'
  with self.assertRaisesRegex(ValueError,'has not served'):g.inspect_scan_access(self.scan_log().replace(own,other),self.report(),21)
  self.assertEqual(g.inspect_scan_access(self.scan_log().replace(own,other),dict(report(False),insights=self.report()['insights']),21)['unique_local_paths'],14)
 def test_changed_plan_rejected(self):
  import tempfile,pathlib
  with tempfile.TemporaryDirectory() as tmp:
   p=pathlib.Path(tmp)/'zap.yaml';p.write_text('env: {contexts: [{urls: [http://example.invalid]}]}')
   with self.assertRaises(ValueError):g.inspect_plan(p)
class ScannerLogReview(unittest.TestCase):
 def log(self,warning=True):
  prefix='2026-12-27 19:29:24,907 [main ] '
  lines=['INFO  CommandLineBootstrap - ZAP 2.17.1 started fixture']
  if warning: lines.append('WARN  MacAddressUtil - Failed to find a usable hardware address from the network interfaces; using random bytes: 68:5e:3f:9b:3c:f5:e4:78')
  lines+=['INFO  SpiderThread - Spider scanning complete: true on Context: baseline at fixture','INFO  CommandLine - Automation plan succeeded!','INFO  CommandLineBootstrap - ZAP 2.17.1 terminated.']
  return ''.join(prefix+x+'\n' for x in lines)
 def issues(self):return [{'key':'insight.log.warn','statistic':1,'site':''}]
 def test_exact_reviewed_startup_diagnostic(self):
  issues,reviewed=g.classify_scanner_log(self.log(),self.issues())
  self.assertEqual(issues,[]);self.assertEqual(reviewed[0]['classification'],'netty_channel_id_random_fallback');self.assertIn('68:5e',reviewed[0]['raw_message'])
 def test_clean_log_only_with_clean_report(self):
  self.assertEqual(g.classify_scanner_log(self.log(False),[]),([],[]))
  with self.assertRaises(ValueError):g.classify_scanner_log(self.log(False),self.issues())
  with self.assertRaises(ValueError):g.classify_scanner_log(self.log(),[])
 def test_changed_diagnostic_holds(self):
  log=self.log()
  for raw in [log.replace('MacAddressUtil','OtherLogger'),log.replace('WARN  MacAddressUtil','ERROR MacAddressUtil'),log.replace('f5:e4:78','f5:e4'),log.replace('random bytes','random address'),log.replace('[main ] WARN','[other] WARN'),log+log.splitlines()[1]+'\n',log.replace('INFO  SpiderThread','WARN  SpiderThread'),log.replace('Automation plan succeeded!','Automation failed!'),log.replace('ZAP 2.17.1 terminated.','ZAP 2.17.2 terminated.'),log+'unexpected truncated record\n']:
   with self.subTest(raw=raw),self.assertRaises(ValueError):g.classify_scanner_log(raw,self.issues())
 def test_report_count_identity_and_other_health_hold(self):
  for issues in [[{'key':'insight.log.warn','statistic':2,'site':''}],[{'key':'insight.log.warn','statistic':1,'site':g.ORIGIN}]]:
   with self.assertRaises(ValueError):g.classify_scanner_log(self.log(),issues)
  extra={'key':'insight.network.failure','statistic':53,'site':''}
  unresolved,reviewed=g.classify_scanner_log(self.log(),self.issues()+[extra])
  self.assertEqual(unresolved,[extra]);self.assertEqual(len(reviewed),1)
if __name__=='__main__':unittest.main()

