import grpc from "@grpc/grpc-js";
import loader from "@grpc/proto-loader";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
const dirname = path.dirname(fileURLToPath(import.meta.url));
export function startGrpc(db: PrismaClient) {
  const definition = loader.loadSync(
    path.resolve(dirname, "../proto/recruitment.proto"),
    {
      keepCase: false,
      longs: String,
      enums: String,
      defaults: true,
      oneofs: true,
    },
  );
  const pkg = (grpc.loadPackageDefinition(definition) as any).ttouch;
  const server = new grpc.Server();
  server.addService(pkg.RecruitmentInternal.service, {
    health: (_call: any, cb: any) =>
      cb(null, { ok: true, service: "recruitment" }),
    candidateSummary: async (call: any, cb: any) => {
      try {
        const userId = call.request.userId;
        const [applicationCount, resumeCount] = await Promise.all([
          db.application.count({ where: { userId } }),
          db.resume.count({ where: { userId } }),
        ]);
        cb(null, { userId, applicationCount, resumeCount });
      } catch (e) {
        cb({ code: grpc.status.INTERNAL, message: "Internal error" });
      }
    },
  });
  const address = process.env.GRPC_BIND || "127.0.0.1:50051";
  server.bindAsync(
    address,
    grpc.ServerCredentials.createInsecure(),
    (error, port) => {
      if (error) console.error("gRPC bind failed", error);
      else console.log(`Internal gRPC listening on ${address}`);
    },
  );
  return server;
}
