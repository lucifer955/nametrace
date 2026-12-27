const TIMEOUT_MS = 10_000;

/** GitHub repos with at least this many stars count as well known. */
export const POPULAR_STARS = 100;

const free = (note = "") => ({ status: "free", note });
const taken = (note = "") => ({ status: "taken", note });
const similar = (note = "") => ({ status: "similar", note });
const unknown = (note) => ({ status: "unknown", note });

async function lookup(url, readNote, options = {}) {
	const response = await fetch(url, {
		...options,
		signal: AbortSignal.timeout(TIMEOUT_MS),
	});
	if (response.status === 404) {
		return free();
	}
	if (response.status === 403 || response.status === 429) {
		return unknown("Rate limited");
	}
	if (!response.ok) {
		return unknown(`Error ${response.status}`);
	}
	return readNote(await response.json());
}

const version = (value) => taken(value ? `v${value}` : "");

export function formatStars(count) {
	if (count >= 1000) {
		return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k stars`;
	}
	return `${count} ${count === 1 ? "star" : "stars"}`;
}

function readGitHub(name, data) {
	const items = data.items ?? [];
	const exact = items.find((item) => item.name.toLowerCase() === name);

	if (exact) {
		const stars = exact.stargazers_count;
		return stars >= POPULAR_STARS
			? taken(formatStars(stars))
			: similar(`Same name, ${formatStars(stars)}`);
	}

	// Results are sorted by stars. If the last one is still popular, a popular
	// exact match could be on a later page, so we can't call the name clear.
	const last = items.at(-1);
	const mayHaveMissed =
		data.incomplete_results ||
		(data.total_count > items.length && last?.stargazers_count >= POPULAR_STARS);
	if (mayHaveMissed) {
		return unknown("Too many matches");
	}

	return items.length > 0
		? similar(`Top: ${formatStars(items[0].stargazers_count)}`)
		: free();
}

export const REGISTRIES = [
	{
		key: "crates",
		label: "crates.io",
		page: (name) => `https://crates.io/crates/${name}`,
		check: (name) =>
			lookup(`https://crates.io/api/v1/crates/${name}`, (data) =>
				version(data.crate?.max_version),
			),
	},
	{
		key: "npm",
		label: "npm",
		page: (name) => `https://www.npmjs.com/package/${name}`,
		check: (name) =>
			lookup(
				`https://registry.npmjs.org/${name}`,
				(data) => version(data["dist-tags"]?.latest),
				// The short form avoids downloading megabytes for popular packages.
				{ headers: { Accept: "application/vnd.npm.install-v1+json" } },
			),
	},
	{
		key: "pypi",
		label: "PyPI",
		page: (name) => `https://pypi.org/project/${name}/`,
		check: (name) =>
			// PyPI treats runs of "-", "_" and "." as the same character.
			lookup(
				`https://pypi.org/pypi/${name.replace(/[-_.]+/g, "-")}/json`,
				(data) => version(data.info?.version),
			),
	},
	{
		key: "nuget",
		label: "NuGet",
		page: (name) => `https://www.nuget.org/packages/${name}`,
		check: (name) =>
			lookup(
				`https://api.nuget.org/v3-flatcontainer/${name}/index.json`,
				(data) => version(data.versions?.at(-1)),
			),
	},
	{
		key: "homebrew",
		label: "Homebrew",
		page: (name) => `https://formulae.brew.sh/formula/${name}`,
		check: (name) =>
			lookup(`https://formulae.brew.sh/api/formula/${name}.json`, (data) =>
				version(data.versions?.stable),
			),
	},
	{
		key: "github",
		label: "GitHub",
		page: (name) =>
			`https://github.com/search?type=repositories&s=stars&q=${name}+in%3Aname`,
		check: (name) =>
			lookup(
				`https://api.github.com/search/repositories?q=${name}+in:name&sort=stars&per_page=100`,
				(data) => readGitHub(name, data),
			),
	},
];

/** Registries that block cross-origin reads, so the user has to look. */
export const MANUAL_REGISTRIES = [
	{ label: "RubyGems", page: (name) => `https://rubygems.org/gems/${name}` },
	{
		label: "Maven Central",
		page: (name) => `https://central.sonatype.com/search?q=${name}`,
	},
	{
		label: "PowerShell Gallery",
		page: (name) => `https://www.powershellgallery.com/packages/${name}`,
	},
];

/** Runs one check. Never throws: failures are reported as "unknown". */
export async function checkName(registry, name) {
	try {
		return await registry.check(name);
	} catch (error) {
		return unknown(error.name === "TimeoutError" ? "Timed out" : "No connection");
	}
}
