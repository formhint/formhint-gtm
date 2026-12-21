// Checks template.tpl before it goes to Tag Manager: that the file is whole and within the gallery's
// rules, that its code keeps to what the sandbox understands, and that the scenarios of its own Tests tab
// pass here too.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { parse } from "yaml";
import { codeOf, createRun, matchesPattern, readTemplate, scriptPatterns, widgetAddress } from "./sandbox.mjs";

const sections = readTemplate();
const info = JSON.parse(sections.___INFO___);
const parameters = JSON.parse(sections.___TEMPLATE_PARAMETERS___);
const code = codeOf(sections);

// Every field of the tag's settings, the ones inside groups too.
function flatten(list) {
  return list.flatMap((parameter) => [parameter, ...flatten(parameter.subParams ?? [])]);
}
const fields = flatten(parameters);
const inputs = fields.filter((field) => !["GROUP", "LABEL"].includes(field.type));

test("the file has the sections Tag Manager exports, in its order", () => {
  assert.deepEqual(Object.keys(sections), [
    "___TERMS_OF_SERVICE___",
    "___INFO___",
    "___TEMPLATE_PARAMETERS___",
    "___SANDBOXED_JS_FOR_WEB_TEMPLATE___",
    "___WEB_PERMISSIONS___",
    "___TESTS___",
    "___NOTES___",
  ]);
  assert.match(sections.___TERMS_OF_SERVICE___, /Community\s+Template Gallery Developer Terms of Service/);
});

test("the info is a web tag's, with categories the gallery knows", () => {
  const categories = [
    "ADVERTISING",
    "AFFILIATE_MARKETING",
    "ANALYTICS",
    "ATTRIBUTION",
    "CHAT",
    "CONVERSIONS",
    "DATA_WAREHOUSING",
    "EMAIL_MARKETING",
    "EXPERIMENTATION",
    "HEAT_MAP",
    "LEAD_GENERATION",
    "MARKETING",
    "PERSONALIZATION",
    "REMARKETING",
    "SALES",
    "SESSION_RECORDING",
    "SOCIAL",
    "SURVEY",
    "TAG_MANAGEMENT",
    "UTILITY",
  ];
  assert.equal(info.type, "TAG");
  assert.deepEqual(info.containerContexts, ["WEB"]);
  assert.ok(info.displayName.startsWith("formhint "));
  assert.ok(info.description.length > 0);
  assert.ok(info.categories.length >= 1 && info.categories.length <= 3);
  for (const category of info.categories) assert.ok(categories.includes(category), category);
});

test("the icon is a square PNG of 48 to 96 pixels, under 50 kB", () => {
  const [, encoded] = /^data:image\/png;base64,(.+)$/.exec(info.brand.thumbnail);
  const png = Buffer.from(encoded, "base64");
  assert.deepEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const width = png.readUInt32BE(16);
  assert.equal(width, png.readUInt32BE(20));
  assert.ok(width >= 48 && width <= 96, `${width} px`);
  assert.ok(png.length < 50_000, `${png.length} bytes`);
});

test("every setting has its own name, and conditions point at settings that exist", () => {
  const names = fields.map((field) => field.name);
  assert.deepEqual(names, [...new Set(names)]);
  for (const field of fields) {
    assert.match(field.name, /^[a-z][A-Za-z]*$/, `${field.name} is lowerCamelCase`);
    for (const condition of field.enablingConditions ?? []) assert.ok(names.includes(condition.paramName), condition.paramName);
  }
});

test("the code reads every setting, and only settings that exist", () => {
  const read = new Set([...code.matchAll(/\bdata\.([A-Za-z]+)/g)].map((match) => match[1]));
  // The field selectors are read by name from the FIELDS list: data[field[0]].
  for (const [, name] of code.matchAll(/\['(field[A-Za-z]+)', '[a-z-]+'\]/g)) read.add(name);
  const known = new Set([...inputs.map((field) => field.name), "gtmOnSuccess", "gtmOnFailure"]);
  for (const name of read) assert.ok(known.has(name), `data.${name} is not a setting`);
  for (const field of inputs) assert.ok(read.has(field.name), `${field.name} is never read`);
});

test("the code keeps to what sandboxed JavaScript understands", () => {
  // No new, no this, no window or document; and nothing these tests can't vouch for in the sandbox.
  const stripped = code
    .replace(/\/\/.*$/gm, "")
    .replace(/'(?:\\.|[^'\\])*'/g, "''");
  for (const [what, pattern] of [
    ["new", /\bnew\s/],
    ["this", /\bthis\b/],
    ["try or catch", /\b(try|catch|throw)\b/],
    ["a class", /\bclass\b/],
    ["a template literal", /`/],
    ["spread", /\.\.\./],
    ["a regular expression", /[=(,]\s*\/[^/\n]+\/[a-z]*/],
    ["window or document", /\b(window|document|globalThis)\b/],
    ["a double-quoted string", /"/],
  ]) {
    assert.doesNotMatch(stripped, pattern, what);
  }
});

test("each API the code requires has its permission, and no permission is left over", () => {
  // The permission an API needs; null for the ones that need none.
  const permissionOf = {
    encodeUriComponent: null,
    getType: null,
    makeString: null,
    queryPermission: null,
    injectScript: "inject_script",
  };
  const required = [...code.matchAll(/require\('([A-Za-z]+)'\)/g)].map((match) => match[1]);
  for (const api of required) assert.ok(api in permissionOf, `no permission is known for ${api}`);
  const needed = new Set(required.map((api) => permissionOf[api]).filter(Boolean));
  const declared = JSON.parse(sections.___WEB_PERMISSIONS___).map((permission) => permission.instance.key.publicId);
  assert.deepEqual(declared.sort(), [...needed].sort());
});

test("the only scripts the tag may load are the formhint widget", () => {
  const patterns = scriptPatterns(sections);
  assert.ok(patterns.length > 0);
  for (const pattern of patterns) assert.ok(pattern.startsWith("https://api.formhint.com/widget.js"), pattern);
  const allowed = (address) => patterns.some((pattern) => matchesPattern(pattern, address));
  assert.ok(allowed("https://api.formhint.com/widget.js"));
  assert.ok(allowed("https://api.formhint.com/widget.js?autofill=1&key=pk_test&field-street=%23street"));
  assert.ok(!allowed("https://api.formhint.com/other.js"));
  assert.ok(!allowed("https://evil.example/widget.js"));
  assert.ok(!allowed("http://api.formhint.com/widget.js"));
});

test("with every setting filled in, the address stays within what browsers and servers take", () => {
  const selectors = Object.fromEntries(
    inputs.filter((field) => field.name.startsWith("field") && field.name !== "fieldMode").map((field) => [field.name, `#checkout form input[name="${field.name}"]`]),
  );
  const language = fields.find((field) => field.name === "language");
  for (const { value } of language.selectItems) {
    const address = widgetAddress({ apiKey: "pk_test_0123456789", country: "sk", fieldMode: "selectors", language: value, disposableNote: true, ...selectors });
    assert.ok(address.length < 4000, `${value}: ${address.length} characters`);
    assert.equal(new URL(address).searchParams.get("field-street"), selectors.fieldStreet);
  }
});

// What Tag Manager's test mode gives a scenario: the subject's checks by name.
function assertThat(actual, message) {
  const fails = (verb, expected) => `${message ?? "assertThat"}: ${JSON.stringify(actual)} ${verb} ${JSON.stringify(expected)}`;
  return {
    isEqualTo: (expected) => assert.ok(isDeepStrictEqual(actual, expected), fails("is not equal to", expected)),
    isNotEqualTo: (expected) => assert.ok(!isDeepStrictEqual(actual, expected), fails("is equal to", expected)),
    isStrictlyEqualTo: (expected) => assert.strictEqual(actual, expected, message),
    isTrue: () => assert.strictEqual(actual, true, message),
    isFalse: () => assert.strictEqual(actual, false, message),
    isTruthy: () => assert.ok(actual, message),
    isFalsy: () => assert.ok(!actual, message),
    isUndefined: () => assert.strictEqual(actual, undefined, message),
    isDefined: () => assert.notStrictEqual(actual, undefined, message),
    hasLength: (length) => assert.strictEqual(actual.length, length, message),
    isEmpty: () => assert.strictEqual(actual.length, 0, message),
    isNotEmpty: () => assert.notStrictEqual(actual.length, 0, message),
    contains: (...expected) => {
      for (const item of expected) assert.ok(actual.some((own) => isDeepStrictEqual(own, item)), fails("does not contain", item));
    },
    doesNotContain: (...expected) => {
      for (const item of expected) assert.ok(!actual.some((own) => isDeepStrictEqual(own, item)), fails("contains", item));
    },
  };
}

const tests = parse(sections.___TESTS___);

// A scenario runs after the setup, in one scope with it, the way Tag Manager runs the two.
for (const scenario of tests.scenarios) {
  test(`Tests tab: ${scenario.name}`, () => {
    const run = createRun(sections);
    const assertApi = (name) => ({
      wasCalled: () => assert.ok(run.calls(name).length > 0, `${name} was not called`),
      wasNotCalled: () => assert.equal(run.calls(name).length, 0, `${name} was called`),
      wasCalledWith: (...args) => assert.ok(run.calls(name).some((call) => isDeepStrictEqual(call, args)), `${name} was not called with ${JSON.stringify(args)}`),
      wasNotCalledWith: (...args) => assert.ok(!run.calls(name).some((call) => isDeepStrictEqual(call, args)), `${name} was called with ${JSON.stringify(args)}`),
    });
    const fail = (message) => assert.fail(message ?? "fail() was called");
    const body = `"use strict";\n${tests.setup ?? ""}\n${scenario.code}`;
    new Function("runCode", "mock", "assertApi", "assertThat", "fail", body)(run.runCode, run.mock, assertApi, assertThat, fail);
  });
}

test("the Tests tab has scenarios, each with its own name", () => {
  const names = tests.scenarios.map((scenario) => scenario.name);
  assert.ok(names.length >= 5);
  assert.deepEqual(names, [...new Set(names)]);
});
