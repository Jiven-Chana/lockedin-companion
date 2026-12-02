/**
 * Companion policy: every tunable number and every user-facing nudge string
 * in one place, each with the evidence it answers to. Change a knob here,
 * not inline in the rules, so design changes are one-line diffs with a
 * reviewable rationale.
 *
 * Nudge wording is verbatim from define/behaviour-change.md §5 and must
 * stay under 90 characters (Android and iOS truncate around there; R-4).
 */

import type { LearnScope, Profile, SessionBudget, SessionKind } from "./types.ts";

export const NUDGE_MAX_CHARS = 90;

/** Default session budgets per kind (Appendix B of the plan). */
export const SESSION_BUDGETS: Record<SessionKind, SessionBudget> = {
	"post-lecture": { questions: 5, minutes: 10 }, // N-1 wording; Q-4 (attention drifts within 20 min)
	block: { questions: 5, minutes: 10 },
	"missed-lecture": { questions: 6, minutes: 15, parts: 3 }, // N-3: three 5-minute pieces, 2 questions each
	retest: { questions: 3, minutes: 4 }, // N-2 wording
	"try-now": { questions: 3, minutes: 3 }, // J1: taste before setup
	practise: { questions: 5, minutes: 3 }, // V-40: a quick round across a module (PRACTISE_RULES)
	learn: { questions: 0, minutes: 50 }, // V-47: no question count; as long as a study block (LEARN_RULES)
};

/** "Keep going" adds this many questions (§6.7). */
export const KEEP_GOING_QUESTIONS = 3;

export const NUDGE_RULES = {
	/** R-1: hard cap; the student picks 1 (default) or 2. */
	maxPerDay: 2,
	/** N-1 fires this long after the lecture ends… */
	n1DelayMinutes: 5,
	/** …and by this long after, even if the session is still preparing (§6.3). */
	n1FireByMinutes: 15,
	/** N-1 needs this much free time after the lecture (behaviour-change §5). */
	n1MinGapMinutes: 45,
	/** "…just finished" stops being true: N-1 is not sent later than this after the end. */
	n1ValidMinutes: 60,
	/** N-2 needs a free gap with at least this much left. */
	n2MinGapMinutes: 30,
	/** N-2/N-3 may fire this long after their slot opens if not yet ready. */
	fireGraceMinutes: 10,
	/** N-3 pre-warms this long before the evening slot. */
	n3PrepareLeadMinutes: 10,
	/** N-3 only offers lectures missed within this many days. */
	n3LookbackDays: 7,
	/** N-3 fires at most once per this many days. */
	n3CooldownDays: 7,
	/** N-4: the earliest return is this long after the snooze… */
	snoozeMinDelayMinutes: 60,
	/** …in a free gap at least this long; otherwise the same time tomorrow. */
	snoozeMinGapMinutes: 15,
	/** A fired-but-untouched nudge stays on screen this long. */
	bannerTtlMinutes: 120,
	/** Pre-warmed sessions cost a pair of model turns each; cap them per day (§13 cost). */
	maxPrewarmPerDay: 3,
	/**
	 * Open decision 6 (§14): does a study-block start count toward the daily
	 * cap? Default no — the student scheduled it — until the group decides.
	 */
	blockCountsTowardCap: false,
} as const;

/** "Why now" on every nudge (R-7, F-114). Short, factual, never guilt. */
export const WHY_TEXT = {
	afterLecture: (module: string, until: string | null) => `after ${module}${until ? ` · you're free until ${until}` : ""}`,
	freeGap: (until: string | null) => (until ? `you're free until ${until}` : "you're free now"),
	evening: "your evening slot",
	snooze: "you asked me to come back",
	block: "your study block",
	sunday: "Sunday: planning next week",
} as const;

/** The 7-day schedule for the phone relay (F-112, F-114). */
export const SCHEDULE_RULES = {
	days: 7,
	/** Simulation step. Nudges land on this grid (N-1 at end + 5 lands exactly). */
	stepMinutes: 5,
} as const;

/** The phone hand-off (F-112, spec Appendix A). */
export const HANDOFF_COPY = {
	/** The laptop says how question 1 went on the phone (lo-fi task 1; AFF-H). */
	toast: (more: number, correct = true) => (correct ? `Question 1 answered on your phone ✓ ${more} more ready.` : `Question 1: not quite. It comes back in your next Practise. ${more} more ready.`),
	/** v2.1 (V-46): after "Keep going here", several questions were answered on the phone. */
	toastMany: (answered: number, more: number) => `${answered} questions answered on your phone. ${more} more ready.`,
	title: "From your phone",
	/** Today's card for a session that is waiting: which question it opens on. */
	ready: (question: number) => (question > 1 ? `Ready now · picks up at question ${question}` : "Ready now · question 1 is waiting"),
	/** The phone's "N more on your laptop": the post-lecture budget minus the phone's question. */
	more: () => SESSION_BUDGETS["post-lecture"].questions - 1,
	relayHolds: "Lecture names and times, your phone's questions and answers, your study block times. Never your location, slides, notes or AI key.",
} as const;

/**
 * Me → Phone on the laptop (v1.0.3): one panel with the QR code, three
 * steps, the 6-digit code, and a status line that changes by itself.
 */
export const PHONE_PAIR_COPY = {
	title: "Get questions on your phone",
	steps: ["Scan this with your phone's camera", "Add LockedIn to your Home Screen and open it", "Type this code into it:"],
	/** "482915" → "482 915": read aloud in two groups, as the phone shows it back. */
	code: (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`,
	noCode: "Can't reach the phone relay to get a code. Check your connection.",
	android: "On Android there is nothing to add or type: scan, then allow notifications.",
	cantScan: "Can't scan?",
	openAddress: (address: string) => `Open ${address} in your phone's browser instead.`,
	waiting: "Waiting for your phone…",
	opened: "Your phone opened it. Finish there.",
	paired: "✓ Paired. Questions reach your phone, even when this laptop is closed.",
	start: "Get questions on your phone",
	showAgain: "Pair a phone again",
} as const;

/**
 * The learning score on Progress (v1.1, V-34): points build up as you learn
 * and are never taken away for being wrong. Learning earns far more than
 * discipline. The one way the score dips is an idea left untouched too long.
 */
export const SCORE_RULES = {
	/** A right answer, by the question's difficulty (1 to 3). */
	rightAnswer: { 1: 10, 2: 15, 3: 20 } as Record<number, number>,
	/** Difficulty assumed for a question the teacher wrote (no bank difficulty). */
	defaultDifficulty: 2,
	/** The first right answer on an idea. */
	ideaSecured: 20,
	/** A right answer on an idea that was waiting in "to revisit". */
	cameBack: 25,
	/** Starting a study block you planned. */
	blockStarted: 5,
	/** An idea you secured and haven't got right again for this long is fading… */
	fadeAfterDays: 21,
	/** …and takes this much off the score while it is. One right answer brings it back. */
	fadePoints: 5,
	/** Term length for the steady-pace line when there is no timetable to read its end from. */
	termWeeksWithoutTimetable: 12,
	/** "Needs attention" compares modules over this many days (a week is too short for a module taught once a week). */
	attentionDays: 14,
	/** One answer counts for at most this much time (a tab left open is not study). */
	maxMinutesPerAnswer: 10,
} as const;

/** Progress: the wording of the score, its chart and "needs attention" (v1.1). Never "behind", never a deficit number. */
/** Today (v2.3 part D): what was done on the phone, as one quiet line. Counts and module names only; never how many were right (R-6). */
export const TODAY_COPY = {
	onPhone: (questions: number, modules: readonly string[]): string | null => {
		if (questions < 1) return null;
		const count = questions === 1 ? "1 question" : `${questions} questions`;
		const names = modules.length > 1 ? `${modules.slice(0, -1).join(", ")} and ${modules[modules.length - 1]}` : (modules[0] ?? "");
		return `On your phone today: ${count}${names ? `, ${names}` : ""}.`;
	},
} as const;

export const PROGRESS_COPY = {
	/** The week is one tap from Progress (v2.2; asked for in the look test). */
	seeWeek: "See your week",
	score: "Learning score",
	steadyPace: "Steady pace",
	steadyPaceHelp: "A straight line to securing every idea in your study packs by the end of term.",
	ranges: { week: "Week", month: "Month", term: "Term" },
	thisWeek: (points: number) => `${points >= 0 ? "+" : "−"}${Math.abs(points)} this week`,
	whereFrom: "Where it came from",
	attention: "Needs attention",
	nothingNeeds: "Nothing needs attention. Every module with material has had some of your time.",
	nothingOn: (module: string, days: number | null) => (days === null ? `Nothing on ${module} yet` : `Nothing on ${module} for ${days} ${days === 1 ? "day" : "days"}`),
	leastOn: (module: string) => `Least on ${module} in the last two weeks`,
	questionsOn: (n: number, unit: string) => `${n} questions on ${unit}`,
	fading: (n: number, module: string) => `${n} ${n === 1 ? "idea" : "ideas"} fading in ${module}`,
	getBack: (n: number) => (n === 1 ? "Get it back" : "Get them back"),
	noMaterial: (modules: readonly string[]) => `No slides or notes yet for ${modules.length > 1 ? `${modules.slice(0, -1).join(", ")} and ${modules.at(-1)}` : modules[0]}`,
	addMaterial: "Add material",
	milestones: "Milestones",
	earned: (n: number, of: number) => `${n} of ${of}`,
	/** Progress on one screen (v3.0.1): Milestones and "To revisit" say the short version and open the rest in a panel. */
	latest: "Latest",
	next: "Next",
	allEarned: "Every milestone earned.",
	/**
	 * The milestone path (v4.2, V-120): the same milestones as stops along a route. It says what is next and how
	 * far, never what is missing. No points, levels or streaks, and nothing can be lost (T20, R-6, V-35).
	 */
	wholePath: "See the whole path",
	toGo: (n: number) => (n === 1 ? "1 more idea to go" : `${n} more ideas to go`),
	pathLabel: (earned: number, total: number, next: string | null) => `Milestones: ${earned} of ${total} reached.${next ? ` Next: ${next}.` : ""}`,
	pathStop: { earned: "Reached", next: "Next", ahead: "Ahead" },
	toRevisit: "To revisit",
	seeIdeas: "See them",
	closePanel: "Close",
} as const;

/**
 * Milestones (v1.1, V-35): earned from real history, dated, kept for good.
 * None needs an unbroken chain: "three full weeks" is any three. `how` is
 * what the student reads on one not earned yet.
 */
export const MILESTONES = [
	{ id: "first-idea", group: "learning", title: "First idea secured", how: "Get a question right on an idea for the first time." },
	{ id: "ideas-10", group: "learning", title: "10 ideas secured", how: "Secure 10 ideas across your course." },
	{ id: "ideas-25", group: "learning", title: "25 ideas secured", how: "Secure 25 ideas across your course." },
	{ id: "ideas-50", group: "learning", title: "50 ideas secured", how: "Secure 50 ideas across your course." },
	{ id: "unit-secured", group: "learning", title: "A whole unit secured", how: "Secure every idea in one unit's study pack." },
	{ id: "came-back", group: "learning", title: "Came back", how: "Get an idea right after it went to “to revisit”." },
	{ id: "comebacks-10", group: "learning", title: "10 comebacks", how: "Get 10 ideas back from “to revisit”." },
	{ id: "first-block", group: "discipline", title: "First study block kept", how: "Start a study block you planned." },
	{ id: "full-week", group: "discipline", title: "A full week kept", how: "Start every study block you accepted in one week." },
	{ id: "full-weeks-3", group: "discipline", title: "Three full weeks kept", how: "Keep three full weeks. Any three: they needn't be in a row." },
	{ id: "first-checkin", group: "discipline", title: "First Sunday check-in", how: "Answer the Sunday check-in." },
	{ id: "first-phone", group: "discipline", title: "First question on your phone", how: "Answer a question from a notification." },
	{ id: "two-modules", group: "rounded", title: "Two modules in one week", how: "Earn points in two modules in the same week." },
	{ id: "all-modules", group: "rounded", title: "Every module in one week", how: "Earn points in every module you have material for, in the same week." },
	{ id: "all-material", group: "rounded", title: "Material for every module", how: "Add slides or notes for every one of your modules." },
] as const;

export type MilestoneId = (typeof MILESTONES)[number]["id"];
export const MILESTONE_GROUPS = { learning: "Learning", discipline: "Discipline", rounded: "Well-rounded" } as const;

/** The Week timetable (v1.1, V-37): why a study block can't go where it was dropped. */
export const PLACEMENT_COPY = {
	lecture: "That overlaps a lecture or class.",
	commitment: "That overlaps something in your routine.",
	block: "Another study block is already there.",
	quiet: "That's in your quiet hours.",
	"past-midnight": "A study block has to end the same day.",
	freeStudy: "Free study",
	/** Dragging snaps to this many minutes. */
	snapMinutes: 15,
} as const;

/** Me → Phone: "Send a test question to my phone" (v1.0.4), so a student can see their phone works without waiting for a lecture. */
export const PHONE_TEST_COPY = {
	button: "Send a test question to my phone",
	/** The notification's title. Not "… just finished": nothing has. */
	title: "A test question from LockedIn",
	sent: "Sent. It arrives within a minute. Lock your phone to see it arrive.",
	nothing: "There's no question to send yet: a test question comes from your own study packs. Add your slides or notes in the Library first.",
} as const;

/** Spacing for retests: due 1 day later, then 3, then 7 (§6.8). */
export const MISS_SPACING_DAYS = [1, 3, 7] as const;
/** A correct answer at or above this confidence in a retest makes a miss solid. */
export const SOLID_CONFIDENCE = 70;
/** A correct answer at or below this confidence is a fragile, lucky answer (AE2-6). */
export const LOW_CONFIDENCE = 30;

/** Study blocks (§7.7). */
/** How sure you are, as four taps (lo-fi v8; design log 23 Nov). The values are the engine's own confidence stops. */
export const CONFIDENCE_TAPS = [
	{ label: "Guess", value: 0 },
	{ label: "Unsure", value: 30 },
	{ label: "Fairly sure", value: 70 },
	{ label: "Certain", value: 100 },
] as const;

/**
 * Gaps by idea (V-39, V-43). An idea leaves the list after `rightAnswers`
 * right answers on different questions, on different days, each at
 * `sureConfidence` or above ("Fairly sure" or "Certain"). `newQuestions` is how
 * many the AI writes for "Practise this idea".
 */
export const GAP_RULES = { rightAnswers: 2, sureConfidence: 70, newQuestions: 5, minUsable: 3 } as const;

/** Gaps by idea, in words. Nothing is dated or called overdue (R-6): a gap is something ready to grow (V-49). */
export const GAP_COPY = {
	title: "Ideas to revisit",
	empty: "Nothing to revisit. Anything you get wrong, or right but unsure, shows up here by idea.",
	ideas: (n: number) => `${n} ${n === 1 ? "idea" : "ideas"}`,
	missed: (n: number) => `${n} missed`,
	/** How far an idea is towards leaving the list (V-43). */
	progress: (right: number, needed: number) => (right === 0 ? `Leaves this list after ${needed} right answers, on different days, when you're fairly sure or certain.` : `${right} of ${needed} right answers towards leaving this list. One more, on another day.`),
	practise: "Practise this idea",
	/** While the AI writes questions around the gap (AFF-H: say what is happening during a wait). */
	writing: (n: number) => `Writing ${n} new questions on this…`,
	/** Every question from a study pack is written by the AI from the student's slides, and says so (X-9). */
	writtenByAi: (slide: number | null) => (slide ? `Written by AI from slide ${slide}` : "Written by AI from your slides"),
	youChose: "You chose",
	dontKnow: "You said you didn't know",
	unsure: "Right, but you weren't sure",
	answer: "Answer",
	wholeUnit: (unit: string) => `${unit} (in general)`,
	noQuestions: "No more questions on this idea for now.",
} as const;

/**
 * Practise (V-40): a round's size, and how much of it may go to repair.
 * `gapShare` keeps a round mixed: at most this share goes to ideas with a gap
 * or fading while other ideas are available.
 */
export const PRACTISE_RULES = { questions: 5, minutes: 3, more: 3, gapShare: 0.6 } as const;

/** Practise, in words (V-50: on screen the mode is "Practise"). */
export const PRACTISE_COPY = {
	mode: "Practise",
	learnMode: "Learn",
	button: "Practise this module",
	thisButton: "Practise this",
	noQuestions: "No questions for this module yet. Add its slides or notes and they'll be written for you.",
	noMore: "That's every question this module has for now.",
} as const;

/** A session you left is offered again on Today for this long (R-5). */
/**
 * Learn (V-47, V-54): the tutor teaching, loose on top of the probe, learn,
 * predict, check loop. The opening questions are sized to what the student
 * asked for (the plan's section 3: a week up to 4, a lecture up to 2, one
 * section 1); a sitting is as long as a study block and never ends by itself.
 */
export const LEARN_RULES = {
	/** The opening check, when the student asks for one (v3.1): a few short questions, about two minutes. */
	probe: { week: 4, lecture: 4, section: 2 } as Record<LearnScope, number>,
	/** "Where you are": at most this many blocks. */
	whereMax: 6,
	/** A plan step and a checked idea are the same idea when they share this share of their words (v3.1.1). */
	sameIdea: 0.5,
	/** "Ideas to revisit" named in a suggested goal before "and n more". */
	revisitNamed: 3,
	/** The plan is sized to the time: about one idea per this many minutes, and never fewer or more than these. */
	minutesPerIdea: 10,
	minIdeas: 2,
	maxIdeas: 8,
	/** A sitting started outside a block lasts the student's usual block length; this when they have none set. */
	defaultMinutes: 50,
	/** Slides sent in the opening message, in estimated tokens. The tutor reads the rest from the file as the plan reaches it. */
	slideTokenBudget: 8_000,
	/** The module's other units a session is told about (v3.1), and how many of each one's ideas are named. About 60 tokens a unit. */
	reachUnits: 16,
	reachIdeas: 6,
	/** A typed goal: how many matching topics the start sheet offers. */
	suggestions: 3,
	/** A typed goal is at most this long. */
	goalMax: 500,
	/** What the student types to the tutor is at most this long. */
	sayMax: 2_000,
	/** Nothing running and the tutor's turn still not started after this long: the student can carry on themselves. */
	stalledMs: 20_000,
} as const;

/**
 * A file attached to a Learn session (v3.1): a problem sheet, a worked solution, a photo of working.
 * AI usage is the constraint: text is sent as text, and only a page with no text, or a picture, goes as a picture.
 */
export const ATTACH_RULES = {
	maxPerSession: 5,
	maxFileBytes: 25 * 1024 * 1024,
	maxImageBytes: 8 * 1024 * 1024,
	/** All the attached text sent with one message, in estimated tokens (~4 characters each), shared between the files. */
	textTokenBudget: 6_000,
	/** Pages of a PDF with no text that are sent as pictures. */
	pageImages: 3,
	accept: ".pdf,.md,.markdown,.txt,.html,.htm,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/markdown,text/html,image/png,image/jpeg,image/webp",
} as const;

export const ATTACH_COPY = {
	button: "Attach",
	hint: "A problem sheet, a worked solution or a photo of your working. It stays with this session.",
	wrongKind: (name: string) => `${name}: attach a PDF, text, a web page or a picture (PNG, JPG or WebP)`,
	tooBig: (name: string) => `${name} is too big to attach`,
	tooMany: "A session takes up to 5 files.",
	/** After `tooMany`, how many of the files chosen were left out (v4.2.1). They are not sent at all. */
	leftOut: (n: number) => `${n} ${n === 1 ? "was" : "were"} not added.`,
	busy: "Your tutor is writing. Send the file when it stops.",
	noPictures: "Your AI can't read pictures. Attach a PDF or text instead.",
	remove: "Remove",
	cut: "(cut here: the file is longer)",
	noTextPage: "(no text on this page: see its picture)",
	/** What is sent for the student when they attach something and type nothing. */
	sentWith: (names: readonly string[]) => `I've attached ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]}.`,
} as const;

/** What LockedIn sends the tutor on the student's behalf. The tutor's instructions (companion/seed/prompts) name these exact lines. */
export const LEARN_SAYS = {
	skipProbe: "Skip, just teach me.",
	planOk: "Looks good.",
	carryOn: "Carry on.",
	/** Sent for the student when a written check came back with no mark (v3.1): the tutor's reply was empty, or had no verdict line. */
	markIt: "Mark my answer.",
	/** The student corrects a block of "Where you are" (v3.1). `learnWhere` reads these back. */
	correct: (title: string, level: "solid" | "shaky" | "notyet") => `Correction: "${title}" is ${level === "notyet" ? "not yet" : level} for me. Plan from that.`,
} as const;

/** Pictures that build up (v3.2): how much of the AI's step and gap lines is kept. */
export const PICTURE_RULES = {
	/** One step is not a build-up. */
	minSteps: 2,
	maxSteps: 8,
	titleMax: 60,
	sayMax: 300,
	/** A note on a block ("held still"): a few words. */
	noteMax: 24,
	askMax: 200,
	whyMax: 200,
	optionsMin: 2,
	optionsMax: 4,
	/** Enlarged, a picture may be drawn up to this many times its size, within the window. */
	grow: 1.6,
	/** A picture's blocks hold one label of up to two lines, so they are smaller and closer than a concept map's: five rows, with the sentence and the buttons beside them, fit a 13-inch window. */
	size: { w: 184, h: 64, slot: 24, gapX: 26, gapY: 34 },
	/** Enlarged, the room the window's edge and the picture's header need, in px. The rest of the height is the picture's. */
	largeChrome: 170,
} as const;

/** The words on a picture that builds up (v3.2). A guess is never marked, and never red. */
export const PICTURE_COPY = {
	/** One of his four words (V-113): the gap is a prediction. */
	gapHead: "Predict",
	gapNote: "Before it builds up · nothing is marked",
	showMe: "Show me instead",
	yes: "Yes.",
	no: "Not this one.",
	itIs: (label: string) => `It is “${label}”.`,
	build: "Build it up",
	seeIt: "See the picture",
	back: "Back",
	next: "Next",
	done: "Done",
	again: "From the start",
	all: "Show it all",
	bySteps: "Step by step",
	stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
	whole: "The whole picture",
	enlarge: "Enlarge",
	close: "Close",
	label: "A picture that builds up",
} as const;

export const LEARN_COPY = {
	/** The first step of every Learn session (v3.1): plain screen, no AI until it is answered. */
	intent: {
		title: "What do you want from this session?",
		placeholder: "Say it your way, e.g. I want to solve problems on GANs from weeks 7 to 9",
		unsure: "Not sure? Pick one:",
		check: "Check what I know first",
		checkNote: "A few short questions, about 2 minutes. Nothing is marked.",
		skip: "Skip, start teaching",
		attach: "Attach a problem sheet or worked solution",
		unit: (title: string) => ({ label: `This unit: ${title}`, goal: `Teach me ${title}.` }),
		stopped: (idea: string, unit: string) => ({ label: `Pick up: ${idea}`, goal: idea === unit ? `Carry on with ${unit}.` : `Carry on from ${idea} in ${unit}.` }),
		week: (title: string) => ({ label: `This week: ${title}`, goal: `Teach me this week's unit, ${title}.` }),
		revisit: (n: number, named: string) => ({ label: `${n} ${n === 1 ? "idea" : "ideas"} to revisit`, goal: `Go back over what I got wrong: ${named}.` }),
		sheet: { label: "Work through a sheet", goal: "I'll attach a problem sheet or a worked solution: walk me through it, then set me one like it to try myself." },
	},
	/**
	 * The stages of a Learn session, named on screen (v3.1.1). The loop is Probe, Predict, Learn, Check, in those
	 * words (v4.0, V-113): v3.1.1 had written "Find your level" and "Guess" for the first two. "Plan" sits between
	 * Probe and the loop for each idea. The keys keep their older names; only what the screen says changed.
	 */
	stages: { level: "Probe", plan: "Plan", guess: "Predict", learn: "Learn", check: "Check" },
	stageNote: {
		level: "A few short questions · nothing is marked",
		plan: "What we'll cover, from where you are",
		guess: "Before you are taught · nothing is marked",
		learn: "Read it through, ask anything",
		check: "In your own words · your tutor marks this",
		checkPick: "Pick an answer · it counts",
	},
	stageIdeas: (n: number) => (n > 0 ? `Ideas 1 to ${n}` : "Ideas"),
	/** One plan (v3.1.1): what the check found is on each step. */
	have: (ideas: readonly string[]) => `You already have: ${ideas.join(", ")}`,
	alsoChecked: "Also from your check:",
	/** A written check marked by the tutor (v3.1). Never red, never a score. */
	verdict: { right: "Right", partly: "Partly there", notyet: "Not yet" },
	marking: "Your tutor is reading it…",
	yourAnswer: "What you wrote",
	fullAnswer: "A full answer",
	/** The check's result (v3.1): each idea the goal needs, as a block the student can correct. */
	where: {
		title: "Where you are",
		note: "From what you said. Change any that are wrong, and the plan follows.",
		skipped: "You skipped the check, so the plan starts from what you asked for.",
		levels: { solid: "Solid", shaky: "Shaky", notyet: "Not yet", unchecked: "Not checked" },
		change: "Change",
	},
	button: "Learn this",
	moduleButton: "Learn",
	ideaButton: "Learn this idea",
	/** The label on a question that is never marked (LIT-26, LIT-30; AE2-9: opening questions read as a test). */
	guess: "Have a guess · nothing is marked",
	check: "Check",
	yourTurn: "In your own words",
	skipProbe: "Skip, just teach me",
	planOk: "Looks good",
	carryOn: "Carry on",
	finish: "Finish",
	say: "Ask or say something…",
	saySpeak: "Ask or say something… (or press Speak)",
	sent: "Sent. Your tutor picks it up at its next pause.",
	you: "You",
	planTitle: "The plan for this session",
	planTab: "Plan",
	slideTab: "Slide",
	earlier: (n: number) => `Earlier in this session (${n})`,
	/** The line under the title: where you are and what is next (INT-02-c). */
	/** The bar of a Learn session (v3.0.1): which step of the plan you are on. */
	stepOf: (index: number, total: number) => `Step ${index} of ${total}`,
	position: (index: number, total: number, title: string, next?: string) => `Idea ${index} of ${total} · ${title}${next ? ` → next: ${next}` : ""}`,
	before: (total: number) => `${total} ${total === 1 ? "idea" : "ideas"} on the plan`,
	finding: "Finding where to start",
	minutesLeft: (n: number) => `${n} min`,
	timeUp: (minutes: number) => `That's your ${minutes} minutes. Stop here or keep going.`,
	goal: (minutes: number) => `About ${minutes} minutes · stop any time, it is saved with its plan`,
	reading: (module: string) => `Reading your ${module} slides…`,
	writing: "Your tutor is writing…",
	making: { visual: "Drawing this for you, about a minute. Carry on.", demo: "Building something you can try, about a minute. Carry on.", research: "Looking this up. Carry on." },
	failed: { visual: "The picture didn't work this time.", demo: "The demo didn't work this time.", research: "The look-up didn't come back." },
	madeBy: "Made by your AI tutor",
	/** A picture asked for beside a question (v4.1, V-116) is drawn in the lesson, where there is room; the question card says so. */
	asidePicture: "The picture is in the lesson.",
	youAsked: "You asked",
	sources: "Sources",
	guessed: "Your guess",
	guessAnswer: "The answer",
	covered: (ideas: readonly string[]) => (ideas.length ? `You covered: ${ideas.join(", ")}.` : "You made a start."),
	doneTitle: (title: string) => `Done: ${title}.`,
	savedAt: (at: { index: number; total: number; title: string } | undefined) => (at && at.index > 0 ? `Saved at ${at.title}, idea ${at.index} of ${at.total}. Pick up any time. Nothing is marked missed.` : "Saved where you stopped. Pick up any time. Nothing is marked missed."),
	pickUp: "Pick up where you stopped",
	/** A study block's two buttons (step 5): the suggested mode with its reason, and the other one, smaller. */
	blockWhy: { unfinished: "pick up where you stopped", "not-yet": "you haven't yet", learned: "you've learned it", "no-ai": "your AI isn't connected" },
	blockMode: (study: "learn" | "practise", why: "unfinished" | "not-yet" | "learned" | "no-ai") => `${study === "learn" ? "Learn this" : "Practise this"} · ${LEARN_COPY.blockWhy[why]}`,
	instead: (study: "learn" | "practise") => (study === "learn" ? "Learn instead" : "Practise instead"),
	notConnected: "Learn needs your AI connected. Practise works without it.",
	connect: "Connect",
	/** The module's start sheet (AFF-K: one small step; INT-02-b: no menu of choices). */
	sheetTitle: (module: string) => `Learn · ${module}`,
	start: (title: string) => `Start: ${title}`,
	nextInCourse: (minutes: number) => `next in your course · about ${minutes} min`,
	stoppedIn: (lecture: string, at: { index: number; total: number } | null) => (at && at.index > 0 ? `${lecture} · idea ${at.index} of ${at.total}` : lecture),
	orSay: "or say what you want to cover",
	sayPlaceholder: "e.g. mixed strategies, I've seen it but can't do the maths",
	thisWeek: (n: number) => `This week (${n} ${n === 1 ? "lecture" : "lectures"})`,
	allLectures: "All lectures",
	noMatch: (module: string) => `Nothing in your ${module} material matches that yet. Pick a lecture:`,
	nothingToLearn: "No slides or notes for this module yet. Add them in the Library and Learn opens up.",
	nothingThisWeek: "No lectures with slides for this week yet.",
	weekTitle: (week: number, lectures: number) => `Week ${week} · ${lectures} lectures`,
} as const;

/**
 * What LockedIn knows about you (V-52, V-53). The first-time card is one
 * card, once per module (AE2-P14: a short questionnaire felt like sixty
 * questions). The notes are short enough to hand the tutor every session.
 */
export const NOTE_RULES = {
	howWords: 120,
	whereWords: 250,
	moreMax: 300,
	/** "Where you are" is rewritten on the cheap model, so the tutor's own turn stays fast. */
	slot: "cheap",
} as const;

/** The first-time card's rows. Each choice is said to the tutor in the words on the right. */
export const HOW_ROWS = [
	{ key: "start", label: "Start with", options: [{ value: "examples", label: "Examples", says: "Start each idea with a worked example." }, { value: "questions", label: "Questions", says: "Start each idea with a question for me to try." }, { value: "explanations", label: "Explanations", says: "Explain each idea first, then ask." }] },
	{ key: "steps", label: "Steps", options: [{ value: "small", label: "Small steps", says: "Small steps." }, { value: "big", label: "Bigger jumps", says: "Bigger jumps: don't spell out what I can see." }] },
	{ key: "check", label: "Check me", options: [{ value: "often", label: "Often", says: "Check me often." }, { value: "end", label: "Only at the end of an idea", says: "Check me only at the end of an idea." }] },
] as const;

export const NOTE_COPY = {
	askTitle: (module: string) => `How do you like to learn ${module}?`,
	askOnce: "Asked once. You can change it later.",
	more: "Anything else? Type or say it…",
	same: "Same as my other modules",
	skip: "Skip",
	start: "Start",
	link: "What LockedIn knows",
	title: (module: string) => `What LockedIn knows about you in ${module}`,
	how: "How you learn it",
	where: "Where you are",
	last: "Last session",
	noHow: "Nothing yet. Your tutor uses its usual way: a guess, the explanation, then a check.",
	noWhere: "Nothing yet. It is written after your first Learn session in this module.",
	noLast: "No Learn session in this module yet.",
	stoppedAt: (index: number, total: number, title: string, lecture: string) => (index > 0 ? `${lecture}: stopped at idea ${index} of ${total}, ${title}.` : `${lecture}: stopped before the first idea.`),
	finishedAt: (lecture: string) => `${lecture}: finished.`,
	updated: (when: string) => `updated ${when}`,
	byYou: "edited by you",
	edit: "Edit",
	save: "Save",
	cancel: "Cancel",
	readBy: "Your tutor reads these at the start of every session. \"Delete all my data\" in Me removes them.",
	tooLong: (words: number) => `Keep it under ${words} words.`,
} as const;

export const RESUME_RULES = { offerDays: 7, minutesPerQuestion: 2 } as const;

export const BLOCK_RULES = {
	maxBlocks: 2,
	minMinutes: 10,
	maxMinutes: 120,
	defaultMinutes: 25,
	/** Pomodoro: apps reopen for breakMinutes after every focusMinutes. */
	focusMinutes: 25,
	breakMinutes: 5,
	/** "Firm" lock lets the student through for this long after they say why. */
	overrideMinutes: 2,
} as const;

/** Study packs (F-105). Slots per stage: open decision O-13, built with the spec's proposed default. */
export const PACK_RULES = {
	/** A question stands on its own (v3.1), so it has room to state the numbers or the case it needs. It was 90, to fit a notification: the phone now prefers the short ones (PHONE_RULES.notifyStemMax). */
	stemMax: 200,
	explanationMax: 200,
	/** The right answer gives itself away when it is this many times, and this many characters, longer than the longest wrong one. */
	giveaway: { ratio: 1.8, chars: 20 },
	/** Two stems sharing this share of their words are the same question. */
	duplicateOverlap: 0.8,
	/** The second check has no slides: when acting on its disagreements would leave fewer questions than this, they are not acted on. */
	coldFloor: 8,
	explainerWords: 120,
	bankMin: 12,
	bankMax: 20,
	maxNodes: 10,
	/** Explainers per pack: one per map node, at most this many. */
	maxExplainers: 8,
	/** Which of the student's model slots writes each stage (O-13). */
	slots: { map: "strong", explainers: "strong", bank: "cheap", check: "cheap" } as const,
	/** Slides text sent to the model, in estimated tokens (~4 characters each). */
	slideTokenBudget: 12_000,
	/** A failed stage is tried again after each of these waits (V-23). */
	retryDelaysMs: [10_000, 30_000, 90_000],
	/** While the AI connection is down, look again this often. Waiting doesn't use up a try. */
	connectionCheckMs: 30_000,
} as const;

/** What the lecture page says about a study pack that isn't being written right now (v1.0 T-4, T-5). */
export const PACK_COPY = {
	/** "Rewrite questions" on a module (v3.1): only on request, because it uses the student's AI. */
	rewrite: {
		button: "Rewrite questions",
		confirm: (units: number) => `Write new questions for ${units} ${units === 1 ? "unit" : "units"}? This uses your AI, and takes a few minutes.`,
		yes: "Rewrite them",
		no: "Keep these",
		started: (units: number) => `Writing new questions for ${units} ${units === 1 ? "unit" : "units"}. The ones you have stay until the new ones are ready.`,
		none: "This module has no questions to rewrite yet.",
	},
	queued: "Waiting its turn.",
	retrying: (seconds: number) => `Your AI was busy. Trying again in ${seconds} seconds.`,
	waitingForConnection: "Waiting for your AI connection.",
	failed: (tries: number) => `Your AI didn't answer after ${tries} tries.`,
	tooShort: "There's too little here to study from. Add more material.",
	noMaterial: "This unit has no slides or notes yet.",
	tryAgain: "Try again",
} as const;

/**
 * The weekly plan (F-110, V-5) and the pacing rule (spec §5.5, V-18).
 * Defaults chosen in the build (DECISIONS.md V-18), open to the group.
 */
export const PLAN_RULES = {
	defaultBlockMinutes: 50,
	minBlockMinutes: 25,
	maxBlockMinutes: 90,
	maxBlocksPerDay: 2,
	maxBlocksPerWeek: 10,
	/** Gap kept free either side of a lecture, event or commitment. */
	bufferMinutes: 10,
	/** Block starts are rounded to this many minutes. */
	slotStepMinutes: 15,
	/** Energy windows, local times. */
	energy: { morning: ["08:00", "12:00"], afternoon: ["12:00", "17:00"], evening: ["17:00", "22:00"] } as const,
	/** Pacing: catch-up on older weak units gets at most this share of the week's blocks… */
	gapShare: 1 / 3,
	/** …and only units at most this many weeks behind the current week. */
	maxGapWeeksBack: 6,
	/** "Keep up" covers the current week and this many before it. */
	keepUpWeeksBack: 1,
	/** Moving a block from the phone (v2.1): "later today" is at least this long from now, the evening starts at this time, and "tomorrow" means before this time when it can. */
	moveLaterMinutes: 90,
	moveEveningFrom: "18:00",
	moveMorningUntil: "12:00",
	/** "Next free gap" looks this many days ahead. */
	moveDays: 7,
} as const;

export const DEFAULT_PLAN: NonNullable<Profile["plan"]> = {
	weeklyTargetMinutes: null,
	blockMinutes: 50,
	sundayTime: "19:00",
	focusScreen: false,
};

/**
 * A module's share of the week (V-63): when the planner shares blocks out,
 * modules take turns. A module takes `turns` units each time its turn comes,
 * and its turn comes every `every` rounds (Less sits out the first round).
 */
export const SHARE_RULES = {
	more: { turns: 2, every: 1 },
	normal: { turns: 1, every: 1 },
	less: { turns: 1, every: 2 },
} as const;
export const SHARE_COPY = { label: "Share of your week", less: "Less", normal: "Normal", more: "More" } as const;

/** The first run (v2.0 step 7, V-45): five steps, every one but sign-in can wait. */
export const SETUP_RULES = {
	steps: 5,
	/** "Study time each week" starts here and moves in these steps (V-63). */
	defaultTargetMinutes: 5 * 60,
	targetStepMinutes: 30,
	maxModules: 20,
	moduleNameMax: 80,
	unitTitleMax: 120,
	/** How often the slides step asks whether the chapters are prepared. */
	pollMs: 4000,
} as const;

export const SETUP_COPY = {
	stepOf: (step: number, of: number) => `Step ${step} of ${of}`,
	later: "Later",
	next: "Next",
	back: "Back",
	signIn: {
		title: "Sign in with ChatGPT",
		lead: "LockedIn teaches with your own ChatGPT account. Nothing else is needed to start.",
		button: "Sign in with ChatGPT",
		waiting: "Finish signing in on the ChatGPT page, then come back here.",
		other: "Use another AI account",
		choosing: "Choosing your models…",
		connected: "Connected ✓",
		/** ChatGPT's own switch: without it no session can start, so setup asks for it in one tap and never sets it by itself. */
		background: "LockedIn prepares your slides and questions while you do other things. ChatGPT needs your OK for that.",
		allow: "Allow",
	},
	timetable: {
		title: "Your timetable",
		lead: "Paste your timetable link and your modules appear. LockedIn sends you a question after a lecture, never during one.",
		label: "Timetable link",
		placeholder: "https://… or webcal://…",
		reading: "Reading your timetable…",
		found: (events: number) => `Found in ${events} calendar events. Untick anything that isn't a module.`,
		none: "No modules found in that calendar. Add yours below.",
		failed: "Couldn't read that calendar. Check the link.",
		file: "Use a calendar file instead",
		useLink: "Use a link instead",
		connected: "Your timetable is connected.",
		add: "Add a module",
		addPlaceholder: "Module name",
		addButton: "Add",
		yours: "Your modules",
	},
	slides: {
		title: "Your slides and notes",
		lead: "Drop them in. LockedIn prepares them while you finish setting up.",
		drop: "Drop files here, or click to choose",
		formats: "PDF, Markdown, text or a web page (.html)",
		reading: "Reading…",
		found: (units: number) => `${units} ${units === 1 ? "chapter" : "chapters"} found`,
		preparing: "preparing",
		ready: "ready",
		skipped: (n: number) => `${n} had too little text to study from and ${n === 1 ? "was" : "were"} left out.`,
		change: "Change",
		done: "Done",
		remove: "Remove",
		noModules: "Add a module to put your slides in.",
		failed: "Couldn't read those files.",
	},
	week: {
		title: "Your week",
		energy: "When do you have energy?",
		energies: { morning: "Morning", afternoon: "Afternoon", evening: "Evening" },
		target: "Study time each week",
		hours: (minutes: number) => {
			const h = Math.floor(minutes / 60);
			const m = minutes % 60;
			if (!m) return `${h} ${h === 1 ? "hour" : "hours"}`;
			return h ? `${h} h ${m} min` : `${m} min`;
		},
		fewer: "Less study time",
		more: "More study time",
		blocks: "Your blocks",
		freeStudy: "Free study",
		looksGood: "Looks good",
		nextWeek: "This week is nearly over, so these are for next week.",
	},
	phone: {
		title: "Your phone",
		lead: "Get one question on your phone after each lecture.",
		finish: "Finish",
	},
	/** The last screen (v4.0, V-107): three equal choices, and nothing starts until one is made. */
	end: {
		title: "You're set up.",
		ask: "What would you like to do first?",
		learn: (title: string) => `Learn: ${title}`,
		/** Which unit is meant: its module and its weeks. */
		where: (module: string, weeks: string) => `${module} · ${weeks}`,
		why: { "this-week": "Suggested: it is this week's.", earliest: "Suggested: it is the earliest you have." },
		other: "Pick something else",
		otherLead: "Any unit you have slides for.",
		later: "Not now",
		laterLead: "Go to Today.",
		pick: "Which one would you like to start with?",
		starting: "Starting…",
		failed: "Couldn't start that. You can start it from Today.",
		noSlides: "Add your slides and LockedIn will teach from them.",
		addSlides: "Add your slides",
		today: "Go to Today",
	},
	/** What is read, and what never is (R-7, Q-10): closed until asked for. */
	reads: {
		label: "What LockedIn reads",
		lines: [
			"Event times and titles, to find your modules, lectures and free time.",
			"Your slides and notes, to teach from them and write your questions.",
			"Never your location, contacts or anything else on your laptop.",
			"Nothing leaves this laptop except what the tutor needs, sent to the AI you connect.",
		],
	},
	already: "You're already set up.",
	moduleExists: (name: string) => `You already have a module called ${name}.`,
	moduleName: "A module needs a name (up to 80 characters).",
	tooManyModules: "That's the most modules LockedIn can hold.",
	nothingToStudy: "Those files had too little text to study from.",
} as const;

/** The study block on the phone (v2.1 part B; lo-fi task 2). The phone shows these lines as they are sent. */
export const PHONE_BLOCK_COPY = {
	goalPractise: (questions: number, minutes: number) => `${questions} questions, about ${minutes} min`,
	goalLearn: (unit: string, minutes: number) => `Learn ${unit}, ${minutes} min`,
	firstStep: (slide: number | null) => (slide ? `open slide ${slide}, answer one question` : "answer one question"),
	firstStepLearn: (unit: string) => `open ${unit} on your laptop`,
	onLaptop: (unit: string, slide: number | null) => (slide ? `open ${unit} at slide ${slide} on your laptop and answer one question.` : `open ${unit} on your laptop and answer one question.`),
	onLaptopLearn: (unit: string) => `open ${unit} on your laptop.`,
	/** On the laptop, once "Open on my laptop" is tapped. */
	open: (unit: string, slide: number | null, goal: string) => `Your study block is open. ${unit}${slide ? ` from slide ${slide}` : ""}. ${goal}.`,
} as const;

/** "Plan my week with me" (F-109, J8): about 6 turns, short turns, on a fast slot. */
export const SETUP_CHAT_RULES = { maxTurns: 6, maxWords: 60, slot: "cheap" } as const;

/** Sunday check-in (F-111, V-5): the target moves in these steps, within these bounds. */
export const CHECKIN_RULES = { stepMinutes: 30, minTargetMinutes: 30 } as const;

/** Wording for the plan and the check-in (spec Appendix A, draft, group to confirm). Never "missed", "overdue", "behind". */
export const PLAN_COPY = {
	/** Starting a block (V-44). */
	start: "Start",
	startedNote: "Started ✓",
	notToday: "A block starts on its own day. Move it to today to start it now.",
	/** The block's tiny first step (S-67): the slide its first question comes from. */
	firstStep: (slide: number | null) => (slide ? `First step: slide ${slide}, one question` : "First step: one question"),
	hours: (minutes: number) => {
		const h = Math.floor(minutes / 60);
		const m = minutes % 60;
		return h && m ? `${h} h ${m}` : h ? `${h} h` : `${m} min`;
	},
	/** Setup's week step, when the total is more than the week can hold. Autofill on Week has its own words (v4.2). */
	weekTooFull: (minutes: number) => `Your week only has room for ${PLAN_COPY.hours(minutes)}. I've planned that.`,
	/** The one button that opens the conversation (v4.2, V-121). */
	planMyWeek: "Plan my week",
	/**
	 * The instant planner (v4.2, V-121): it fills free time with suggested blocks, and always says what it did.
	 * "From last week" is not in its name: it prefers the times kept last week, and does not copy the week.
	 */
	autofill: {
		button: "Autofill my week",
		nextWeek: "Autofill next week",
		added: (n: number, minutes: number, anchored: boolean) =>
			`Added ${n} suggested ${n === 1 ? "block" : "blocks"} (${PLAN_COPY.hours(minutes)})${anchored ? ", at the times you kept last week where I could" : " in your free time"}. ${n === 1 ? "It is dashed until you keep it." : "They are dashed until you keep them."}`,
		already: (target: number) => `Your week already has your ${PLAN_COPY.hours(target)}. Nothing to add.`,
		little: (minutes: number, n: number, thisWeek: boolean) =>
			`Only ${PLAN_COPY.hours(minutes)} of free time is left ${thisWeek ? "this" : "that"} week, so I suggested that. ${n === 1 ? "The block is dashed until you keep it." : "The blocks are dashed until you keep them."}`,
		none: (thisWeek: boolean) => `No free time left ${thisWeek ? "this" : "that"} week.`,
		/** A cap of LockedIn's own is what stopped it: ten a week, or two a day when the days left have more free time than that. */
		cap: (per: "week" | "day", planned: number, target: number) =>
			`LockedIn suggests at most ${per === "week" ? PLAN_RULES.maxBlocksPerWeek : PLAN_RULES.maxBlocksPerDay} blocks a ${per}, so this is ${PLAN_COPY.hours(planned)} of your ${PLAN_COPY.hours(target)}.`,
		nothing: "Nothing to add.",
		needsTarget: "Choose a weekly target first.",
		busy: "Filling…",
	},
	/** On Week before a target is chosen. */
	noTarget: "Press “Plan my week” for a two-minute conversation, or choose a weekly target and press “Autofill my week”.",
	/** A block's card on Week (v4.2, V-122): it closes with a word, and removing is a word too, with one Undo. */
	close: "Close",
	remove: "Remove",
	removed: (start: string) => `Removed the ${start} block.`,
	removeUndone: "Put back.",
	checkin: (started: number, minutes: number) =>
		`Last week: ${started} ${started === 1 ? "block" : "blocks"} started, ${PLAN_COPY.hours(minutes).replace(/ h (\d+)$/, " h $1 min")}. How did it feel?`,
	feelings: { "too-much": "Too much", "about-right": "About right", "too-little": "Too little" } as const,
	/** A lecture in the phone's week (v2.1 part C; lo-fi: "HCI lecture 11:00"). */
	lectureRow: (module: string) => `${module} lecture`,
	/** Moving a block from the phone (v2.1; lo-fi task 2): "Today 16:00", "This evening 19:00", "Tomorrow 10:00", "Pick for me: next free gap". */
	moveLabel: (kind: "today" | "evening" | "tomorrow" | "next", start: string) => (kind === "today" ? `Today ${start}` : kind === "evening" ? `This evening ${start}` : kind === "tomorrow" ? `Tomorrow ${start}` : "next free gap"),
	/** Why a block is where it is (V-45, AFF-G), read after its time: "Tue 14:00 · because you have energy in the afternoon". */
	placed: {
		anchor: "same time as last week",
		energy: (when: "morning" | "afternoon" | "evening") => `because you have energy in the ${when}`,
		afterLecture: (module: string) => `right after your ${module} lecture`,
		gap: "a free gap in your day",
	},
	/** Above the timetable (v2.2, LF-10: moving a block had to be explained to two testers). */
	dragHint: "Drag a study block to move it, or click it for its options. Click away to close.",
	/** "Re-plan the rest of my week" (v2.2): only when the student asks. A passed block is "not started", never anything worse (R-6). */
	replan: {
		button: "Re-plan the rest of my week",
		notStarted: "not started",
		moved: "moved",
		undo: "Undo",
		done: (moved: number, nextWeek: number) => {
			const what = moved === 1 ? "Moved 1 block to a free time" : `Moved ${moved} blocks to free times`;
			return nextWeek === 0 ? `${what}.` : nextWeek === moved && moved === 1 ? `${what} next week.` : `${what}, ${nextWeek} of them next week.`;
		},
		noRoom: "There is no free time left for them this week or next. They stay where they are.",
		undone: "Put back where they were.",
		/** Beside Undo when the page is opened again after a re-plan. */
		still: (moved: number) => (moved === 1 ? "1 block moved." : `${moved} blocks moved.`),
	},
	targetProposal: (minutes: number) => `Try ${PLAN_COPY.hours(minutes)} next week?`,
	keepTarget: (minutes: number) => `Keep ${PLAN_COPY.hours(minutes)}`,
	yes: "Yes",
} as const;

/** Calendars in (F-108). */
export const CALENDAR_RULES = {
	/** A subscribed link is re-read when the app opens and at least this often while it runs. */
	refreshHours: 6,
	/** Events read from this many days back to this many days ahead. */
	lookbackDays: 28,
	lookaheadDays: 120,
	/**
	 * A calendar event whose title has one of these words is a deadline, never
	 * a lecture (v1.0 K-1, V-28): a Canvas "HCI coursework due" at 23:00 must
	 * not send "HCI just finished". Not "quiz" or "test": those can be taught.
	 */
	deadlineWords: ["due", "deadline", "assignment", "coursework", "submission", "hand-in", "hand in"],
} as const;

/** The AI connection check on the Connect screen and Me (v1.0 D-1): it never sits on "Checking…" for good. */
export const CONNECT_RULES = {
	statusTimeoutMs: 15_000,
} as const;
export const CONNECT_COPY = {
	checking: "Checking your AI connection…",
	slow: "Checking your AI connection is taking longer than usual.",
	failed: "Couldn't check your AI connection.",
	tryAgain: "Try again",
	/**
	 * Claude Code as a way to connect (v4.1, V-119). Plain words only: Anthropic lets a product say it runs
	 * Claude Code, and does not let it offer a Claude sign-in of its own or use the name as its own feature's.
	 */
	claudeCode: {
		button: "Use Claude Code",
		title: "Use your Claude plan through Claude Code",
		signedIn: (plan: string | null) => {
			const name = claudePlanLabel(plan);
			return name ? `Signed in on this computer (${name} plan)` : "Signed in on this computer";
		},
		costs: "Runs on your own Claude plan, through Claude Code. LockedIn never sees your Claude sign-in.",
		steps: ["Install Claude Code.", "Open it and sign in with your Claude account.", "Come back here and press Check again."],
		installLabel: "How to install Claude Code",
		installUrl: "https://code.claude.com/docs/en/setup",
		check: "Check again",
		checking: "Checking…",
		connecting: "Connecting…",
		/** Where the student is, said on the screen and when a session cannot start. */
		blocker: {
			install: "Claude Code isn't on this computer. Install it and sign in, then press Check again.",
			signin: "Claude Code is signed out on this computer. Open it and sign in with your Claude account, then press Check again.",
			/** Only when the version was read and is older than the engine needs (v4.2, V-124): it names both. */
			update: (found: string | null, minimum: string | null) => `Claude Code${found ? ` ${found}` : ""} on this computer is older than LockedIn needs${minimum ? ` (${minimum})` : ""}. Update it, then press Check again.`,
			/** The check itself failed (it did not answer in time, or not with a version). Never called "old". */
			unchecked: "LockedIn couldn't check Claude Code on this computer. Press Check again.",
		},
		unavailable: "Claude Code can't be used in this build.",
	},
} as const;

/** A plan's name as Claude Code reports it ("max"), for the screen ("Max"). Anything that is not one plain word is dropped. */
export function claudePlanLabel(plan: string | null | undefined): string | null {
	if (!plan || !/^[a-z]{2,16}$/i.test(plan)) return null;
	return plan[0]!.toUpperCase() + plan.slice(1).toLowerCase();
}

/**
 * Onboarding step 2's "Where do I find my link?" (decided 24 Nov). v4.2 (V-123): numbered steps in Jiven's words.
 * The button is "Connect calendar", not Download; H03 "found the calendar-linking instructions unclear and needed help".
 */
export const CALENDAR_COPY = {
	findLinkLabel: "Where do I find my link?",
	university: "University of Birmingham",
	steps: [
		"Go to the myUoB website and sign in.",
		"Open Calendar.",
		"Click any lecture.",
		"Click “Go to event”. A new tab opens.",
		"In the new tab, click “Connect calendar” at the top right, next to the Download button.",
		"Choose “Apple Calendar”, even if you use another calendar. Then click “Next”.",
		"Copy the link it shows.",
		"Paste it in the box above.",
	],
	other: "Another university, Google or Outlook: use the calendar’s “secret iCal address” or “publish” link.",
	private: "Keep it private: anyone with it can see your timetable.",
} as const;

/** Course material (F-104, V-18). */
export const MATERIALS_RULES = {
	/** Per file, as v0.0's upload. */
	maxFileBytes: 25 * 1024 * 1024,
	maxFilesPerUpload: 20,
	/** What the file pickers offer (v3.1): exactly the kinds `materialKind` takes. */
	accept: ".pdf,.md,.markdown,.txt,.html,.htm,application/pdf,text/plain,text/markdown,text/html",
	/** Below this many pages a file with no week in its name stays one unit (not worth an AI call). */
	aiSplitMinPages: 12,
	/** Pasted text or a notes file is cut into pages of about this many characters when it has no headings. */
	textPageChars: 2_500,
	/** A proposal waits this long for the student to confirm it. */
	pendingUploadHours: 24,
	/** A unit needs at least this much text to be saved or to get a study pack (V-24): a pack is at least 2 ideas and 12 questions. */
	minUnitChars: 500,
	/** The slide panel's picture of a PDF page (V-21): sharp on a laptop screen, a few hundred KB a page. */
	pageImageDpi: 120,
	/** Above this many slides the panel hides its row of dots (a long deck would be a strip of 80). */
	maxSlideDots: 20,
} as const;

/** A unit whose material doesn't say which week it belongs to has week 0. It never reads "Week 0" (v1.0 V-25). */
export const WEEK_COPY = {
	week: (n: number) => `Week ${n}`,
	/** A unit taught in several weeks (v4.0): "Weeks 2, 3". They need not be next to each other. */
	list: (weeks: readonly number[]) => `Weeks ${weeks.join(", ")}`,
	notSet: "Week not set",
	/** The sheet of tick boxes, one per module (v4.0, V-107). */
	setWeeks: "Set weeks",
	sheetTitle: (module: string) => `Set weeks · ${module}`,
	hint: "Tick each week a unit is taught in. A unit can have several weeks, and a week several units.",
	thisWeek: (n: number) => `Week ${n} is this week.`,
	unit: "Unit",
	cell: (title: string, week: number) => `${title}, week ${week}`,
	oneMore: "One more week",
	open: (title: string, label: string) => `${title}: ${label}. Set weeks`,
	noUnits: "Nothing to set yet. Units appear here once you add course material.",
	failed: "Couldn't save that. Try again.",
	save: "Save",
	cancel: "Cancel",
} as const;

/**
 * The weeks a module's sheet shows (v4.0, V-108): a term's worth, and more
 * only when a unit is already in a later week or the timetable runs longer.
 * A calendar feed can start part-way through term (Jiven's counted 6 weeks),
 * so the timetable never makes the sheet shorter than the term.
 */
export const WEEK_RULES = {
	termWeeks: 11,
	maxWeek: 52,
} as const;

/**
 * The phone relay the downloaded app talks to (v4.0 plan 7.1; DECISIONS V-106):
 * Jiven's Cloudflare Worker. A downloaded app has no settings file to read an
 * address from, so it is here. It is not a secret: pairing needs none, and
 * every installed copy must know it.
 *
 * Installed copies will be on different versions at once, so from v4.0 the
 * relay must keep answering older apps: an existing route's meaning never
 * changes, routes are only added (relay/README.md).
 */
export const RELAY_RULES = {
	productionUrl: "https://lockedin-relay.lockedin-relay.workers.dev",
} as const;

/**
 * Which relay this copy uses, if any. `COMPANION_RELAY_URL` wins (a
 * developer's own relay, or "off" for no phone). Otherwise the downloaded
 * app uses the built-in address, and a developer's checkout or a test uses
 * none: tests must never reach the real relay.
 */
export function relayUrlFor(input: { override?: string | undefined; desktopApp: boolean }): string | null {
	const override = input.override?.trim();
	if (override) return /^https?:\/\//.test(override) ? override : null;
	return input.desktopApp ? RELAY_RULES.productionUrl : null;
}

/**
 * Updates in the app students download (v4.0, V-111): the words, and where
 * a copy that cannot update itself sends the student. The address becomes
 * the download website's when that exists (plan 8.4).
 */
export const UPDATE_COPY = {
	title: "Updates",
	version: (v: string) => `Version ${v || "unknown"}`,
	ready: (v: string | null) => `${v ? `Version ${v}` : "A new version"} is ready.`,
	restart: "Restart to update",
	readyHint: "It also goes in the next time you quit LockedIn.",
	blocked: (v: string | null) => `${v ? `Version ${v}` : "A new version"} is out, but this copy of LockedIn can't update itself from where it is. Drag LockedIn into your Applications folder and open it from there, or download it again.`,
	download: "Open the download page",
	check: "Check now",
	checking: "Checking for updates…",
	downloading: (v: string | null) => (v ? `Downloading version ${v}…` : "Downloading an update…"),
	upToDate: "You have the latest version.",
	error: "Couldn't check for updates. Try again later.",
	auto: "LockedIn checks when it starts and once a day.",
} as const;

export const UPDATE_RULES = {
	downloadPage: "https://github.com/Jiven-Chana/lockedin-companion/releases/latest",
} as const;

/**
 * A lecture's slides, one page at a time (v4.0, V-107): the words on the
 * viewer. `realPage` is whether the unit kept its PDF: "page" for a real
 * page, "slide" for slide text.
 */
export const SLIDES_COPY = {
	previous: "Previous",
	next: "Next",
	ideas: "Ideas",
	ideasLabel: "The ideas in this lecture, and the pages each is on",
	word: (realPage: boolean) => (realPage ? "Page" : "Slide"),
	of: (last: number) => `of ${last}`,
	goTo: (realPage: boolean) => (realPage ? "Go to page" : "Go to slide"),
	/** "pages 43–46", "page 48", "slides 3–4": `ranges` is the pages in words, `count` how many there are. */
	pages: (ranges: string, count: number, realPage: boolean) => `${realPage ? "page" : "slide"}${count > 1 ? "s" : ""} ${ranges}`,
	/** An idea the map puts on no page of this unit. */
	noPage: "no page given",
	none: "No slides yet for this lecture.",
	noIdeas: "The ideas appear here once the concept map is drawn.",
} as const;

/**
 * The Week timetable fits the window (v3.0.1): its hours are as tall as the
 * room under its heading allows, between these two sizes. Below the smallest
 * the page scrolls; a block shorter than `oneLinePx` says itself on one line.
 */
export const WEEK_FIT = {
	minPxPerMinute: 0.45,
	maxPxPerMinute: 1.1,
	/** Kept clear under the timetable: its line of feedback and the page's edge. */
	belowPx: 40,
	oneLinePx: 40,
} as const;

/** What the Library says under a unit's title (v3.0.1): only when there is something to say. */
export const LIBRARY_COPY = {
	thisWeek: "this week",
	notThere: "you weren't there",
	noMaterial: "no material yet",
} as const;

/** The upload screen's wording (v1.0 S-4, T-5). */
export const MATERIALS_COPY = {
	drop: "Drop all your slides and notes here. Several files at once is fine.",
	/** The kinds of file taken (v3.1 adds a saved web page). */
	formats: "PDF, Markdown, text or a web page (.html)",
	wrongKind: (name: string) => `${name}: add PDF, Markdown (.md), text (.txt) or a web page (.html)`,
	noText: (name: string) => `${name} has no text to read`,
	/** Several files, one request each (v3.1): how far through, and which were not added. */
	reading: (done: number, of: number) => (of > 1 ? `Reading file ${Math.min(done + 1, of)} of ${of}…` : "Reading your material…"),
	couldNotRead: (failed: readonly { name: string; error: string }[]) => `Not added: ${failed.map((f) => f.error).join("; ")}`,
	/** A file past the limit is named before it is sent (v4.0): the server could only say "Internal error" for one it could not even read in. */
	tooBig: (name: string) => `${name} is over 25 MB`,
	tooBigUnnamed: "That file is over 25 MB",
	/** Was "Week 1: …", which invited typing a week label on its own. */
	pastePlaceholder: "Paste your notes here",
} as const;

/** Five days away or more earns a "welcome back" (J6, R-6). */
export const WELCOME_BACK_DAYS = 5;

/** Session preparation (§6.3). */
export const PREPARE_RULES = {
	/** Mark the session `error` if question 1 has not appeared by then. */
	readyTimeoutMs: 60_000,
	pollMs: 500,
	/** Opening-message slide budget, in estimated tokens (~4 chars each). */
	slideTokenBudget: 8_000,
	/** After the teacher is asked for question 1 (V-22), wait at least this long for it. */
	afterNudgeMs: 30_000,
} as const;

/**
 * A session that failed says what happened and offers one main action
 * (v1.0 T-6). `sessionFailure` maps an engine code to one of these.
 */
export const SESSION_FAILURES = {
	no_question: { says: "The teacher didn't ask a question.", action: "retry" },
	timeout: { says: "Writing the question took too long.", action: "retry" },
	no_answer: { says: "Your AI didn't answer. Check your internet connection.", action: "retry" },
	not_connected: { says: "Your AI isn't connected.", action: "connect" },
	other: { says: "Something went wrong on our side.", action: "retry" },
} as const;

export const SESSION_FAILURE_ACTIONS = {
	retry: "Try again",
	connect: "Connect",
	practice: "Use practice questions",
	another: "Pick another lecture",
} as const;

export type SessionFailureKind = keyof typeof SESSION_FAILURES;

const FAILURE_KIND: Record<string, SessionFailureKind> = {
	no_question: "no_question",
	probe_not_done: "no_question",
	timeout: "timeout",
	turn_failed: "no_answer",
	engine_error: "no_answer",
	chat_missing: "no_answer",
	models_not_configured: "not_connected",
	provider_key_missing: "not_connected",
	not_connected: "not_connected",
	engine_unavailable: "not_connected",
};

/** The plain reason and main action for a session error code. A code that isn't a known one (a provider's own message) reads as "your AI didn't answer". */
export function sessionFailure(code: string | undefined): (typeof SESSION_FAILURES)[SessionFailureKind] & { kind: SessionFailureKind } {
	const kind: SessionFailureKind = !code ? "other" : (FAILURE_KIND[code] ?? (/^[a-z_:]+$/.test(code) ? "other" : "no_answer"));
	return { kind, ...SESSION_FAILURES[kind] };
}

export const NUDGE_TEXT = {
	n1: (module: string, questions: number, minutes: number) =>
		`${module} just finished. ${questions} questions on it, about ${minutes} minutes?`,
	n2: (weekday: string, questions: number, minutes: number) =>
		`The one you missed on ${weekday}. ${questions} questions, about ${minutes} minutes.`,
	n3: (weekday: string) => `Missed ${weekday}'s lecture? Here it is in three 5-minute pieces.`,
	n4: (left: number, minutes: number) =>
		`Picking up where you left off. ${left} ${left === 1 ? "question" : "questions"} left, about ${minutes} minutes.`,
	// Not in behaviour-change.md §5: draft wording, confirm with the group (O-14: kept as the draft).
	/** The block's notification names its tiny first step when there is one (S-67, V-44). */
	block: (minutes: number, firstStep?: string | null) => (firstStep ? `Your study block starts now. ${firstStep}.` : `Your study block starts now. ${minutes} minutes, at your own pace.`),
	// v0.1 F-114 (spec Appendix A, T20 v2 N-1, N-5)
	/** N-1 v2: the title; the body is the bank question's stem (≤ 90). `n1` above is the fallback when no question is ready. */
	n1Title: (module: string) => `${module} just finished. One question:`,
	/** A block's notification on the phone (v2.1; lo-fi task 2): "Thu 14:00 · your study block" / "Lecture 7. First step: slide 12, one question." */
	blockTitle: (day: string, start: string) => `${day} ${start} · your study block`,
	blockBody: (unit: string | null, firstStep: string | null, minutes: number) => (unit && firstStep ? `${unit}. ${firstStep}.` : unit ? `${unit}. ${minutes} minutes, at your own pace.` : `${minutes} minutes, at your own pace.`),
	n5: (lectures: number, gaps: number) => `Next week: ${lectures} ${lectures === 1 ? "lecture" : "lectures"}, ${gaps} free ${gaps === 1 ? "gap" : "gaps"}. Set your study blocks?`,
	n5Title: "Your week",
} as const;

/** Today's starter cards (F-112). A dismissed one is kept in the profile (v4.2, V-125). */
export const STARTER_CARDS = ["slides", "plan", "phone"] as const;
export type StarterCard = (typeof STARTER_CARDS)[number];

/**
 * Notifications on the laptop (v4.2, V-125). The desktop app cannot read the
 * system's answer to "allow notifications?", so switching on sends one, and
 * `help` says where to look if nothing appeared.
 */
export const NOTIFY_COPY = {
	confirm: {
		title: "LockedIn",
		body: "Notifications are on. A question will arrive like this.",
		/** With a phone paired the phone has the notification (V-44), so the laptop does not promise one. */
		bodyPhone: "Notifications are on. With your phone paired, questions go to your phone.",
	},
	help: {
		mac: "Nothing appeared? Turn LockedIn on in System Settings, Notifications.",
		windows: "Nothing appeared? Turn LockedIn on in Settings, System, Notifications.",
		linux: "Nothing appeared? Turn LockedIn on in your system's notification settings.",
	},
	refused: {
		mac: "Notifications for LockedIn are switched off on this computer. Turn them on in System Settings, Notifications, LockedIn.",
		windows: "Notifications for LockedIn are switched off on this computer. Turn them on in Settings, System, Notifications.",
		linux: "Notifications for LockedIn are switched off on this computer. Turn them on in your system's notification settings.",
		browser: "Notifications are blocked for this site in your browser settings.",
	},
	unsupported: "This browser can't show notifications.",
	phonePaired: "Your phone is paired, so it gets the notification and this laptop shows the card only.",
} as const;

export const DEFAULT_PREFS: Profile["prefs"] = {
	nudgesPerDay: 1, // R-1
	quietHours: { from: "22:00", to: "08:00" },
	lock: "off", // X-6, INT-01-b: off by default
	defaultMode: "question-first",
	eveningTime: "19:00",
};

export const DEFAULT_APPEARANCE: Profile["appearance"] = {
	theme: "system",
	accent: "blue",
	textSize: "medium",
	lineSpacing: "normal",
	motion: "calm",
};

/**
 * Motion timings (F-118, V-10). Interactions take 150 to 300 ms; only the
 * working indicator loops inside a session; the Full-only background drift
 * is slow (a cycle of 20 s or more) and never runs in a session.
 */
export const MOTION = {
	/** Fades, the soft check, a block sliding into its gap. */
	shortMs: 180,
	/** The explanation sliding in, the hand-off card, a cross-fade. */
	mediumMs: 260,
	/** The focus ring filling. */
	ringMs: 300,
	/** Map nodes and pack stages appear one after another, this far apart. */
	staggerMs: 60,
	/** A page, and what arrives on it, fades in and rises (v3.0.1): Calm and Full. */
	pageMs: 200,
	/** Full only: one cycle of the time-of-day background drift. */
	driftSeconds: 24,
} as const;

/**
 * Screen copy that states a session's size (F-120). The figures always come
 * from SESSION_BUDGETS, so changing a budget changes every screen that
 * describes it.
 */
export const SESSION_COPY = {
	/** The reasoning box (v2.2, LF-13: two testers asked whether it was required). It stays open and says it can be skipped. */
	reasoning: "Your reasoning",
	reasoningOptional: "(optional)",
	reasoningSkip: (reader: "feedback" | "tutor") => `Skip this if you like. If you say why, ${reader === "tutor" ? "your tutor reads it" : "the feedback uses it"}.`,
	/** Where you are in the set: the question you are on, not how many are behind you (lo-fi task 1). */
	position: (n: number, total: number) => `Question ${n} of ${total}`,
	/** The done screen (R-6; design log 23 Nov): no score. It names what comes back, and the next block. */
	doneTitle: (n: number, title: string) => `Done: ${n} ${n === 1 ? "question" : "questions"} on ${title}.`,
	comingBack: (ideas: readonly string[]) => (ideas.length ? `Coming back in your next Practise: ${ideas.join(", ")}.` : "Nothing to come back to from this one."),
	noScore: "No streak, no score to keep up.",
	nextBlock: (when: string) => `Next: ${when} block, already in your week.`,
	/** The end of a set (INT-03-c, S-69): a break is offered here and never mid-question. */
	setFinished: "Set finished. Good place to stop for a bit.",
	setFinishedShort: "Set finished",
	breakRule: "Breaks only come at the end of a set, never mid-question.",
	takeBreak: (minutes: number) => `Take a ${minutes}-min break`,
	moreQuestions: (n: number) => `${n} more questions`,
	finish: "Finish for today",
	onBreak: (until: string) => `On a break until ${until}.`,
	breakNote: "One buzz when it's over, and nothing is lost if you take longer.",
	breakOverButton: "Break's over",
	breakEnded: "Break's over. Ready when you are.",
	/** Leaving a session (R-5): where it was saved, on Today's card. */
	savedAt: (question: number) => `Saved at question ${question}. Pick up any time. Nothing is marked missed.`,
	left: (questions: number, minutes: number) => `${questions} ${questions === 1 ? "question" : "questions"} left, about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`,
	/** How sure you are: four taps, none preselected (design log 23 Nov; AE2-5, AE2-8). */
	confidenceAsk: "How sure are you?",
	confidenceRevisitHint: "An idea leaves your list when you get it right and are fairly sure or certain.",
	/** What the session screen says while it waits. */
	reading: (module: string) => `Reading your ${module} slides → writing question 1`,
	writing: (n: number) => `Writing question ${n}…`,
	/** Try-now card (J1). */
	tryNow: () => {
		const b = SESSION_BUDGETS["try-now"];
		return `${b.questions} questions on your last lecture, about ${b.minutes} minutes`;
	},
	/** The first taste in onboarding (J1′, O-3): the bundled sample lecture. */
	firstTaste: () => {
		const b = SESSION_BUDGETS["try-now"];
		return `${b.questions} questions on a sample lecture, about ${b.minutes} minutes`;
	},
	/** "Quiz me" on today's lecture. */
	quizMe: () => {
		const b = SESSION_BUDGETS["post-lecture"];
		return `${b.questions} questions, about ${b.minutes} minutes`;
	},
	/** Welcome back (J6): runs a try-now-sized session. */
	welcomeBackQuestion: () => `${SESSION_BUDGETS["try-now"].questions} questions on last week?`,
	welcomeBack: () => `Welcome back. ${SESSION_COPY.welcomeBackQuestion()}`,
	/** Onboarding: when nudges never arrive. */
	nudgeLimits: (quiet: Profile["prefs"]["quietHours"]) =>
		`Never during a lecture, never between ${quiet.from} and ${quiet.to}.`,
} as const;

/**
 * The first taste (spec J1′ step 3, open decision O-3, decided 23 Nov): 3
 * questions on this bundled sample lecture, prepared while the student is
 * still on the modules screen. It has real authored slides, so it works
 * for any student before they add their own.
 */
export const FIRST_TASTE_LECTURE = "hci-w3-personas";

/**
 * The declared fallback (F-102, V-16, option C's condition): when the
 * student's AI isn't ready, sessions run on the scripted engine and Today
 * says so plainly.
 */
export const AI_COPY = {
	fallback: "Not connected to your AI. Sessions use LockedIn's built-in practice questions until you reconnect.",
	fallbackAction: "Connect",
} as const;

/** The text sent as the "why" when the learner taps "Show me first" (§6.7). */
export const SHOW_ME_THINKING = "Show me a worked example first, then ask me again.";
export const HINT_REQUEST = "Give me a one-sentence hint for this question. Don't give the answer.";
export const keepGoingText = (n: number) => `Keep going: ${n} more questions on the same lecture.`;
/**
 * Keeping the real teacher going (dry run, 23 Nov): the session screen has no
 * text reply, so the opening message says so; and if a teacher still ends its
 * turn with feedback but no question before the budget, LockedIn sends the
 * continuation once, as the student would in LearnHarness. A second stop ends
 * the session.
 */
/** The laptop's phone link (F-112): upload at least every 30 min, pull events every minute; the facilitator's "send now" question. */
export const PHONE_RULES = {
	/** A notification's question is one short enough to read on a lock screen, when the unit has one (v3.1). */
	notifyStemMax: 90,
	uploadEveryMs: 30 * 60_000,
	pullEveryMs: 60_000,
	timeoutMs: 10_000,
	replayedMemory: 1_000,
	/** Facilitator "send a question now": "Later" brings it back after 10 min; it expires after an hour. */
	sendNowSnoozeMs: 10 * 60_000,
	sendNowExpiresMs: 60 * 60_000,
	/** The phone's round (lo-fi: "Question 1 of 5"): the notification's question and up to four more. */
	roundSize: 5,
	/** Questions kept by "Done for now" and "Save the rest for later": at most the rest of one round. */
	savedMax: 4,
	/** Practise from the phone's home screen (v2.3): this many questions per module are kept on the phone, chosen again at every upload. */
	practisePool: 10,
	/** A block's questions for "On the move" (v2.2) are sent for today's blocks and this many days ahead; later blocks get theirs nearer the day. */
	blockRoundDaysAhead: 1,
	/** The week's size limit on a relay that has not said its own (v2.1's relay: 60,000). */
	blocksChars: 60_000,
	/** Room left for how the relay wraps the blocks and the week together when it stores them. */
	blocksSlackChars: 200,
	/** The largest notification a relay deployed before v2.1 accepts. A newer relay says its own limit when the week is uploaded. */
	nudgeCharsBefore21: 4_000,
} as const;

export const TEACHER_RULES = {
	/** A study block's first step (V-44): the teacher opens on it. */
	firstStepLine: (stem: string, slide: number | null) => `First step of this study block: open with a question on the same point as "${stem}"${slide ? ` (Slide ${slide})` : ""}.`,
	noRepliesLine: "The learner can't type replies here: after your feedback, ask the next question in the same turn.",
	continueText: "Next question, please.",
} as const;
