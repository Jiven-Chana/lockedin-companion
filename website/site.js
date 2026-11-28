// LockedIn's download site: the download for the visitor's system, and five
// small working pieces of the app. No framework and no requests: everything
// the page needs was written into it when it was built.
import { SYSTEMS, megabytes, pickSystem } from "./pick.js";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const el = (tag, attrs = {}, ...kids) => {
	const node = document.createElement(tag);
	for (const [k, v] of Object.entries(attrs)) {
		if (k === "class") node.className = v;
		else if (k === "text") node.textContent = v;
		else if (v !== false && v !== null && v !== undefined) node.setAttribute(k, v === true ? "" : v);
	}
	node.append(...kids);
	return node;
};

// ─── the download ────────────────────────────────────────────────────────────

const release = JSON.parse($("#release").textContent || "null");
const SOURCE = "https://github.com/Jiven-Chana/lockedin-companion";

function showDownload(system) {
	const main = $("[data-download-main]");
	const note = $("[data-download-note]");
	const list = $("[data-download-all]");
	list.replaceChildren(...SYSTEMS.map((s) => {
		const file = release?.files[s.key];
		const label = `${s.name}, ${s.detail}`;
		return el("li", {}, file ? el("a", { href: file.url, text: label }) : el("b", { text: label }), el("span", { class: "small quiet", text: file ? megabytes(file.size) : "Coming soon" }));
	}));
	const chosen = SYSTEMS.find((s) => s.key === system);
	const file = chosen && release?.files[chosen.key];
	note.replaceChildren();
	if (!release) {
		main.textContent = "Coming soon";
		main.href = SOURCE;
		note.append("The first download is on its way. The source code is open: press the button to see it.");
	} else if (file) {
		main.textContent = `Download for ${chosen.name}`;
		main.href = file.url;
		note.append(`${chosen.detail} · version ${release.version} · ${megabytes(file.size)} · free`);
		// A Mac cannot say which chip it has, so the other Mac download is one press away.
		const other = chosen.key === "macArm" ? "macIntel" : chosen.key === "macIntel" ? "macArm" : null;
		if (other && release.files[other]) note.append(el("br"), el("a", { href: release.files[other].url, text: other === "macIntel" ? "On an Intel Mac? Download this one" : "On an Apple Silicon Mac (M1 or later)? Download this one" }));
	} else {
		main.textContent = "See the downloads";
		main.href = "#other";
		$("#other").open = true;
		note.append(system === null ? "LockedIn is for laptops and desktops. Open this page on your computer, or pick a system below." : "Pick your system below.");
	}
	for (const link of $$("[data-download-link]")) link.href = file ? file.url : "#download";
	// The version, and what changed in it.
	if (release) {
		$("[data-version-title]").textContent = `LockedIn ${release.version}`;
		$("[data-version-say]").textContent = release.date ? `Released ${new Date(`${release.date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })}.` : "";
		const notes = $("[data-version-notes]");
		notes.replaceChildren(...release.notes.map((n) => el("li", { text: n })));
		notes.hidden = release.notes.length === 0;
	}
	// Install steps open on the visitor's own system.
	selectTab(system === "windows" ? "windows" : system === "linux" ? "linux" : "mac", false);
}

function selectTab(name, focus = true) {
	for (const tab of $$("[data-tab]")) {
		const on = tab.dataset.tab === name;
		tab.setAttribute("aria-selected", String(on));
		tab.tabIndex = on ? 0 : -1;
		$(`#pane-${tab.dataset.tab}`).hidden = !on;
		if (on && focus) tab.focus();
	}
}
for (const tab of $$("[data-tab]")) {
	tab.addEventListener("click", () => selectTab(tab.dataset.tab));
	tab.addEventListener("keydown", (e) => {
		if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
		const tabs = $$("[data-tab]");
		const next = tabs[(tabs.indexOf(tab) + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
		selectTab(next.dataset.tab);
	});
}

const visitor = { userAgent: navigator.userAgent, platform: navigator.userAgentData?.platform ?? navigator.platform ?? "", touchPoints: navigator.maxTouchPoints ?? 0 };
showDownload(pickSystem(visitor));
// Chromium browsers can say which chip a Mac has; when one does, offer that download.
navigator.userAgentData?.getHighEntropyValues?.(["architecture"]).then((v) => showDownload(pickSystem({ ...visitor, architecture: v.architecture ?? "" }))).catch(() => undefined);

// ─── 1. the concept map ──────────────────────────────────────────────────────

const STATES = { notyet: ["○", "Not yet"], solid: ["✓", "Secured"], shaky: ["◐", "Getting there"], revisit: ["↻", "To revisit"] };
const MAP_SAYS = {
	solid: (t) => `"${t}" is secured: right, and you were sure.`,
	shaky: (t) => `"${t}" is getting there: a right answer with no "how sure" yet, like one given on your phone.`,
	revisit: (t) => `"${t}" is one to revisit: a miss, or a right answer you were not sure of. It is not "overdue": it is on your list, with its slide.`,
};
{
	const rows = [["Biological neurons"], ["Perceptron", "Dot products"], ["Perceptron classifier"], ["Learning rule"]];
	const stage = $("[data-map]");
	const map = el("div", { class: "map" });
	let picked = null;
	for (const row of rows) {
		map.append(el("div", { class: "map-row" }, ...row.map((title) => {
			const idea = el("button", { class: "idea", type: "button", "data-s": "notyet", "aria-pressed": "false" }, el("span", { class: "tag", text: "○ Not yet" }), el("b", { text: title }));
			idea.addEventListener("click", () => {
				picked?.setAttribute("aria-pressed", "false");
				picked = idea;
				idea.setAttribute("aria-pressed", "true");
				for (const b of $$("[data-map-set]")) b.disabled = false;
				$("[data-map-say]").textContent = `"${title}": how did a question on it go?`;
			});
			return idea;
		})));
	}
	stage.append(map);
	for (const button of $$("[data-map-set]")) {
		button.addEventListener("click", () => {
			if (!picked) return;
			const state = button.dataset.mapSet;
			picked.dataset.s = state;
			$(".tag", picked).textContent = STATES[state].join(" ");
			$("[data-map-say]").textContent = MAP_SAYS[state]($("b", picked).textContent);
		});
	}
}

// ─── 2. a question ───────────────────────────────────────────────────────────
{
	const card = $("[data-question]");
	const opts = $$(".opt", card);
	const feedback = $("[data-feedback]", card);
	const conf = $("[data-conf]", card);
	const again = $("[data-q-again]", card);
	let right = false;
	for (const opt of opts) {
		opt.addEventListener("click", () => {
			right = opt.hasAttribute("data-right");
			for (const o of opts) {
				o.disabled = true;
				if (o.hasAttribute("data-right")) o.classList.add("is-answer");
			}
			if (!right) opt.classList.add("is-miss");
			feedback.hidden = false;
			feedback.className = `feedback${right ? " right" : ""}`;
			feedback.replaceChildren(el("b", { text: right ? "✓ Right. " : "Not quite. " }), "It fires when the weighted sum passes its threshold: that is the whole rule. ", el("span", { class: "small", text: "From slide 48." }));
			conf.hidden = false;
			again.hidden = false;
		});
	}
	const SURE = [
		["Right, but a guess: it stays on your list and comes back.", "It goes on your list to revisit, with its slide."],
		["Right, but unsure: it stays on your list and comes back.", "It goes on your list to revisit, with its slide."],
		["Right and fairly sure: the idea is secured.", "Sure, and missed: these are the ones worth a second look. It goes on your list to revisit."],
		["Right and certain: the idea is secured.", "Sure, and missed: these are the ones worth a second look. It goes on your list to revisit."],
	];
	for (const chip of $$("[data-sure]", card)) {
		chip.addEventListener("click", () => {
			for (const c of $$("[data-sure]", card)) c.setAttribute("aria-pressed", String(c === chip));
			$("[data-conf-say]", card).textContent = SURE[Number(chip.dataset.sure)][right ? 0 : 1];
		});
	}
	again.addEventListener("click", () => {
		for (const o of opts) { o.disabled = false; o.classList.remove("is-answer", "is-miss"); }
		for (const c of $$("[data-sure]", card)) c.setAttribute("aria-pressed", "false");
		$("[data-conf-say]", card).textContent = "";
		feedback.hidden = conf.hidden = again.hidden = true;
		opts[0].focus();
	});
}

// ─── 3. the loop: Probe, Predict, Learn, Check ──────────────────────────────
// One idea taken through the four stages of a Learn session, in the app's
// own words for them (LEARN_COPY.stages). Probe and Predict are never marked;
// Learn is a picture that builds up; only Check counts.
{
	const STAGES = ["Probe", "Predict", "Learn", "Check"];
	const BLOCKS = ["Inputs: numbers describing one example", "Each input is multiplied by its weight", "Add them up: the weighted sum", "Compare the sum with the threshold", "Output: 1 if it is above, 0 if not"];
	const LEARN_SAYS = [
		"It starts with the inputs: one number for each thing known about the example.",
		"Each input has a weight: how much it should count.",
		"Multiply each input by its weight and add the results. One number.",
		"The threshold is the bar that number has to clear.",
		"So a perceptron says yes or no, and learning means moving the weights.",
	];
	// The walk: one Probe, one Predict, a Learn step for each block, one Check.
	const STEPS = [{ stage: 0 }, { stage: 1 }, ...BLOCKS.map((_, i) => ({ stage: 2, upto: i + 1 })), { stage: 3 }];
	const stage = $("[data-loop-stage]");
	const say = $("[data-loop-say]");
	let at = 0;
	let said = "";
	const choice = (text, onPick, cls = "btn") => { const b = el("button", { class: cls, type: "button", text }); b.addEventListener("click", onPick); return b; };

	function draw() {
		const step = STEPS[at];
		const strip = el("div", { class: "stages", role: "list", "aria-label": "The four stages" }, ...STAGES.map((name, i) => el("span", { class: "stage", role: "listitem", "data-on": String(i === step.stage), "data-done": String(i < step.stage), text: name })));
		let body;
		if (step.stage === 0) {
			body = el("div", { class: "pic" }, el("p", { class: "loop-ask", text: "In a neural network, what is a weight?" }), el("div", { class: "pic-guess" },
				choice("How much one input counts", () => { said = "You have met weights, so the plan goes quicker over them. "; go(1); }),
				choice("How big the network is", () => { said = "Weights are new to you, so the plan starts with them. "; go(1); }),
				choice("I don't know yet", () => { said = "Weights are new to you, so the plan starts with them. "; go(1); })));
			say.textContent = "Probe. A few short questions to find where you are, so the plan fits you. Nothing is marked.";
		} else if (step.stage === 1) {
			const nodes = BLOCKS.map((text, i) => el("div", { class: "pic-block", text: i === BLOCKS.length - 1 ? "?" : text, ...(i === BLOCKS.length - 1 ? { "data-hole": true } : { "data-gone": true }) }));
			body = el("div", { class: "pic" }, ...nodes, el("div", { class: "pic-guess" },
				choice("A yes or a no (1 or 0)", () => { said = "You predicted right. "; go(2); }),
				choice("Any number at all", () => { said = "Not quite: it is a yes or a no. Predicting first still helps it stick. "; go(2); })));
			say.textContent = `${said}Predict. Before it is taught: what comes out at the end? Nothing is marked.`;
			said = "";
		} else if (step.stage === 2) {
			const nodes = BLOCKS.map((text, i) => el("div", { class: "pic-block", text, ...(i >= step.upto ? { "data-gone": true } : {}), ...(i === step.upto - 1 ? { "data-lit": true } : {}) }));
			body = el("div", { class: "pic" }, ...nodes);
			say.textContent = `${said}Learn. ${LEARN_SAYS[step.upto - 1]}`;
			said = "";
		} else {
			const feedback = el("div", { class: "feedback", hidden: true });
			const answers = [["1", true], ["0", false], ["1.2", false]].map(([text, right], n) => choice(text, () => {
				for (const b of answers) b.disabled = true;
				answers[0].classList.add("is-answer");
				if (!right) answers[n].classList.add("is-miss");
				feedback.hidden = false;
				feedback.className = `feedback${right ? " right" : ""}`;
				feedback.replaceChildren(el("b", { text: right ? "Right. " : "Not yet. " }), right ? "0.6 + 0.6 = 1.2, which is above 1, so it outputs 1. The idea moves on your map." : "0.6 + 0.6 = 1.2 is the weighted sum; it is above the threshold of 1, so the output is 1. It comes back later, with its slide.");
			}, "opt"));
			body = el("div", { class: "qcard" }, el("p", { class: "q-stem", text: "Inputs 1 and 1, weights 0.6 and 0.6, threshold 1. What does the perceptron output?" }), el("div", { class: "opts" }, ...answers), feedback);
			say.textContent = "Check. Now you do one. This is the only stage that is marked, and the only one that counts towards securing the idea.";
		}
		stage.replaceChildren(strip, body);
		$('[data-loop="back"]').disabled = at === 0;
		$('[data-loop="next"]').disabled = at === STEPS.length - 1;
	}
	function go(to) { at = Math.max(0, Math.min(STEPS.length - 1, to)); draw(); }
	$('[data-loop="back"]').addEventListener("click", () => go(at - 1));
	$('[data-loop="next"]').addEventListener("click", () => go(at + 1));
	$('[data-loop="again"]').addEventListener("click", () => { said = ""; go(0); });
	draw();
}

// ─── 4. the week ─────────────────────────────────────────────────────────────
{
	const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
	const TIMES = [["9:00", "morning"], ["11:00", "morning"], ["14:00", "afternoon"], ["16:00", "afternoon"], ["19:00", "evening"]];
	// Name, colour, and the short code a narrow column has room for.
	const MODULES = [["Neural Computation", "mod-tangerine", "NC"], ["Game Theory", "mod-rose", "GT"], ["Human-Computer Interaction", "mod-sky", "HCI"]];
	// day, slot, module: the timetable does not move.
	const LECTURES = [[0, 0, 0], [1, 1, 1], [1, 2, 2], [2, 0, 0], [3, 2, 1], [4, 1, 2]];
	const stage = $("[data-week]");
	let hours = 4;
	const energy = new Set(["morning"]);

	/** Study blocks in the free slots: when you have energy first, two a day at most, each after a lecture of its module where it can be. */
	function plan() {
		const taken = new Set(LECTURES.map(([d, s]) => `${d}-${s}`));
		const perDay = DAYS.map(() => 0);
		const out = [];
		const free = [];
		for (let s = 0; s < TIMES.length; s++) for (let d = 0; d < DAYS.length; d++) if (!taken.has(`${d}-${s}`)) free.push([d, s]);
		const liked = (slot) => (energy.size === 0 || energy.has(TIMES[slot[1]][1]) ? 0 : 1);
		// A slot later the same day as a lecture is the best one for that lecture's module.
		const after = (slot) => LECTURES.find(([d, s]) => d === slot[0] && s < slot[1]);
		free.sort((a, b) => liked(a) - liked(b) || (after(a) ? 0 : 1) - (after(b) ? 0 : 1) || a[0] - b[0] || a[1] - b[1]);
		for (const slot of free) {
			if (out.length >= hours) break;
			if (perDay[slot[0]] >= 2) continue;
			perDay[slot[0]]++;
			const lecture = after(slot);
			const which = lecture ? lecture[2] : out.length % MODULES.length;
			out.push({ day: slot[0], slot: slot[1], module: which, why: lecture ? `the same day as its lecture, while it is fresh` : `a free hour ${energy.size && liked(slot) === 0 ? "when you have energy" : "in your week"}` });
		}
		return out;
	}

	function draw() {
		const blocks = plan();
		const week = el("div", { class: "week" }, ...DAYS.map((day, d) => el("div", { class: "day" }, el("b", { text: day }), ...TIMES.map(([time], s) => {
			const lecture = LECTURES.find(([ld, ls]) => ld === d && ls === s);
			const block = blocks.find((b) => b.day === d && b.slot === s);
			if (lecture) return el("div", { class: "slot lecture", title: `${MODULES[lecture[2]][0]} lecture` }, el("span", { text: time }), el("span", { text: `${MODULES[lecture[2]][2]} lecture` }));
			if (block) return el("div", { class: `slot block ${MODULES[block.module][1]}`, title: `Study block: ${MODULES[block.module][0]}` }, el("span", { text: time }), el("span", { text: `${MODULES[block.module][2]} study` }));
			return el("div", { class: "slot free", "aria-hidden": "true" });
		}))));
		const first = blocks[0];
		const why = el("p", { class: "small week-why" }, first ? el("b", { text: `${DAYS[first.day]} ${TIMES[first.slot][0]}, ${MODULES[first.module][0]}: ` }) : "", first ? `${first.why}.` : "No blocks this week.", blocks.length < hours ? ` Your week only has room for ${blocks.length} of the ${hours} hours, so that is what is planned.` : "");
		const key = el("p", { class: "small quiet week-key" }, ...MODULES.map(([name, colour, code]) => el("span", { class: colour }, el("i", { "aria-hidden": "true" }), `${code}: ${name}`)), el("span", { text: "Dashed: a lecture" }));
		stage.replaceChildren(week, key, why);
		$("[data-hours-say]").textContent = `${hours} ${hours === 1 ? "hour" : "hours"}`;
		$('[data-hours="-1"]').disabled = hours <= 1;
		$('[data-hours="1"]').disabled = hours >= 12;
	}
	for (const b of $$("[data-energy]")) {
		b.addEventListener("click", () => {
			const on = b.getAttribute("aria-pressed") !== "true";
			b.setAttribute("aria-pressed", String(on));
			energy[on ? "add" : "delete"](b.dataset.energy);
			draw();
		});
	}
	for (const b of $$("[data-hours]")) b.addEventListener("click", () => { hours = Math.max(1, Math.min(12, hours + Number(b.dataset.hours))); draw(); });
	draw();
}

// ─── 5. progress ─────────────────────────────────────────────────────────────
{
	const WEEKS = 11;
	const TARGET = 110;
	const GAINS = [14, 9, 13, 7, 12, 10, 13, 8, 11, 9];
	const MILESTONES = [["First idea secured", 1], ["Ten ideas secured", 3], ["A whole unit secured", 6], ["Every module started", 8]];
	const stage = $("[data-progress-chart]");
	const NS = "http://www.w3.org/2000/svg";
	const W = 560, H = 280, L = 44, R = 16, T = 16, B = 34;
	const x = (week) => L + ((W - L - R) * (week - 1)) / (WEEKS - 1);
	const y = (score) => H - B - ((H - T - B) * score) / 130;
	const svg = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
	let done = 0;
	function draw() {
		let score = 0;
		const points = [[1, 0]];
		for (let i = 0; i < done; i++) points.push([i + 2, (score += GAINS[i])]);
		const chart = svg("svg", { class: "chart", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Your score over the term: ${score} points by week ${done + 1}. The steady pace is ${Math.round((TARGET * done) / (WEEKS - 1))}.` });
		for (const s of [0, 50, 100]) {
			chart.append(svg("line", { class: "grid", x1: L, x2: W - R, y1: y(s), y2: y(s) }));
			const label = svg("text", { x: L - 8, y: y(s) + 4, "text-anchor": "end" });
			label.textContent = String(s);
			chart.append(label);
		}
		for (const w of [1, 6, 11]) {
			const label = svg("text", { x: x(w), y: H - 10, "text-anchor": "middle" });
			label.textContent = `Week ${w}`;
			chart.append(label);
		}
		chart.append(svg("path", { class: "pace", d: `M${x(1)} ${y(0)} L${x(WEEKS)} ${y(TARGET)}` }));
		chart.append(svg("path", { class: "score", d: points.map(([w, s], i) => `${i ? "L" : "M"}${x(w)} ${y(s)}`).join(" ") }));
		const [lw, ls] = points.at(-1);
		chart.append(svg("circle", { class: "dot", cx: x(lw), cy: y(ls), r: 8 }));
		const earned = el("div", { class: "milestones", "aria-label": "Milestones" }, ...MILESTONES.map(([name, at]) => el("span", { class: "tag", "data-on": String(done >= at), text: `${done >= at ? "✓" : "○"} ${name}` })));
		stage.replaceChildren(chart, earned);
		const pace = Math.round((TARGET * done) / (WEEKS - 1));
		$("[data-progress-say]").textContent = done === 0 ? "Week 1. The dotted line is the steady pace." : `Week ${done + 1}: ${score} points. The steady pace is ${pace}.${done === GAINS.length ? " That is the term." : ""}`;
		$('[data-progress="add"]').disabled = done >= GAINS.length;
	}
	$('[data-progress="add"]').addEventListener("click", () => { done = Math.min(GAINS.length, done + 1); draw(); });
	$('[data-progress="reset"]').addEventListener("click", () => { done = 0; draw(); });
	draw();
}

// ─── part 1: the phone ───────────────────────────────────────────────────────
// The phone app's own screens and words (relay/web/app.js), cut down: a
// question after a lecture, a study block that starts or moves, and a round
// of practice. Every screen is drawn from the state below; nothing is sent.
{
	const screen = $("[data-phone-screen]");
	const QUESTIONS = [
		{ stem: "A perceptron outputs 1 when the weighted sum of its inputs is…", options: ["equal to the number of inputs", "above its threshold", "exactly zero"], right: 1, slide: 48 },
		{ stem: "In a perceptron, what does a weight do?", options: ["Says how much one input counts", "Counts the inputs", "Sets the output to zero"], right: 0, slide: 52 },
	];
	const ABOUT = {
		lecture: ["One question when your lecture ends", "It comes when the lecture is over and your timetable says you are free, and it says why now. Answer one and stop, or keep going. What you leave is saved, never overdue."],
		block: ["A study block that tells you where to start", "At the time you kept, your phone gives the goal and the first step. Start it, say where you are if that helps, or move it: the block goes to your next free gap."],
		practise: ["A spare minute", "Five questions from your own slides, any time: on the bus, in a queue. What you answer is on your laptop when you next open it."],
	};
	let scenario = "lecture";
	const show = (...kids) => screen.replaceChildren(...kids.filter(Boolean));
	const button = (text, onClick, cls = "btn") => { const b = el("button", { class: cls, type: "button", text }); b.addEventListener("click", onClick); return b; };
	const lock = (time, date, app, title, body, onTap) => {
		const card = el("button", { class: "notif mod-tangerine", type: "button" }, el("span", { class: "notif-app" }, el("i", { "aria-hidden": "true" }), `${app} · now`), el("b", { text: title }), el("span", { class: "small", text: body }));
		card.addEventListener("click", onTap);
		show(el("div", { class: "phone-time", text: time }), el("div", { class: "phone-date", text: date }), card, el("span", { class: "small quiet phone-tap", text: "Tap the notification" }));
	};

	/** One question. `after` draws what comes under the feedback. */
	function question(i, head, why, after) {
		const q = QUESTIONS[i];
		const opts = q.options.map((text, n) => {
			const o = button(text, () => {
				const right = n === q.right;
				for (const [k, other] of opts.entries()) { other.disabled = true; if (k === q.right) other.classList.add("is-answer"); }
				if (!right) o.classList.add("is-miss");
				show(el("p", { class: "eyebrow small", text: head }), el("div", { class: "phone-panel mod-tangerine" }, el("h4", { text: q.stem }), ...opts), el("div", { class: `phone-fb ${right ? "right" : "miss"}` }, el("b", { text: right ? "✓ Right." : `Not quite: ${q.options[q.right].toLowerCase()}.` }), el("div", { class: "small", text: `Neural Computation · slide ${q.slide}` })), el("div", { class: "phone-spacer" }), ...after());
			}, "opt");
			return o;
		});
		show(el("p", { class: "eyebrow small", text: head }), why ? el("p", { class: "small quiet", text: `Why now: ${why}` }) : null, el("div", { class: "phone-panel mod-tangerine" }, el("h4", { text: q.stem }), ...opts));
	}
	const message = (title, line, ok) => show(el("div", { class: "phone-spacer" }), el("h4", { text: title }), el("p", { text: line }), el("div", { class: "phone-spacer" }), button("OK", ok, "btn primary"));

	const FLOWS = {
		lecture() {
			lock("11:02", "Monday 30 November", "LockedIn", "Neural Computation just finished. One question:", QUESTIONS[0].stem, () =>
				question(0, "Question 1 of 2", "after Neural Computation · you're free until 13:00", () => [
					button("Keep going here", () => question(1, "Question 2 of 2", null, () => [button("Done", () => message("That's all 2", "3 more on your laptop, with the tutor. Your answers are already there.", FLOWS.lecture), "btn primary")]), "btn primary"),
					button("Save the rest for later", () => message("Saved.", "The other question waits for your next free gap. Nothing is overdue.", FLOWS.lecture)),
				]));
		},
		block() {
			const when = () => show(el("h4", { text: "When suits you better?" }), el("p", { class: "small", text: "The rest of the block moves there. Nothing is marked missed." }), el("div", { class: "phone-spacer" }),
				button("Pick for me: next free gap", () => moved("Wed 11:00"), "btn primary"), button("Thu 16:00", () => moved("Thu 16:00")), button("Back", start, "link small"));
			const moved = (to) => message(`Moved to ${to}.`, "LockedIn will notify you then, and not before.", FLOWS.block);
			const running = (tip) => show(el("p", { class: "eyebrow small", text: "Study block · 25 min left" }), el("h4", { text: "Put your phone face down." }), tip ? el("p", { class: "small", text: tip }) : null, el("div", { class: "phone-box" }, el("b", { text: "First step: " }), "slide 48, one question"), el("div", { class: "phone-spacer" }),
				button("Open on my laptop", () => message("It's waiting on your laptop.", "Open LockedIn on your laptop: your answers are already there.", FLOWS.block), "btn primary"), button("End block", () => message("Block ended.", "Nothing is lost: the session waits on your laptop.", FLOWS.block)));
			const TIPS = { Desk: "At your desk. Phone face down, out of reach if you can.", Bed: "Phone across the room, if you can.", "Café": "Headphones on, phone face down." };
			let place = null;
			function start() {
				const chips = ["Library", "Desk", "Bed", "Café", "On the move"].map((p) => {
					const c = button(p, () => {
						place = place === p ? null : p;
						if (place === "On the move") return show(el("h4", { text: "On the move" }), el("p", { text: "Not a good moment for a full block. One question now, and the rest when you sit down?" }), el("div", { class: "phone-spacer" }),
							button("Answer one question now", () => question(0, "Question 1 of 3", null, () => [button("Move the rest", when, "btn primary")]), "btn primary"), button("Just move the block", when));
						start();
					}, "chip");
					c.setAttribute("aria-pressed", String(place === p));
					return c;
				});
				show(el("p", { class: "eyebrow small", text: "Study block" }), el("div", { class: "phone-box" }, el("b", { text: "Goal: " }), "Perceptrons, from Monday's lecture"), el("div", { class: "phone-box" }, el("b", { text: "First step: " }), "slide 48, one question"),
					el("p", { class: "small" }, el("b", { text: "Where are you? " }), el("span", { class: "quiet", text: "(optional)" })), el("div", { class: "row" }, ...chips), el("p", { class: "small quiet", text: "You tell us. We never track your location." }), el("div", { class: "phone-spacer" }),
					button("Take the first step", () => running(TIPS[place] ?? null), "btn primary"), button("Not now", when));
			}
			lock("14:00", "Tuesday 1 December", "LockedIn", "Tue 14:00 · your study block", "Perceptrons. First step: slide 48, one question.", start);
		},
		practise() {
			let done = 0;
			const next = () => question(done % QUESTIONS.length, `Practise · question ${done + 1} of 5`, null, () => { done++; return [done < 5 ? button("Another one", next, "btn primary") : null, button("Done for now", FLOWS.practise)]; });
			show(el("h4", { text: "Good afternoon" }), el("div", { class: "phone-box" }, el("b", { text: "Next: " }), "your study block, Tue 14:00"), el("div", { class: "phone-panel mod-tangerine" }, el("h4", { text: "Practise" }), el("p", { text: "Five questions, any time." }), button("Neural Computation", next, "opt")), el("div", { class: "phone-spacer" }), el("p", { class: "small quiet", text: "Your week, your blocks and settings are here too." }));
		},
	};
	function choose(name) {
		scenario = name;
		for (const b of $$("[data-phone]")) b.setAttribute("aria-pressed", String(b.dataset.phone === name));
		$("[data-phone-title]").textContent = ABOUT[name][0];
		$("[data-phone-about]").textContent = ABOUT[name][1];
		FLOWS[name]();
	}
	for (const b of $$("[data-phone]")) b.addEventListener("click", () => choose(b.dataset.phone));
	$("[data-phone-again]").addEventListener("click", () => choose(scenario));
	choose("lecture");
}
