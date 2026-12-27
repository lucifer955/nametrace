import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { REGISTRIES, checkName } from "../src/registries.js";
import { KINDS, judge, parseNames, rank } from "../src/risk.js";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});

const registry = (key) => REGISTRIES.find((r) => r.key === key);
const uses = (key) => KINDS.find((k) => k.key === key).uses;
const all = (status) =>
	Object.fromEntries(REGISTRIES.map((r) => [r.key, { status, note: "" }]));

function respond(status, body = {}) {
	globalThis.fetch = async () => ({
		status,
		ok: status < 400,
		json: async () => body,
	});
}
const repo = (name, stars) => ({ name, stargazers_count: stars });

test("404 is free and 200 is taken with a version", async () => {
	respond(404);
	assert.equal((await checkName(registry("npm"), "x")).status, "free");
	respond(200, { "dist-tags": { latest: "1.2.3" } });
	assert.deepEqual(await checkName(registry("npm"), "x"), {
		status: "taken",
		note: "v1.2.3",
	});
});

test("rate limits, server errors and network failures are never free", async () => {
	for (const status of [403, 429, 500]) {
		respond(status);
		for (const r of REGISTRIES) {
			assert.equal((await checkName(r, "x")).status, "unknown");
		}
	}
	globalThis.fetch = async () => {
		throw new TypeError("Failed to fetch");
	};
	assert.equal((await checkName(registry("pypi"), "x")).status, "unknown");
});

test("PyPI names are normalised", async () => {
	let url;
	globalThis.fetch = async (value) => {
		url = value;
		return { status: 404, ok: false };
	};
	await checkName(registry("pypi"), "my__cool.pkg");
	assert.equal(url, "https://pypi.org/pypi/my-cool-pkg/json");
});

test("GitHub weighs an exact match by its stars", async () => {
	const github = registry("github");
	const check = async (items, total = items.length) => {
		respond(200, { total_count: total, items });
		return (await checkName(github, "foo")).status;
	};
	assert.equal(await check([]), "free");
	assert.equal(await check([repo("Foo", 100)]), "taken");
	assert.equal(await check([repo("foo", 99)]), "similar");
	assert.equal(await check([repo("foobar", 5000), repo("foo-x", 1)], 900), "similar");
	assert.equal(await check([repo("foobar", 5000)], 900), "unknown");
});

test("a taken registry is high risk even while others are pending", () => {
	assert.equal(judge({ npm: { status: "taken" } }, uses("any")).level, "high");
	assert.equal(judge({ npm: { status: "free" } }, uses("any")).level, "pending");
});

test("a failed check is never low risk", () => {
	const results = { ...all("free"), github: { status: "unknown" } };
	assert.equal(judge(results, uses("any")).level, "unknown");
	assert.equal(judge(all("free"), uses("any")).level, "low");
});

test("only registries for the chosen kind count", () => {
	const results = { ...all("free"), npm: { status: "taken" } };
	assert.equal(judge(results, uses("npm")).level, "high");
	assert.equal(judge(results, uses("rust")).level, "low");
});

test("ranking puts the safest name first", () => {
	const results = {
		a: all("taken"),
		b: { ...all("free"), github: { status: "taken", note: "2k stars" } },
		c: all("free"),
		d: all("unknown"),
	};
	assert.deepEqual(
		rank(["a", "b", "c", "d"], results, uses("any")).map((r) => r.name),
		["c", "b", "d", "a"],
	);
});

test("names are cleaned, deduplicated and validated", () => {
	assert.deepEqual(parseNames(" Foo, foo\nbar-baz <img> ../x -y "), {
		names: ["foo", "bar-baz"],
		invalid: ["<img>", "../x", "-y"],
	});
});
