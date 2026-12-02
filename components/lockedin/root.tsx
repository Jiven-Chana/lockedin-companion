"use client";

/**
 * The LockedIn root: applies the Blocks look (light, dark, system or high
 * contrast; text size, spacing, reduce motion), follows the (demo) clock,
 * and shares the appearance, the clock and each module's colour and shape
 * with every screen. A region in a module's colour uses <Tint>.
 */

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { MOTION, moduleLook, readAppearance, themeCss, type FocusAppearance, type ModuleColour, type ModuleShape, type Profile, type StarterCard } from "@/src/core";
import { api, lockedIn } from "./api";

interface RootCtx {
	appearance: FocusAppearance;
	setAppearance: (patch: Partial<Profile["appearance"]>) => Promise<void>;
	scheme: "light" | "dark";
	now: Date;
	refreshClock: () => void;
	demo: boolean;
	/** A module's colour and shape (v3.0): the one the student picked, else by its place in their list. */
	moduleLook: (code: string) => { colour: ModuleColour; shape: ModuleShape };
	/** Read the student's modules again, after one was added or its colour changed. */
	refreshModules: () => void;
	/**
	 * "On this laptop" and Today's dismissed cards (v4.2, V-125): in the profile, not the browser's storage, which the
	 * desktop app loses at every start. Held here so the shell, Me and a session all know of a change at once.
	 */
	laptopNotify: boolean;
	setLaptopNotify: (on: boolean) => Promise<void>;
	dismissedCards: readonly StarterCard[];
	dismissCard: (card: StarterCard) => void;
	/** The desktop shell's system ("darwin", "win32", "linux"), or null in a browser. */
	shellPlatform: string | null;
}

const Ctx = createContext<RootCtx | null>(null);

/** The root context, or null outside <LockedInRoot> (server rendering in tests). */
export function useLockedInOptional(): RootCtx | null {
	return useContext(Ctx);
}

export function useLockedIn(): RootCtx {
	const c = useContext(Ctx);
	if (!c) throw new Error("useLockedIn outside <LockedInRoot>");
	return c;
}

type ModuleRef = { code: string; colour?: string };

export function LockedInRoot({ initial, initialModules = [], initialPrefs, demo, children }: { initial: Partial<Profile["appearance"]> | null; initialModules?: ModuleRef[]; initialPrefs?: { laptopNotify?: boolean | undefined; dismissedCards?: readonly StarterCard[] | undefined } | null; demo: boolean; children: React.ReactNode }) {
	const [raw, setRaw] = useState<Partial<Profile["appearance"]> | null>(initial);
	const [laptopNotify, setNotifyState] = useState(initialPrefs?.laptopNotify === true);
	const [dismissedCards, setDismissed] = useState<readonly StarterCard[]>(initialPrefs?.dismissedCards ?? []);
	const setLaptopNotify = useCallback(async (on: boolean) => {
		setNotifyState(on);
		// Not onboarded yet: keep the choice for this visit.
		await lockedIn.updateProfile({ prefs: { laptopNotify: on } }).then((p) => setNotifyState(p.prefs.laptopNotify === true)).catch(() => undefined);
	}, []);
	// The latest list, for `dismissCard`: saving is a side effect, so it is not done inside a state updater.
	const dismissedNow = useRef(dismissedCards);
	const dismissCard = useCallback((card: StarterCard) => {
		if (dismissedNow.current.includes(card)) return;
		const next = [...dismissedNow.current, card];
		dismissedNow.current = next;
		setDismissed(next);
		// The page keeps its own list: an answer to an earlier save must not bring back a card dismissed since.
		void lockedIn.updateProfile({ prefs: { dismissedCards: next } }).catch(() => undefined);
	}, []);
	// After "Delete all my data" or a facilitator's reset the profile is another one: read the switch and the cards again.
	const refreshProfile = useCallback(() => {
		lockedIn.profile().then((p) => {
			setNotifyState(p?.prefs.laptopNotify === true);
			dismissedNow.current = p?.prefs.dismissedCards ?? [];
			setDismissed(dismissedNow.current);
		}).catch(() => undefined);
	}, []);
	useEffect(() => {
		window.addEventListener("li:refresh", refreshProfile);
		window.addEventListener("li:clock", refreshProfile);
		return () => {
			window.removeEventListener("li:refresh", refreshProfile);
			window.removeEventListener("li:clock", refreshProfile);
		};
	}, [refreshProfile]);
	const [modules, setModules] = useState<ModuleRef[]>(initialModules);
	const refreshModules = useCallback(() => {
		lockedIn.profile().then((p) => { if (p) setModules(p.modules.map((m) => ({ code: m.code, ...(m.colour ? { colour: m.colour } : {}) }))); }).catch(() => undefined);
	}, []);
	useEffect(() => {
		window.addEventListener("li:refresh", refreshModules);
		return () => window.removeEventListener("li:refresh", refreshModules);
	}, [refreshModules]);
	const lookOf = useCallback((code: string) => moduleLook(code, modules), [modules]);
	const appearance = useMemo(() => readAppearance(raw), [raw]);
	const [systemDark, setSystemDark] = useState(false);
	const [now, setNow] = useState(() => new Date());

	useEffect(() => {
		const mq = window.matchMedia("(prefers-color-scheme: dark)");
		setSystemDark(mq.matches);
		const on = (e: MediaQueryListEvent) => setSystemDark(e.matches);
		mq.addEventListener("change", on);
		return () => mq.removeEventListener("change", on);
	}, []);

	const refreshClock = useCallback(() => {
		api<{ now: string }>("/health").then((h) => setNow(new Date(h.now))).catch(() => undefined);
	}, []);
	useEffect(() => {
		refreshClock();
		const t = setInterval(refreshClock, 60_000);
		window.addEventListener("li:clock", refreshClock);
		return () => {
			clearInterval(t);
			window.removeEventListener("li:clock", refreshClock);
		};
	}, [refreshClock]);

	const setAppearance = useCallback(async (patch: Partial<Profile["appearance"]>) => {
		setRaw((r) => ({ ...(r ?? {}), ...patch }));
		try {
			const p = await lockedIn.updateProfile({ appearance: patch });
			setRaw(p.appearance);
		} catch {
			// Not onboarded yet: keep the choice for this visit.
		}
	}, []);

	// A change of theme cross-fades live (F-118): colours transition for a moment after a change, never otherwise.
	const [xfade, setXfade] = useState(false);
	const lastLook = useRef<string | null>(null);
	const look = appearance.theme;
	useEffect(() => {
		if (lastLook.current !== null && lastLook.current !== look) {
			setXfade(true);
			const t = setTimeout(() => setXfade(false), MOTION.mediumMs + 100);
			lastLook.current = look;
			return () => clearTimeout(t);
		}
		lastLook.current = look;
	}, [look]);
	const pathname = usePathname() ?? "";
	const motionVars = {
		"--li-m-short": `${MOTION.shortMs}ms`,
		"--li-m-medium": `${MOTION.mediumMs}ms`,
		"--li-m-ring": `${MOTION.ringMs}ms`,
		"--li-m-stagger": `${MOTION.staggerMs}ms`,
		"--li-m-page": `${MOTION.pageMs}ms`,
		"--li-m-drift": `${MOTION.driftSeconds}s`,
	} as React.CSSProperties;

	// Inside the desktop app (v4.0) the window has no title bar of its own: LockedIn's bars are what it is dragged by,
	// and they leave room for the window's buttons (left on a Mac, right on Windows and Linux). The buttons keep their
	// size when the page is zoomed, so the room is divided by the zoom.
	const [desktop, setDesktop] = useState<{ platform: string; zoom: number } | null>(null);
	useEffect(() => {
		const shell = window.lh;
		if (!shell?.platform) return;
		setDesktop({ platform: shell.platform, zoom: 1 });
		const zoomed = (factor: number) => { if (Number.isFinite(factor) && factor > 0) setDesktop({ platform: shell.platform!, zoom: factor }); };
		void shell.getZoom?.().then(zoomed).catch(() => undefined);
		return shell.onZoom?.(zoomed);
	}, []);

	const scheme: "light" | "dark" =
		appearance.theme === "dark" || appearance.theme === "contrast" ? "dark" : appearance.theme === "light" ? "light" : systemDark ? "dark" : "light";
	const css = themeCss(".li-root", appearance);

	return (
		<Ctx.Provider value={{ appearance, setAppearance, scheme, now, refreshClock, demo, moduleLook: lookOf, refreshModules, laptopNotify, setLaptopNotify, dismissedCards, dismissCard, shellPlatform: desktop?.platform ?? null }}>
			<style suppressHydrationWarning>{css}</style>
			<div
				className="li-root"
				suppressHydrationWarning
				data-scheme={scheme}
				data-text={appearance.textSize}
				data-loose={String(appearance.loose)}
				data-motion={appearance.motion}
				data-place={pathname.startsWith("/app/session") ? "session" : "app"}
				data-xfade={xfade ? "" : undefined}
				data-desktop={desktop?.platform}
				style={desktop ? { ...motionVars, "--li-zoom": String(desktop.zoom) } as React.CSSProperties : motionVars}
			>
				{children}
			</div>
		</Ctx.Provider>
	);
}

/**
 * A region in a module's colour: inside it `--li-mod` is that module's block
 * colour and `--li-mod-soft` its soft tint (look.ts). With no module, the
 * region has no module colour and sand stands in.
 */
export function Tint({ module, className, children, style, ...data }: { module?: string | null; className?: string; children: React.ReactNode; style?: React.CSSProperties } & { [K in `data-${string}`]?: string }) {
	const root = useLockedInOptional();
	const cls = module && root ? `li-mod-${root.moduleLook(module).colour}` : "";
	return <div className={`${cls} ${className ?? ""}`.trim() || undefined} style={style} {...data}>{children}</div>;
}
