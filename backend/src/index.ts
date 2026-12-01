import "dotenv/config";
import { app, db } from "./core/shared.js";
import { registerErrorHandler } from "./core/errors.js";
import { startGrpc } from "./grpc.js";
import authRoutes from "./routes/auth.js";
import departmentsRoutes from "./routes/departments.js";
import jobsRoutes from "./routes/jobs.js";
import teamRoutes from "./routes/team.js";
import resumesRoutes from "./routes/resumes.js";
import applicationsRoutes from "./routes/applications.js";
import talent_poolRoutes from "./routes/talent-pool.js";
import examsRoutes from "./routes/exams.js";
import interviewsRoutes from "./routes/interviews.js";
import profileRoutes from "./routes/profile.js";
import usersRoutes from "./routes/users.js";
import settingsRoutes from "./routes/settings.js";
import statsRoutes from "./routes/stats.js";
import notificationsRoutes from "./routes/notifications.js";
import examSecurityRoutes from "./routes/examSecurity.js";
import heatmapRoutes from "./routes/heatmap.js";
import aiEvaluationRoutes from "./routes/aiEvaluation.js";
import contactRoutes from "./routes/contact.js";
import { startExamSweeper } from "./core/examRuntime.js";
import { relocateApplications } from "./core/applicationGeo.js";
import { startEmailWorker } from "./core/email/queue.js";
import { startAiWorker } from "./core/ai/queue.js";

app.use(authRoutes);
app.use(departmentsRoutes);
app.use(jobsRoutes);
app.use(teamRoutes);
app.use(resumesRoutes);
app.use(applicationsRoutes);
app.use(talent_poolRoutes);
app.use(examsRoutes);
app.use(interviewsRoutes);
app.use(profileRoutes);
app.use(usersRoutes);
app.use(settingsRoutes);
app.use(statsRoutes);
app.use(notificationsRoutes);
app.use(examSecurityRoutes);
app.use(heatmapRoutes);
app.use(aiEvaluationRoutes);
app.use(contactRoutes);

registerErrorHandler();

app.listen(Number(process.env.PORT || 5005), () =>

  console.log("TTouch API running"),

);

// Delivers queued emails in the background, with retries.
startEmailWorker();

// Evaluates queued descriptive answers with AI (Groq), with retries.
startAiWorker();

// Submits exams whose time ran out, using their saved answers.
startExamSweeper();

// Estimates locations of applications that don't have one yet (once each).
void relocateApplications({ all: false }).catch((e) => console.error("[geo] backfill failed", e));

if (process.env.ENABLE_GRPC === "true") startGrpc(db);
