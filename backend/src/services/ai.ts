import { aiAvailability } from "../core/ai/config.js";
import { evaluateDescriptiveAnswer } from "../core/ai/evaluator.js";

// Kept for existing imports. Exam answers are normally evaluated through the
// queue in core/ai/queue.ts; this calls the same Groq evaluator directly.
type Grade = { marks: number; feedback: string; confidence: string };

export async function evaluateAnswer(input: {
  question: string;
  rubric: string;
  answer: string;
  maxMarks: number;
}): Promise<Grade> {
  const availability = await aiAvailability();
  if (!availability.available) throw new Error(availability.reason!);
  const result = await evaluateDescriptiveAnswer(
    { question: input.question, rubric: input.rubric, answer: input.answer, maxMarks: input.maxMarks },
    availability.model,
  );
  return { marks: result.suggestedMarks, feedback: result.feedback, confidence: result.confidence };
}
