"use client";

import { useState, type KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";

export const MAX_SKILLS = 30;
export const MAX_SKILL_LENGTH = 50;

export function parseSkills(text?: string | null) {
  return addSkills([], (text || "").split(/[,\n;]/));
}

function addSkills(current: string[], incoming: string[]) {
  const next = [...current];
  for (const raw of incoming) {
    const skill = raw.trim().slice(0, MAX_SKILL_LENGTH);
    if (!skill || next.length >= MAX_SKILLS) continue;
    if (next.some((s) => s.toLowerCase() === skill.toLowerCase())) continue;
    next.push(skill);
  }
  return next;
}

export default function SkillsInput({
  id,
  value,
  onChange,
  disabled,
  error,
}: {
  id?: string;
  value: string[];
  onChange: (skills: string[]) => void;
  disabled?: boolean;
  error?: string;
}) {
  const [draft, setDraft] = useState("");

  function commit(text = draft) {
    if (!text.trim()) return;
    onChange(addSkills(value, text.split(",")));
    setDraft("");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      commit();
    } else if (event.key === "Backspace" && !draft && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  // Mobile keyboards often don't report "," on keydown, so also split on change.
  function handleChange(text: string) {
    if (text.includes(",")) {
      const parts = text.split(",");
      const rest = parts.pop() || "";
      onChange(addSkills(value, parts));
      setDraft(rest);
    } else {
      setDraft(text);
    }
  }

  return (
    <div>
      <div
        className={`flex flex-wrap items-center gap-2 rounded-xl border bg-white p-2 focus-within:border-primary-400 ${
          error ? "border-rose-300" : "border-slate-200"
        } ${disabled ? "opacity-60" : ""}`}
      >
        {value.map((skill) => (
          <span
            key={skill}
            className="inline-flex items-center gap-1 rounded-lg bg-primary-50 py-1 pl-2.5 pr-1 text-xs font-semibold text-primary-700"
          >
            {skill}
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(value.filter((s) => s !== skill))}
              aria-label={`Remove ${skill}`}
              className="rounded p-0.5 hover:bg-primary-100"
            >
              <X size={13} />
            </button>
          </span>
        ))}

        <input
          id={id}
          value={draft}
          disabled={disabled || value.length >= MAX_SKILLS}
          onChange={(event) => handleChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => commit()}
          enterKeyHint="done"
          maxLength={MAX_SKILL_LENGTH}
          placeholder={value.length ? "Add another skill" : "e.g. React, SQL, Communication"}
          className="min-w-[8rem] flex-1 bg-transparent px-1 py-1.5 text-sm outline-none"
        />

        {draft.trim() && (
          <button
            type="button"
            onClick={() => commit()}
            className="inline-flex items-center gap-1 rounded-lg bg-primary-700 px-2.5 py-1.5 text-xs font-semibold text-white"
          >
            <Plus size={13} /> Add
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Press Enter or comma to add. {value.length}/{MAX_SKILLS}
      </p>
    </div>
  );
}
