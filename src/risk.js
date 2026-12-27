import { REGISTRIES } from "./registries.js";

export const MAX_NAMES = 8;

/** What the user is publishing decides which registries count. */
export const KINDS = [
	{ key: "any", label: "Anything", uses: REGISTRIES.map((r) => r.key) },
	{ key: "rust", label: "Rust crate", uses: ["crates", "github"] },
	{ key: "npm", label: "npm package", uses: ["npm", "github"] },
	{ key: "python", label: "Python package", uses: ["pypi", "github"] },
	{ key: "dotnet", label: ".NET package", uses: ["nuget", "github"] },
	{
		key: "cli",
		label: "CLI tool",
		uses: ["crates", "npm", "pypi", "homebrew", "github"],
	},
];

const ORDER = { low: 0, medium: 1, unknown: 2, pending: 3, high: 4 };

export function joinWords(words) {
	return words.length < 2
		? words.join("")
		: `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;
}

/** Splits typed or pasted text into valid, unique names. */
export function parseNames(text) {
	const words = text.toLowerCase().split(/[\s,]+/).filter(Boolean);
	const isValid = (word) =>
		word.length <= 64 && /^[a-z0-9]([a-z0-9._-]*[a-z0-9])?$/.test(word);
	return {
		names: [...new Set(words.filter(isValid))],
		invalid: words.filter((word) => !isValid(word)),
	};
}

/**
 * high    taken on a registry that counts
 * unknown a check failed, so the name can't be called clear
 * medium  a well-known GitHub repo has the same name
 * low     none of the above
 */
export function judge(results, uses) {
	const counted = REGISTRIES.filter((r) => uses.includes(r.key));
	const labels = (status, list = counted) =>
		list.filter((r) => results[r.key]?.status === status).map((r) => r.label);

	const takenOn = labels(
		"taken",
		counted.filter((r) => r.key !== "github"),
	);
	if (takenOn.length > 0) {
		return {
			level: "high",
			reason: `Taken on ${joinWords(takenOn)}`,
			conflicts: takenOn.length,
		};
	}
	if (counted.some((r) => !results[r.key])) {
		return { level: "pending", reason: "Checking", conflicts: 0 };
	}
	const failed = labels("unknown");
	if (failed.length > 0) {
		return {
			level: "unknown",
			reason: `No clear answer from ${joinWords(failed)}`,
			conflicts: failed.length,
		};
	}
	if (uses.includes("github") && results.github.status === "taken") {
		return {
			level: "medium",
			reason: `Popular GitHub repo, ${results.github.note}`,
			conflicts: 1,
		};
	}
	return { level: "low", reason: "No exact matches", conflicts: 0 };
}

/** Safest first; equal names keep the order the user typed them in. */
export function rank(names, results, uses) {
	return names
		.map((name) => ({ name, ...judge(results[name] ?? {}, uses) }))
		.sort(
			(a, b) => ORDER[a.level] - ORDER[b.level] || a.conflicts - b.conflicts,
		);
}

export function variations(name) {
	return [`${name}-cli`, `git-${name}`, `${name}-rs`, `${name}-dev`, `${name}x`];
}
