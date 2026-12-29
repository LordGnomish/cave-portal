import base64
import hashlib
import json
import sys

BENTS = (
    "wrong-sign", "missing-field", "extra-field", "large-number",
    "duplicate-key", "bad-utf8", "other-question", "huge-number",
)
TALKS = ("boundary", "lost", "away", "late_no", "no")


def encoded(value):
    return json.dumps(value, ensure_ascii=True, separators=(",", ":")).encode("utf-8")


def word(seed, number, suffix):
    text = f"{seed}:{number}:{suffix}".encode("ascii")
    return hashlib.sha256(text).hexdigest()[:32]


class Chance:
    def __init__(self, seed, number):
        self.prefix = f"{seed}:{number}:".encode("ascii")
        self.counter = 0

    def below(self, limit):
        digest = hashlib.sha256(self.prefix + str(self.counter).encode("ascii")).digest()
        self.counter += 1
        return int.from_bytes(digest[:8], "big") % limit


def home(ask, chance, variant):
    lamp = {
        "id": "lamp-1", "room": "room-1", "kind": "lamp", "age": 4, "holds": 5,
        "values": {"on": chance.below(2) == 0, "brightness": chance.below(101)},
        "why": None,
    }
    thing = lamp
    if variant == 1:
        lamp.update(age=900, holds=60, why="silent")
        lamp["values"]["brightness"] = None
    elif variant == 2:
        thing = {
            "id": "air-1", "room": "room-1", "kind": "air", "age": None,
            "holds": None, "values": None, "why": "unseen",
        }
    elif variant == 3:
        thing = {
            "id": "door-1", "room": "room-1", "kind": "door", "age": 0, "holds": 30,
            "values": {"open": chance.below(2) == 0}, "why": None,
        }
    elif variant == 4:
        thing = {
            "id": "air-1", "room": "room-1", "kind": "air", "age": 2, "holds": 60,
            "values": {
                "temperature": chance.below(161) - 60,
                "humidity": chance.below(101), "co2": chance.below(20001),
            },
            "why": None,
        }
    elif variant == 5:
        lamp["values"]["later"] = "new"
    return {
        "contract": "cave-home-2", "site": "site-1", "room": "room-1",
        "ask": ask, "things": [thing],
    }


def bent(ask, other_ask, chance, variant):
    value = home(ask, chance, 0)
    if variant == 0:
        value["contract"] = "cave-home-3"
    elif variant == 1:
        del value["things"][0]["holds"]
    elif variant == 2:
        value["extra"] = 0
    elif variant == 3:
        value["things"][0]["age"] = 1000000001
    elif variant == 6:
        value["ask"] = other_ask
    raw = encoded(value)
    if variant == 4:
        marker = b'"site":"site-1",'
        return raw.replace(marker, marker + marker, 1)
    if variant == 5:
        return raw.replace(b"site-1", b"site\xff-1", 1)
    if variant == 7:
        number = b"9" * 5000
        return raw.replace(b'"values":{', b'"values":{"later":' + number + b",", 1)
    return raw


def ask(word_, time):
    return {"do": "ask", "word": word_, "time": time}


def hear(word_, answer):
    return {"do": "hear", "word": word_, "answer": answer}


def show(time):
    return {"do": "show", "time": time}


def steps_for(talk, first, second, third, main_answer, second_answer):
    beginning = [ask(first, [1000, 50000]), hear(first, main_answer)]
    if talk == "boundary":
        return beginning + [
            show([1999, 50999]), show([2000, 51000]),
            show([3000, 49000]), show([1500, 48000]),
        ]
    steps = beginning + [show([1000, 50000]), ask(second, [2000, 51000])]
    if talk == "lost":
        return steps + [hear(second, {"problem": "network"}), show([2500, 51500])]
    if talk == "away":
        return steps + [
            {"do": "away"}, show([2500, 51500]), hear(second, second_answer),
            show([3000, 52000]),
        ]
    if talk == "late_no":
        return steps + [
            {"do": "giveUp"}, hear(second, {"status": 401}), show([3000, 52000]),
            ask(third, [4000, 53000]),
        ]
    return steps + [hear(second, {"status": 403}), show([3000, 52000])]


def make_case(seed, number):
    chance = Chance(seed, number)
    first = word(seed, number, "a")
    second = word(seed, number, "b")
    third = word(seed, number, "c")
    talk = TALKS[number % len(TALKS)]
    if number % 2 == 0:
        kind = "good"
        variant = (number // 2) % 6
        if talk == "boundary":
            variant = 0
        raw = encoded(home(first, chance, variant))
    else:
        variant = (number // 2) % len(BENTS)
        kind = BENTS[variant]
        raw = bent(first, third, chance, variant)
    main_answer = {
        "status": 200, "type": "Application/JSON; charset=utf-8",
        "bytes": base64.b64encode(raw).decode("ascii"),
    }
    second_raw = encoded(home(second, chance, 0))
    second_answer = {
        "status": 200, "type": "application/json",
        "bytes": base64.b64encode(second_raw).decode("ascii"),
    }
    return {
        "n": number, "kind": kind, "place": talk + ":" + kind,
        "answer": main_answer["bytes"], "site": "site-1", "room": "room-1",
        "steps": steps_for(talk, first, second, third, main_answer, second_answer),
    }


def main():
    if len(sys.argv) != 3:
        raise SystemExit("usage: answers.py NUMBER COUNT")
    seed = int(sys.argv[1])
    count = int(sys.argv[2])
    if count < 0:
        raise SystemExit("COUNT must not be negative")
    for number in range(count):
        line = json.dumps(make_case(seed, number), separators=(",", ":")).encode("utf-8")
        sys.stdout.buffer.write(line + b"\n")


if __name__ == "__main__":
    main()
