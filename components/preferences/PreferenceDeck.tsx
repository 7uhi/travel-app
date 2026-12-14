"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, ChevronRight, List } from "lucide-react";

import {
  dismissProfileOnboarding,
  saveMyProfile,
  saveMyTripPreferences,
} from "@/actions/preferences";
import { preferenceDraftKey } from "@/lib/preference-drafts";
import {
  PROFILE_QUESTIONS,
  inheritsFromProfile,
  profileDefaultFor,
  tripDeckFor,
  type PreferenceQuestion,
} from "@/lib/preference-questions";
import {
  answerChanged,
  counterpartQuestions,
  hasAnswer,
  prefillAnswers,
  sameAnswer,
  shortLabelFor,
  stepAfterAnswer,
  summarizeAnswer,
  toggleMultiAnswer,
} from "@/lib/preference-summary";
import { OptionTile } from "@/components/preferences/OptionTile";
import { ProgressDots } from "@/components/preferences/ProgressDots";
import { FormError } from "@/components/ui/form";
import type {
  PreferenceAnswers,
  TravelProfileSummary,
  TripPreferenceSummary,
} from "@/types";

/**
 * Long enough for the picked tile to visibly fill before the next question
 * replaces it; short enough not to feel like waiting.
 */
const AUTO_ADVANCE_MS = 180;

/**
 * The card-per-question deck: one question fills the screen, tiles are tapped
 * rather than typed, and the whole run is saved once at the end.
 *
 * Runs one of two banks. In "profile" mode it collects the member's durable
 * travel profile — asked once when they sign up, editable later, no trip
 * involved. In "trip" mode it collects answers for a single trip, and the
 * questions that also exist on the profile open pre-filled with the member's
 * usual answer: continuing accepts it, changing it overrides for this trip
 * only. Nothing in trip mode ever writes back to the durable profile.
 *
 * Changing one answer later is a short loop rather than a re-run: a review
 * row (or a deep link via `startAt`) opens that one question, and answering it
 * returns to the review, where Save is one tap away.
 *
 * Answering is open to every trip member including VIEWERs; the save actions
 * enforce that server-side too, and only ever write the caller's own rows.
 */
export function PreferenceDeck({
  mode,
  userId,
  tripId,
  destination = null,
  profile,
  tripPreference = null,
  returnTo,
  eyebrow,
  startAt,
}: {
  mode: "profile" | "trip";
  /** The signed-in member; scopes the resumable draft to their account. */
  userId: string;
  /** Required in trip mode. */
  tripId?: string;
  destination?: string | null;
  /** The member's durable profile; seeds trip-mode defaults. */
  profile: TravelProfileSummary | null;
  tripPreference?: TripPreferenceSummary | null;
  returnTo: string;
  /** Small caps context line above the deck: "Your travel profile", a trip title. */
  eyebrow: string;
  /** A question id to open on, for editing a single answer. */
  startAt?: string;
}) {
  const questions =
    mode === "profile" ? PROFILE_QUESTIONS : tripDeckFor(destination);
  const answeredBefore =
    mode === "profile" ? profile !== null : tripPreference !== null;
  const startIndex = startAt
    ? questions.findIndex((question) => question.id === startAt)
    : -1;

  const [initialAnswers] = useState<PreferenceAnswers>(() =>
    prefillAnswers(mode, questions, profile, tripPreference),
  );
  const [answers, setAnswers] = useState<PreferenceAnswers>(initialAnswers);
  // A deep link opens its question; someone revisiting a deck they've
  // finished lands on the summary and changes the one thing they came for;
  // a first run — or a saved run with every question skipped, where a review
  // of eight blanks is no help — starts at question 1.
  const [step, setStep] = useState(() =>
    startIndex >= 0
      ? startIndex
      : answeredBefore && questions.some((q) => hasAnswer(initialAnswers[q.id]))
        ? questions.length
        : 0,
  );
  // True while the current question was opened from the review list (or a
  // deep link): answering it goes back there instead of on to the next one.
  const [editingOne, setEditingOne] = useState(startIndex >= 0);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const draftKey = preferenceDraftKey(
    userId,
    mode === "trip" ? tripId : undefined,
  );

  /*
   * A run lives in component state until the final save, so any remount —
   * a reload, a stray back-navigation, Fast Refresh in dev — would otherwise
   * drop every answer and drop the member back on question 1. Mirroring it
   * into sessionStorage makes the deck resumable. Read in an effect, never
   * during render: the server has no sessionStorage, and reading during
   * render guarantees a hydration mismatch.
   *
   * A deep link keeps the draft's answers but not its step: the member asked
   * for a specific question, so that's where they land.
   */
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (raw) {
        const draft = JSON.parse(raw) as {
          step: number;
          answers: PreferenceAnswers;
        };
        if (draft && typeof draft.step === "number" && draft.answers) {
          if (startIndex < 0) {
            setStep(Math.min(Math.max(draft.step, 0), questions.length));
          }
          setAnswers(draft.answers);
        }
      }
    } catch {
      // A corrupt or unavailable draft just means starting fresh.
    }
    setRestored(true);
  }, [draftKey, questions.length, startIndex]);

  useEffect(() => {
    if (!restored) return; // Don't clobber the stored draft before reading it.
    try {
      sessionStorage.setItem(draftKey, JSON.stringify({ step, answers }));
    } catch {
      // Private mode or a full quota: the deck still works, just not resumable.
    }
  }, [restored, draftKey, step, answers]);

  /*
   * Every step change the member makes moves focus: to the new step's
   * heading, or — when an edit returns to the review — to the row they just
   * changed, so they land where they left off. Without it, the control they
   * used (a tile, Back, Continue) either unmounts and drops focus on <body>,
   * or survives and silently becomes a different question's control. The
   * restore above doesn't set a target, so loading the page never steals
   * focus.
   */
  const headingRef = useRef<HTMLHeadingElement>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const focusTarget = useRef<"heading" | number | null>(null);
  const advanceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showStep(
    next: number,
    options: { editingOne?: boolean; focusRow?: number } = {},
  ) {
    if (advanceTimer.current) {
      clearTimeout(advanceTimer.current);
      advanceTimer.current = null;
    }
    focusTarget.current = options.focusRow ?? "heading";
    setEditingOne(options.editingOne ?? false);
    setStep(next);
  }

  useEffect(() => {
    const target = focusTarget.current;
    if (target === null) return;
    focusTarget.current = null;
    if (typeof target === "number" && rowRefs.current[target]) {
      rowRefs.current[target]?.focus();
    } else {
      headingRef.current?.focus();
    }
  }, [step]);

  useEffect(
    () => () => {
      if (advanceTimer.current) clearTimeout(advanceTimer.current);
    },
    [],
  );

  const question = questions[step];
  const onReview = step === questions.length;
  const answer = question ? answers[question.id] : undefined;

  // The review step is the last "step", so it gets a dot of its own.
  const stepLabels = [...questions.map((q) => q.prompt), "All your answers"];
  const stepAnswered = [
    ...questions.map((q) => hasAnswer(answers[q.id])),
    false,
  ];

  function record(id: string, value: string | string[]) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  }

  /** Moves on from the current question: to the next, or back to review. */
  function advance() {
    showStep(stepAfterAnswer(step, questions.length, editingOne), {
      focusRow: editingOne ? step : undefined,
    });
  }

  /** A tile tap: show it picked for a beat, then move on by itself. */
  function pickSingle(value: string) {
    if (!question) return;
    record(question.id, value);
    if (advanceTimer.current) return; // A double tap shouldn't skip a question.
    advanceTimer.current = setTimeout(() => {
      advanceTimer.current = null;
      advance();
    }, AUTO_ADVANCE_MS);
  }

  /**
   * Skipping clears the answer: an explicit empty value the save writes
   * through, not a deleted key the save would ignore. On a first run the two
   * are the same; on an edit run the difference is what makes "Skipped" in
   * the review list true — a deleted key would silently keep the stored
   * value for scalar questions while wiping it for interest questions.
   */
  function skip() {
    if (question) {
      record(question.id, question.kind === "multi-select" ? [] : "");
    }
    advance();
  }

  /** Leaving without saving. Bailing out of the profile deck is recorded so
   *  /trips doesn't redirect straight back into it. */
  function leave() {
    startTransition(async () => {
      if (mode === "profile") await dismissProfileOnboarding();
      router.push(returnTo);
      router.refresh();
    });
  }

  function save() {
    startTransition(async () => {
      const result =
        mode === "profile"
          ? await saveMyProfile(answers)
          : await saveMyTripPreferences(tripId ?? "", answers);
      if (!result.success) {
        setError(result.error);
        return;
      }
      // The run is committed; a stale draft would resurrect it on the next visit.
      try {
        sessionStorage.removeItem(draftKey);
      } catch {
        // Nothing stored, nothing to clear.
      }
      router.push(returnTo);
      router.refresh();
    });
  }

  // A returning member isn't skipping anything by leaving; they're done.
  const leaveLabel = answeredBefore
    ? "Close"
    : mode === "profile"
      ? "Skip for now"
      : "Finish later";
  // Single-select advances on tap, so Continue only appears when there's
  // already an answer to keep — the trip deck's inherited "usual" answer, or
  // a revisit. Without it, the only way past a pre-filled question was Skip,
  // which cleared the very answer the member meant to keep.
  const showContinue =
    !onReview && (needsContinue(question) || hasAnswer(answer));

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] w-full max-w-lg flex-col sm:min-h-0">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-600">
          {eyebrow}
        </p>
        <div className="-mr-2 flex shrink-0 items-center">
          {!onReview && (
            <button
              type="button"
              onClick={() => showStep(questions.length)}
              className="flex min-h-9 items-center gap-1 rounded-full px-2 text-xs font-medium text-stone-600 transition-colors hover:text-ink"
            >
              <List size={13} aria-hidden />
              All answers
            </button>
          )}
          <button
            type="button"
            onClick={leave}
            disabled={pending}
            className="min-h-9 rounded-full px-2 text-xs font-medium text-stone-600 transition-colors hover:text-ink"
          >
            {leaveLabel}
          </button>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between gap-3">
        <ProgressDots
          labels={stepLabels}
          current={step}
          answered={stepAnswered}
          onJump={(index) => showStep(index)}
        />
        <p className="shrink-0 text-xs tabular-nums text-stone-500">
          {onReview ? "Review" : `${step + 1} of ${questions.length}`}
        </p>
      </div>

      <div className="mt-6 flex-1">
        {onReview ? (
          <ReviewStep
            questions={questions}
            answers={answers}
            initialAnswers={initialAnswers}
            onJumpTo={(index) => showStep(index, { editingOne: true })}
            returning={answeredBefore}
            headingRef={headingRef}
            rowRefs={rowRefs}
          />
        ) : (
          <QuestionStep
            // A fresh instance per question, so the radio group's roving
            // focus never carries over from the previous question.
            key={question.id}
            question={question}
            headingRef={headingRef}
            answer={answer}
            /* Show the "usual answer" badge only while the answer still
               matches what the profile supplied. */
            inherited={
              mode === "trip" &&
              inheritsFromProfile(question) &&
              sameAnswer(answer, profileDefaultFor(question, profile))
            }
            elsewhere={pickedElsewhere(questions, answers, question)}
            onSingle={pickSingle}
            onToggle={(value) =>
              setAnswers((prev) =>
                toggleMultiAnswer(questions, prev, question, value),
              )
            }
            onText={(value) => record(question.id, value)}
            onSubmit={advance}
          />
        )}
      </div>

      <FormError message={error} className="mt-4" />

      {/* Sticky on phones so Continue is reachable without scrolling past
          twelve interest tiles; the safe-area inset keeps it clear of the
          home indicator when Roam runs as an installed app. */}
      <div className="sticky bottom-0 -mx-4 mt-6 border-t border-stone-200/70 bg-cream/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:backdrop-blur-none">
        <div className="flex items-center justify-between gap-2">
          {editingOne && !onReview ? (
            <button
              type="button"
              onClick={() => showStep(questions.length, { focusRow: step })}
              className="flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-stone-600 transition-colors hover:text-ink"
            >
              <ArrowLeft size={15} aria-hidden />
              All answers
            </button>
          ) : (
            <button
              type="button"
              onClick={() => showStep(Math.max(step - 1, 0))}
              disabled={step === 0}
              className="flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-stone-600 transition-colors hover:text-ink disabled:invisible"
            >
              <ArrowLeft size={15} aria-hidden />
              Back
            </button>
          )}

          {onReview ? (
            <button
              type="button"
              onClick={save}
              disabled={pending}
              className="flex min-h-11 items-center gap-2 rounded-full bg-pine px-5 text-sm font-medium text-white transition-colors hover:bg-pine-dark disabled:opacity-60"
            >
              <Check size={16} aria-hidden />
              {pending ? "Saving…" : "Save answers"}
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={skip}
                className={`min-h-10 rounded-full px-4 text-sm font-medium transition-colors ${
                  showContinue
                    ? "text-stone-600 hover:text-ink"
                    : "border border-stone-300 text-stone-700 hover:border-stone-400 hover:text-ink"
                }`}
              >
                Skip this one
              </button>
              {showContinue && (
                <button
                  type="button"
                  onClick={advance}
                  className="min-h-11 rounded-full bg-pine px-5 text-sm font-medium text-white transition-colors hover:bg-pine-dark"
                >
                  {editingOne ? "Done" : "Continue"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * For a "loves" or "would skip" question: the tags already sitting on the
 * other side, each mapped to that side's label, so a tile can say where it is
 * now before picking it moves it.
 */
function pickedElsewhere(
  questions: readonly PreferenceQuestion[],
  answers: PreferenceAnswers,
  question: PreferenceQuestion,
): Map<string, string> {
  const elsewhere = new Map<string, string>();
  for (const other of counterpartQuestions(questions, question)) {
    const theirs = answers[other.id];
    if (!Array.isArray(theirs)) continue;
    for (const tag of theirs) elsewhere.set(tag, shortLabelFor(other));
  }
  return elsewhere;
}

/** Multi-select and text steps always offer Continue; tiles auto-advance. */
function needsContinue(question: PreferenceQuestion | undefined): boolean {
  return question?.kind === "multi-select" || question?.kind === "text";
}

function QuestionStep({
  question,
  answer,
  inherited,
  elsewhere,
  headingRef,
  onSingle,
  onToggle,
  onText,
  onSubmit,
}: {
  question: PreferenceQuestion;
  answer: string | string[] | undefined;
  /** True while this answer is still the member's usual one, carried over. */
  inherited: boolean;
  /** Tags picked on the opposite interest question, with that question's label. */
  elsewhere: ReadonlyMap<string, string>;
  headingRef: React.Ref<HTMLHeadingElement>;
  onSingle: (value: string) => void;
  onToggle: (value: string) => void;
  onText: (value: string) => void;
  /** Continue from the keyboard (Ctrl/⌘+Enter in a text answer). */
  onSubmit: () => void;
}) {
  const picked = Array.isArray(answer) ? answer : [];
  const options = question.options ?? [];
  const headingId = useId();
  const hintId = useId();
  const counterId = useId();
  const describedBy = question.hint ? hintId : undefined;
  // Label-only options (interests, lodging, regions) don't need a tall card
  // each; a compact row halves the height of a twelve-tile question.
  const compact = options.every((option) => !option.description);
  const gridClass = compact
    ? "grid grid-cols-2 gap-2.5 sm:grid-cols-3"
    : "grid grid-cols-2 gap-3";

  /*
   * Single-choice tiles are a radio group with a roving tabindex: one Tab
   * stop, arrows move between tiles. Arrows move focus only — picking a tile
   * auto-advances the deck, so selection can't follow focus the way native
   * radios do; Space or Enter picks the focused tile.
   */
  const [focusIndex, setFocusIndex] = useState(() =>
    Math.max(
      options.findIndex((option) => option.value === answer),
      0,
    ),
  );

  function moveRadioFocus(event: React.KeyboardEvent<HTMLDivElement>) {
    const radios = Array.from(
      event.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'),
    );
    const index = radios.indexOf(event.target as HTMLElement);
    if (index === -1) return;
    const target = {
      ArrowRight: index + 1,
      ArrowDown: index + 1,
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      Home: 0,
      End: radios.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    radios[(target + radios.length) % radios.length].focus();
  }

  const text = typeof answer === "string" ? answer : "";
  // The count only matters near the limit; showing it from the first
  // keystroke makes a two-word answer feel like a form to fill.
  const showCount =
    question.maxLength !== undefined && text.length >= question.maxLength * 0.8;

  return (
    <div>
      <h1
        id={headingId}
        ref={headingRef}
        tabIndex={-1}
        className="font-display text-3xl leading-tight outline-none"
      >
        {question.prompt}
      </h1>
      {question.hint && (
        <p id={hintId} className="mt-2 text-sm leading-relaxed text-stone-600">
          {question.hint}
        </p>
      )}
      {inherited && (
        <p className="mt-3 inline-block rounded-full bg-pine-soft px-3 py-1 text-xs font-medium text-pine-dark">
          Your usual answer. Change it for this trip only.
        </p>
      )}

      <div className="mt-6">
        {question.kind === "text" ? (
          <>
            {/* Controlled, so the field always shows this question's answer.
                Uncontrolled, React would reuse one textarea node across
                consecutive text questions and carry the previous answer over. */}
            <textarea
              name={question.id}
              rows={3}
              maxLength={question.maxLength}
              placeholder={question.placeholder}
              value={text}
              onChange={(e) => onText(e.target.value)}
              onKeyDown={(e) => {
                // Plain Enter stays a newline; the modifier is the shortcut.
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  onSubmit();
                }
              }}
              aria-labelledby={headingId}
              aria-describedby={
                [describedBy, showCount ? counterId : undefined]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              className={inputClass}
            />
            {showCount && (
              <p
                id={counterId}
                className="mt-1.5 text-right text-xs tabular-nums text-stone-500"
              >
                {text.length} / {question.maxLength} characters
              </p>
            )}
          </>
        ) : question.kind === "multi-select" ? (
          <div
            role="group"
            aria-labelledby={headingId}
            aria-describedby={describedBy}
            className={gridClass}
          >
            {options.map((option) => {
              const checked = picked.includes(option.value);
              const where = elsewhere.get(option.value);
              return (
                <OptionTile
                  key={option.value}
                  role="checkbox"
                  compact={compact}
                  emoji={option.emoji}
                  label={option.label}
                  description={option.description}
                  note={!checked && where ? `In “${where}”` : undefined}
                  checked={checked}
                  onClick={() => onToggle(option.value)}
                />
              );
            })}
          </div>
        ) : (
          <div
            role="radiogroup"
            aria-labelledby={headingId}
            aria-describedby={describedBy}
            onKeyDown={moveRadioFocus}
            className={gridClass}
          >
            {options.map((option, index) => (
              <OptionTile
                key={option.value}
                role="radio"
                compact={compact}
                emoji={option.emoji}
                label={option.label}
                description={option.description}
                checked={answer === option.value}
                tabIndex={index === focusIndex ? 0 : -1}
                onFocus={() => setFocusIndex(index)}
                onClick={() => onSingle(option.value)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * The last step. Saving is a deliberate final tap rather than an auto-advance,
 * so the previous answer is never irreversible.
 */
function ReviewStep({
  questions,
  answers,
  initialAnswers,
  onJumpTo,
  returning,
  headingRef,
  rowRefs,
}: {
  questions: readonly PreferenceQuestion[];
  answers: PreferenceAnswers;
  /** What the deck opened with, so edits made this run can be marked. */
  initialAnswers: PreferenceAnswers;
  onJumpTo: (step: number) => void;
  /** True when the member already had answers before this run. */
  returning: boolean;
  headingRef: React.Ref<HTMLHeadingElement>;
  /** Filled with each row's button, so an edit can hand focus back to it. */
  rowRefs: React.RefObject<(HTMLButtonElement | null)[]>;
}) {
  const answered = questions.filter((q) => hasAnswer(answers[q.id]));
  // Reachable at any point now, not just by walking to the end — so the copy
  // can't assume the run is over.
  const complete = answered.length === questions.length;

  return (
    <div>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="font-display text-3xl leading-tight outline-none"
      >
        {complete && !returning ? "All done" : "Your answers"}
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-stone-600">
        {complete
          ? "Tap a question to change it."
          : `${answered.length} of ${questions.length} answered. Tap a question to answer or change it. Anything you skip stays blank.`}
      </p>

      <ul className="mt-6 space-y-2">
        {questions.map((question, index) => {
          const summary = summarizeAnswer(question, answers[question.id]);
          // Only meaningful against answers that were already saved.
          const changed =
            returning &&
            answerChanged(initialAnswers[question.id], answers[question.id]);
          return (
            <li key={question.id}>
              <button
                type="button"
                ref={(node) => {
                  rowRefs.current[index] = node;
                }}
                onClick={() => onJumpTo(index)}
                className="flex w-full items-center gap-3 rounded-xl border border-stone-200 bg-white px-4 py-3 text-left outline-none transition-colors hover:border-pine/40 focus-visible:ring-2 focus-visible:ring-pine"
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2 text-xs text-stone-500">
                    <span className="min-w-0">{question.prompt}</span>
                    {changed && (
                      <span className="shrink-0 rounded-full bg-pine-soft px-1.5 py-px text-[11px] font-medium text-pine-dark">
                        Changed
                      </span>
                    )}
                  </span>
                  {/* Gaps read as gaps: a dimmed "Skipped" doesn't carry the
                      same weight as a real answer when scanning the list. */}
                  <span
                    className={`mt-0.5 line-clamp-2 text-sm ${
                      summary ? "font-medium text-ink" : "text-stone-500"
                    }`}
                  >
                    {summary ?? "Skipped"}
                  </span>
                </span>
                <ChevronRight
                  size={16}
                  aria-hidden
                  className="shrink-0 text-stone-400"
                />
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const inputClass =
  "w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none transition-colors focus:border-pine focus-visible:ring-2 focus-visible:ring-pine/30";
