#!/usr/bin/env node
// Copies stdin to stdout without email addresses and public IPv4 addresses. Everything
// the staging workflows show from Terraform or a task's log goes through here: the
// repository is public, so its logs are too. GitHub's own masking is the second layer.
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

const EMAIL = /[A-Za-z0-9._%+-]+(?:@|%40)[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const IPV4 = /(?<![\d.])(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?(?![\d.]*\d)/g;
const PRIVATE = /^(10\.|127\.|0\.0\.0\.0|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/;

export function redact(text) {
  return text.replace(EMAIL, "<email>").replace(IPV4, (ip) => (PRIVATE.test(ip) ? ip : "<ip>"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) console.log(redact(line));
}
