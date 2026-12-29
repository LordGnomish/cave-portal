# Written from contracts/home-2.md alone: this file does not read or import src/lib.
import base64
import json
import math
import re
import sys

ID = re.compile(r"[a-z0-9][a-z0-9._-]{0,63}")
WORD = re.compile(r"[a-z]{1,32}")
FIELD = re.compile(r"[a-z][a-z0-9_]{0,31}")


class BadJson(Exception):
    pass


def unique_object(pairs):
    result = {}
    for name, value in pairs:
        if name in result:
            raise BadJson()
        result[name] = value
    return result


def whole_number(text):
    digits = text.removeprefix("-")
    if len(digits) > 16 or (len(digits) == 16 and digits > "9007199254740991"):
        raise BadJson()
    return int(text)


def other_number(text):
    value = float(text)
    if not math.isfinite(value):
        raise BadJson()
    return value


def reject_constant(_text):
    raise BadJson()


def strings_are_whole(value):
    if isinstance(value, str):
        return not any(0xD800 <= ord(sign) <= 0xDFFF for sign in value)
    if isinstance(value, list):
        return all(strings_are_whole(part) for part in value)
    if isinstance(value, dict):
        return all(strings_are_whole(name) and strings_are_whole(part)
                   for name, part in value.items())
    return True


def read_json(raw):
    try:
        if len(raw) > 262144:
            return None
        value = json.loads(
            raw.decode("utf-8"), object_pairs_hook=unique_object,
            parse_int=whole_number, parse_float=other_number,
            parse_constant=reject_constant,
        )
        return value if strings_are_whole(value) else None
    except (BadJson, ValueError, UnicodeError, RecursionError):
        return None


def judged(answer):
    status = answer.get("status")
    plain_type = answer.get("type", "").split(";")[0].strip().lower()
    if status == 403:
        return "not_allowed", None
    is_page = status == 200 and plain_type == "text/html"
    if status == 401 or answer.get("problem") == "redirect" or is_page:
        return "signed_out", None
    if status != 200 or plain_type != "application/json" or "bytes" not in answer:
        return None, None
    try:
        raw = base64.b64decode(answer["bytes"], validate=True)
    except ValueError:
        return None, None
    return None, read_json(raw)


def number(value, least, most):
    return type(value) in (int, float) and least <= value <= most


def whole(value, least, most):
    return number(value, least, most) and float(value).is_integer()


def matches(pattern, value):
    return type(value) is str and pattern.fullmatch(value) is not None


def only(value, *names):
    return type(value) is dict and len(value) == len(names) and all(
        name in value for name in names
    )


def plain_values(values):
    if type(values) is not dict or len(values) > 32:
        return False
    for name, value in values.items():
        if not matches(FIELD, name):
            return False
        if type(value) is str:
            if len(value) > 64:
                return False
        elif value is not None and type(value) not in (bool, int, float):
            return False
    return True


def says_something(values):
    return any(value is not None for value in values.values())


KINDS = {
    "lamp": {
        "on": lambda value: type(value) is bool,
        "brightness": lambda value: number(value, 0, 100),
    },
    "air": {
        "temperature": lambda value: number(value, -60, 100),
        "humidity": lambda value: number(value, 0, 100),
        "co2": lambda value: number(value, 0, 20000),
    },
}


def is_thing(thing, requested_room):
    names = ("id", "room", "kind", "age", "holds", "values", "why")
    if not only(thing, *names):
        return False
    if not matches(ID, thing["id"]) or not matches(ID, thing["room"]):
        return False
    if not matches(WORD, thing["kind"]):
        return False
    if requested_room is not None and thing["room"] != requested_room:
        return False
    why = thing["why"]
    if why is not None and not matches(WORD, why):
        return False
    values = thing["values"]
    if values is None:
        return thing["age"] is None and thing["holds"] is None and why is not None
    if not whole(thing["age"], 0, 1000000000):
        return False
    if not whole(thing["holds"], 1, 86400):
        return False
    if not plain_values(values) or not says_something(values):
        return False
    for name, rule in KINDS.get(thing["kind"], {}).items():
        if name not in values:
            return False
        if values[name] is not None and not rule(values[name]):
            return False
    return True


def are_values(answer, site, room, ask):
    if not only(answer, "contract", "site", "room", "ask", "things"):
        return False
    if answer["contract"] != "cave-home-2" or answer["site"] != site:
        return False
    if answer["ask"] != ask or answer["room"] != room:
        return False
    things = answer["things"]
    if type(things) is not list or len(things) > 256:
        return False
    seen = set()
    for thing in things:
        if not is_thing(thing, room) or thing["id"] in seen:
            return False
        seen.add(thing["id"])
    return True


def shown_thing(thing, gone, lost):
    place = {name: thing[name] for name in ("id", "room", "kind")}
    known = KINDS.get(thing["kind"])
    if known is None:
        return {**place, "stands": "strange", "age": None, "values": None, "why": None}
    values = thing["values"]
    said = {
        name: (values.get(name) if values is not None else None)
        for name in known
    }
    if not says_something(said):
        return {**place, "stands": "unknown", "age": None, "values": None, "why": thing["why"]}
    old = 1000 * thing["age"] + gone
    is_new = not lost and thing["why"] is None and old < 1000 * thing["holds"]
    return {
        **place, "stands": "new" if is_new else "old", "age": old // 1000,
        "values": said, "why": thing["why"],
    }


class Client:
    def __init__(self, site, room):
        self.site = site
        self.room = room
        self.no = None
        self.asked = {}
        self.open = None
        self.last = None
        self.lost = False

    def asks(self, ask, time):
        if self.no is not None or len(self.asked) >= 16 or ask in self.asked:
            return False
        self.asked[ask] = list(time)
        self.open = ask
        return True

    def gives_up(self):
        self.open = None

    def was_away(self):
        self.gives_up()
        self.lost = True

    def ends(self, no):
        if self.no is None:
            self.no = no
        self.open = None
        self.last = None

    def hears(self, ask, answer):
        if ask not in self.asked:
            return
        sent = self.asked.pop(ask)
        no, value = judged(answer)
        if no is not None:
            self.ends(no)
        if self.open != ask:
            return
        self.open = None
        taken = are_values(value, self.site, self.room, ask)
        if taken:
            self.last = {"things": value["things"], "sent": sent, "gone": 0}
        self.lost = not taken

    def shows(self, time):
        if self.last is None:
            return {"state": self.no or "nothing", "things": []}
        sent = self.last["sent"]
        gone = max(self.last["gone"], time[0] - sent[0], time[1] - sent[1])
        self.last["gone"] = gone
        things = [shown_thing(thing, gone, self.lost) for thing in self.last["things"]]
        return {"state": "lost" if self.lost else "good", "things": things}


def run_case(data):
    client = Client(data["site"], data["room"])
    trace = []
    for step in data["steps"]:
        action = step["do"]
        if action == "ask":
            trace.append(client.asks(step["word"], step["time"]))
        elif action == "hear":
            client.hears(step["word"], step["answer"])
        elif action == "show":
            trace.append(client.shows(step["time"]))
        elif action == "away":
            client.was_away()
        elif action == "giveUp":
            client.gives_up()
    # The page leaves the trace format open: these are its states and things,
    # plus whether a question is open and whether the session is over. Times are milliseconds.
    return {
        "n": data["n"], "place": data["place"], "kind": data["kind"],
        "answer": data["answer"], "trace": trace,
        "over": client.no is not None, "asking": client.open is not None,
    }


def main():
    for line in sys.stdin:
        if line.strip():
            result = run_case(json.loads(line))
            sys.stdout.write(json.dumps(result, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()
