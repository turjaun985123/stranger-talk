#!/usr/bin/env python3
"""Two users match and talk over HTTP. Usage: scripts/smoke.py [base-url]"""
import json, sys, urllib.request, uuid

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"

def post(path, **body):
    request = urllib.request.Request(BASE + "/api/chat/" + path, json.dumps(body).encode(),
                                     {"Content-Type": "application/json", "Accept": "application/json"})
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)

def stats():
    with urllib.request.urlopen(BASE + "/api/chat/stats", timeout=10) as response:
        return json.load(response)

def join():
    data = post("sessions", adult_confirmed=True, mode="world", start_style="random", shown_interests=[], age_min=18, age_max=99,
                client_id=uuid.uuid4().hex)
    return data["session_id"], data["token"]

a, b = join(), join()
for sid, token in (a, b):
    assert post(f"sessions/{sid}/poll", token=token)["state"] == "matched"
before = stats()["messages_total"]
for _ in range(2):  # the second call is a retry
    post(f"sessions/{a[0]}/messages", token=a[1], body="hello", id=1)
assert stats()["messages_total"] == before + 1
post(f"sessions/{a[0]}/end", token=a[1])
assert post(f"sessions/{b[0]}/poll", token=b[1])["state"] == "idle"
for sid, token in (a, b):
    post(f"sessions/{sid}/leave", token=token)
print("smoke test passed")
