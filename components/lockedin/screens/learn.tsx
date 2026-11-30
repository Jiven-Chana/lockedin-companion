"use client";

/**
 * Learn (v2.0 step 5; V-47, V-54): the tutor teaching, in focus. One column
 * and one step at a time: everything since your last answer, then the
 * question. No chat log and no side panel unless you open one (AE-5, AFF-C,
 * AE2-3). "Plan" and "Slide" open a panel on demand; a slide reference in
 * the text opens that slide (INT-01-g). One line at the bottom to type or
 * speak, at any moment.
 *
 * Keyboard: 1–9 pick, Enter check or send, Esc stop for now.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { SvgImage } from "@/components/artifacts/svg-image";
import { CONFIDENCE_TAPS, LEARN_COPY, learnDemoDoc, learnDemoHeight, pictureInLook, pictureUsesLook, splitAnswerPictures, type LookMode, type ModuleColour, MATERIALS_RULES, SESSION_COPY, SESSION_FAILURE_ACTIONS, sessionFailure, slidePosition, slidePositionLabel, type LearnItem, type LearnStage, type SessionAttachment, type SessionView, learnStage } from "@/src/core";
import { ApiError, lockedIn, type SlideSection } from "../api";
import { Attach } from "../attach";
import { fmtDay, fmtTime, usePoll } from "../hooks";
import { LearnPlan } from "../learn-plan";
import { MicButton, useMic } from "../mic";
import { Diagram } from "../diagram";
import { InlineProse, Prose } from "../prose";
import { Bars, Icon } from "../icons";
import { Tint, useLockedIn } from "../root";
import { SlidePage } from "../slide-page";

type Panel = "plan" | "slide" | null;

/** The look a picture the tutor had made is shown in (v4.1, V-117): the student's mode and this module's colour. */
const PictureLook = createContext<{ mode: LookMode; accent: ModuleColour | null }>({ mode: "light", accent: null });

/** A picture the tutor had drawn. Made in LockedIn's colours, it takes the student's look; made in its own, it is shown as it is, on white. */
function Visual({ svg }: { svg: string }) {
	const look = useContext(PictureLook);
	return <span data-look={pictureUsesLook(svg) || undefined}><SvgImage svg={pictureInLook(svg, look.mode, look.accent)} /></span>;
}

/** A demo the tutor built, in a frame that can run scripts and reach nothing else. */
function Demo({ title, html }: { title: string; html: string }) {
	const frame = useRef<HTMLIFrameElement>(null);
	const [height, setHeight] = useState(320);
	const look = useContext(PictureLook);
	const doc = useMemo(() => learnDemoDoc(pictureInLook(html, look.mode, look.accent)), [html, look.mode, look.accent]);
	useEffect(() => {
		const onMessage = (e: MessageEvent) => {
			if (!frame.current || e.source !== frame.current.contentWindow) return;
			const h = learnDemoHeight(e.data);
			if (h) setHeight(h);
		};
		window.addEventListener("message", onMessage);
		return () => window.removeEventListener("message", onMessage);
	}, []);
	return <iframe ref={frame} title={title || "Something to try"} sandbox="allow-scripts" srcDoc={doc} style={{ height }} data-look={pictureUsesLook(html) || undefined} />;
}

function Item({ item, plan, onSlide, onCorrect, busy, beside }: { item: LearnItem; plan: SessionView["learn"]; onSlide: (n: number) => void; onCorrect?: (title: string, level: "solid" | "shaky" | "notyet") => void; busy?: boolean; /** Beside the open question: an answer's picture is drawn in the lesson instead (v4.1, V-116). */ beside?: boolean }) {
	switch (item.type) {
		case "tutor":
			return <Prose text={item.text} onSlide={onSlide} />;
		case "you":
			return <div className="li-you"><b>{LEARN_COPY.you}:</b> {item.text}</div>;
		case "aside": {
			// Beside the question there is no room for a picture: the words stay here and the picture is in the lesson, full width.
			const { words, pictures } = beside ? splitAnswerPictures(item.answer) : { words: item.answer, pictures: [] };
			return (
				<div className="li-stack" style={{ gap: 8 }}>
					<div className="li-you"><b>{LEARN_COPY.you}:</b> {item.ask}</div>
					{words ? <Prose text={words} onSlide={onSlide} /> : null}
					{pictures.length ? <span className="li-small li-muted">{LEARN_COPY.asidePicture}</span> : null}
				</div>
			);
		}
		case "plan":
			return plan?.plan ? (
				<div className="li-answered">
					<span className="li-eyebrow">{LEARN_COPY.planTitle}</span>
					{/* One plan (v3.1.1): what the check found is on each step, and can be changed while the plan is being agreed. */}
					<LearnPlan plan={plan.plan} where={plan.where} {...(onCorrect && plan.phase === "plan" ? { onCorrect } : {})} busy={busy} />
				</div>
			) : null;
		case "making":
			return <div className="li-making" role="status"><span className="li-pulse" />{LEARN_COPY.making[item.kind]}</div>;
		case "failed":
			return <div className="li-note li-muted">{LEARN_COPY.failed[item.kind]}</div>;
		case "visual":
			return (
				<figure className="li-artifact" style={{ margin: 0 }}>
					<Visual svg={item.svg} />
					<figcaption className="li-small li-muted">{item.notes ? `${item.notes} · ` : ""}{LEARN_COPY.madeBy}</figcaption>
				</figure>
			);
		case "demo":
			return (
				<figure className="li-artifact" style={{ margin: 0 }}>
					{item.title ? <b>{item.title}</b> : null}
					<Demo title={item.title} html={item.html} />
					<figcaption className="li-small li-muted">{LEARN_COPY.madeBy}</figcaption>
				</figure>
			);
		case "research":
			return (
				<div className="li-artifact">
					<Prose text={item.brief} onSlide={onSlide} />
					{item.sources.length ? (
						<span className="li-small li-muted">{LEARN_COPY.sources}: {item.sources.map((s, i) => <span key={s.url}>{i > 0 ? " · " : ""}<a href={s.url} target="_blank" rel="noreferrer noopener">{s.title}</a></span>)}</span>
					) : null}
				</div>
			);
		case "answered": {
			// A guess is never marked (V-47): it shows the guess and the answer, with no right or wrong.
			// A written check is marked by the tutor (v3.1): right is mint, partly and not yet are lilac. Never red, never a score.
			const title = item.guess ? null : item.verdict ? LEARN_COPY.verdict[item.verdict] : item.correct === true ? "Right" : item.correct === false ? (item.dontKnow ? "Here's the answer" : "Not quite") : null;
			const good = item.correct === true || item.verdict === "right";
			const miss = item.correct === false || item.verdict === "partly" || item.verdict === "notyet";
			return (
				<div className={`li-answered${good ? " li-feedback right" : miss ? " li-feedback miss" : ""}`}>
					{item.stem.includes("\n") ? <div className="li-small"><Prose text={item.stem} /></div> : <span className="li-small"><b><InlineProse text={item.stem} /></b></span>}
					{item.options.length ? (
						<ul>
							{item.options.filter((o) => o.picked || o.answer).map((o) => (
								<li key={o.label} data-answer={o.answer ? "true" : "false"}>
									<span style={{ flexGrow: 1 }}><InlineProse text={o.label} /></span>
									<span className="li-tag">{o.picked && o.answer ? (item.guess ? `${LEARN_COPY.guessed} · ${LEARN_COPY.guessAnswer.toLowerCase()}` : "Your answer ✓") : o.picked ? (item.guess ? LEARN_COPY.guessed : "Your answer") : LEARN_COPY.guessAnswer}</span>
								</li>
							))}
						</ul>
					) : null}
					{item.written ? <div className="li-you"><b>{item.options.length ? LEARN_COPY.you : LEARN_COPY.yourAnswer}:</b> <InlineProse text={item.written} /></div> : null}
					{title ? <span className="li-fb-title" style={{ fontSize: "1.15em" }}>{title}</span> : null}
					{item.explanation && item.written && !item.options.length ? <span className="li-small"><b>{LEARN_COPY.fullAnswer}</b></span> : null}
					{item.explanation ? <Prose text={item.explanation} onSlide={onSlide} /> : null}
					{item.why ? <span className="li-small"><b>Your why:</b> {item.why}</span> : null}
				</div>
			);
		}
	}
}

/** The student is typing in a text box: the keyboard stays where it is. */
function isTyping(): boolean {
	const a = document.activeElement;
	return a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && a.type !== "checkbox" && a.type !== "radio");
}

export function LearnScreen({ id, view, reload, loadError }: { id: string; view: SessionView; reload: () => Promise<void>; loadError: string | null }) {
	const router = useRouter();
	const learn = view.learn!;
	const q = view.status === "question" ? view.question : undefined;
	const [panel, setPanel] = useState<Panel>(null);
	const { appearance, scheme, moduleLook } = useLockedIn();
	const moduleCode = view.lecture.module;
	// A picture the tutor had made is shown in the student's look and this module's colour (v4.1, V-117).
	const pictureLook = useMemo(() => ({ mode: (appearance.theme === "contrast" ? "contrast" : scheme) as LookMode, accent: moduleLook(moduleCode).colour }), [appearance.theme, scheme, moduleLook, moduleCode]);
	// The newest picture asked for beside the question: brought into view once, when it arrives.
	const askedRef = useRef<HTMLDivElement>(null);
	const askedCount = view.learn!.step.filter((i) => i.type === "aside" && splitAnswerPictures(i.answer).pictures.length > 0).length;
	useEffect(() => {
		if (askedCount > 0) askedRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
	}, [askedCount]);
	const [slide, setSlide] = useState<number | null>(null);
	const [slides, setSlides] = useState<SlideSection[]>([]);
	const [hasPdf, setHasPdf] = useState(false);
	const [picked, setPicked] = useState<number[]>([]);
	const [dontKnow, setDontKnow] = useState(false);
	const [conf, setConf] = useState<number | null>(null);
	const [why, setWhy] = useState("");
	const [written, setWritten] = useState("");
	const [say, setSay] = useState("");
	const [sent, setSent] = useState(false);
	const [hint, setHint] = useState<string | null>(null);
	const [busy, setBusy] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [earlier, setEarlier] = useState<LearnItem[][] | null>(null);
	// Files attached and waiting to go with the next message (v3.1).
	const [files, setFiles] = useState<SessionAttachment[]>(view.attachments ?? []);
	useEffect(() => { setFiles(view.attachments ?? []); }, [view.attachments]);
	const waitingFiles = files.filter((a) => !a.sent).length;
	const [, setTick] = useState(0);
	const stem = useRef<HTMLHeadingElement & HTMLDivElement>(null);

	// One microphone, for whichever box you are in: the line at the bottom, or your written answer.
	const target = useRef<"say" | "written" | "why">("say");
	const mic = useMic(useCallback((t: string) => {
		const add = (v: string) => (v ? `${v.trimEnd()} ${t}` : t);
		if (target.current === "written") setWritten(add);
		else if (target.current === "why") setWhy(add);
		else setSay(add);
	}, []), "learn");

	// The slides beside the lesson: this lecture's, or in a week session the unit the current idea belongs to.
	const unitId = learn.unit?.id ?? view.lecture.id;
	useEffect(() => {
		setSlide(null);
		lockedIn.slides(unitId).then((r) => { setSlides(r.slides); setHasPdf(r.hasPdf); }).catch(() => { setSlides([]); setHasPdf(false); });
	}, [unitId]);

	// Something is being made in the background: look again now and then, so it appears when it lands.
	const making = learn.step.some((i) => i.type === "making");
	usePoll(() => void reload(), 3_000, making && view.status !== "thinking" && view.status !== "preparing");
	// The clock in the header.
	useEffect(() => {
		const t = setInterval(() => setTick((n) => n + 1), 30_000);
		return () => clearInterval(t);
	}, []);

	// A new question: a clean slate, and the keyboard lands on it. Never while the student is typing: the
	// tutor's next question often arrives mid-sentence, and the rest of the sentence must not be lost.
	useEffect(() => {
		setPicked([]); setDontKnow(false); setConf(null); setWhy(""); setWritten(""); setHint(null); setError(null);
		if (q && !isTyping()) stem.current?.focus();
	}, [q?.id]);
	// The tutor has spoken and waits: the keyboard lands on "Carry on", unless the student is typing.
	const carryOn = useRef<HTMLButtonElement>(null);
	const waiting = view.status === "reply" && !learn.finished;
	useEffect(() => { if (waiting && !isTyping()) carryOn.current?.focus(); }, [waiting, learn.phase]);
	// A new step starts at its top; something added to the step is brought into view.
	const stepKey = learn.step[0]?.type === "answered" ? learn.step[0].id : "first";
	useEffect(() => { window.scrollTo({ top: 0 }); }, [stepKey]);
	// A slide the student picked holds until the next step or question arrives; then the panel follows the lesson again (v3.1).
	useEffect(() => { setSlide(null); }, [stepKey, q?.id]);
	useEffect(() => { if (view.status === "thinking") setSent(false); }, [view.status, learn.step.length]);

	const openSlide = useCallback((n: number) => { setSlide(n); setPanel("slide"); }, []);
	const fail = (e: unknown, fallback: string) => setError(e instanceof ApiError ? e.message : fallback);

	async function submit() {
		if (!q || busy) return;
		const body = q.kind === "write" && !dontKnow ? { questionId: q.id, text: written }
			: dontKnow ? { questionId: q.id, dontKnow: true, why: why.trim() || undefined }
			: { questionId: q.id, ...(picked.length ? { indices: picked } : {}), ...(q.kind === "ask" && written.trim() ? { text: written } : {}), ...(conf === null ? {} : { confidence: conf }), why: why.trim() || undefined };
		setBusy("answer");
		try {
			await mic.dictation.finish().catch(() => undefined);
			await lockedIn.answer(id, body);
			await reload();
		} catch (e) {
			fail(e, "That answer didn't go through");
		} finally {
			setBusy(null);
		}
	}
	async function tell(body: Parameters<typeof lockedIn.say>[1], clear = false) {
		if (busy) return;
		setBusy("say");
		setError(null);
		try {
			await mic.dictation.finish().catch(() => undefined);
			const r = await lockedIn.say(id, body);
			if (clear) setSay("");
			setSent(r.queued);
			await reload();
		} catch (e) {
			fail(e, "That didn't reach your tutor");
		} finally {
			setBusy(null);
		}
	}
	// With a file waiting, an empty line still sends: the file is the message.
	const sendSay = () => (say.trim() || (waitingFiles && !q) ? tell(q ? { text: say.trim(), questionId: q.id } : { text: say.trim() }, true) : undefined);
	async function askHint() {
		if (!q || busy) return;
		setBusy("hint");
		try {
			setHint((await lockedIn.hint(id, q.id)).text);
		} catch (e) {
			setHint(e instanceof ApiError ? `No hint this time: ${e.message}` : "No hint this time.");
		} finally {
			setBusy(null);
		}
	}
	async function showMe() {
		if (!q || busy) return;
		setBusy("show");
		try {
			await lockedIn.showMe(id, q.id);
			await reload();
		} catch (e) {
			fail(e, "Couldn't reach your tutor");
		} finally {
			setBusy(null);
		}
	}
	async function stop() {
		await lockedIn.stop(id).catch(() => undefined);
		router.push("/app");
	}
	async function finish() {
		setBusy("finish");
		await lockedIn.finish(id).catch(() => undefined);
		await reload();
		setBusy(null);
	}
	async function retry() {
		setBusy("retry");
		const problem = await lockedIn.retry(id).then(() => null, (e: unknown) => (e instanceof ApiError ? e.message : "Couldn't reach the app"));
		await reload();
		if (problem) setError(problem);
		setBusy(null);
	}
	async function practiseInstead() {
		setBusy("practise");
		try {
			router.replace(`/app/session/${(await lockedIn.practiceInstead(id)).sessionId}`);
		} catch (e) {
			fail(e, "Couldn't reach the app");
		} finally {
			setBusy(null);
		}
	}
	async function toggleEarlier() {
		if (earlier) return setEarlier(null);
		setEarlier((await lockedIn.steps(id).catch(() => [])).slice(0, -1));
	}

	const canSubmit = !!q && (q.kind === "write" ? !!written.trim() || dontKnow : dontKnow || picked.length > 0 || (q.kind === "ask" && !!written.trim()));
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement) return;
			if (e.key === "Escape" && mic.dictation.active) return mic.dictation.cancel();
			if (e.key === "Escape") return void stop();
			if (!q || q.kind === "write") return;
			const n = Number(e.key);
			if (Number.isInteger(n) && n >= 1 && n <= q.options.length) pick(n);
			else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement) && canSubmit) void submit();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});
	function pick(n: number) {
		setDontKnow(false);
		setPicked((p) => (q?.multi ? (p.includes(n) ? p.filter((x) => x !== n) : [...p, n]) : [n]));
	}

	const failure = sessionFailure(view.error);
	const plan = learn.plan;
	const where = learn.phase === "probe" ? LEARN_COPY.finding : plan && plan.index > 0 && plan.current ? LEARN_COPY.position(plan.index, plan.total, plan.current, plan.next) : plan ? LEARN_COPY.before(plan.total) : view.goal;
	const left = learn.endsAt ? Math.max(0, Math.ceil((new Date(learn.endsAt).getTime() - Date.now()) / 60_000)) : null;
	const timeUp = learn.timeUp || left === 0;
	// The slide beside the step (v3.1): the open question's own, else the latest one the tutor cited.
	const cited = learn.slideAt ?? q?.slides?.[0] ?? view.slideRefs[0];
	const pos = slidePosition(slides.map((x) => x.number), slide ?? cited);
	const s = slides.find((x) => x.number === pos.number);
	const items = learn.step.filter((i) => i.type !== "aside");
	const asides = learn.step.filter((i): i is Extract<LearnItem, { type: "aside" }> => i.type === "aside");
	// A picture asked for beside the question (v4.1, V-116) is drawn here in the lesson, full width, under what was asked.
	const asked = asides.map((a) => ({ id: a.id, ask: a.ask, pictures: splitAnswerPictures(a.answer).pictures })).filter((a) => a.pictures.length > 0);
	const talking = view.status === "question" || view.status === "reply" || view.status === "thinking";
	// Where the session is (v3.1.1): finding the level, the plan, then for each idea a guess, the teaching and a check.
	const stage = learnStage({ phase: learn.phase, status: view.status, question: q });
	const strip: LearnStage[] = learn.phase === "teach" ? ["guess", "learn", "check"] : ["level", "plan"];
	// A question says which stage it is and what happens to the answer. A choice with no right answer (the tutor asking a preference) has no stage.
	const label = !q || !stage || (q.kind === "ask" && !q.guess) ? null : { name: LEARN_COPY.stages[stage], note: stage === "check" ? (q.kind === "write" ? LEARN_COPY.stageNote.check : LEARN_COPY.stageNote.checkPick) : LEARN_COPY.stageNote[stage] };

	return (
		<PictureLook.Provider value={pictureLook}>
		<Tint module={view.lecture.module}>
			<div className="li-focus li-learn">
				<div className="li-focus-top">
					<span className="li-mode" data-study="learn"><Icon.learn />{LEARN_COPY.moduleButton}</span>
					<span style={{ display: "flex", flexDirection: "column", gap: 6, flexGrow: 1, minWidth: 0 }}>
						<b className="li-display" style={{ fontSize: "1.5em", lineHeight: 1.1 }}>{view.lecture.module} · {view.lecture.title}</b>
						{/* Where you are (v3.0.1): "Step 1 of 3", a square per step, and the name of the one you are on. Never an empty dashed box. */}
						{plan && plan.index > 0 && view.status !== "done" ? (
							<span className="li-steps" role="img" aria-label={where}>
								<b>{LEARN_COPY.stepOf(plan.index, plan.total)}</b>
								<span className="li-steps-marks">
									{plan.nodes.map((n) => <i key={n.id} data-state={n.state}>{n.state === "done" ? <Icon.check /> : null}</i>)}
								</span>
								{plan.current ? <span className="li-steps-name">{plan.current}</span> : null}
							</span>
						) : <span className="li-small" style={{ color: "var(--li-bar-quiet)" }}>{view.status === "done" ? SESSION_COPY.setFinishedShort : where}</span>}
						{/* The stages, with the one you are in filled (v3.1.1). Before teaching: find your level, then the plan. For each idea: guess, learn, check. */}
						{stage ? (
							<span className="li-stages" role="img" aria-label={`Stage: ${LEARN_COPY.stages[stage]}`}>
								{strip.map((s) => <i key={s} data-on={String(s === stage)}>{LEARN_COPY.stages[s]}</i>)}
								{learn.phase !== "teach" ? <i data-on="false">{LEARN_COPY.stageIdeas(plan?.total ?? 0)}</i> : null}
							</span>
						) : null}
						{timeUp && view.status !== "done" ? <span className="li-small" style={{ color: "var(--li-bar-quiet)" }}>{LEARN_COPY.timeUp(learn.minutes)}</span> : null}
					</span>
					{plan ? <button type="button" className="li-x" aria-pressed={panel === "plan"} onClick={() => setPanel(panel === "plan" ? null : "plan")}><Icon.plan />{LEARN_COPY.planTab}</button> : null}
					<button type="button" className="li-x" aria-pressed={panel === "slide"} onClick={() => setPanel(panel === "slide" ? null : "slide")}><Icon.slide />{LEARN_COPY.slideTab}</button>
					{left !== null && !timeUp && view.status !== "done" ? <b className="li-row" style={{ gap: 6, flexWrap: "nowrap" }} aria-label={`${left} minutes left`}><Icon.time />{LEARN_COPY.minutesLeft(left)}</b> : null}
					<button type="button" className="li-x" title="Stop for now. It is saved with its plan." onClick={stop}><Icon.pause />Stop for now</button>
				</div>

				{/* The teaching text first, on the reading surface. The question sits beside it on a soft tint, not the full colour:
				    a tester's eyes went to a bright question before the text (look test, 27 Nov). */}
				<div className="li-panes" data-panel={panel || q ? "open" : "closed"}>
					<section className="li-qcard" aria-label="Your tutor">
						{view.status === "error" ? (
							<>
								<h2 className="li-q-stem">{failure.says}</h2>
								{error ?? loadError ? <div className="li-note" role="alert">{error ?? loadError}</div> : null}
								<div className="li-row">
									{failure.action === "connect"
										? <Link className="li-btn primary" href="/app/me#ai">{SESSION_FAILURE_ACTIONS.connect}</Link>
										: <button type="button" className="li-btn primary" onClick={retry} disabled={!!busy}>{busy === "retry" ? "Trying…" : SESSION_FAILURE_ACTIONS.retry}</button>}
									{view.practiceAvailable ? <button type="button" className="li-btn" onClick={practiseInstead} disabled={!!busy}>{SESSION_FAILURE_ACTIONS.practice}</button> : null}
									<Link className="li-btn" href="/app/library">{SESSION_FAILURE_ACTIONS.another}</Link>
								</div>
							</>
						) : null}

						{view.status === "preparing" ? <div className="li-activity" aria-live="polite"><span className="li-pulse" />{view.activity ?? LEARN_COPY.reading(view.lecture.module)}</div> : null}

						{view.status !== "error" && view.status !== "preparing" ? (
							<>
								{learn.earlier > 0 ? <button type="button" className="li-btn ghost" style={{ alignSelf: "flex-start" }} aria-expanded={!!earlier} onClick={() => void toggleEarlier()}>{LEARN_COPY.earlier(learn.earlier)}</button> : null}
								{earlier ? earlier.map((st, i) => <div key={i} className="li-step" style={{ opacity: 0.85, borderBottom: "2px dashed var(--li-sand)", paddingBottom: 14 }}>{st.map((it) => <Item key={`${it.type}-${it.id}`} item={it} plan={learn} onSlide={openSlide} />)}</div>) : null}

								<div className="li-step" aria-live="polite">
									{/* What this part of the lesson is (v3.1.1): the teaching is named, as a guess and a check are. */}
									{stage === "learn" && items.some((i) => i.type === "tutor") ? <span className="li-stage-head" data-stage="learn"><b>{LEARN_COPY.stages.learn}</b><span>{LEARN_COPY.stageNote.learn}</span></span> : null}
									{items.map((it) => <Item key={`${it.type}-${it.id}`} item={it} plan={learn} onSlide={openSlide} busy={!!busy || view.status === "thinking"} onCorrect={(title, level) => void tell({ correct: { title, level } })} />)}
									{/* A written answer is with the tutor: say so, so the wait reads as marking, not as nothing happening. */}
									{view.status === "thinking" && items[0]?.type === "answered" && !!items[0].written && !items[0].options.length && !items[0].guess && !items[0].verdict ? <span className="li-small li-muted" role="status">{LEARN_COPY.marking}</span> : null}
									{asked.map((a) => (
										<div key={a.id} className="li-stack li-asked" style={{ gap: 8 }} ref={a.id === asked.at(-1)?.id ? askedRef : undefined}>
											<div className="li-you"><b>{LEARN_COPY.youAsked}:</b> {a.ask}</div>
											{a.pictures.map((source, i) => <Diagram key={i} source={source} />)}
										</div>
									))}
								</div>

								{view.status === "done" ? (
									<>
										<span className="li-eyebrow"><Icon.check />{SESSION_COPY.setFinishedShort}</span>
										<h2 className="li-q-stem">{LEARN_COPY.doneTitle(view.lecture.title)}</h2>
										<p style={{ margin: 0 }}>{LEARN_COPY.covered(learn.covered ?? [])}</p>
										<p style={{ margin: 0 }}>{SESSION_COPY.comingBack(view.comingBack ?? [])}</p>
										{view.nextBlockAt ? <p className="li-note" style={{ margin: 0 }}>{SESSION_COPY.nextBlock(`${fmtDay(view.nextBlockAt, new Date())} ${fmtTime(view.nextBlockAt)}`)}</p> : null}
										<p className="li-small li-muted" style={{ margin: 0 }}>{SESSION_COPY.noScore}</p>
										<div className="li-row"><Link className="li-btn primary big" href="/app">{SESSION_COPY.finish}</Link></div>
									</>
								) : null}

								{view.status === "thinking" ? <div className="li-activity" style={{ padding: "8px 0" }} aria-live="polite"><span className="li-pulse" />{view.activity ?? LEARN_COPY.writing}</div> : null}
								{sent ? <div className="li-note li-small" role="status">{LEARN_COPY.sent}</div> : null}

								{view.status === "reply" ? (
									<div className="li-row">
										{learn.phase === "probe" ? <button type="button" className="li-btn" onClick={() => void tell({ say: "skipProbe" })} disabled={!!busy}>{LEARN_COPY.skipProbe}</button> : null}
										{learn.finished ? <button type="button" className="li-btn primary big" onClick={finish} disabled={!!busy}>{LEARN_COPY.finish}</button> : null}
										<button type="button" ref={carryOn} className={`li-btn${learn.finished ? "" : " primary big"}`} onClick={() => void tell({ say: learn.phase === "plan" ? "planOk" : "carryOn" })} disabled={!!busy}>{learn.phase === "plan" ? LEARN_COPY.planOk : LEARN_COPY.carryOn}<Icon.arrow /></button>
									</div>
								) : null}

								{error ? <div className="li-note" role="alert">{error}</div> : null}

								{/* A problem sheet, a worked solution or a photo of working (v3.1): when it is the student's turn, not over an open question. */}
								{view.status === "reply" ? <Attach sessionId={id} attachments={files} onChange={setFiles} disabled={!!busy} /> : null}
								{talking ? (
									<form className="li-say" onSubmit={(e) => { e.preventDefault(); void sendSay(); }}>
										<textarea className="li-input" rows={1} value={say} aria-label="Ask or say something to your tutor" placeholder={mic.available ? LEARN_COPY.saySpeak : LEARN_COPY.say}
											onFocus={() => { target.current = "say"; }} onChange={(e) => setSay(e.target.value)}
											onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendSay(); } }} />
										<span onPointerDown={() => { target.current = "say"; }}><MicButton mic={mic} /></span>
										<button type="submit" className="li-btn" disabled={(!say.trim() && !(waitingFiles && !q)) || !!busy}>{busy === "say" ? "Sending…" : "Send"}<Icon.send /></button>
									</form>
								) : null}
							</>
						) : null}
					</section>

					{panel || q ? (
						<div className="li-stack li-learn-side" style={{ gap: 22 }}>
							{q ? (
								<section className="li-qcard li-ask" aria-label="Question">
										{label ? <span className="li-stage-head" data-stage={stage ?? undefined}><span className="li-mark small on-colour">{q.guess ? <Icon.question /> : <Icon.check />}</span><b>{label.name}</b><span>{label.note}</span></span> : null}
										{/* A question is one line, or (a table, a worked set-up) several blocks. */}
										{q.stem.includes("\n")
											? <div className="li-q-stem" style={{ fontSize: "1.15em", fontWeight: 400 }} tabIndex={-1} ref={stem}><Prose text={q.stem} onSlide={openSlide} /></div>
											: <h2 className="li-q-stem" style={{ fontSize: "1.45em" }} tabIndex={-1} ref={stem}><InlineProse text={q.stem} onSlide={openSlide} /></h2>}
										{q.context ? <p className="li-muted" style={{ margin: 0 }}><InlineProse text={q.context} onSlide={openSlide} /></p> : null}
										{q.kind !== "write" ? (
											<div role={q.multi ? "group" : "radiogroup"} aria-label="Answers" className="li-stack" style={{ gap: 10 }}>
												{q.options.map((o) => (
													<button key={o.index} type="button" role={q.multi ? "checkbox" : "radio"} aria-checked={picked.includes(o.index)} className="li-opt" onClick={() => pick(o.index)}>
														<span className="li-box" data-on={String(picked.includes(o.index))}>{o.index}</span><span style={{ flexGrow: 1 }}><InlineProse text={o.label} /></span>
													</button>
												))}
												{q.kind === "quiz" ? (
													<button type="button" role={q.multi ? "checkbox" : "radio"} aria-checked={dontKnow} className="li-opt" style={{ alignSelf: "flex-start", width: "auto", minHeight: 46 }} onClick={() => { setDontKnow(true); setPicked([]); }}>
														<Icon.question /><span>I don&apos;t know</span>
													</button>
												) : null}
											</div>
										) : null}
										{q.kind === "write" || q.other ? (
											<div className="li-row" style={{ alignItems: "flex-end", gap: 8 }}>
												<textarea className="li-input" rows={q.kind === "write" ? 3 : 1} value={written} onFocus={() => { target.current = "written"; }} onChange={(e) => setWritten(e.target.value)} placeholder={q.kind === "write" ? "Type or speak your answer…" : "Something else…"} aria-label={q.kind === "write" ? "Your answer" : "Something else"} />
												<span onPointerDown={() => { target.current = "written"; }}><MicButton mic={mic} /></span>
											</div>
										) : null}
										{/* Maths is shown as it is typed (v3.1), so a derivation can be checked before it is sent. */}
										{q.kind === "write" && /[$\\^_]/.test(written) ? <div className="li-note li-small" aria-label="How your answer reads"><Prose text={written} /></div> : null}
										{q.kind === "write" && !q.guess ? (
											<button type="button" role="checkbox" aria-checked={dontKnow} className="li-opt" style={{ alignSelf: "flex-start", width: "auto", minHeight: 46 }} onClick={() => setDontKnow(!dontKnow)}>
												<Icon.question /><span>I don&apos;t know</span>
											</button>
										) : null}
										{/* How sure, and why, belong to a Check. A guess stays light: nothing is marked. */}
										{q.kind === "quiz" && !q.guess && !dontKnow && picked.length > 0 ? (
											<>
												<div className="li-stack" style={{ gap: 8 }}>
													<b>{SESSION_COPY.confidenceAsk}</b>
													<div role="radiogroup" aria-label="How sure you are" className="li-stops">
														{CONFIDENCE_TAPS.map((c, i) => <button key={c.value} type="button" role="radio" aria-checked={conf === c.value} onClick={() => setConf(conf === c.value ? null : c.value)}><Bars level={(i + 1) as 1 | 2 | 3 | 4} />{c.label}</button>)}
													</div>
												</div>
												<label className="li-stack" style={{ gap: 6 }}>
													<b>{SESSION_COPY.reasoning} <span className="li-muted" style={{ fontWeight: 400 }}>{SESSION_COPY.reasoningOptional}</span></b>
													<input className="li-input" value={why} onFocus={() => { target.current = "why"; }} onChange={(e) => setWhy(e.target.value)} placeholder={SESSION_COPY.reasoningSkip("tutor")} />
												</label>
											</>
										) : null}
										{hint ? <div className="li-note" role="note"><b>Hint:</b> {hint}</div> : null}
										{asides.map((it) => <Item key={it.id} item={it} plan={learn} onSlide={openSlide} beside />)}
										<div className="li-row">
											{view.canHint ? <button type="button" className="li-btn" onClick={askHint} disabled={!!busy || !!hint}><Icon.question />{busy === "hint" ? "Thinking…" : "Hint"}</button> : null}
											{(q.kind === "quiz" || (q.kind === "write" && !q.guess)) && learn.phase !== "probe" ? <button type="button" className="li-btn" onClick={showMe} disabled={!!busy}><Icon.eye />{busy === "show" ? "Getting it…" : "Show me first"}</button> : null}
											{learn.phase === "probe" ? <button type="button" className="li-btn" onClick={() => void tell({ say: "skipProbe" })} disabled={!!busy}>{LEARN_COPY.skipProbe}</button> : null}
											<button type="button" className="li-btn primary big" style={{ marginLeft: "auto" }} onClick={submit} disabled={!canSubmit || !!busy}>{busy === "answer" ? "Sending…" : q.kind === "quiz" && !q.guess ? "Check" : q.guess ? "That's my guess" : "Send"}<Icon.arrow /></button>
										</div>
								</section>
							) : null}
					{panel ? (
							<aside className="li-slides" aria-label={panel === "plan" ? "Plan" : "Slides"}>
								{/* One switch (v3.1.1): Plan and Slide in the bar open and change this panel. It has a name and a way to close, not a second pair of the same buttons. */}
								<div className="li-row" style={{ gap: 8 }}>
									<b className="li-eyebrow" style={{ flexGrow: 1 }}>{panel === "plan" ? LEARN_COPY.planTitle : LEARN_COPY.slideTab}</b>
									<button type="button" className="li-icon-btn" aria-label="Close" onClick={() => setPanel(null)}><Icon.close /></button>
								</div>
								{panel === "plan" && plan ? <LearnPlan plan={plan} where={learn.where} /> : null}
								{panel === "slide" ? (
									<>
										<div className="li-row" style={{ gap: 8 }}>
											<b style={{ flexGrow: 1 }}>{learn.unit ? `${learn.unit.title} · ` : ""}{slidePositionLabel(pos, hasPdf)}</b>
											<button type="button" className="li-icon-btn" aria-label={hasPdf ? "Previous page" : "Previous slide"} onClick={() => setSlide(pos.prev)} disabled={pos.prev === null}><span style={{ display: "inline-flex", transform: "rotate(90deg)" }}><Icon.chevron /></span></button>
											<button type="button" className="li-icon-btn" aria-label={hasPdf ? "Next page" : "Next slide"} onClick={() => setSlide(pos.next)} disabled={pos.next === null}><span style={{ display: "inline-flex", transform: "rotate(-90deg)" }}><Icon.chevron /></span></button>
										</div>
										<div className="li-slide" data-page={s && hasPdf ? "true" : "false"}>
											{s ? <SlidePage lectureId={unitId} slide={s} hasPdf={hasPdf} /> : <p className="li-slide-muted" style={{ margin: 0 }}>No slides for this yet.</p>}
										</div>
										{pos.total > 0 && pos.total <= MATERIALS_RULES.maxSlideDots ? <div className="li-dots" aria-hidden="true">{slides.map((x) => <span key={x.number} data-on={x.number === pos.number ? "true" : "false"} />)}</div> : null}
									</>
								) : null}
							</aside>
						) : null}
						</div>
					) : null}

				</div>
			</div>
		</Tint>
		</PictureLook.Provider>
	);
}
