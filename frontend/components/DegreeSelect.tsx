"use client";

import { useEffect, useState } from "react";
import { DEGREE_OPTIONS, OTHER_DEGREE } from "@/lib/candidateFields";

const choiceFor = (value: string) =>
  !value ? "" : DEGREE_OPTIONS.includes(value) ? value : OTHER_DEGREE;

/** Degree dropdown; "Other" reveals a free-text input. */
export default function DegreeSelect({
  id,
  value,
  onChange,
  disabled,
  className,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className: string;
}) {
  const [choice, setChoice] = useState(() => choiceFor(value));

  // Follow values set from outside (profile load, restored drafts), but keep
  // "Other" selected while its text box is still empty.
  useEffect(() => {
    if (value) setChoice(choiceFor(value));
  }, [value]);

  return (
    <>
      <select
        id={id}
        value={choice}
        disabled={disabled}
        onChange={(event) => {
          const next = event.target.value;
          setChoice(next);
          onChange(next === OTHER_DEGREE ? "" : next);
        }}
        className={className}
      >
        <option value="">Select degree</option>
        {DEGREE_OPTIONS.map((degree) => (
          <option key={degree} value={degree}>
            {degree}
          </option>
        ))}
        <option value={OTHER_DEGREE}>Other</option>
      </select>
      {choice === OTHER_DEGREE && (
        <input
          aria-label="Degree name"
          placeholder="e.g. BSc in Computer Science"
          value={value}
          maxLength={120}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
          className={`mt-2 ${className}`}
        />
      )}
    </>
  );
}
