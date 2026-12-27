import json, math, re
from copy import deepcopy
from datetime import datetime, timedelta, timezone

TOP = {"api_version","snapshot_id","site_id","mode","room_id","observed_at",
       "captured_at","ttl_seconds","source","cache_state","read_only",
       "write_policy","authorization","capabilities"}
BASE = {"id","capability","availability","value_type","unit","reason"}
VALUE_STATES = ("measured","estimated","stale")
STATES = VALUE_STATES + ("missing","unsupported","contradictory")
SPECS = {
    "temperature": ("number","Cel"), "humidity": ("number","%"),
    "occupancy": ("integer","people"), "light": ("boolean","1"),
    "air_pm25": ("integer","ug/m3"), "energy_import": ("integer","Wh")}
MISSING = object()

def _identifier(v): return type(v) is str and re.fullmatch(r"[a-z0-9][a-z0-9._-]{0,127}",v) is not None
def _number(v): return type(v) in (int,float) and -9007199254740991 <= v <= 9007199254740991 and (type(v) is int or math.isfinite(v))
def _integer(v): return _number(v) and v == int(v)
def _time(v):
    if type(v) is not str or re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z",v) is None: return None
    try: return datetime.fromisoformat(v[:-1] + "+00:00")
    except ValueError: return None

def parse_json(text):
    def objects(pairs):
        out = {}
        for key,value in pairs:
            if key in out: raise ValueError("duplicate object key")
            out[key] = value
        return out
    def floating(text):
        value = float(text)
        if not math.isfinite(value): raise ValueError("nonfinite number")
        return value
    def constant(_): raise ValueError("nonfinite JSON constant")
    return json.loads(text, object_pairs_hook=objects, parse_float=floating,
                      parse_constant=constant)

def check(p, now, site, room, mode, offline=False, prior_snapshot=None):
    """Fixture checker; the supplied expected scope and prior snapshot are harness facts, not authenticated transport."""
    if not isinstance(now,datetime) or now.tzinfo is None:
        raise ValueError("harness now must be timezone-aware UTC")
    now = now.astimezone(timezone.utc)
    if not isinstance(p,dict): return ["payload_type"]
    if set(p) != TOP: return ["top_keys"]
    errors = []
    def reject(code):
        if code not in errors: errors.append(code)
    if p["api_version"] != "cave-client-contract-v1": reject("api_version")
    for key in ("snapshot_id","site_id"):
        if not _identifier(p[key]): reject(key + "_id")
    if p["site_id"] != site: reject("site_mismatch")
    if p["room_id"] != room: reject("room_mismatch")
    if mode == "room" and not _identifier(p["room_id"]): reject("room_id")
    if mode == "whole_home" and p["room_id"] is not None: reject("home_room_scope")
    if p["mode"] not in ("room","whole_home") or p["mode"] != mode: reject("mode_mismatch")
    if not _integer(p["ttl_seconds"]) or not 1 <= p["ttl_seconds"] <= 86400:
        reject("ttl")
    if p["source"] not in ("live","cache"): reject("source")
    if p["cache_state"] not in ("fresh","stale","offline"): reject("cache_state")
    if p["read_only"] is not True or p["write_policy"] != "deny_all": reject("write_policy")
    auth = p["authorization"]  # Fixture assertion only; never proof of authentication.
    if (type(auth) is not dict or set(auth) != {"server_asserted"} or
        auth["server_asserted"] is not True): reject("authorization")
    observed, captured = _time(p["observed_at"]), _time(p["captured_at"])
    if observed is None: reject("observed_at")
    if captured is None: reject("captured_at")
    if observed and observed > now: reject("future_observed")
    if captured and captured > now: reject("future_captured")
    if observed and captured and observed > captured: reject("time_order")
    ttl = p["ttl_seconds"]
    fresh_time = bool(observed and captured and observed <= captured <= now and _integer(ttl) and 1 <= ttl <= 86400 and 0 <= (now-observed).total_seconds() < ttl)
    if p["source"] == "cache" and p["cache_state"] == "fresh": reject("cached_fresh_state")
    if p["source"] == "live" and p["cache_state"] != "fresh": reject("live_state_mismatch")
    if p["source"] == "cache" and p["cache_state"] not in ("stale", "offline"): reject("cache_state_mismatch")
    if offline and (p["source"] != "cache" or p["cache_state"] != "offline"):
        reject("offline_not_explicit")
    if not offline and p["cache_state"] == "offline": reject("offline_state_mismatch")
    # The fixture ID assertion is not a trusted acquisition boundary. A real cache must be scoped and authenticated.
    prior_caps = {}
    if type(prior_snapshot) is dict and prior_snapshot.get("snapshot_id") == p["snapshot_id"] and prior_snapshot.get("site_id") == site and prior_snapshot.get("room_id") == room and prior_snapshot.get("mode") == mode and prior_snapshot.get("observed_at") == p["observed_at"] and prior_snapshot.get("captured_at") == p["captured_at"] and prior_snapshot.get("ttl_seconds") == ttl and prior_snapshot.get("source") == "live" and prior_snapshot.get("cache_state") == "fresh":
        prior_caps = {c["id"]: c for c in prior_snapshot.get("capabilities",[]) if type(c) is dict and _identifier(c.get("id"))}
    caps = p["capabilities"]
    if not isinstance(caps,list): return errors + ["capabilities_type"]
    if len(caps) > (6 if p["mode"] == "room" else 128): reject("capability_limit")
    seen = set()
    for cap in caps:
        if not isinstance(cap,dict): reject("capability_type"); continue
        availability = cap.get("availability") if isinstance(cap.get("availability"),str) else ""
        expected = BASE | ({"value"} if availability in VALUE_STATES else set())
        if set(cap) != expected: reject("capability_keys")
        cid, kind = cap.get("id"), cap.get("capability")
        if not _identifier(cid): reject("capability_id")
        elif cid in seen: reject("duplicate_capability_id")
        else: seen.add(cid)
        if availability not in STATES: reject("availability")
        spec = SPECS.get(kind) if isinstance(kind,str) else None
        if spec is None: reject("capability_name"); continue
        if (cap.get("value_type"),cap.get("unit")) != spec: reject("canonical_type_unit")
        reason = cap.get("reason")
        if availability in ("measured","estimated"):
            if reason is not None: reject("reason")
        elif not isinstance(reason,str) or not reason: reject("reason")
        if availability in ("measured","estimated"):
            if offline or p["source"] != "live" or p["cache_state"] != "fresh": reject("offline_fresh_upgrade")
            if not fresh_time: reject("expired_fresh")
        if availability == "stale":
            previous = prior_caps.get(cid) if _identifier(cid) else None
            if (not previous or previous.get("availability") not in ("measured","estimated") or any(previous.get(k)!=cap.get(k) for k in ("capability","value_type","unit")) or (type(previous.get("value")) is bool) != (type(cap.get("value")) is bool) or previous.get("value")!=cap.get("value") or p["source"]!="cache"):
                reject("stale_without_previous_observation")
        if "value" in cap:
            value, value_type = cap["value"], spec[0]
            valid = (_number(value) if value_type == "number" else
                     _integer(value) and 0 <= value <= 9007199254740991 if value_type == "integer" else
                     type(value) is bool)
            if not valid: reject("value_type_or_finite")
            if valid and kind == "humidity" and not 0 <= value <= 100: reject("humidity_bounds")
    return errors

def _cap(kind, availability, value=MISSING, reason=None):
    value_type, unit = SPECS[kind]
    out = {"id":"cap-"+kind,"capability":kind,"availability":availability,
           "value_type":value_type,"unit":unit,"reason":reason}
    if availability in VALUE_STATES: out["value"] = value
    return out

def _base(snapshot, observed, captured, source, state, caps):
    return {"api_version":"cave-client-contract-v1","snapshot_id":snapshot,
      "site_id":"site-1","mode":"room","room_id":"room-1","observed_at":observed,
      "captured_at":captured,"ttl_seconds":600,"source":source,"cache_state":state,
      "read_only":True,"write_policy":"deny_all",
      "authorization":{"server_asserted":True},"capabilities":caps}

def fixture_valid():
    return _base("valid","2026-01-01T00:05:00Z","2026-01-01T00:05:02Z",
                 "live","fresh",[_cap("temperature","measured",21.5),_cap("light","measured",True)])
def fixture_expired_stale():
    return _base("expired","2025-12-31T23:00:00Z","2025-12-31T23:00:02Z",
                 "cache","stale",[_cap("temperature","stale",20.0,"previously observed")])
def fixture_missing():
    return _base("missing","2026-01-01T00:05:00Z","2026-01-01T00:05:02Z",
                 "cache","offline",[_cap("occupancy","missing",reason="not reported")])
def fixture_measured_zero():
    return _base("zero","2026-01-01T00:05:00Z","2026-01-01T00:05:02Z","live","fresh",
                 [_cap("occupancy","measured",0),_cap("energy_import","measured",0)])
def fixture_unsupported():
    return _base("unsupported","2026-01-01T00:05:00Z","2026-01-01T00:05:02Z",
                 "cache","offline",[_cap("air_pm25","unsupported",reason="not supported")])
def fixture_contradictory():
    return _base("contradictory","2026-01-01T00:05:00Z","2026-01-01T00:05:02Z",
                 "cache","offline",[_cap("humidity","contradictory",reason="sources disagree")])

def prior_for_stale():
    p=fixture_expired_stale()
    p["source"]="live"; p["cache_state"]="fresh"
    p["capabilities"][0]["availability"]="measured"; p["capabilities"][0]["reason"]=None
    return p

def fixture_cases():
    return [(fixture_valid(),False,None),(fixture_expired_stale(),False,prior_for_stale()),
            (fixture_missing(),True,None),(fixture_measured_zero(),False,None),
            (fixture_unsupported(),True,None),(fixture_contradictory(),True,None)]

if __name__ == "__main__":
    now=datetime(2026,1,1,0,10,tzinfo=timezone.utc)
    def ck(p, offline=False, prior=None, site="site-1",room="room-1",mode="room"):
        return check(p,now,site,room,mode,offline,prior)
    def bad(p,code,**kw):
        assert code in ck(p,**kw),(code,ck(p,**kw))
    for p,o,prior in fixture_cases():
        assert not ck(p,o,prior)
    a=fixture_valid();a["source"]="cache";bad(a,"cached_fresh_state")
    a=fixture_valid();a["ttl_seconds"]=10**30;bad(a,"ttl")
    a=fixture_expired_stale();a["capabilities"][0]["value"]=999;bad(a,"stale_without_previous_observation",prior=prior_for_stale())
    bad(fixture_expired_stale(),"stale_without_previous_observation")
    a=fixture_valid();a["observed_at"]="2026-01-01T00:00:00Z";a["captured_at"]="2026-01-01T00:00:02Z";bad(a,"expired_fresh")
    a=fixture_valid();a["captured_at"]="2026-01-01T00:11:00Z";bad(a,"future_captured")
    a=fixture_valid();a["observed_at"]="2026-01-01T00:11:00Z";bad(a,"future_observed")
    bad(fixture_valid(),"site_mismatch",site="other-site")
    bad(fixture_valid(),"room_mismatch",room="other-room")
    a=fixture_valid();a["capabilities"][0]["unit"]="C";bad(a,"canonical_type_unit")
    for v in [True,float("nan"),float("inf"),10**50]:
        a=fixture_valid();a["capabilities"][0]["value"]=v;bad(a,"value_type_or_finite")
    a=fixture_measured_zero();a["capabilities"][0]["value"]=0.5;bad(a,"value_type_or_finite")
    a=fixture_measured_zero();a["capabilities"][0]["value"]=0.0;assert not ck(a)
    a=fixture_expired_stale();a["snapshot_id"]="different";bad(a,"stale_without_previous_observation",prior=prior_for_stale())
    a=fixture_valid();a["capabilities"].append(deepcopy(a["capabilities"][0]));bad(a,"duplicate_capability_id")
    a=fixture_valid();a["unknown"]=True;bad(a,"top_keys")
    a=fixture_valid();a["read_only"]=False;bad(a,"write_policy")
    a=fixture_valid();a["ttl_seconds"]=True;bad(a,"ttl")
    a=fixture_valid();a["mode"]="whole_home";a["room_id"]=None;assert not ck(a,room=None,mode="whole_home")
    for text in ('{"x":NaN}','{"x":1e999}','{"x":1,"x":2}'):
        try: parse_json(text); raise AssertionError("invalid accepted")
        except ValueError: pass
    print("PASS six synthetic fixtures; 23 rejection checks, whole-home scope, mathematical integer parity")
