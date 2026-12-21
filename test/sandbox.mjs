// Runs template.tpl outside Tag Manager: reads the file's sections and runs its code against stand-ins for
// the sandbox's APIs. It is as close as a local run gets. Tag Manager's own sandbox is stricter, so the
// last word is the Tests tab of its Template Editor.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const TEMPLATE_PATH = fileURLToPath(new URL("../template.tpl", import.meta.url));

// The file's sections by name: ___INFO___ → the text under it.
export function readTemplate(path = TEMPLATE_PATH) {
  const parts = readFileSync(path, "utf8").split(/^(___[A-Z_]+___)[ \t]*$/m);
  const sections = {};
  for (let i = 1; i < parts.length; i += 2) sections[parts[i]] = parts[i + 1].trim();
  return sections;
}

export function codeOf(sections) {
  return sections.___SANDBOXED_JS_FOR_WEB_TEMPLATE___;
}

// The script addresses the template may load, from its inject_script permission.
export function scriptPatterns(sections) {
  const permissions = JSON.parse(sections.___WEB_PERMISSIONS___);
  const inject = permissions.find((permission) => permission.instance.key.publicId === "inject_script");
  if (!inject) return [];
  const urls = inject.instance.param.find((param) => param.key === "urls");
  return urls.value.listItem.map((item) => item.string);
}

// Whether a pattern of the inject_script permission covers an address: HTTPS, the pattern's host (or
// *.host), and its path, where * stands for any run of characters. Read the strict way: the path with
// its query string has to fit the pattern.
export function matchesPattern(pattern, address) {
  const url = new URL(address);
  const parsed = /^https:\/\/([^/]+)(\/.*)$/.exec(pattern);
  if (!parsed || url.protocol !== "https:") return false;
  const [, host, path] = parsed;
  const hostFits = host.startsWith("*.") ? url.hostname.endsWith(host.slice(1)) : url.hostname === host;
  const escaped = (path === "/" ? "/*" : path).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replaceAll("*", ".*");
  return hostFits && new RegExp(`^${escaped}$`).test(url.pathname + url.search);
}

function typeOf(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

// The sandbox APIs the template may require, as they behave in a browser. A name that is not here makes
// require() throw: the template asked for an API these tests know nothing about.
function sandboxApis(sections) {
  const patterns = scriptPatterns(sections);
  const permitted = (address) => patterns.some((pattern) => matchesPattern(pattern, address));
  return {
    encodeUriComponent: (value) => encodeURIComponent(value),
    makeString: (value) => String(value),
    getType: typeOf,
    queryPermission: (permission, address) => permission === "inject_script" && permitted(address),
    injectScript: (address, onSuccess) => {
      if (!permitted(address)) throw new Error(`inject_script does not allow ${address}`);
      if (onSuccess) onSuccess();
    },
  };
}

// One run of the template, as Tag Manager's test mode sets it up: mocks stand in for APIs, and every call
// of an API, gtmOnSuccess and gtmOnFailure included, is kept for the assertions.
export function createRun(sections = readTemplate()) {
  const apis = sandboxApis(sections);
  const mocks = new Map();
  const calls = new Map();

  const record = (name, implementation) =>
    (...args) => {
      calls.set(name, [...(calls.get(name) ?? []), args]);
      return implementation(...args);
    };

  const require = (name) => {
    if (mocks.has(name)) return record(name, mocks.get(name));
    if (!(name in apis)) throw new Error(`the template requires ${name}, which these tests do not provide`);
    return record(name, apis[name]);
  };

  return {
    calls: (name) => calls.get(name) ?? [],
    mock(name, value) {
      mocks.set(name, typeof value === "function" ? value : () => value);
    },
    runCode(data) {
      const run = new Function("require", "data", `"use strict";\n${codeOf(sections)}`);
      return run(require, {
        ...data,
        gtmOnSuccess: record("gtmOnSuccess", () => {}),
        gtmOnFailure: record("gtmOnFailure", () => {}),
      });
    },
  };
}

// The address of the widget the tag would load with these settings, or null when it loads none.
export function widgetAddress(data, sections = readTemplate()) {
  const run = createRun(sections);
  run.runCode(data);
  return run.calls("injectScript")[0]?.[0] ?? null;
}
