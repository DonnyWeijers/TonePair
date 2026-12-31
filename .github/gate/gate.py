#!/usr/bin/env python3
"""Decides per open pull request whether it may merge, and posts that as the commit status "gate", which main requires.

The same file in every app repo: change it in the shared copy of the owner, never in the app. .github/gate/config.json says what an app needs.
gate.yml runs it from main, so a pull request cannot change its own gate. It reads through the API and never runs code of a pull request.
The status comes from a GitHub App that only the gate can use, and main takes it from that app alone: a workflow in a pull request can post one of the same name.

  success   may merge
  failure   a check failed or something looks odd: the agent fixes it
  pending   checks still run, or only the owner can decide ("Needs the owner")

The owner lets a held pull request through with the label merge-ok, set with the owner's own app after the last push. A label set in another way does not
count, because agents share the owner's login. That works for pull requests of the owner and of the account that "updates" in the config names, not for others.
That account merges its own pull requests when it turned auto-merge on and only version numbers went up.
"""
import glob
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter

LABEL = "merge-ok"
APP = "donnyweijers-merge-ok"            # the owner's app: GitHub writes with each label which app set it
GATE_FILES = [".github/gate/**", ".github/workflows/gate.yml", ".github/workflows/gate-signal.yml"]
SIGNAL = "gate-signal.yml"   # only starts the gate, says nothing about the code
WORKFLOWS = [".github/workflows/*.yml", ".github/workflows/*.yaml"]
TESTS = re.compile(r"(^|/)[^/]*Tests?/|(^|/)tests?/|Tests?\.swift$|\.(test|spec)\.[jt]sx?$|(^|/)test_[^/]*\.py$|_test\.(py|go)$")
TEST_CASE = re.compile(r"\bfunc\s+test\w*\s*\(|@Test\b|^\s*(?:test|it)(?:\.each\b[^\n]*)?\s*\(|^\s*(?:async\s+)?def\s+test_|^func\s+Test\w+\(", re.M)
SKIPPED = re.compile(r"\b(?:test|it|describe)\.(?:skip|only|todo|fixme)\b|XCTSkip|\.disabled\(|@unittest\.skip|pytest\.mark\.skip|\bt\.Skip")
RIGHTS = re.compile(r"com\.apple\.(?:developer|security)\.[\w.-]+|NS\w+UsageDescription|keychain-access-groups|aps-environment|UIBackgroundModes"
                    r"|UISupportedExternalAccessoryProtocols")
# In plain words, for the owner. A name that is not here is shown as it is.
MEANS = {
    "UIBackgroundModes": "run in the background", "UISupportedExternalAccessoryProtocols": "connect to an accessory",
    "NSBluetoothAlwaysUsageDescription": "use Bluetooth", "NSCalendarsFullAccessUsageDescription": "read and change the calendar",
    "NSCalendarsWriteOnlyAccessUsageDescription": "add to the calendar", "NSCameraUsageDescription": "use the camera",
    "NSContactsUsageDescription": "read and change contacts", "NSFaceIDUsageDescription": "use Face ID", "NSHealthShareUsageDescription": "read Health data",
    "NSHealthUpdateUsageDescription": "write Health data", "NSHomeKitUsageDescription": "see and control the home",
    "NSLocalNetworkUsageDescription": "find and connect to local devices", "NSLocationAlwaysAndWhenInUseUsageDescription": "see the location, always",
    "NSLocationWhenInUseUsageDescription": "see the location", "NSMicrophoneUsageDescription": "use the microphone",
    "NSMotionUsageDescription": "read motion data", "NSPhotoLibraryAddUsageDescription": "add photos", "NSPhotoLibraryUsageDescription": "see and change photos",
    "NSRemindersFullAccessUsageDescription": "read and change reminders", "NSSpeechRecognitionUsageDescription": "send speech to Apple to recognise it",
    "NSUserTrackingUsageDescription": "track the user across apps", "aps-environment": "get push notifications", "keychain-access-groups": "share passwords between apps",
    "com.apple.developer.applesignin": "use Sign in with Apple", "com.apple.developer.associated-domains": "use links and logins of a website",
    "com.apple.developer.healthkit": "read and write Health data", "com.apple.developer.weatherkit": "use Apple's weather",
    "com.apple.security.application-groups": "share data between apps and widgets",
}
# Apple's page on how to add it; the first that fits. An entitlement can need a tick in the developer account, the others are only in the app.
APPLE = "https://developer.apple.com/"
PAGES = [
    (r"UIBackgroundModes", APPLE + "documentation/xcode/configuring-background-execution-modes"),
    (r"UISupportedExternalAccessoryProtocols", APPLE + "documentation/bundleresources/information-property-list/uisupportedexternalaccessoryprotocols"),
    (r"NS\w+UsageDescription", APPLE + "documentation/uikit/requesting-access-to-protected-resources"),
    (r"keychain-access-groups", APPLE + "documentation/xcode/configuring-keychain-sharing"),
    (r"aps-environment|com\.apple\.developer\..*|com\.apple\.security\.application-groups", APPLE + "help/account/identifiers/enable-app-capabilities"),
    (r".*", APPLE + "documentation/bundleresources/entitlements"),
]
OWNER = "Needs the owner: "             # open-prs.py looks for these two
ALLOW = ". To allow: approve it"
BUILD_CODE = re.compile(r"\b(?:pre|post)\w*Scripts\b|PBXShellScriptBuildPhase|\.plugin\(|\.macro\(|buildToolPlugins")
PACKAGE = re.compile(r"(?:https?://|git@)[^\s\"',)]+")
APP_FILE = re.compile(r"^ios/.*(\.entitlements|\.plist|\.ya?ml|\.pbxproj|\.xcconfig|/Package\.swift|/Package\.resolved)$")
# Files that a package manager writes: too much changes there to compare, only where it downloads from, what may run a script, and that no hash
# changes under the same version
LOCKS = re.compile(r"(^|/)(bun\.lock|go\.sum)$")
LOCK_HASH = re.compile(r"\b(?:sha\d+-|h1:)[\w+/=]+")
SOURCE = re.compile(r"\b[a-z][a-z+.-]*://[^\s\"'/]+|\b(?:git@|(?:github|gitlab|bitbucket|file|link):)[^\s\"',]+")
# A version. Not an address such as 10.0.0.1, and not a lone number: a change of those is no update
VERSION = re.compile(r"(?<![\d.])\d+\.\d+(?:\.\d+)?(?:-(?:0\.)?\d{14}-[0-9a-f]{12})?(?![\w.])")
# How a dependency is written: in which files, in which part of a line, and what of it an update may change. All the rest of the line has to stay the same
CODE, LINE = re.compile(r"\.(ya?ml|sh)$|Dockerfile[^/]*$"), re.compile("^.*$")
# npm install as the first command of a line, with options that say nothing else, and packages. It ends where another command starts
INSTALL = re.compile(r"^\s*(?:(?:- )?run: |RUN |bash -c ')?(?:npm|bun) install(?: (?:-g|--global|--silent|--no-save|--ignore-scripts|--prefix [\w./-]+|(?:@[\w.-]+/)?\w[\w.-]*(?:@[\w.-]+)?)(?![^\s\"'`;&|)]))+")
DEPENDENCY = [
    (re.compile(r"(^|/)package\.json$"), LINE, re.compile(r'^\s*"(?!version")[^"]+": "[\^~]?(?P<version>v?\d[\w.-]*)",?\s*$')),
    (re.compile(r"(^|/)go\.mod$"), LINE, re.compile(r"^\s*(?:require )?[\w./~-]+ (?P<version>v\d[\w.-]*)(?:\s*// indirect)?\s*$")),
    (CODE, re.compile("^.*@sha256:.*$"), re.compile(r"[\w./:-]*?[\w-](?::(?P<version>\w[\w.+-]*))?@(?P<hash>sha256:[0-9a-f]{64})\b")),   # an image: the version is its tag
    (CODE, LINE, re.compile(r"^\s*(?:- )?uses: [\w./-]+@(?P<hash>[0-9a-f]{40})\b(?:\s*#\s*(?P<version>v?\d\S*))?")),   # an action: only the note behind it has the version
    (CODE, INSTALL, re.compile(r"(?<= )(?:@[\w.-]+/)?\w[\w.-]*@(?P<version>\d+\.\d[\w.-]*)")),
]
FINE = {"success", "skipped", "neutral"}


def matches(path, patterns):
    """The last pattern that fits decides; one that starts with ! excludes."""
    hit = False
    for pattern in patterns:
        want = not pattern.startswith("!")
        if re.match(glob.translate(pattern.lstrip("!"), recursive=True, include_hidden=True), path):
            hit = want
    return hit


def latest_runs(runs):
    """The newest pull_request run per workflow file: a draft leaves skipped runs behind."""
    newest = {}
    for run in sorted((r for r in runs if r["event"] == "pull_request"), key=lambda r: (r["created_at"], r["id"])):
        newest[run["path"].split("@")[0].rsplit("/", 1)[-1]] = run
    newest.pop(SIGNAL, None)
    return newest


def check_tests(runs, needs):
    """(state, text) of everything that ran and of everything that had to run."""
    waiting, wrong = [], []
    newest = latest_runs(runs)
    for name, run in sorted(newest.items()):
        if run["status"] != "completed":
            waiting.append(name)
        elif run["conclusion"] not in FINE:
            wrong.append(f"{name} {run['conclusion']}")
    for need in sorted(needs):
        workflow, job = need.split("/", 1)   # "ios.yml/macbook|native": one of the two is enough, unless the other failed
        run = newest.get(workflow)
        if run is None:
            waiting.append(need)
        elif run["status"] == "completed" and run["conclusion"] in FINE:
            found = [j["conclusion"] for j in run["jobs"] if matches(j["name"], job.split("|"))]
            if "success" not in found:   # skipped is not passed
                wrong.append(f"{need} did not run")
            elif set(found) - FINE:
                wrong.append(f"{need} failed")
    if wrong:
        return "failure", ", ".join(wrong)
    if waiting:
        return "pending", "Waiting for " + ", ".join(dict.fromkeys(waiting))
    return "success", "Checks passed"


def jobs_in(text):
    part = re.split(r"^jobs:\s*(?:#.*)?$", text, maxsplit=1, flags=re.M)
    return set(re.findall(r"^  ([\w-]+):\s*(?:#.*)?$", part[1], re.M)) if len(part) == 2 else set()


def more(pattern, base, head):
    return len(re.findall(pattern, head, re.M)) > len(re.findall(pattern, base, re.M))


def new(pattern, base, head):
    pattern = re.compile(pattern) if isinstance(pattern, re.Pattern) else re.compile(pattern, re.M)
    return sorted(set(pattern.findall(head)) - set(pattern.findall(base)))


def look_at_ci(path, base, head):
    """What a change in .github can do to the checks. (fix, ask)"""
    fix, ask = [], []
    name = path.rsplit("/", 1)[-1]
    gone = sorted(jobs_in(base) - jobs_in(head))
    if gone:
        ask.append(f"{name}: job removed: {', '.join(gone)}")
    if new(r"\bsecrets\.(\w+)", base + " secrets.GITHUB_TOKEN", head) or more(r"\bsecrets\s*\[|toJSON\(\s*secrets|secrets:\s*inherit", base, head):
        ask.append(f"{name}: new secret")
    if more(r":\s*write\b|write-all", base, head):
        ask.append(f"{name}: more write access")
    if more(r"^\s*pull_request_target\b|^\s*workflow_run\b", base, head):
        ask.append(f"{name}: runs with rights on pull requests")
    if more(r"continue-on-error:\s*(?!false)\S", base, head) or more(r"\|\|\s*(?:true|:|exit 0)(?:\s|$)|\bset \+e\b", base, head):
        fix.append(f"{name}: a step may fail now")
    conditions = Counter(re.findall(r"^\s*-?\s*if:\s*(.+)$", head, re.M)) - Counter(re.findall(r"^\s*-?\s*if:\s*(.+)$", base, re.M))
    if base and [c for c in conditions if not re.fullmatch(r"[\s${}!'\"]*(?:cancelled|always|failure)\(\)[\s}'\"]*", c)]:
        fix.append(f"{name}: a condition can skip a step or job now")
    loose = [u for u in new(r"\buses:\s*([^\s#]+)", base, head) if not u.startswith("./") and not re.search(r"@(?:[0-9a-f]{40}|sha256:[0-9a-f]{64})$", u)]
    if loose:
        fix.append(f"{name}: not pinned to a commit: {', '.join(loose)}")
    return fix, ask


def look_at_risk(files, texts, config):
    """Odd things that tests do not catch: (fix, ask). fix is for the agent, ask is for the owner."""
    fix, ask = [], []
    paths = [f["filename"] for f in files] + [f["previous_filename"] for f in files if f.get("previous_filename")]
    gate_changed = any(matches(p, GATE_FILES) for p in paths)
    if gate_changed:
        ask.append("changes the gate itself")
    # Totals over the whole pull request, so that moving something to another file is no change
    before = {"cases": 0, "skipped": 0}
    after = dict(before)
    old_app, new_app = "", ""
    for file in files:
        path = file["filename"]
        old = file.get("previous_filename") or path
        base, head = texts.get(path, ("", ""))
        if matches(path, WORKFLOWS) or matches(old, WORKFLOWS):
            if file["status"] == "removed" or not matches(path, WORKFLOWS):
                ask.append(f"workflow removed: {old.rsplit('/', 1)[-1]}")
            else:
                found = look_at_ci(path, base, head)
                fix += found[0]
                ask += found[1]
        elif path.startswith(".github/") and more(r"\|\|\s*(?:true|:|exit 0)(?:\s|$)|\bset \+e\b|^\s*exit 0\b", base, head):
            fix.append(f"{path}: a step may fail now")
        for where, text, total in ((old, base, before), (path, head, after)):   # a test that moves out of the tests is gone
            if TESTS.search(where):
                total["cases"] += len(TEST_CASE.findall(text))
                total["skipped"] += len(SKIPPED.findall(text))
        if APP_FILE.search(path):
            old_app += base + "\n"
            new_app += head + "\n"
    if after["cases"] < before["cases"]:
        fix.append(f"{before['cases'] - after['cases']} test(s) fewer")
    if after["skipped"] > before["skipped"]:
        fix.append("a test is skipped now")
    rights = new(RIGHTS, old_app, new_app)
    if rights:
        ask.insert(1 if gate_changed else 0, (f"{len(rights)} new app permissions: " if len(rights) > 1 else "new app permission: ") + ", ".join(f"{MEANS[r]} ({r})" if r in MEANS else r for r in rights))   # early: the end can be cut off
    if len(BUILD_CODE.findall(new_app)) > len(BUILD_CODE.findall(old_app)):
        ask.append("new script or plugin in the app's build")
    packages = [p for p in new(PACKAGE, old_app, new_app) if not re.search(r"apple\.com/DTDs/|w3\.org/", p)]
    if packages:
        ask.append("new package or address in the app's build: " + ", ".join(packages))
    if not config.get("build_is_contained") and "ios/setup.sh" in paths:
        ask.append("ios/setup.sh runs in the owner's Mac account")
    for rule in config.get("ask", []):
        if any(matches(p, rule["paths"]) for p in paths):
            ask.append(rule["why"])
    return fix, ask


def is_update(pr, config):
    """The account for updates made this."""
    return bool(config.get("updates")) and pr["user"]["login"] == config["updates"]


def by_itself(pr):
    """Its author turned auto-merge on. The account for updates does that only for small ones. Someone else's click does not count."""
    return ((pr.get("auto_merge") or {}).get("enabled_by") or {}).get("login") == pr["user"]["login"]


def number(version):
    """1.4.5 as numbers, and of a Go version without a tag (0.0.0-20261204153200-39a2...) also the moment: those come before the release itself"""
    first, *rest = version.split("-", 1)
    return [int(n) for n in first.split(".")], re.findall(r"\d{14}", rest[0]) if rest else ["released"]


def apart(path, line):
    """A line without the versions and hashes of its dependencies, and those by themselves: [(version, hash)]"""
    found = []

    def cut(ref):
        parts, text = ref.groupdict(), ref[0]
        for start, end in sorted((ref.span(name) for name in parts if parts[name]), reverse=True):
            text = text[:start - ref.start()] + "\0" + text[end - ref.start():]
        found.append((parts.get("version") or "", parts.get("hash") or ""))
        return text

    for file_name, part, ref in DEPENDENCY:
        if file_name.search(path):
            line = part.sub(lambda text, ref=ref: ref.sub(cut, text[0]), line)
    return line, found


def settings(text):
    """A package.json without its dependencies. One that can't be read stays text, so that any change in it counts."""
    try:
        return {k: v for k, v in json.loads(text).items() if k not in ("dependencies", "devDependencies")}
    except (ValueError, AttributeError):
        return text


def look_at_update(files, texts):
    """Why this is more than small updates, or an empty list. Auto-merge stays on when a pull request changes later, so it proves too little by itself."""
    why = []
    for file in files:
        path = file["filename"]
        name = path.rsplit("/", 1)[-1]
        if file["status"] != "modified" or path not in texts:
            why.append(f"{name}: {file['status'] if file['status'] != 'modified' else 'not read'}")
            continue
        base, head = texts[path]
        if base == head:   # only the right to run it changed
            why.append(f"{name}: changed without other text")
            continue
        if name == "go.sum" and path[:-3] + "mod" not in texts:
            why.append(f"{name}: changed without go.mod")
        if LOCKS.search(path):
            sources = new(SOURCE, base, head)
            if sources:
                why.append(f"{name}: new address {', '.join(sources)}")
            if more(r'"trustedDependencies"', base, head):
                why.append(f"{name}: new install script")
            hashes = [{LOCK_HASH.sub("#", line): LOCK_HASH.findall(line) for line in text.split("\n")} for text in (base, head)]
            if any(hashes[0].get(line, found) != found for line, found in hashes[1].items()):
                why.append(f"{name}: other code under the same version")
            continue
        old, now = ([apart(path, line) for line in text.split("\n")] for text in (base, head))
        pairs = [(a, b) for (_, before), (_, after) in zip(old, now) for a, b in zip(before, after) if a != b]
        if [(line, len(found)) for line, found in old] != [(line, len(found)) for line, found in now] or any(VERSION.sub("0", a[0]) != VERSION.sub("0", b[0]) for a, b in pairs) or (
                name == "package.json" and settings(base) != settings(head)):
            why.append(f"{name}: more than versions changed")
            continue
        for before, after in pairs:
            steps = [(number(a), number(b)) for a, b in zip(VERSION.findall(before[0]), VERSION.findall(after[0])) if a != b]
            if any(a[0][0] != b[0][0] for a, b in steps):
                why.append(f"{name}: new major version")
            elif any(b < a for a, b in steps):
                why.append(f"{name}: older version")
            elif steps and before[1] and before[1] == after[1]:
                why.append(f"{name}: other version of the same code")
            elif all(a == b for a, b in steps):   # someone moved the tag, built the image again, or two commits of the same second
                why.append(f"{name}: other code under the same version")
    return list(dict.fromkeys(why))


def needed(files, config):
    """The checks these files need, and the files that no rule knows."""
    needs, unknown = set(), []
    for file in files:
        for path in filter(None, (file["filename"], file.get("previous_filename"))):
            fits = [r for r in config["rules"] if matches(path, r["paths"])]
            for rule in fits:
                needs |= set(rule["needs"])
            if not fits and not matches(path, config.get("free", [])):
                unknown.append(path)
    return needs, unknown


def released(pr, pushes, events, owner):
    """The owner looked at exactly this version, and said so with the owner's app."""
    if LABEL not in [label["name"] for label in pr["labels"]] or not pushes:
        return False
    added = [e for e in events if e["event"] == "labeled" and e["label"]["name"] == LABEL]
    return bool(added) and added[-1]["actor"]["login"] == owner and (added[-1].get("performed_via_github_app") or {}).get("slug") == APP \
        and added[-1]["created_at"] > max(p["timestamp"] for p in pushes)


def foreign(pr, pushes, owner, repo):
    """Why this is not purely the owner's, or an empty text."""
    if pr["user"]["login"] != owner:
        return f"pull request of {pr['user']['login']}"
    if ((pr["head"].get("repo") or {}).get("full_name") or "").lower() != repo.lower():
        return "comes from a fork"
    if not pushes or pushes[0]["after"] != pr["head"]["sha"]:
        return "not known who pushed the last commit"
    others = sorted({(p.get("actor") or {}).get("login") or "someone unknown" for p in pushes} - {owner})
    return f"commits pushed by {', '.join(others)}" if others else ""


def decide(data):
    """(state, text) for one pull request. data holds everything GitHub knows about it."""
    pr, config, owner = data["pr"], data["config"], data["owner"]
    if data.get("paused"):
        return "pending", "Paused for all pull requests"
    if pr["draft"]:
        return "pending", "Draft"
    if not data["files"] or len(data["files"]) < pr.get("changed_files", 0):   # GitHub lists at most 3000
        return "pending", OWNER + "not all changed files are known"
    needs, unknown = needed(data["files"], config)
    state, text = check_tests(data["runs"], needs)
    if state != "success":
        return state, text
    update = is_update(pr, config)
    ours = update or pr["user"]["login"] == owner
    if ours and released(pr, data["pushes"], data["events"], owner):
        return "success", f"Checks passed, {owner} looked at this version"
    allow = ALLOW if ours and data["pushes"] else ""   # nobody can let the others through
    other = foreign(pr, data["pushes"], pr["user"]["login"] if update else owner, data["repo"])
    if other and not update:
        return "pending", OWNER + other + allow
    fix, ask = look_at_risk(data["files"], data["texts"], config)
    if unknown:
        fix.append("no rule in .github/gate/config.json for " + ", ".join(unknown[:3]))
    if update:   # no agent fixes these
        odd = look_at_update(data["files"], data["texts"]) + ask + fix
        held = ([other] if other else []) + (["update: " + "; ".join(odd)] if odd else [])
        if not held and by_itself(pr):
            return "success", "Checks passed, small update"   # the repo ci looks for this text
        return "pending", OWNER + "; ".join(held or [f"pull request of {pr['user']['login']}"]) + allow
    if fix:
        return "failure", "Fix: " + "; ".join(fix + ask)
    if ask:
        return "pending", OWNER + "; ".join(ask) + allow
    return "success", text


def fit(text, size=140):
    """GitHub takes 140 characters. Apple's names go first, then what does not fit is counted: no reason disappears unseen, and how to allow it stays."""
    if len(text) > size:
        text = re.sub(rf" \((?:{RIGHTS.pattern})\)", "", text)
    if len(text) <= size:
        return text
    if not text.endswith(ALLOW):
        return text[:size - 3] + "..."
    reasons = text.removesuffix(ALLOW).split("; ")
    for shown in range(len(reasons), 0, -1):
        rest = len(reasons) - shown
        end = (f"; {rest} more" if rest else "") + ALLOW
        before = "; ".join([*reasons[:shown - 1], ""])
        room = size - len(end) - len(before)
        if len(reasons[shown - 1]) <= room:
            return before + reasons[shown - 1] + end
        if room >= 45 or shown == 1:   # enough to read what it is about
            return before + reasons[shown - 1][:room - 3] + "..." + end


def page(text):
    """Apple's page for the first new permission in this text, for the link behind the status. Empty without one."""
    found = RIGHTS.search(re.split(r"new app permissions?: ", text, maxsplit=1)[-1]) if text.startswith(OWNER) and "new app permission" in text else None
    return next(url for name, url in PAGES if re.fullmatch(name, found[0])) if found else ""


# --- GitHub ---

def api(path, body=None, raw=False):
    """Reads with the token of GitHub Actions, writes with the one of the gate's own app: that can do nothing but post a status."""
    request = urllib.request.Request(
        os.environ.get("GITHUB_API_URL", "https://api.github.com") + "/" + path,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + os.environ["GH_TOKEN" if body is None else "GATE_TOKEN"], "X-GitHub-Api-Version": "2022-11-28",
                 "Accept": "application/vnd.github.raw+json" if raw else "application/vnd.github+json"})
    with urllib.request.urlopen(request, timeout=30) as answer:
        content = answer.read()
    return content.decode("utf-8", "replace") if raw else json.loads(content)


def pages(path, key=None):
    items, page = [], 1
    while True:
        part = api(f"{path}{'&' if '?' in path else '?'}per_page=100&page={page}")
        part = part[key] if key else part
        items += part
        if len(part) < 100:
            return items
        page += 1


def content(repo, path, sha):
    try:
        return api(f"repos/{repo}/contents/{urllib.parse.quote(path)}?ref={sha}", raw=True)
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return ""
        raise


def collect(repo, owner, number, config, paused):
    pr = api(f"repos/{repo}/pulls/{number}")
    sha = pr["head"]["sha"]
    data = {"repo": repo, "owner": owner, "pr": pr, "config": config, "paused": paused, "files": [], "runs": [], "texts": {},
            "pushes": [], "events": []}
    if paused or pr["draft"]:
        return data
    data["files"] = pages(f"repos/{repo}/pulls/{number}/files")
    data["runs"] = pages(f"repos/{repo}/actions/runs?head_sha={sha}&event=pull_request", "workflow_runs")
    for run in latest_runs(data["runs"]).values():
        run["jobs"] = pages(f"repos/{repo}/actions/runs/{run['id']}/jobs", "jobs")
    if check_tests(data["runs"], needed(data["files"], config)[0])[0] != "success":
        return data   # nothing more to look at yet
    data["events"] = pages(f"repos/{repo}/issues/{number}/events")
    if ((pr["head"].get("repo") or {}).get("full_name") or "").lower() == repo.lower():
        ref = urllib.parse.quote("refs/heads/" + pr["head"]["ref"], safe="")
        for push in api(f"repos/{repo}/activity?ref={ref}&per_page=100"):   # newest first; an older branch of the same name does not count
            if not data["pushes"] and push["after"] != sha:
                continue   # later than the version this is about
            data["pushes"].append(push)
            if push["activity_type"] == "branch_creation":
                break
    update = is_update(pr, config)
    base = api(f"repos/{repo}/compare/{pr['base']['sha']}...{sha}")["merge_base_commit"]["sha"]
    for file in data["files"]:
        path, old = file["filename"], file.get("previous_filename") or file["filename"]
        if update or path.startswith(".github/") or old.startswith(".github/") or TESTS.search(path) or TESTS.search(old) or APP_FILE.search(path):
            data["texts"][path] = ("" if file["status"] == "added" else content(repo, old, base),
                                   "" if file["status"] == "removed" else content(repo, path, sha))
    return data


def main():
    repo, dry = os.environ["GITHUB_REPOSITORY"], "--dry-run" in sys.argv
    owner = repo.split("/")[0]
    with open(os.environ.get("GATE_CONFIG", ".github/gate/config.json"), encoding="utf-8") as file:
        config = json.load(file)
    me = "" if dry else os.environ["GATE_APP"] + "[bot]"
    only = [int(a) for a in sys.argv[1:] if a.isdigit()]   # by hand: these pull requests, also closed ones
    about = os.environ.get("GATE_SHA")   # the version that a workflow finished for; empty: every open pull request
    numbers = only or [p["number"] for p in pages(f"repos/{repo}/pulls?state=open") if about in (None, "", p["head"]["sha"])]
    wrong = 0
    for number in numbers:
        sha = None
        try:
            data = collect(repo, owner, number, config, os.environ.get("GATE_PAUSED") == "yes")
            sha = data["pr"]["head"]["sha"]
            state, text = decide(data)
        except (urllib.error.URLError, KeyError, TypeError, ValueError, TimeoutError) as error:   # one odd pull request does not stop the others
            wrong += 1
            print(f"#{number}: {type(error).__name__}: {error}", file=sys.stderr)
            continue   # without a new status the last one stays, and a new commit has none: it cannot merge
        link = page(text)
        print(f"#{number} {sha[:7]} {state}: {text}" + (f" {link}" if link else ""))
        if dry:
            continue
        text = fit(text)
        # The newest one, also when someone else posted it: then the gate's own has to come after it
        last = next((s for s in api(f"repos/{repo}/commits/{sha}/statuses?per_page=100") if s["context"] == "gate"), None)
        if not last or (last.get("creator") or {}).get("login") != me or (last["state"], last["description"], last["target_url"] or "") != (state, text, link):
            api(f"repos/{repo}/statuses/{sha}", {"context": "gate", "state": state, "description": text, **({"target_url": link} if link else {})})
    sys.exit(1 if wrong else 0)


if __name__ == "__main__":
    main()
