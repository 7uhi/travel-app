"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Heart, X } from "lucide-react";

import {
  dismissProfileOnboarding,
  saveMyProfile,
  saveMyTripPreferences,
} from "@/actions/preferences";
import { FormError, primaryButtonClass } from "@/components/ui/form";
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
  cycleInterest,
  hasAnswer,
  interestFeeling,
  interestPair,
  prefillAnswers,
  sameAnswer,
  shortLabelFor,
  summarizeAnswer,
  type InterestFeeling,
} from "@/lib/preference-summary";
import type {
  PreferenceAnswers,
  TravelProfileSummary,
  TripPreferenceSummary,
} from "@/types";

/**
 * Every question on one page: choices open in place under their row, interests
 * are tiles, and notes are plain text boxes. Nothing is required, and one Save
 * writes the lot.
 *
 * In "profile" mode it edits the member's durable travel profile. In "trip"
 * mode it edits answers for a single trip, and questions that also exist on
 * the profile start from the member's usual answer; changing one overrides it
 * for this trip only and never writes back to the profile.
 *
 * Open to every trip member including VIEWERs; the save actions enforce that
 * server-side too, and only ever write the caller's own rows.
 */
export function PreferenceForm({
  mode,
  title,
  description,
  userId,
  tripId,
  destination = null,
  profile,
  tripPreference = null,
  returnTo,
  startAt,
}: {
  mode: "profile" | "trip";
  title: string;
  description: string;
  /** The signed-in member; scopes the unsaved draft to their account. */
  userId: string;
  /** Required in trip mode. */
  tripId?: string;
  destination?: string | null;
  /** The member's durable profile; seeds trip-mode defaults. */
  profile: TravelProfileSummary | null;
  tripPreference?: TripPreferenceSummary | null;
  returnTo: string;
  /** A question id to open and focus, for editing a single answer. */
  startAt?: string;
}) {
  const questions =
    mode === "profile" ? PROFILE_QUESTIONS : tripDeckFor(destination);
  const choices = questions.filter((q) => q.kind === "single-select");
  const notes = questions.filter((q) => q.kind === "text");
  const { love, skip } = interestPair(questions);
  const answeredBefore =
    mode === "profile" ? profile !== null : tripPreference !== null;

  const [initialAnswers] = useState<PreferenceAnswers>(() =>
    prefillAnswers(mode, questions, profile, tripPreference),
  );
  const [answers, setAnswers] = useState<PreferenceAnswers>(initialAnswers);
  // Someone starting out sees the first question already open; someone coming
  // back sees their answers at a glance.
  const [openId, setOpenId] = useState<string | null>(() => {
    if (startAt) return startAt;
    return choices.some((q) => hasAnswer(initialAnswers[q.id]))
      ? null
      : (choices[0]?.id ?? null);
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);

  const unsaved = questions.some((q) =>
    answerChanged(initialAnswers[q.id], answers[q.id]),
  );
  const draftKey = preferenceDraftKey(
    userId,
    mode === "trip" ? tripId : undefined,
  );

  /*
   * Unsaved edits are mirrored into sessionStorage, so a reload or a stray
   * back-navigation doesn't lose them. Read in an effect, never during render:
   * the server has no sessionStorage, and reading it while rendering would
   * guarantee a hydration mismatch.
   */
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const draft = JSON.parse(sessionStorage.getItem(draftKey) ?? "null") as {
        answers?: PreferenceAnswers;
      } | null;
      if (draft?.answers) setAnswers(draft.answers);
    } catch {
      // A corrupt or unavailable draft just means starting from what's saved.
    }
    setRestored(true);
  }, [draftKey]);

  useEffect(() => {
    if (!restored) return; // Don't clobber the stored draft before reading it.
    try {
      if (unsaved) sessionStorage.setItem(draftKey, JSON.stringify({ answers }));
      else sessionStorage.removeItem(draftKey);
    } catch {
      // Private mode or a full quota: the page works, edits just don't survive
      // a reload.
    }
  }, [restored, draftKey, answers, unsaved]);

  useEffect(() => {
    if (!startAt) return;
    formRef.current
      ?.querySelector<HTMLElement>(`[data-question~="${CSS.escape(startAt)}"]`)
      ?.focus();
  }, [startAt]);

  function record(id: string, value: string) {
    setAnswers((prev) => ({ ...prev, [id]: value }));
  }

  /** Leaving without saving. Skipping the profile is recorded so /trips
   *  doesn't redirect straight back here. */
  function leave() {
    startTransition(async () => {
      if (mode === "profile") await dismissProfileOnboarding();
      try {
        sessionStorage.removeItem(draftKey);
      } catch {
        // Nothing stored, nothing to clear.
      }
      router.push(returnTo);
      router.refresh();
    });
  }

  function save() {
    setError(null);
    startTransition(async () => {
      const result =
        mode === "profile"
          ? await saveMyProfile(answers)
          : await saveMyTripPreferences(tripId ?? "", answers);
      if (!result.success) {
        setError(result.error);
        return;
      }
      try {
        sessionStorage.removeItem(draftKey);
      } catch {
        // Nothing stored, nothing to clear.
      }
      router.push(returnTo);
      router.refresh();
    });
  }

  /** True while a trip answer is still the member's usual one, carried over. */
  const isUsual = (question: PreferenceQuestion) =>
    mode === "trip" &&
    inheritsFromProfile(question) &&
    sameAnswer(answers[question.id], profileDefaultFor(question, profile));

  const noteHints = new Set(notes.map((q) => q.hint));
  // Trip notes share one hint, so it's said once above them.
  const sharedNoteHint =
    notes.length > 1 && noteHints.size === 1 ? notes[0].hint : undefined;

  return (
    <form
      ref={formRef}
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {/* Sticky, so Save is always one tap away on a phone. */}
      <div className="sticky top-0 z-10 -mx-4 bg-page px-4 py-3 sm:-mx-6 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="min-w-0 font-display text-2xl font-bold leading-tight sm:text-3xl">
            {title}
          </h1>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={leave}
              disabled={pending}
              className="min-h-11 rounded-full px-3 text-sm font-medium text-stone-600 transition-colors hover:text-ink"
            >
              {unsaved ? "Cancel" : answeredBefore ? "Close" : "Skip for now"}
            </button>
            <button
              type="submit"
              disabled={pending}
              className={`min-h-11 ${primaryButtonClass}`}
            >
              {pending ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
        <FormError message={error} className="mt-3" />
      </div>
      <p className="text-stone-600">{description}</p>

      <div className="mt-8 grid items-start gap-10 lg:grid-cols-2 lg:gap-x-12">
        <section aria-labelledby="style-heading">
          <h2
            id="style-heading"
            className="font-display text-2xl font-bold text-brand"
          >
            {mode === "profile" ? "Your style" : "The basics"}
          </h2>
          <div className="mt-3 divide-y divide-stone-200 overflow-hidden rounded-2xl bg-stone-100">
            {choices.map((question) => (
              <ChoiceRow
                key={question.id}
                question={question}
                answer={answers[question.id]}
                usual={isUsual(question)}
                open={openId === question.id}
                onToggle={() =>
                  setOpenId((id) => (id === question.id ? null : question.id))
                }
                onPick={(value) => record(question.id, value)}
              />
            ))}
          </div>
        </section>

        {love && skip && (
          <section
            aria-labelledby="likes-heading"
            className="lg:col-start-2 lg:row-span-2 lg:row-start-1"
          >
            <h2
              id="likes-heading"
              tabIndex={-1}
              data-question={`${love.id} ${skip.id}`}
              className="scroll-mt-24 font-display text-2xl font-bold text-leaf outline-none"
            >
              Likes
            </h2>
            <p className="mt-1 text-stone-600">
              Tap once for love, twice for skip. If anyone skips something, it
              stays off the group&apos;s plans.
            </p>
            {(isUsual(love) || isUsual(skip)) && (
              <p className="mt-1 text-stone-600">
                These start from your usual answers.
              </p>
            )}
            <ul className="mt-4 grid grid-cols-2 gap-2.5">
              {love.options?.map((option) => (
                <li key={option.value}>
                  <InterestTile
                    label={option.label}
                    feeling={interestFeeling(love, skip, answers, option.value)}
                    onTap={() =>
                      setAnswers((prev) =>
                        cycleInterest(love, skip, prev, option.value),
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="notes-heading">
          <h2
            id="notes-heading"
            className="font-display text-2xl font-bold text-ember"
          >
            {mode === "profile" ? "Needs" : "In your words"}
          </h2>
          <p className="mt-1 text-stone-600">
            {mode === "profile"
              ? "Everyone on your trips can see these."
              : `Everyone on this trip can see these. ${sharedNoteHint ?? ""}`}
          </p>
          <div className="mt-4 space-y-5">
            {notes.map((question) => (
              <NoteField
                key={question.id}
                question={question}
                hint={sharedNoteHint ? undefined : question.hint}
                value={String(answers[question.id] ?? "")}
                onChange={(value) => record(question.id, value)}
              />
            ))}
          </div>
        </section>
      </div>
    </form>
  );
}

/** One pick-one question: a row showing the answer, its options underneath. */
function ChoiceRow({
  question,
  answer,
  usual,
  open,
  onToggle,
  onPick,
}: {
  question: PreferenceQuestion;
  answer: string | string[] | undefined;
  usual: boolean;
  open: boolean;
  onToggle: () => void;
  onPick: (value: string) => void;
}) {
  const panelId = useId();
  const summary = summarizeAnswer(question, answer);
  const picked = question.options?.find((option) => option.value === answer);

  return (
    <div>
      <button
        type="button"
        data-question={question.id}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={onToggle}
        className="flex min-h-14 w-full scroll-mt-24 items-center justify-between gap-3 px-4 py-2 text-left outline-none transition-colors hover:bg-stone-200/60 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand"
      >
        <span>{shortLabelFor(question)}</span>
        <span className="flex items-center gap-2 text-right">
          <span>
            <span
              className={
                summary ? "font-bold text-brand" : "font-semibold text-stone-600"
              }
            >
              {summary ?? "Add"}
            </span>
            {usual && (
              <span className="block text-xs text-stone-600">Your usual</span>
            )}
          </span>
          <ChevronDown
            size={18}
            aria-hidden
            className={`shrink-0 text-stone-500 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
          />
        </span>
      </button>

      {open && (
        <fieldset id={panelId} className="min-w-0 px-4 pb-4">
          <legend className="pt-1 pb-3 text-sm text-stone-600">
            {question.prompt}
            {question.hint && ` ${question.hint}`}
          </legend>
          <div className="flex flex-wrap gap-2">
            {question.options?.map((option) => (
              <label
                key={option.value}
                className="relative flex min-h-11 items-center rounded-full bg-card px-4 font-semibold transition-colors has-checked:bg-brand has-checked:text-page has-focus-visible:ring-2 has-focus-visible:ring-brand has-focus-visible:ring-offset-2 ring-offset-stone-100"
              >
                <input
                  type="radio"
                  name={question.id}
                  value={option.value}
                  checked={answer === option.value}
                  onChange={() => onPick(option.value)}
                  className="absolute inset-0 m-0 cursor-pointer appearance-none rounded-[inherit] outline-none"
                />
                {option.label}
              </label>
            ))}
          </div>
          {picked && (
            <div className="mt-3 flex items-center justify-between gap-3 text-sm text-stone-600">
              <p>{picked.description}</p>
              <button
                type="button"
                onClick={() => onPick("")}
                className="-my-2 min-h-11 shrink-0 px-1 font-semibold underline underline-offset-2 hover:text-ink"
              >
                Clear
              </button>
            </div>
          )}
        </fieldset>
      )}
    </div>
  );
}

const FEELING_STYLE: Record<InterestFeeling, string> = {
  love: "bg-leaf text-page",
  skip: "bg-card text-stone-600 line-through ring-2 ring-inset ring-stone-200",
  none: "bg-stone-100 text-ink hover:bg-stone-200/60",
};

/** Cycles through nothing, love and skip; the name says which one it's on. */
function InterestTile({
  label,
  feeling,
  onTap,
}: {
  label: string;
  feeling: InterestFeeling;
  onTap: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onTap}
      aria-label={feeling === "none" ? label : `${label}, ${feeling}`}
      className={`flex min-h-14 w-full items-center gap-2 rounded-2xl px-3.5 py-2 text-left font-semibold leading-tight outline-none transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${FEELING_STYLE[feeling]}`}
    >
      {feeling === "love" && (
        <Heart size={18} aria-hidden className="shrink-0 fill-current" />
      )}
      {feeling === "skip" && <X size={18} aria-hidden className="shrink-0" />}
      <span className="min-w-0">{label}</span>
    </button>
  );
}

function NoteField({
  question,
  hint,
  value,
  onChange,
}: {
  question: PreferenceQuestion;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const max = question.maxLength;
  // The count only matters near the limit; from the first keystroke it makes
  // a two-word answer feel like a form to fill.
  const showCount = max !== undefined && value.length >= max * 0.8;
  const describedBy = [hint && `${id}-hint`, showCount && `${id}-count`]
    .filter(Boolean)
    .join(" ");

  return (
    <div>
      <label htmlFor={id} className="font-semibold">
        {shortLabelFor(question)}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-stone-600">
          {hint}
        </p>
      )}
      <textarea
        id={id}
        data-question={question.id}
        name={question.id}
        rows={3}
        maxLength={max}
        placeholder={question.placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={describedBy || undefined}
        className="mt-2 block w-full scroll-mt-24 rounded-2xl bg-stone-100 px-4 py-3 text-base outline-none placeholder:text-stone-500 focus-visible:ring-2 focus-visible:ring-brand"
      />
      {showCount && (
        <p
          id={`${id}-count`}
          className="mt-1.5 text-right text-xs tabular-nums text-stone-600"
        >
          {value.length} / {max} characters
        </p>
      )}
    </div>
  );
}
