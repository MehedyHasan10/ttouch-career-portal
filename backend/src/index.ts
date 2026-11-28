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

registerErrorHandler();

app.listen(Number(process.env.PORT || 5005), () =>

  console.log("TTouch API running"),

);

if (process.env.ENABLE_GRPC === "true") startGrpc(db);
