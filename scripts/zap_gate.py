#!/usr/bin/env python3
"""Fail-closed classifier for exact pinned, localhost-only ZAP baseline evidence."""
import argparse, hashlib, json, pathlib, re, sys, urllib.parse
P=pathlib.Path
ORIGIN="http://127.0.0.1:4173"
ID="10109"
NAME="Modern Web Application"
# Exact observed baseline rule census for the digest-pinned image (61 PASS + reviewed rule).
EXPECTED_RULES=set("2 3 10003 10009 10010 10011 10015 10017 10019 10020 10021 10023 10024 10025 10027 10028 10029 10030 10031 10032 10033 10034 10035 10036 10037 10038 10039 10040 10041 10042 10043 10044 10050 10052 10054 10055 10056 10057 10061 10062 10096 10097 10098 10105 10108 10109 10111 10112 10113 10115 10116 10202 20020 50001 50003 90001 90002 90003 90011 90022 90030 90033".split())
SUMMARY=re.compile(r"FAIL-NEW: (\d+)\s+FAIL-INPROG: (\d+)\s+WARN-NEW: (\d+)\s+WARN-INPROG: (\d+)\s+INFO: (\d+)\s+IGNORE: (\d+)\s+PASS: (\d+)")
RULE=re.compile(r"(PASS|WARN-NEW|WARN-INPROG|FAIL-NEW|FAIL-INPROG|INFO|IGNORE): (.+) \[(\d+)\](?: x (\d+))?")
def require(ok,msg):
    if not ok:raise ValueError(msg)
def read_text(path,cap=8*1024*1024):
    p=P(path);require(p.is_file() and not p.is_symlink() and 0<p.stat().st_size<=cap,"missing/invalid evidence "+p.name)
    return p.read_text(encoding="utf-8")
def load(path):
    def pairs(xs):
        result={}
        for k,v in xs:
            require(k not in result,"duplicate JSON key");result[k]=v
        return result
    return json.loads(read_text(path),object_pairs_hook=pairs)
def local_root(uri):
    if not isinstance(uri,str):return False
    u=urllib.parse.urlsplit(uri)
    return u.scheme=="http" and u.netloc=="127.0.0.1:4173" and u.path=="/" and not u.query and not u.fragment
def reviewed_info(a,script):
    require(isinstance(a,dict),"invalid alert record")
    require(a.get("pluginid")==ID and a.get("alertRef")==ID and a.get("name")==NAME and a.get("alert")==NAME,"unreviewed or vulnerability alert")
    require(a.get("riskcode")=="0" and a.get("riskdesc")=="Informational (Medium)" and a.get("confidence")=="2" and a.get("cweid")=="-1" and a.get("wascid")=="-1","unexpected risk/confidence on reviewed informational alert")
    instances=a.get("instances")
    require(a.get("count")=="1" and isinstance(instances,list) and len(instances)==1,"unexpected reviewed alert instance count")
    row=instances[0]
    require(isinstance(row,dict) and local_root(row.get("uri")) and row.get("method")=="GET" and row.get("attack")=="" and row.get("param")=="","unexpected informational alert target or context")
    # No page has a script inside of itself any more. The alert is about /, so only the first script of index.html may stand there.
    require(row.get("evidence")==f'<script src="{script["path"]}"></script>',"the evidence is not the script of index.html; review scanner rule")
def inspect_alerts(report,console,exit_code,headers):
    require(isinstance(report,dict) and report.get("@programName")=="ZAP" and report.get("@version")=="2.17.1","unexpected scanner/report version")
    sites=report.get("site")
    require(isinstance(sites,list) and len(sites)==1 and isinstance(sites[0],dict),"missing or ambiguous scanned site")
    site=sites[0]
    require(site.get("@name")==ORIGIN and site.get("@host")=="127.0.0.1" and site.get("@port")=="4173" and site.get("@ssl")=="false","nonlocal or wrong scan target")
    require(isinstance(headers,dict) and headers.get("status")=="pass" and type(headers.get("paths")) is int and headers["paths"]>0 and headers.get("method_checks")==2*headers["paths"],"missing response-header coverage evidence")
    alerts=site.get("alerts")
    require(isinstance(alerts,list) and len(alerts)<=1,"unknown or multiple alerts")
    # headers.py has asked for this script right before the scan, and it was byte for byte the one of the build.
    script=headers["first_script"]["index.html"]
    if alerts:reviewed_info(alerts[0],script)
    summary=[];urls=[];passes=set();warn=[]
    for line in console.splitlines():
        line=line.strip()
        m=SUMMARY.fullmatch(line)
        if m:summary.append(tuple(int(v) for v in m.groups()));continue
        u=re.fullmatch(r"Total of (\d+) URLs",line)
        if u:urls.append(int(u.group(1)));continue
        if re.match(r"^(PASS|WARN-NEW|WARN-INPROG|FAIL-NEW|FAIL-INPROG|INFO|IGNORE):",line):
            m=RULE.fullmatch(line);require(bool(m),"unrecognized rule status output")
            kind,title,rule,count=m.groups()
            if kind=="PASS":
                require(count is None and rule not in passes,"duplicate/malformed pass result");passes.add(rule)
            else:
                require(kind=="WARN-NEW" and title==NAME and rule==ID and count=="1","unknown WARN/FAIL/INFO/IGNORE scanner rule")
                warn.append(rule)
    require(len(summary)==1 and len(urls)==1 and urls[0]>0 and len(passes)>0,"incomplete scan console coverage")
    expected_warn=len(alerts)
    require(summary[0]==(0,0,expected_warn,0,0,0,len(passes)) and warn==([ID] if alerts else []),"inconsistent report and console summary")
    require(not alerts or ID not in passes,"reviewed rule cannot both pass and warn")
    require(passes|set(warn)==EXPECTED_RULES,"missing or unknown rule in pinned baseline census")
    require(exit_code==(2 if alerts else 0),"unexpected scanner exit status")
    return {"alert_verdict":"no_vulnerability_alert" if not alerts else "reviewed_informational_only","informational_rule_ids":[ID] if alerts else [],"scan_exit_code":exit_code,"pass_rules":len(passes),"scanned_urls":urls[0],"verified_header_paths":headers["paths"],"first_script":script}
# Exact plan emitted by digest-pinned baseline wrapper; -silent affects only
# network/update/telemetry behavior, not spider/report/scan plan.
EXPECTED_PLAN_SHA256="47a055c850406bc67dacb866deef95b7b15bf6043f8c27158e05655464ef6fd8"
def inspect_plan(path):
    read_text(path,128*1024)
    raw=P(path).read_bytes()
    require(hashlib.sha256(raw).hexdigest()==EXPECTED_PLAN_SHA256,"changed/missing pinned baseline scan plan")
def inspect_scan_access(text,report,scanned_urls):
    # This log is sliced after the readiness/header probes, before ZAP runs.
    seen={};requests=0
    for line in text.splitlines():
        # Python http.server adds this separate message before 404 request rows.
        if re.fullmatch(r'127\.0\.0\.1 - - \[[^\]]+\] code 404, message File not found',line):continue
        m=re.fullmatch(r'127\.0\.0\.1 - - \[[^\]]+\] "(GET|HEAD) (/[^"\s]*) HTTP/1\.[01]" (\d{3}) -',line)
        require(bool(m),"unexpected nonlocal request, method or access log record")
        method,path,code=m.groups();code=int(code)
        require(not path.startswith("//") and not any(x in path for x in ("?","#","..","\\")),"unexpected scan request scope")
        require(code==200 or (code==404 and path in ("/robots.txt","/sitemap.xml")),"unexpected local scanner HTTP response")
        require(path not in seen or seen[path]==code,"contradictory HTTP response status")
        seen[path]=code;requests+=1
    require(seen.get("/")==200 and any(p.endswith(".js") and c==200 for p,c in seen.items()) and any(p.endswith(".css") and c==200 for p,c in seen.items()),"missing root or static asset scan coverage")
    endpoints=[i for i in report.get("insights",[]) if isinstance(i,dict) and i.get("key")=="insight.endpoint.total" and i.get("site")==ORIGIN]
    require(len(endpoints)==1 and endpoints[0].get("statistic")==str(len(seen)) and scanned_urls>=len(seen),"local scanner coverage differs from report")
    require(sum(c==200 for c in seen.values())>=12,"local scanner coverage below previously observed synthetic fixture")
    # inspect_alerts has compared the evidence with the script of the page. Here it has to be one that the scanner has fetched.
    for alert in report["site"][0]["alerts"]:
        require(seen.get(alert["instances"][0]["evidence"].split('"')[1])==200,"the evidence names a script that this build has not served")
    return {"requests":requests,"unique_local_paths":len(seen),"unique_success_paths":sum(c==200 for c in seen.values()),"expected_missing_paths":sorted(p for p,c in seen.items() if c==404)}
def inspect_health(report):
    insights=report.get("insights")
    require(isinstance(insights,list),"missing scanner health insights")
    issues=[];seen=set()
    for entry in insights:
        require(isinstance(entry,dict) and isinstance(entry.get("key"),str) and isinstance(entry.get("site"),str) and isinstance(entry.get("reason"),str),"malformed scanner insight")
        key,site,reason=entry["key"],entry["site"],entry["reason"]
        require(site in ("",ORIGIN) and (key,site) not in seen,"unexpected or duplicate scanner insight");seen.add((key,site))
        val=entry.get("statistic")
        if key in ("insight.log.error","insight.log.warn","insight.network.failure"):
            require(isinstance(val,str) and bool(re.fullmatch(r"[0-9]+",val)),"invalid scanner health statistic")
            n=int(val)
            require(key!="insight.network.failure" or n<=100,"invalid network failure percentage")
            if n>0:issues.append({"key":key,"statistic":n,"site":site})
        elif reason!="Informational":
            issues.append({"key":key,"reason":reason,"site":site})
    return issues
# Network-none scanner only. Netty 4.1.134.Final chooses a random EUI-64
# component for DefaultChannelId if no usable interface hardware ID exists.
# This changes no interface or HTTP request; never suppress the raw diagnostic.
LOG_ROW=re.compile(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2},\d{3} \[([^\]]+)\] (TRACE|DEBUG|INFO|WARN|ERROR|FATAL)\s+([^ ]+) - (.*)")
MAC_DIAGNOSTIC=re.compile(r"Failed to find a usable hardware address from the network interfaces; using random bytes: (?:[0-9a-f]{2}:){7}[0-9a-f]{2}")
def classify_scanner_log(raw,issues):
    rows=[]
    for line in raw.splitlines():
        m=LOG_ROW.fullmatch(line)
        require(bool(m),"unrecognized internal scanner log record")
        rows.append(m.groups())
    starts=[i for i,(thread,level,logger,msg) in enumerate(rows) if thread.strip()=="main" and level=="INFO" and logger=="CommandLineBootstrap" and msg.startswith("ZAP 2.17.1 started ")]
    ends=[i for i,(thread,level,logger,msg) in enumerate(rows) if thread.strip()=="main" and level=="INFO" and logger=="CommandLineBootstrap" and msg=="ZAP 2.17.1 terminated."]
    completed=[i for i,(thread,level,logger,msg) in enumerate(rows) if thread.strip()=="main" and level=="INFO" and logger=="CommandLine" and msg=="Automation plan succeeded!"]
    spider=[i for i,(thread,level,logger,msg) in enumerate(rows) if level=="INFO" and logger=="SpiderThread" and msg.startswith("Spider scanning complete: true on Context: baseline at ")]
    require(len(starts)==len(ends)==len(completed)==len(spider)==1 and starts[0]<spider[0]<completed[0]<ends[0]==len(rows)-1,"missing or inconsistent scanner lifecycle")
    diagnostics=[(i,r) for i,r in enumerate(rows) if r[1] in ("WARN","ERROR","FATAL")]
    reviewed=[]
    if not diagnostics:
        require(not any(x.get("key")=="insight.log.warn" for x in issues),"scanner log and warning insight disagree")
    else:
        require(len(diagnostics)==1,"additional internal scanner diagnostics")
        i,(thread,level,logger,msg)=diagnostics[0]
        require(starts[0]<i<spider[0] and thread.strip()=="main" and level=="WARN" and logger=="MacAddressUtil" and MAC_DIAGNOSTIC.fullmatch(msg),"unreviewed internal scanner diagnostic")
        expected={"key":"insight.log.warn","statistic":1,"site":""}
        require(issues.count(expected)==1,"scanner log and warning insight disagree")
        issues=[x for x in issues if x!=expected]
        reviewed=[{"key":"insight.log.warn","statistic":1,"site":"","classification":"netty_channel_id_random_fallback","logger":"MacAddressUtil","phase":"startup","raw_message":msg}]
    return issues,reviewed
def main():
    parser=argparse.ArgumentParser();parser.add_argument("directory",type=P);args=parser.parse_args();d=args.directory
    try:
        # Preserve scanner's raw status, console, report and source server evidence.
        raw=read_text(d/"zap-exit-code.txt",32).strip()
        require(bool(re.fullmatch(r"[0-9]+",raw)),"malformed scanner exit status")
        report=load(d/"zap.json")
        verdict=inspect_alerts(report,read_text(d/"zap-console.log"),int(raw),load(d/"header-validation.json"))
        issues=inspect_health(report)
        inspect_plan(d/"zap.yaml")
        auto=load(d/"zap-auto-summary.json")
        require(auto=={"pass":verdict["pass_rules"],"warn":len(verdict["informational_rule_ids"]),"fail":0},"automation summary differs from baseline report")
        verdict["local_scan_coverage"]=inspect_scan_access(read_text(d/"http-scan-access.log"),report,verdict["scanned_urls"])
        # Actual internal ZAP log captured from the ephemeral network-none container.
        log_files=[p for p in (d/"zap-home.log",d/"zap-dev-home.log") if p.is_file() and not p.is_symlink() and p.stat().st_size>0]
        require(len(log_files)==1,"missing or ambiguous internal scanner log evidence")
        issues,reviewed=classify_scanner_log(read_text(log_files[0]),issues)
        if not (d/"http-access.log").is_file() or not (d/"http-access.log").stat().st_size:issues.append({"key":"evidence.local-access-log-missing"})
        verdict.update({"scanner_health":"HOLD" if issues else "no_unexplained_health_issue_reported","health_issues":issues,"reviewed_scanner_diagnostics":reviewed,"production_verified":False,"scope":"passive synthetic localhost baseline; not complete dynamic crawling or production DAST"})
        (d/"zap-policy-verdict.json").write_text(json.dumps(verdict,indent=2,sort_keys=True)+"\n")
        print(json.dumps(verdict,sort_keys=True))
        require(not issues,"unexplained scanner health issue, inspect preserved logs")
        return 0
    except (ValueError,TypeError,KeyError,OSError) as exc:
        print(f"ZAP evidence HOLD: {exc}",file=sys.stderr)
        return 1
if __name__=="__main__":sys.exit(main())
