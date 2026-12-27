import { MANUAL_REGISTRIES, REGISTRIES, checkName } from "./registries.js";
import { KINDS, MAX_NAMES, joinWords, parseNames, rank, variations } from "./risk.js";

const $ = (id) => document.getElementById(id);

const state = { names: [], kind: KINDS[0], picked: null };
/** results[name][registryKey] = { status, note }. Kept while the page is open. */
// No prototype, so names like "constructor" are safe keys.
const results = Object.create(null);
const LABELS = {
	free: "Free",
	similar: "Similar",
	taken: "Taken",
	unknown: "No answer",
};

/** Builds an element. Text is never parsed as HTML. */
function el(tag, props = {}, ...children) {
	const node = document.createElement(tag);
	for (const [key, value] of Object.entries(props)) {
		if (key.startsWith("on")) {
			node.addEventListener(key.slice(2), value);
		} else {
			node.setAttribute(key, value);
		}
	}
	node.append(...children);
	return node;
}

// One request at a time per registry keeps us polite and within rate limits.
const queues = {};
const queued = new Set();

function runChecks() {
	for (const name of state.names) {
		results[name] ??= {};
		for (const registry of REGISTRIES) {
			const id = `${registry.key}/${name}`;
			if (
				!state.kind.uses.includes(registry.key) ||
				results[name][registry.key] ||
				queued.has(id)
			) {
				continue;
			}
			queued.add(id);
			queues[registry.key] = (queues[registry.key] ?? Promise.resolve()).then(
				async () => {
					// Skip work for names removed while waiting.
					if (state.names.includes(name)) {
						results[name][registry.key] = await checkName(registry, name);
					}
					queued.delete(id);
					render();
				},
			);
		}
	}
}

function update() {
	const url = new URL(location.href);
	url.search = "";
	if (state.names.length > 0) {
		url.searchParams.set("names", state.names.join(","));
		if (state.kind !== KINDS[0]) {
			url.searchParams.set("for", state.kind.key);
		}
	}
	history.replaceState(null, "", url);
	runChecks();
	render();
}

function addNames(text) {
	const { names, invalid } = parseNames(text);
	const fresh = names.filter((name) => !state.names.includes(name));
	const room = MAX_NAMES - state.names.length;
	state.names.push(...fresh.slice(0, room));

	const problems = [];
	if (invalid.length > 0) {
		problems.push(
			`Can't use ${joinWords(invalid)}. Names need letters, numbers, dashes, dots or underscores.`,
		);
	}
	if (fresh.length > room) {
		problems.push(`You can compare up to ${MAX_NAMES} names. Remove one to add another.`);
	}
	$("message").textContent = problems.join(" ");
	update();
	return problems.length === 0;
}

function removeName(name) {
	state.names = state.names.filter((other) => other !== name);
	if (state.picked === name) {
		state.picked = null;
	}
	$("message").textContent = "";
	update();
	$("name").focus();
}

function renderInputs() {
	$("chips").replaceChildren(
		...state.names.map((name) =>
			el(
				"li",
				{},
				name,
				el(
					"button",
					{
						type: "button",
						id: `remove-${name}`,
						"aria-label": `Remove ${name}`,
						onclick: () => removeName(name),
					},
					"×",
				),
			),
		),
	);
	for (const button of $("kinds").querySelectorAll("button")) {
		button.setAttribute("aria-pressed", button.id === `kind-${state.kind.key}`);
	}
}

function renderCell(registry, name) {
	if (!state.kind.uses.includes(registry.key)) {
		return el("td", { class: "off" }, el("span", { class: "skipped" }, "Skipped"));
	}
	const result = results[name]?.[registry.key];
	const cell = el("td", { "data-label": registry.label });
	if (!result) {
		cell.append(el("span", { class: "badge pending", role: "img", "aria-label": "Checking" }));
		return cell;
	}
	const badge = { class: `badge ${result.status}` };
	cell.append(
		result.status === "free"
			? el("span", badge, LABELS.free)
			: el("a", { ...badge, href: registry.page(name) }, LABELS[result.status]),
		el("small", {}, result.note),
	);
	return cell;
}

const RISK = {
	low: "Low risk",
	medium: "Medium risk",
	high: "High risk",
	unknown: "Unknown risk",
	pending: "Checking",
};

function renderVerdict(ranked) {
	const pending = ranked.some((row) => row.level === "pending");
	const [best] = ranked;
	const headline = {
		low: ranked.length > 1 ? "Your safest choice" : "This name looks free",
		medium: "Free to publish, but not unique",
		unknown: "We couldn't check everything",
		high: ranked.length > 1 ? "All of these are taken. The closest is" : "This name is taken",
	};
	const summary = {
		low: "No exact matches on the registries you chose.",
		medium: `${best.reason}. People may mix the two up.`,
		unknown: `${best.reason}. Check again before you decide.`,
		high: `${best.reason}. Try a variation below, or add another name.`,
	};
	const text = pending ? "Checking names" : headline[best.level];
	// Only touch the live region when it changes, so it is announced once.
	if ($("headline").textContent !== text) {
		$("headline").textContent = text;
	}
	$("winner").textContent = pending && ranked.length > 1 ? "…" : best.name;
	$("summary").textContent = pending ? "Results appear as each registry answers." : summary[best.level];
	$("retry").hidden = !state.names.some((name) =>
		state.kind.uses.some((key) => results[name]?.[key]?.status === "unknown"),
	);
}

function render() {
	const focused = document.activeElement?.id;
	renderInputs();
	$("output").hidden = state.names.length === 0;

	if (state.names.length > 0) {
		const ranked = rank(state.names, results, state.kind.uses);
		const picked = state.picked ?? ranked[0].name;
		renderVerdict(ranked);

		$("rows").replaceChildren(
			...ranked.map(({ name, level, reason }) =>
				el(
					"tr",
					{},
					el(
						"th",
						{ scope: "row" },
						el(
							"button",
							{
								type: "button",
								id: `pick-${name}`,
								"aria-pressed": name === picked,
								onclick: () => {
									state.picked = name;
									render();
								},
							},
							name,
						),
					),
					el("td", {}, el("strong", {}, RISK[level]), el("small", {}, reason)),
					...REGISTRIES.map((registry) => renderCell(registry, name)),
				),
			),
		);

		for (const node of document.querySelectorAll(".picked")) {
			node.textContent = picked;
		}
		$("variations").replaceChildren(
			...variations(picked)
				.filter((name) => !state.names.includes(name))
				.map((name) =>
					el("button", { type: "button", id: `add-${name}`, onclick: () => addNames(name) }, name),
				),
		);
		$("manual").replaceChildren(
			...MANUAL_REGISTRIES.map(({ label, page }) => el("a", { href: page(picked) }, label)),
		);
	}

	// Re-rendering replaces buttons, so give keyboard focus back.
	if (focused && document.activeElement?.id !== focused) {
		document.getElementById(focused)?.focus({ preventScroll: true });
	}
}

$("kinds").append(
	...KINDS.map((kind) =>
		el(
			"button",
			{
				type: "button",
				id: `kind-${kind.key}`,
				onclick: () => {
					state.kind = kind;
					update();
				},
			},
			kind.label,
		),
	),
);
$("columns").append(
	...["Name", "Collision risk", ...REGISTRIES.map((r) => r.label)].map((label) =>
		el("th", { scope: "col" }, label),
	),
);

$("form").addEventListener("submit", (event) => {
	event.preventDefault();
	if (addNames($("name").value)) {
		$("name").value = "";
	}
});
$("name").addEventListener("keydown", (event) => {
	if (event.key === "," && !event.isComposing) {
		event.preventDefault();
		$("form").requestSubmit();
	} else if (event.key === "Backspace" && !event.target.value && state.names.length > 0) {
		removeName(state.names.at(-1));
	}
});

$("copy").addEventListener("click", async () => {
	let message = "Link copied";
	try {
		await navigator.clipboard.writeText(location.href);
	} catch {
		message = "Copy the link from the address bar";
	}
	$("copy").textContent = message;
	setTimeout(() => {
		$("copy").textContent = "Copy link to results";
	}, 2000);
});
$("retry").addEventListener("click", () => {
	for (const name of state.names) {
		for (const key of state.kind.uses) {
			if (results[name][key]?.status === "unknown") {
				delete results[name][key];
			}
		}
	}
	update();
});

$("theme").addEventListener("click", () => {
	const root = document.documentElement;
	const isDark = getComputedStyle(root).colorScheme.startsWith("light dark")
		? matchMedia("(prefers-color-scheme: dark)").matches
		: root.dataset.theme === "dark";
	root.dataset.theme = isDark ? "light" : "dark";
	try {
		localStorage.setItem("nametrace-theme", root.dataset.theme);
	} catch {
		// Private browsing: the theme just won't be remembered.
	}
});

const params = new URLSearchParams(location.search);
state.kind = KINDS.find((kind) => kind.key === params.get("for")) ?? KINDS[0];
addNames(params.get("names") ?? "");
