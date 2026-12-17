#!/usr/bin/env python3
"""Store the first admin's email and password in Secrets Manager for the admin:bootstrap task.

    python3 infra/scripts/set-admin-bootstrap-secret.py [--secret-id ID] [--region REGION] [--dry-run]

The password is typed at a hidden prompt (twice) and handed to the AWS CLI on stdin, so it
never appears in shell history, in the process list, or in a file. Uses your current AWS
session (aws login). --dry-run checks the input and prints what would be stored, minus the
password, without calling AWS.
"""
import argparse
import getpass
import json
import re
import subprocess
import sys
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
parser.add_argument("--secret-id", default="aurelia/staging/admin-bootstrap")
parser.add_argument("--region", default="ap-southeast-2")
parser.add_argument("--dry-run", action="store_true")
args = parser.parse_args()

print("Admin email: ", end="", file=sys.stderr, flush=True)
email = sys.stdin.readline().strip().lower()
if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
    sys.exit("That isn't an email address; nothing was saved.")

password = getpass.getpass("Admin password (hidden): ")
if password != getpass.getpass("Repeat the password: "):
    sys.exit("The passwords differ; nothing was saved.")
# The same rules admin:bootstrap applies in production (src/lib/password-policy.ts), so a
# password it would refuse is caught here, before anything is stored
# The deny-list of common passwords is read from that file, so there is one list to keep
policy = (Path(__file__).resolve().parents[2] / "src/lib/password-policy.ts").read_text()
listed = re.search(r"const COMMON = new Set\(\[(.*?)\]\)", policy, re.S)
if not listed:
    sys.exit("Couldn't read the common-password list from src/lib/password-policy.ts; nothing was saved.")
COMMON = set(re.findall(r'"([^"]+)"', listed.group(1)))
problems = []
if not 12 <= len(password) <= 128:
    problems.append("Use 12 to 128 characters.")
classes = sum(bool(re.search(p, password)) for p in (r"[a-z]", r"[A-Z]", r"\d", r"[^A-Za-z0-9]"))
if len(password) < 20 and classes < 3:
    problems.append("Mix at least three of lowercase, uppercase, numbers and symbols, or use 20+ characters.")
if re.fullmatch(r"(.)\1+", password):
    problems.append("Don't repeat a single character.")
lower = password.lower()
if lower in COMMON or re.sub(r"[^a-z0-9-]", "", lower) in COMMON:
    problems.append("That password is too common.")
name = email.split("@")[0]
if len(name) >= 3 and name in lower:
    problems.append("Don't include your email name.")
if problems:
    sys.exit(" ".join(problems) + " Nothing was saved.")

secret = json.dumps({"SEED_ADMIN_EMAIL": email, "SEED_ADMIN_PASSWORD": password})

if args.dry_run:
    print(f"dry run: would store SEED_ADMIN_EMAIL={email} and a {len(password)}-character "
          f"SEED_ADMIN_PASSWORD in {args.secret_id} ({args.region})", file=sys.stderr)
    sys.exit(0)

result = subprocess.run(
    ["aws", "secretsmanager", "put-secret-value", "--region", args.region,
     "--secret-id", args.secret_id, "--secret-string", "file:///dev/stdin",
     "--query", "VersionId", "--output", "text"],
    input=secret, text=True, capture_output=True,
)
if result.returncode != 0:
    sys.exit(f"AWS refused: {result.stderr.strip()}")
print(f"Stored in {args.secret_id} (version {result.stdout.strip()}).", file=sys.stderr)
