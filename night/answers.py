import base64
import copy
import hashlib
import json
import sys

TALKS = ("boundary", "lost", "away", "late_no", "no")
BENTS = (
    "wrong-sign", "missing-field", "extra-field", "large-number",
    "duplicate-key", "bad-utf8", "other-question", "huge-number",
    "taken-away", "put-twice", "replaced", "added-field",
    "changed-sign", "byte-inserted", "byte-changed", "byte-cut",
    "escaped-duplicate-key", "byte-order-mark", "behind-end",
    "leading-zero", "trailing-point", "too-large-float", "not-a-number",
    "opening-brackets",
)
AGES = (0, 1, 2, 3, 4, 42, 59, 60, 899, 900, 1000000000)
HOLDS = (1, 2, 30, 60, 86400)
DELTAS = (0, 1, 999, 1000, 60000)
VALUES = (
    None, True, False, 0, -1, 0.5, 42.5, 9007199254740991,
    -9007199254740991, 1e300, "text", "x" * 64, "λ" * 64, "屋" * 64,
)
REPLACEMENTS = (None, True, 0, -1, 0.5, "text", [], {}, 1000000001, 9007199254740992)
FORMS = (
    (200, "Application/JSON; charset=utf-8", None), (200, "application/json", None),
    (200, "APPLICATION/JSON ; charset=utf-8", None), (400, "application/json", None),
    (401, "application/json", None), (403, "application/json", None),
    (200, "text/html", None), (200, "Text/HTML; charset=utf-8", None),
    (200, "text/plain", None), (500, "application/json", None),
    (200, None, None), (None, None, "network"),
    (None, None, "timeout"), (None, None, "redirect"),
)

def encoded(value):
    return json.dumps(value, ensure_ascii=True, separators=(",", ":")).encode("utf-8")

def word(seed, number, suffix):
    return hashlib.sha256(f"{seed}:{number}:{suffix}".encode("ascii")).hexdigest()[:32]

class Chance:
    def __init__(self, seed, number):
        self.prefix = f"{seed}:{number}:".encode("ascii")
        self.counter = 0
    def below(self, limit):
        digest = hashlib.sha256(self.prefix + str(self.counter).encode("ascii")).digest()
        self.counter += 1
        return int.from_bytes(digest[:8], "big") % limit
    def pick(self, values):
        return values[self.below(len(values))]

def extra_values(chance):
    result = {}
    for _ in range(chance.below(3)):
        name = chance.pick(("later", "extra", "a" * 32, "field_1"))
        result[name] = chance.pick(VALUES)
    return result

def values_for(kind, chance):
    if kind == "lamp":
        values = {
            "on": chance.pick((True, False, None, None)),
            "brightness": chance.pick((0, 1, 42.5, 100, None, chance.below(101), chance.below(201) / 2)),
        }
    elif kind == "air":
        values = {
            "temperature": chance.pick((-60, -1, 0, 1, 42.5, 100, None, chance.below(321) / 2 - 60)),
            "humidity": chance.pick((0, 1, 42.5, 100, None, chance.below(201) / 2)),
            "co2": chance.pick((0, 1, 20000, None, chance.below(20001))),
        }
    else:
        values = {"pressure": chance.pick(VALUES)}
    values.update(extra_values(chance))
    if all(value is None for value in values.values()):
        name, value = {"lamp": ("on", True), "air": ("temperature", 0)}.get(
            kind, ("pressure", 1013))
        values[name] = value
    return values

def thing(identifier, room, kind, chance):
    if chance.below(8) == 0:
        return {"id": identifier, "room": room, "kind": kind, "age": None,
                "holds": None, "values": None, "why": "unseen"}
    return {
        "id": identifier, "room": room, "kind": kind,
        "age": chance.pick(AGES + (chance.below(1000000001),)),
        "holds": chance.pick(HOLDS + (chance.below(86400) + 1,)),
        "values": values_for(kind, chance),
        "why": chance.pick((None, None, None, "silent", "apart", "unfit", "later")),
    }

def home(ask, room, chance, solid=False):
    count = 1 + chance.below(6) if solid else chance.below(7)
    things = []
    for index in range(count):
        place = room if room is not None else f"room-{index % 3 + 1}"
        kind = chance.pick(("lamp", "air", "door", "future"))
        things.append(thing(f"thing-{index}", place, kind, chance))
    if solid:
        things[0] = {
            "id": "lamp-1", "room": room or "room-1", "kind": "lamp",
            "age": 4, "holds": 5, "values": {"on": True, "brightness": 42.5}, "why": None,
        }
    return {"contract": "cave-home-2", "site": "site-1", "room": room,
            "ask": ask, "things": things}

def paths(value, path=()):
    if isinstance(value, dict):
        items = value.items()
    elif isinstance(value, list):
        items = enumerate(value)
    else:
        return []
    found = []
    for key, part in items:
        here = path + (key,)
        found.append(here)
        found.extend(paths(part, here))
    return found

def at(root, path):
    for key in path:
        root = root[key]
    return root

def take_away(value, other, chance):
    path = chance.pick(paths(value))
    del at(value, path[:-1])[path[-1]]

def put_twice(value, other, chance):
    choices = [path for path in paths(value) if isinstance(at(value, path[:-1]), list)]
    path = chance.pick(choices)
    container = at(value, path[:-1])
    container.insert(path[-1], copy.deepcopy(container[path[-1]]))

def replace_value(value, other, chance):
    path = chance.pick(paths(value))
    at(value, path[:-1])[path[-1]] = chance.pick(REPLACEMENTS)

def add_field(value, other, chance):
    choices = [()] + paths(value)
    choices = [path for path in choices if isinstance(at(value, path), dict)]
    target = at(value, chance.pick(choices))
    target[chance.pick(("extra", "later"))] = chance.pick(REPLACEMENTS)

def change_sign(value, other, chance):
    choices = [path for path in paths(value) if isinstance(at(value, path), str) and at(value, path)]
    path = chance.pick(choices)
    text = at(value, path)
    position = chance.below(len(text))
    sign = "x" if text[position] != "x" else "é"
    at(value, path[:-1])[path[-1]] = text[:position] + sign + text[position + 1:]

VALUE_BENTS = {
    "wrong-sign": lambda value, other, chance: value.update(contract="cave-home-3"),
    "missing-field": lambda value, other, chance: value["things"][0].pop("holds"),
    "extra-field": lambda value, other, chance: value.update(extra=0),
    "large-number": lambda value, other, chance: value["things"][0].update(age=1000000001),
    "other-question": lambda value, other, chance: value.update(ask=other),
    "taken-away": take_away, "put-twice": put_twice, "replaced": replace_value,
    "added-field": add_field, "changed-sign": change_sign,
}
SITE = b'"site":"site-1",'

def put_number(raw, digits):
    return raw.replace(b'"values":{', b'"values":{"later":' + digits + b",", 1)

def byte_inserted(raw, chance):
    position = chance.below(len(raw) + 1)
    addition = chance.pick((b" ", b"x", b"\xff", b"0"))
    return raw[:position] + addition + raw[position:]

def byte_changed(raw, chance):
    position = chance.below(len(raw))
    return raw[:position] + bytes([raw[position] ^ 1]) + raw[position + 1:]

def byte_cut(raw, chance):
    position = chance.below(len(raw) + 1)
    return raw[:position] if chance.below(2) else raw[:position] + raw[position + 1:]

BYTE_BENTS = {
    "duplicate-key": lambda raw, chance: raw.replace(SITE, SITE + SITE, 1),
    "bad-utf8": lambda raw, chance: raw.replace(b"site-1", b"site\xff-1", 1),
    "huge-number": lambda raw, chance: put_number(raw, b"9" * 5000),
    "byte-inserted": byte_inserted, "byte-changed": byte_changed, "byte-cut": byte_cut,
    "escaped-duplicate-key": lambda raw, chance: raw.replace(SITE, b'"\\u0073ite":"site-1",' + SITE, 1),
    "byte-order-mark": lambda raw, chance: b"\xef\xbb\xbf" + raw,
    "behind-end": lambda raw, chance: raw + chance.pick((b" ", b"x", b"{}")),
    "leading-zero": lambda raw, chance: put_number(raw, b"042.5"),
    "trailing-point": lambda raw, chance: put_number(raw, b"42."),
    "too-large-float": lambda raw, chance: put_number(raw, b"1e400"),
    "not-a-number": lambda raw, chance: put_number(raw, b"NaN"),
    "opening-brackets": lambda raw, chance: b"[" * 100000,
}

def bent(ask, other_ask, room, chance, name):
    value = home(ask, room, chance, solid=True)
    if name in VALUE_BENTS:
        VALUE_BENTS[name](value, other_ask, chance)
        return encoded(value)
    return BYTE_BENTS[name](encoded(value), chance)

def wrap(raw, form):
    status, type_, problem = FORMS[form]
    if problem:
        return {"problem": problem}
    answer = {"status": status, "bytes": base64.b64encode(raw).decode("ascii")}
    if type_ is not None:
        answer["type"] = type_
    return answer

def ask(word_, time): return {"do": "ask", "word": word_, "time": time}
def hear(word_, answer): return {"do": "hear", "word": word_, "answer": answer}
def show(time): return {"do": "show", "time": time}
def looked(pairs):
    return [step for action, time in pairs for step in (action, show(time))]

def special_steps(talk, first, second, main_answer, second_answer):
    start, later, last = [1000, 50000], [2000, 51000], [3000, 52000]
    pairs = [(ask(first, start), start), (hear(first, main_answer), start)]
    if talk == "boundary":
        pairs.append(({"do": "giveUp"}, later))
    elif talk == "lost":
        pairs.extend(((ask(second, later), later), (hear(second, {"problem": "network"}), later)))
    elif talk == "away":
        pairs.extend((( {"do": "away"}, later), (ask(second, last), last),
                      (hear(second, second_answer), last)))
    elif talk == "late_no":
        pairs.extend(((ask(second, later), later), ({"do": "giveUp"}, later),
                      (hear(second, {"status": 401}), later)))
    else:
        pairs.extend(((ask(second, later), later), (hear(second, {"status": 403}), later)))
    return looked(pairs)

def wild_steps(words, main_answer, second_raw, chance):
    pairs = []
    asked = [words[0]]
    stopwatch, clock = 0, 1767225600000
    for index in range(3 + chance.below(12)):
        if index:
            stopwatch += chance.pick(DELTAS)
            clock += chance.pick(DELTAS)
            if chance.below(8) == 0:
                clock += chance.pick((-3600000, 3600000))
        now = [stopwatch, clock]
        if index == 0:
            action = ask(words[0], now)
        elif index == 1:
            action = hear(words[0], main_answer)
        else:
            roll = chance.below(20)
            if roll < 11:
                choice = chance.below(10)
                if choice < 7:
                    word_ = asked[-1]
                elif choice < 9:
                    word_ = chance.pick(asked)
                else:
                    word_ = words[-1]
                form = 1 if chance.below(2) == 0 else 3 + chance.below(len(FORMS) - 3)
                action = hear(word_, wrap(second_raw, form))
            elif roll < 15:
                word_ = words[len(asked)]
                asked.append(word_)
                action = ask(word_, now)
            elif roll < 18:
                action = {"do": "away"}
            else:
                action = {"do": "giveUp"}
        pairs.append((action, now))
    return looked(pairs)

def make_case(seed, number):
    chance = Chance(seed, number)
    words = [word(seed, number, str(index)) for index in range(15)]
    first, second = words[:2]
    special = number < 20
    talk = TALKS[number % len(TALKS)] if special else "night"
    room = "room-1" if special or (number // 2) % 4 != 3 else None
    if number % 2 == 0:
        kind, label = "good", ""
        raw = encoded(home(first, room, chance, solid=special and talk == "boundary"))
    else:
        kind = "bent"
        label = BENTS[(number // 2) % len(BENTS)]
        raw = bent(first, words[-1], room, chance, label)
    form = 0 if special else chance.pick((0, 1, 2)) if chance.below(4) else 3 + chance.below(len(FORMS) - 3)
    main_answer = wrap(raw, form)
    second_raw = encoded(home(second, room, chance))
    if special:
        steps = special_steps(talk, first, second, main_answer, wrap(second_raw, 1))
    else:
        steps = wild_steps(words, main_answer, second_raw, chance)
    return {
        "n": number, "kind": kind, "bent": label, "place": talk + ":" + (label or kind),
        "answer": base64.b64encode(raw).decode("ascii"), "site": "site-1", "room": room,
        "steps": steps,
    }

def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: answers.py NUMBER COUNT")
    seed, count = int(sys.argv[1]), int(sys.argv[2])
    if count < 0:
        raise SystemExit("COUNT must not be negative")
    for number in range(count):
        line = json.dumps(make_case(seed, number), separators=(",", ":")).encode("utf-8")
        sys.stdout.buffer.write(line + b"\n")

if __name__ == "__main__":
    main()
